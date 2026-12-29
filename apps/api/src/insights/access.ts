import { ForbiddenException } from '@nestjs/common';
import type { Me } from '@bmu/shared';

/** Roles that read the Command Centre dashboards (same readers as organisation settings). */
const COMMAND_ROLES = ['founder', 'admin', 'department_head', 'finance', 'am_lead'];
const FINANCE_WRITERS = ['founder', 'admin', 'finance'];

const scope = (me: Me, cap: 'invoices_payments' | 'revenue_margins') => me.permissions[cap]?.scope ?? 'none';
const isStaff = (me: Me) => me.type === 'staff';

export const canReadCommand = (me: Me) => isStaff(me) && me.roles.some((r) => COMMAND_ROLES.includes(r));
/** Money dashboards: revenue_margins or invoices_payments (Founder, Branch Manager, Finance). */
export const canSeeMoney = (me: Me) => isStaff(me) && (scope(me, 'revenue_margins') !== 'none' || scope(me, 'invoices_payments') !== 'none');
export const canReadFinance = (me: Me) => isStaff(me) && scope(me, 'invoices_payments') !== 'none';
export const canWriteFinance = (me: Me) => canReadFinance(me) && me.roles.some((r) => FINANCE_WRITERS.includes(r));
/** Everyone except a department head sees every department. */
export const seesAllDepartments = (me: Me) => me.roles.some((r) => ['founder', 'admin', 'finance', 'am_lead'].includes(r));
/** A Department Head without an all-departments role: the Weekly Review shows their department, without leads. */
export const isDepartmentView = (me: Me) => me.roles.includes('department_head') && !seesAllDepartments(me);

export function assertCommand(me: Me) {
  if (!canReadCommand(me)) throw new ForbiddenException('Command Centre only');
}
/** v53: the Quality page (QC pass rates) is also open to HR, read-only. */
export function assertQuality(me: Me) {
  if (!canReadCommand(me) && !(isStaff(me) && me.roles.includes('hr_ops'))) throw new ForbiddenException('Quality is for leadership, Department Heads, Finance and HR');
}
export function assertMoney(me: Me) {
  if (!canSeeMoney(me)) throw new ForbiddenException('Revenue and collections are for Founder, Branch Manager and Finance');
}
export function assertFinanceRead(me: Me) {
  if (!canReadFinance(me)) throw new ForbiddenException('Finance is for Founder, Branch Manager and Finance');
}
/**
 * Clients timeline: who sees a client's payments and unpaid due dates, and records or corrects them there: the
 * finance desk, plus HR and Client Managers (every client).
 */
const TIMELINE_ROLES = ['hr_ops', 'account_manager', 'am_lead'];
export const canTimelineMoney = (me: Me) => canReadFinance(me) || (isStaff(me) && me.roles.some((r) => TIMELINE_ROLES.includes(r)));
export const canTimelineEdit = (me: Me) => canWriteFinance(me) || (isStaff(me) && me.roles.some((r) => TIMELINE_ROLES.includes(r)));
export function assertTimelineMoney(me: Me) {
  if (!canTimelineMoney(me)) throw new ForbiddenException('Client payments are for Founder, Branch Manager, Finance, HR and Client Managers');
}
export function assertTimelineEdit(me: Me) {
  if (!canTimelineEdit(me)) throw new ForbiddenException('Only Founder, Branch Manager, Finance, HR and Client Managers can change client payments');
}
export function assertFinanceWrite(me: Me) {
  if (!canWriteFinance(me)) throw new ForbiddenException('Only Founder, Branch Manager and Finance can change invoices and payouts');
}
