import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  draftWeek,
  fileKindFromMime,
  isYm,
  isYmd,
  istDate,
  joinReports,
  monthReportWeeks,
  reportFileProblem,
  reportFileType,
  shiftWeek,
  weekDueDay,
  weekEndOf,
  weekReportMonth,
  weekStartOf,
  type Me,
  type MonthReportView,
  type MyWeekView,
  type ReportFile,
  type TeamWeekView,
  type WeeklyReport,
  type weeklyReportSchema,
} from '@bmu/shared';
import type { z } from 'zod';
import { addDays, dayKind, dayLabel, dbDate, loadWorkCalendar, ymdOf } from '../admin-org/work-calendar.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { relPath, sha256, type OpsUpload } from '../ops-actions/ops-util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { eodExempt, ProductionService } from '../production/production.service.js';
import { SettingsService } from '../settings/settings.service.js';

/** They read everyone's weekly and monthly reports. */
const READ_ALL = ['founder', 'admin', 'hr_ops'] as const;
const readsAll = (me: Me) => me.roles.some((r) => (READ_ALL as readonly string[]).includes(r));

const FILE_TAG = 'report-file';
/** The first moment of an India calendar day. */
const istStart = (ymd: string) => new Date(`${ymd}T00:00:00+05:30`);

type Row = { completed: string[]; pending: string[]; blocked: string[]; waiting: string[]; note: string; fileIds: string[]; links: string[]; submittedAt: Date; updatedAt: Date };

/**
 * v86 Weekly reports. Everyone on the team who files end-of-day reports also files one report a week, drafted from
 * those. The monthly report is never written: it is worked out from the weekly ones each time it is opened.
 * Readers: the author, the person they report to and their Department Head (as for daily reports), plus the Founder,
 * Branch Manager (admin) and HR, who read everyone's. All of them are told when a report is first submitted.
 */
@Injectable()
export class WeeklyReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly production: ProductionService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
  ) {}

  async mine(me: Me, week?: string): Promise<MyWeekView> {
    this.staffOnly(me);
    const today = istDate(new Date());
    const thisWeek = weekStartOf(today);
    const weekStart = this.weekOf(week, thisWeek);
    const weekEnd = weekEndOf(weekStart);
    const range = { gte: dbDate(weekStart), lte: dbDate(weekEnd) };
    const [row, daily, tasks, leave, user, cal, people] = await Promise.all([
      this.prisma.weeklyReport.findUnique({ where: { userId_weekStart: { userId: me.id, weekStart: dbDate(weekStart) } } }),
      this.prisma.eODReport.findMany({ where: { userId: me.id, date: range }, orderBy: { date: 'asc' } }),
      this.prisma.task.findMany({
        where: { orgId: me.orgId, ownerId: me.id, isDraft: false, createdAt: { lt: istStart(addDays(weekEnd, 1)) }, OR: [{ status: { not: 'done' } }, { completedAt: { gte: istStart(weekStart) } }] },
        select: { title: true, status: true, completedAt: true, createdAt: true, startedAt: true, deadline: true, archivedAt: true },
        orderBy: [{ completedAt: 'asc' }, { deadline: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.leaveRequest.findMany({ where: { userId: me.id, status: 'approved', type: { not: 'wfh' }, from: { lte: range.lte }, to: { gte: range.gte } }, select: { from: true, to: true } }),
      this.prisma.user.findUniqueOrThrow({ where: { id: me.id }, select: { createdAt: true } }),
      loadWorkCalendar(this.settings, me.orgId),
      this.people(me),
    ]);
    const filed = new Set(daily.map((d) => ymdOf(d.date)));
    const joined = istDate(user.createdAt);
    const missingDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).filter(
      (d) => d < today && d >= joined && !filed.has(d) && dayKind(d, cal).kind === 'working' && !leave.some((l) => ymdOf(l.from) <= d && ymdOf(l.to) >= d),
    );
    const exempt = eodExempt(me);
    return {
      weekStart,
      weekEnd,
      dueDay: weekDueDay(weekStart),
      thisWeek,
      exempt,
      editable: !exempt && weekStart >= shiftWeek(thisWeek, -1),
      seesTeam: people.length > 0,
      report: row ? (await this.views([row]))[0] : null,
      draft: draftWeek(tasks, daily, istStart(weekStart), istStart(addDays(weekEnd, 1))),
      dailyFiled: daily.length,
      missingDays: exempt ? [] : missingDays,
    };
  }

  async submit(me: Me, input: z.infer<typeof weeklyReportSchema>): Promise<MyWeekView> {
    this.staffOnly(me);
    if (eodExempt(me)) throw new ForbiddenException("Founders don't file a weekly report. Your team's reports are under Weekly reports.");
    const thisWeek = weekStartOf(istDate(new Date()));
    const { week, ...data } = input;
    const start = weekStartOf(week);
    if (start > thisWeek) throw new BadRequestException("That week hasn't started yet");
    if (start < shiftWeek(thisWeek, -1)) throw new BadRequestException('Only this week and last week can be sent or updated');
    const weekStart = dbDate(start);
    const fileIds = [...new Set(data.fileIds)];
    if (fileIds.length && (await this.prisma.file.count({ where: { id: { in: fileIds }, orgId: me.orgId, uploadedById: me.id, tags: { has: FILE_TAG } } })) !== fileIds.length) {
      throw new BadRequestException('One of the files could not be found. Remove it and upload it again');
    }
    const saved = { ...data, fileIds, links: [...new Set(data.links)] };
    const key = { userId_weekStart: { userId: me.id, weekStart } };
    const already = await this.prisma.weeklyReport.count({ where: { userId: me.id, weekStart } });
    await this.prisma.weeklyReport.upsert({
      where: key,
      update: saved,
      create: { userId: me.id, weekStart, orgId: me.orgId, ...saved },
    });
    // Told once, when it is first submitted; later corrections don't notify again.
    if (!already) {
      await this.notifications.notify(me.orgId, await this.readers(me), {
        kind: 'weekly_report',
        title: `${me.name} submitted their weekly report`,
        body: `Week of ${dayLabel(start)} to ${dayLabel(weekEndOf(start))}`,
        link: `/team/weekly-reports?tab=team&week=${start}`,
        noEmail: true,
      });
    }
    return this.mine(me, start);
  }

  /** v87: a proof-of-work file. Only its uploader sees it until the report is sent with it. */
  async addFile(me: Me, file: OpsUpload | undefined): Promise<ReportFile> {
    this.staffOnly(me);
    if (eodExempt(me)) throw new ForbiddenException("Founders don't file a weekly report.");
    if (!file) throw new BadRequestException('Choose a file');
    const problem = reportFileProblem(file.originalname, file.size);
    if (problem) throw new BadRequestException(problem);
    // The type comes from the checked file name, not from what the browser claims.
    const mimeType = reportFileType(file.originalname)!;
    const f = await this.prisma.file.create({
      data: { orgId: me.orgId, path: relPath(file.path), kind: fileKindFromMime(mimeType), name: file.originalname.slice(-200), mimeType, sizeBytes: file.size, checksum: await sha256(file.path), folder: 'general', tags: [FILE_TAG], uploadedById: me.id },
    });
    return fileView(f);
  }

  /** A proof-of-work file, for its uploader and the readers of a report it is on. */
  async fileFor(me: Me, id: string) {
    this.staffOnly(me);
    const f = await this.prisma.file.findFirst({ where: { id, orgId: me.orgId, tags: { has: FILE_TAG } } });
    if (!f) throw new NotFoundException('File not found');
    if (f.uploadedById !== me.id) {
      const report = await this.prisma.weeklyReport.findFirst({ where: { orgId: me.orgId, userId: f.uploadedById ?? '', fileIds: { has: id } }, select: { userId: true } });
      if (!report || !(await this.people(me)).some((p) => p.id === report.userId)) throw new NotFoundException('File not found');
    }
    return f;
  }

  /** Reports as they are read, with their files' names and sizes. */
  private async views(rows: Row[]): Promise<WeeklyReport[]> {
    const ids = rows.flatMap((r) => r.fileIds);
    const files = ids.length ? await this.prisma.file.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, mimeType: true, sizeBytes: true } }) : [];
    const byId = new Map(files.map((f) => [f.id, fileView(f)]));
    return rows.map((r) => ({
      completed: r.completed,
      pending: r.pending,
      blocked: r.blocked,
      waiting: r.waiting,
      note: r.note,
      files: r.fileIds.flatMap((id) => byId.get(id) ?? []),
      links: r.links,
      submittedAt: r.submittedAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  /** Everyone who can read this person's reports: the same people whose Team tab lists them (see people). */
  private async readers(me: Me): Promise<string[]> {
    const [user, all] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: me.id }, select: { managerId: true, department: { select: { headUserId: true, deletedAt: true } } } }),
      this.prisma.user.findMany({ where: { orgId: me.orgId, type: 'staff', status: 'active', deletedAt: null, roles: { some: { role: { baseRole: { in: [...READ_ALL] } } } } }, select: { id: true } }),
    ]);
    const head = user.department && !user.department.deletedAt ? user.department.headUserId : null;
    return [user.managerId, head, ...all.map((u) => u.id)].filter((id): id is string => !!id && id !== me.id);
  }

  async team(me: Me, week?: string): Promise<TeamWeekView> {
    this.staffOnly(me);
    const thisWeek = weekStartOf(istDate(new Date()));
    const weekStart = this.weekOf(week, thisWeek);
    const people = await this.people(me);
    const rows = await this.prisma.weeklyReport.findMany({ where: { orgId: me.orgId, weekStart: dbDate(weekStart), userId: { in: people.map((p) => p.id) } } });
    const views = await this.views(rows);
    const byUser = new Map(rows.map((r, i) => [r.userId, views[i]]));
    return {
      weekStart,
      weekEnd: weekEndOf(weekStart),
      dueDay: weekDueDay(weekStart),
      thisWeek,
      people: people.map(({ joined: _, ...p }) => ({ ...p, report: byUser.get(p.id) ?? null })),
    };
  }

  /** The month's weekly reports joined, for me (unless I file none) and the people I can read. */
  async month(me: Me, month?: string): Promise<MonthReportView> {
    this.staffOnly(me);
    const thisWeek = weekStartOf(istDate(new Date()));
    const thisMonth = weekReportMonth(thisWeek);
    if (month !== undefined && !isYm(month)) throw new BadRequestException('Pick a month');
    const ym = month && month < thisMonth ? month : thisMonth;
    const weeks = monthReportWeeks(ym).filter((w) => w <= thisWeek);
    const self = eodExempt(me) ? [] : await this.production.reportPeople(me, 'self');
    const people = [...self.map((p) => ({ ...p, isMe: true })), ...(await this.people(me)).map((p) => ({ ...p, isMe: false }))];
    const rows = await this.prisma.weeklyReport.findMany({ where: { orgId: me.orgId, weekStart: { in: weeks.map(dbDate) }, userId: { in: people.map((p) => p.id) } } });
    const views = await this.views(rows);
    const byKey = new Map(rows.map((r, i) => [`${r.userId} ${ymdOf(r.weekStart)}`, views[i]]));
    return {
      month: ym,
      thisMonth,
      people: people.map(({ joined, ...p }) => {
        // Weeks before someone joined aren't theirs to report on.
        const own = weeks.filter((w) => weekEndOf(w) >= joined).map((w) => ({ weekStart: w, weekEnd: weekEndOf(w), report: byKey.get(`${p.id} ${w}`) ?? null }));
        return { ...p, weeks: own, total: joinReports(own.flatMap((w) => (w.report ? [w.report] : []))) };
      }),
    };
  }

  private people(me: Me) {
    return this.production.reportPeople(me, readsAll(me) ? 'everyone' : 'overseen');
  }

  private staffOnly(me: Me) {
    if (me.type !== 'staff') throw new ForbiddenException('Team accounts only');
  }

  /** The Monday of the asked week; this week when none is given or it hasn't started. */
  private weekOf(week: string | undefined, thisWeek: string) {
    if (week === undefined) return thisWeek;
    if (!isYmd(week)) throw new BadRequestException('Pick a week');
    const start = weekStartOf(week);
    return start < thisWeek ? start : thisWeek;
  }
}

const fileView = (f: { id: string; name: string | null; mimeType: string | null; sizeBytes: number | null }): ReportFile => ({
  id: f.id,
  name: f.name ?? 'file',
  url: `/api/weekly-reports/files/${f.id}`,
  mimeType: f.mimeType,
  sizeBytes: f.sizeBytes,
});
