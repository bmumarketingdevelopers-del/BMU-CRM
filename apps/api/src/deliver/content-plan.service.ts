// v88: the content calendar per client. The team plans each day by hand or imports the client's Excel calendar.
// A plan is not a post: real posts stay deliverables, with their own approval, schedule and live link.
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DELIVER_SOCIAL_TYPES, contentPlanTypeLabels, sortPlanTypes, type ContentCalendarClients, type ContentPlanAdd, type ContentPlanBoard, type ContentPlanImportResult, type ContentPlanInput, type ContentPlanItem, type ContentPlanType, type DeliverChannel, type Me } from '@bmu/shared';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { visibleEngagementWhere } from '../engagements/engagement-access.js';
import { DeliverCalendarService, SCHEDULERS } from './deliver-calendar.service.js';

const IST = 330 * 60_000;
const DAY = 86_400_000;
/** The team is told at 9:00 IST about content of the last 7 days; older plans are history. */
const ALERT_HOUR = 9;
const ALERT_DAYS = 7;
const shortDay = (d: Date) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d);
const dbDay = (day: string) => new Date(`${day}T00:00:00Z`);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const nextMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
};
const istToday = () => isoDay(new Date(Date.now() + IST));
/** What makes two plans the same when an Excel is imported again. */
const keyOf = (i: { day: string; type: string; title?: string | null }) => `${i.day}|${i.type}|${(i.title ?? '').trim().toLowerCase()}`;

type Row = { id: string; day: Date; type: string; title: string | null; channel: string | null; caption: string | null; imported: boolean; postedAt: Date | null; originalDay: Date | null };
const toItem = (r: Row): ContentPlanItem => ({ id: r.id, day: isoDay(r.day), type: r.type as ContentPlanType, title: r.title, channel: r.channel as DeliverChannel | null, caption: r.caption, imported: r.imported, postedAt: r.postedAt?.toISOString() ?? null, postponedFrom: r.originalDay ? isoDay(r.originalDay) : null });
const fieldsOf = (i: { day: string; title?: string | null; channel?: string | null; caption?: string | null }) => ({ day: dbDay(i.day), title: i.title || null, channel: i.channel ?? null, caption: i.caption || null });

@Injectable()
export class ContentPlanService {
  private readonly log = new Logger('ContentPlan');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly calendar: DeliverCalendarService,
    private readonly notifications: NotificationsService,
  ) {}

  /** The plan between two moments (IST days). The caller has checked the client. */
  async list(clientOrgId: string, from: string, to: string): Promise<ContentPlanItem[]> {
    const day = (iso: string, by = 0) => dbDay(isoDay(new Date(new Date(iso).getTime() + IST + by)));
    const rows = await this.prisma.contentPlanItem.findMany({ where: { clientOrgId, day: { gte: day(from), lte: day(to, -1) } }, orderBy: [{ day: 'asc' }, { createdAt: 'asc' }] });
    return sortPlanTypes(rows.map(toItem)).sort((a, b) => a.day.localeCompare(b.day));
  }

  /** The common calendar: a month of planned content of every client this person may see. */
  async board(me: Me, month = istToday().slice(0, 7)): Promise<ContentPlanBoard> {
    if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('Pick a month');
    const clients = new Map((await this.prisma.clientOrg.findMany({ where: await this.calendar.clientWhere(me), select: { id: true, name: true } })).map((c) => [c.id, c]));
    const rows = clients.size
      ? await this.prisma.contentPlanItem.findMany({
          where: { orgId: me.orgId, clientOrgId: { in: [...clients.keys()] }, day: { gte: dbDay(`${month}-01`), lt: dbDay(`${nextMonth(month)}-01`) } },
          orderBy: { createdAt: 'asc' },
        })
      : [];
    const items = sortPlanTypes(rows.map((r) => ({ ...toItem(r), client: clients.get(r.clientOrgId)! }))).sort((a, b) => a.day.localeCompare(b.day) || a.client.name.localeCompare(b.client.name));
    return { month, items, canManage: this.calendar.canSchedule(me), emptyReason: clients.size ? null : await this.whyEmpty(me) };
  }

  async clients(me: Me): Promise<ContentCalendarClients> {
    const clients = await this.prisma.clientOrg.findMany({ where: await this.calendar.clientWhere(me), select: { id: true, name: true, industry: true }, orderBy: { name: 'asc' } });
    const today = istToday();
    const month = today.slice(0, 7);
    const ids = clients.map((c) => c.id);
    const start = new Date(`${month}-01T00:00:00+05:30`);
    const end = new Date(`${nextMonth(month)}-01T00:00:00+05:30`);
    const now = new Date();
    const [plans, posts] = ids.length
      ? await Promise.all([
          this.prisma.contentPlanItem.findMany({ where: { clientOrgId: { in: ids }, day: { gte: dbDay(`${month}-01`), lt: dbDay(`${nextMonth(month)}-01`) } }, select: { clientOrgId: true, day: true, postedAt: true } }),
          this.prisma.deliverable.findMany({
            where: {
              orgId: me.orgId,
              cycle: { engagement: { AND: [await visibleEngagementWhere(this.prisma, me), { clientOrgId: { in: ids } }] } },
              OR: [
                { scheduledAt: { gte: start, lt: end } },
                { scheduledAt: null, publishedAt: { gte: start, lt: end } },
                { status: 'scheduled', scheduledAt: { lte: now } },
                // The same rule as "Ready to schedule" on the calendar.
                { status: 'approved', scheduledAt: null, approvedVersionId: { not: null }, type: { in: [...DELIVER_SOCIAL_TYPES] }, OR: [{ dueAt: null }, { dueAt: { gte: new Date(now.getTime() - 60 * 86_400_000) } }] },
              ],
            },
            select: { status: true, scheduledAt: true, publishedAt: true, cycle: { select: { engagement: { select: { clientOrgId: true } } } } },
          }),
        ])
      : [[], []];
    const rows = new Map(clients.map((c) => [c.id, { ...c, planned: 0, missed: 0, scheduled: 0, published: 0, ready: 0, due: 0 }]));
    for (const p of plans) {
      const r = rows.get(p.clientOrgId)!;
      if (p.postedAt) r.published++;
      else {
        r.planned++;
        if (isoDay(p.day) < today) r.missed++;
      }
    }
    for (const d of posts) {
      const r = rows.get(d.cycle.engagement.clientOrgId)!;
      const at = d.scheduledAt ?? d.publishedAt;
      const thisMonth = !!at && at >= start && at < end;
      if (d.status === 'published' && thisMonth) r.published++;
      else if (d.status === 'scheduled') {
        if (thisMonth) r.scheduled++;
        if (d.scheduledAt! <= now) r.due++;
      } else if (d.status === 'approved' && !d.scheduledAt) r.ready++;
    }
    return { month, clients: [...rows.values()], canManage: this.calendar.canSchedule(me), emptyReason: clients.length ? null : await this.whyEmpty(me) };
  }

  private async whyEmpty(me: Me) {
    if (me.roles.some((r) => ['founder', 'admin', 'am_lead'].includes(r))) return 'There are no clients yet.';
    if (me.roles.includes('department_head')) return 'No client has work in your department yet.';
    if (me.roles.includes('account_manager')) return 'You are not the Client Manager of any client yet.';
    const self = await this.prisma.user.findUniqueOrThrow({ where: { id: me.id }, select: { teamId: true } });
    return self.teamId
      ? "Your team's Client Managers have no clients yet. Ask your Branch Manager to check the client's Client Manager."
      : "You are not in a team yet, so no clients show here. Ask HR or your Branch Manager to put you in the same team as the client's Client Manager.";
  }

  private async manage(me: Me, clientId: string) {
    if (!this.calendar.canSchedule(me)) throw new ForbiddenException('Only client managers, strategists, department heads and leadership manage the content calendar');
    return this.calendar.clientFor(me, clientId);
  }

  private async own(me: Me, id: string) {
    const row = await this.prisma.contentPlanItem.findFirst({ where: { id, orgId: me.orgId } });
    if (!row) throw new NotFoundException('This content is no longer on the calendar');
    await this.manage(me, row.clientOrgId);
    return row;
  }

  async add(me: Me, clientId: string, input: ContentPlanAdd, ip?: string): Promise<ContentPlanItem[]> {
    const c = await this.manage(me, clientId);
    const rows = await this.prisma.$transaction([...new Set(input.types)].map((type) => this.prisma.contentPlanItem.create({ data: { ...fieldsOf(input), type, orgId: me.orgId, clientOrgId: c.id, createdById: me.id } })));
    await this.audit.log(me, 'content_plan.added', 'ClientOrg', c.id, undefined, { day: input.day, types: input.types, title: input.title ?? null }, ip);
    return rows.map(toItem);
  }

  async update(me: Me, id: string, input: ContentPlanInput, ip?: string): Promise<ContentPlanItem> {
    const before = await this.own(me, id);
    const row = await this.prisma.contentPlanItem.update({ where: { id }, data: { ...fieldsOf(input), type: input.type, ...(before.originalDay && isoDay(before.originalDay) === input.day ? { originalDay: null } : {}), ...(isoDay(before.day) === input.day ? {} : { missedNotifiedAt: null }) } });
    await this.audit.log(me, 'content_plan.changed', 'ClientOrg', before.clientOrgId, toItem(before), toItem(row), ip);
    return toItem(row);
  }

  async setPosted(me: Me, id: string, posted: boolean, ip?: string): Promise<ContentPlanItem> {
    const before = await this.own(me, id);
    if (!!before.postedAt === posted) return toItem(before);
    const row = await this.prisma.contentPlanItem.update({ where: { id }, data: posted ? { postedAt: new Date(), postedById: me.id } : { postedAt: null, postedById: null } });
    await this.audit.log(me, posted ? 'content_plan.posted' : 'content_plan.not_posted', 'ClientOrg', before.clientOrgId, toItem(before), toItem(row), ip);
    return toItem(row);
  }

  /** Moves it to a later day, remembering the day it was first planned for. */
  async postpone(me: Me, id: string, day: string, ip?: string): Promise<ContentPlanItem> {
    const before = await this.own(me, id);
    if (before.postedAt) throw new BadRequestException('This is already marked posted. Undo that first to postpone it.');
    if (day <= isoDay(before.day)) throw new BadRequestException('Pick a date after the one it is planned for');
    const row = await this.prisma.contentPlanItem.update({ where: { id }, data: { day: dbDay(day), originalDay: before.originalDay ?? before.day, missedNotifiedAt: null } });
    await this.audit.log(me, 'content_plan.postponed', 'ClientOrg', before.clientOrgId, toItem(before), toItem(row), ip);
    return toItem(row);
  }

  /**
   * Content whose day passed without "Posted": each person who can manage the calendar gets one notification for the
   * clients they see, once per item (again only if it gets a new day and that passes too). What was added today for a
   * past day waits for the next morning, so filling in an old month does not set it off at once.
   */
  async notifyMissed(now = new Date(), orgId?: string) {
    const ist = new Date(now.getTime() + IST);
    if (ist.getUTCHours() < ALERT_HOUR) return { items: 0, people: 0 };
    const today = dbDay(isoDay(ist));
    const missed = await this.prisma.contentPlanItem.updateManyAndReturn({
      where: {
        ...(orgId ? { orgId } : {}),
        postedAt: null,
        missedNotifiedAt: null,
        day: { gte: new Date(today.getTime() - ALERT_DAYS * DAY), lt: today },
        createdAt: { lt: new Date(today.getTime() - IST) },
      },
      data: { missedNotifiedAt: now },
    });
    let people = 0;
    for (const org of new Set(missed.map((i) => i.orgId))) {
      const items = missed.filter((i) => i.orgId === org);
      const users = await this.prisma.user.findMany({
        where: { orgId: org, type: 'staff', status: 'active', deletedAt: null, leftAt: null, roles: { some: { role: { baseRole: { in: SCHEDULERS } } } } },
        select: { id: true, roles: { select: { role: { select: { baseRole: true } } } } },
      });
      for (const u of users) {
        // One person's problem must not stop the others from being told.
        try {
          const where = await this.calendar.clientWhere({ id: u.id, orgId: org, type: 'staff', roles: u.roles.map((r) => r.role.baseRole) });
          const clients = await this.prisma.clientOrg.findMany({ where: { AND: [where, { id: { in: [...new Set(items.map((i) => i.clientOrgId))] } }] }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
          if (!clients.length) continue;
          await this.notifications.notify(org, [u.id], this.missedNotice(clients, items));
          people++;
        } catch (e) {
          this.log.error(`Could not tell ${u.id} about content not posted: ${(e as Error).message}`);
        }
      }
    }
    return { items: missed.length, people };
  }

  private missedNotice(clients: { id: string; name: string }[], all: { clientOrgId: string; day: Date; type: string }[]) {
    const items = all.filter((i) => clients.some((c) => c.id === i.clientOrgId)).sort((a, b) => a.day.getTime() - b.day.getTime());
    const lines = clients.map((c) => {
      const own = items.filter((i) => i.clientOrgId === c.id);
      const days = [...new Set(own.map((i) => isoDay(i.day)))];
      const types = (d: string) => [...new Set(sortPlanTypes(own.filter((i) => isoDay(i.day) === d).map((i) => ({ type: i.type as ContentPlanType }))).map((i) => contentPlanTypeLabels[i.type]))].join(' + ');
      return `${c.name}: ${days.map((d) => `${types(d)} (${shortDay(dbDay(d))})`).join(', ')}`;
    });
    const month = isoDay(items.at(-1)!.day).slice(0, 7);
    return {
      kind: 'content_missed',
      title: `Not marked posted: ${items.length} planned ${items.length === 1 ? 'item' : 'items'}${clients.length === 1 ? ` for ${clients[0].name}` : ` for ${clients.length} clients`}`,
      body: `${lines.slice(0, 5).join('. ')}${lines.length > 5 ? `. And ${lines.length - 5} more clients` : ''}. Mark it Posted, or postpone it.`,
      link: `/team/content-calendar?view=common&status=missed&month=${month}`,
    };
  }

  async remove(me: Me, id: string, ip?: string): Promise<{ ok: true }> {
    const before = await this.own(me, id);
    await this.prisma.contentPlanItem.deleteMany({ where: { id, orgId: me.orgId } });
    await this.audit.log(me, 'content_plan.removed', 'ClientOrg', before.clientOrgId, toItem(before), undefined, ip);
    return { ok: true };
  }

  /**
   * Adds an imported sheet. What is already planned is skipped, or cleared first for the same months with `replace`
   * (what was marked posted stays). Postponed content counts as there on its old day too, so the same Excel does not
   * bring it back.
   */
  async import(me: Me, clientId: string, input: { items: ContentPlanInput[]; replace: boolean }, ip?: string): Promise<ContentPlanImportResult> {
    const c = await this.manage(me, clientId);
    const months = [...new Set(input.items.map((i) => i.day.slice(0, 7)))].sort();
    const ranges = months.map((m) => ({ gte: dbDay(`${m}-01`), lt: dbDay(`${nextMonth(m)}-01`) }));
    const own = { orgId: me.orgId, clientOrgId: c.id };
    const result = await this.prisma.$transaction(async (tx) => {
      // Two imports for one client at the same moment wait for each other, so neither doubles the plan.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`content-plan:${c.id}`}))`;
      const removed = input.replace ? (await tx.contentPlanItem.deleteMany({ where: { ...own, postedAt: null, OR: ranges.map((day) => ({ day })) } })).count : 0;
      // Each existing plan answers for one line of the sheet: on its own day, or else on the day it was postponed from.
      const have = (await tx.contentPlanItem.findMany({ where: { ...own, OR: ranges.flatMap((day) => [{ day }, { originalDay: day }]) } })).map(toItem);
      const take = (rows: ContentPlanInput[], dayOf: (r: ContentPlanItem) => string | null) => {
        const left = new Map<string, ContentPlanItem[]>();
        for (const r of have) {
          const day = dayOf(r);
          if (day) left.set(keyOf({ ...r, day }), [...(left.get(keyOf({ ...r, day })) ?? []), r]);
        }
        return rows.filter((i) => {
          const hit = left.get(keyOf(i))?.pop();
          if (hit) have.splice(have.indexOf(hit), 1);
          return !hit;
        });
      };
      const fresh = take(take(input.items, (r) => r.day), (r) => r.postponedFrom);
      await tx.contentPlanItem.createMany({ data: fresh.map((i) => ({ ...fieldsOf(i), type: i.type, orgId: me.orgId, clientOrgId: c.id, imported: true, createdById: me.id })) });
      return { added: fresh.length, skipped: input.items.length - fresh.length, removed };
    });
    await this.audit.log(me, 'content_plan.imported', 'ClientOrg', c.id, undefined, { months, ...result }, ip);
    return result;
  }
}
