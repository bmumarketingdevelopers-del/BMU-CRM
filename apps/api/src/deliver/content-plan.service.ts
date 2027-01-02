// v88: the content calendar per client. The team plans each day by hand or imports the client's Excel calendar.
// A plan is not a post: real posts stay deliverables, with their own approval, schedule and live link.
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DELIVER_SOCIAL_TYPES, sortPlanTypes, type ContentCalendarClients, type ContentPlanAdd, type ContentPlanImportResult, type ContentPlanInput, type ContentPlanItem, type ContentPlanType, type DeliverChannel, type Me } from '@bmu/shared';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { visibleEngagementWhere } from '../engagements/engagement-access.js';
import { DeliverCalendarService } from './deliver-calendar.service.js';

const IST = 330 * 60_000;
const dbDay = (day: string) => new Date(`${day}T00:00:00Z`);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const nextMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
};
/** What makes two plans the same when an Excel is imported again. */
const keyOf = (i: { day: string; type: string; title?: string | null }) => `${i.day}|${i.type}|${(i.title ?? '').trim().toLowerCase()}`;

type Row = { id: string; day: Date; type: string; title: string | null; channel: string | null; caption: string | null; imported: boolean };
const toItem = (r: Row): ContentPlanItem => ({ id: r.id, day: isoDay(r.day), type: r.type as ContentPlanType, title: r.title, channel: r.channel as DeliverChannel | null, caption: r.caption, imported: r.imported });
const fieldsOf = (i: { day: string; title?: string | null; channel?: string | null; caption?: string | null }) => ({ day: dbDay(i.day), title: i.title || null, channel: i.channel ?? null, caption: i.caption || null });

@Injectable()
export class ContentPlanService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly calendar: DeliverCalendarService,
  ) {}

  /** The plan between two moments (IST days). The caller has checked the client. */
  async list(clientOrgId: string, from: string, to: string): Promise<ContentPlanItem[]> {
    const day = (iso: string, by = 0) => dbDay(isoDay(new Date(new Date(iso).getTime() + IST + by)));
    const rows = await this.prisma.contentPlanItem.findMany({ where: { clientOrgId, day: { gte: day(from), lte: day(to, -1) } }, orderBy: [{ day: 'asc' }, { createdAt: 'asc' }] });
    return sortPlanTypes(rows.map(toItem)).sort((a, b) => a.day.localeCompare(b.day));
  }

  async clients(me: Me): Promise<ContentCalendarClients> {
    const clients = await this.prisma.clientOrg.findMany({ where: await this.calendar.clientWhere(me), select: { id: true, name: true, industry: true }, orderBy: { name: 'asc' } });
    const month = isoDay(new Date(Date.now() + IST)).slice(0, 7);
    const ids = clients.map((c) => c.id);
    const start = new Date(`${month}-01T00:00:00+05:30`);
    const end = new Date(`${nextMonth(month)}-01T00:00:00+05:30`);
    const now = new Date();
    const [plans, posts] = ids.length
      ? await Promise.all([
          this.prisma.contentPlanItem.groupBy({ by: ['clientOrgId'], where: { clientOrgId: { in: ids }, day: { gte: dbDay(`${month}-01`), lt: dbDay(`${nextMonth(month)}-01`) } }, _count: true }),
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
    const rows = new Map(clients.map((c) => [c.id, { ...c, planned: 0, scheduled: 0, published: 0, ready: 0, due: 0 }]));
    for (const p of plans) rows.get(p.clientOrgId)!.planned = p._count;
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
    const row = await this.prisma.contentPlanItem.update({ where: { id }, data: { ...fieldsOf(input), type: input.type } });
    await this.audit.log(me, 'content_plan.changed', 'ClientOrg', before.clientOrgId, toItem(before), toItem(row), ip);
    return toItem(row);
  }

  async remove(me: Me, id: string, ip?: string): Promise<{ ok: true }> {
    const before = await this.own(me, id);
    await this.prisma.contentPlanItem.deleteMany({ where: { id, orgId: me.orgId } });
    await this.audit.log(me, 'content_plan.removed', 'ClientOrg', before.clientOrgId, toItem(before), undefined, ip);
    return { ok: true };
  }

  /** Adds an imported sheet. What is already planned is skipped, or cleared first for the same months with `replace`. */
  async import(me: Me, clientId: string, input: { items: ContentPlanInput[]; replace: boolean }, ip?: string): Promise<ContentPlanImportResult> {
    const c = await this.manage(me, clientId);
    const months = [...new Set(input.items.map((i) => i.day.slice(0, 7)))].sort();
    const where = { orgId: me.orgId, clientOrgId: c.id, OR: months.map((m) => ({ day: { gte: dbDay(`${m}-01`), lt: dbDay(`${nextMonth(m)}-01`) } })) };
    const result = await this.prisma.$transaction(async (tx) => {
      // Two imports for one client at the same moment wait for each other, so neither doubles the plan.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`content-plan:${c.id}`}))`;
      const removed = input.replace ? (await tx.contentPlanItem.deleteMany({ where })).count : 0;
      const have = new Map<string, number>();
      if (!input.replace) for (const r of await tx.contentPlanItem.findMany({ where })) have.set(keyOf(toItem(r)), (have.get(keyOf(toItem(r))) ?? 0) + 1);
      const fresh = input.items.filter((i) => {
        const left = have.get(keyOf(i)) ?? 0;
        if (left) have.set(keyOf(i), left - 1);
        return !left;
      });
      await tx.contentPlanItem.createMany({ data: fresh.map((i) => ({ ...fieldsOf(i), type: i.type, orgId: me.orgId, clientOrgId: c.id, imported: true, createdById: me.id })) });
      return { added: fresh.length, skipped: input.items.length - fresh.length, removed };
    });
    await this.audit.log(me, 'content_plan.imported', 'ClientOrg', c.id, undefined, { months, ...result }, ip);
    return result;
  }
}
