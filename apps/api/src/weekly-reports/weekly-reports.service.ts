import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import {
  isYm,
  isYmd,
  istDate,
  joinReports,
  monthReportWeeks,
  shiftWeek,
  weekDueDay,
  weekEndOf,
  weekReportMonth,
  weekStartOf,
  type Me,
  type MonthReportView,
  type MyWeekView,
  type TeamWeekView,
  type WeeklyReport,
  type weeklyReportSchema,
} from '@bmu/shared';
import type { z } from 'zod';
import { addDays, dayKind, dayLabel, dbDate, loadWorkCalendar, ymdOf } from '../admin-org/work-calendar.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { eodExempt, ProductionService } from '../production/production.service.js';
import { SettingsService } from '../settings/settings.service.js';

/** They read everyone's weekly and monthly reports. */
const READ_ALL = ['founder', 'admin', 'hr_ops'] as const;
const readsAll = (me: Me) => me.roles.some((r) => (READ_ALL as readonly string[]).includes(r));

type Row = { completed: string[]; pending: string[]; blocked: string[]; waiting: string[]; note: string; submittedAt: Date; updatedAt: Date };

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
    const [row, daily, leave, user, cal, people] = await Promise.all([
      this.prisma.weeklyReport.findUnique({ where: { userId_weekStart: { userId: me.id, weekStart: dbDate(weekStart) } } }),
      this.prisma.eODReport.findMany({ where: { userId: me.id, date: range }, orderBy: { date: 'asc' } }),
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
      report: row ? view(row) : null,
      draft: joinReports(daily),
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
    const key = { userId_weekStart: { userId: me.id, weekStart } };
    const already = await this.prisma.weeklyReport.count({ where: { userId: me.id, weekStart } });
    await this.prisma.weeklyReport.upsert({
      where: key,
      update: data,
      create: { userId: me.id, weekStart, orgId: me.orgId, ...data },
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
    const byUser = new Map(rows.map((r) => [r.userId, view(r)]));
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
    const byKey = new Map(rows.map((r) => [`${r.userId} ${ymdOf(r.weekStart)}`, view(r)]));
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

const view = (r: Row): WeeklyReport => ({
  completed: r.completed,
  pending: r.pending,
  blocked: r.blocked,
  waiting: r.waiting,
  note: r.note,
  submittedAt: r.submittedAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});
