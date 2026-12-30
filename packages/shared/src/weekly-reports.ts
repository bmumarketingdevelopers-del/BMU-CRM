// v86 Weekly reports: each person's week, drafted from their end-of-day reports, and the monthly report made by joining
// the weekly ones. A week runs Monday to Sunday (due on Saturday) and counts in the month that has most of
// its days.
import { z } from "zod";

const DAY = 86_400_000;
const at = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const plus = (ymd: string, n: number) => new Date(at(ymd).getTime() + n * DAY).toISOString().slice(0, 10);

/** A real calendar date written YYYY-MM-DD. */
export const isYmd = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(at(v).getTime()) && at(v).toISOString().slice(0, 10) === v;
/** A real month written YYYY-MM. */
export const isYm = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** The Monday of the week a date is in. */
export const weekStartOf = (ymd: string) => plus(ymd, -((at(ymd).getUTCDay() + 6) % 7));
export const shiftWeek = (weekStart: string, n: number) => plus(weekStart, n * 7);
/** Saturday: the day the weekly report is due. */
export const weekDueDay = (weekStart: string) => plus(weekStart, 5);
export const weekEndOf = (weekStart: string) => plus(weekStart, 6);
/** The month (YYYY-MM) a week's report counts in: the one with most of its days (its Thursday), so a week is in one month only. */
export const weekReportMonth = (weekStart: string) => plus(weekStart, 3).slice(0, 7);
export const shiftMonth = (ym: string, n: number) => {
  const d = at(`${ym}-01`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)).toISOString().slice(0, 7);
};
/** The Mondays of the weeks that make up a month's report, oldest first. */
export function monthReportWeeks(ym: string): string[] {
  const out: string[] = [];
  let w = weekStartOf(`${ym}-01`);
  if (weekReportMonth(w) !== ym) w = shiftWeek(w, 1);
  for (; weekReportMonth(w) === ym; w = shiftWeek(w, 1)) out.push(w);
  return out;
}

export type ReportLists = { completed: string[]; pending: string[]; blocked: string[]; waiting: string[] };

const keyOf = (s: string) => s.trim().toLowerCase();
const unique = (items: string[]) => {
  const seen = new Set<string>();
  return items.filter((i) => !!i.trim() && !seen.has(keyOf(i)) && !!seen.add(keyOf(i)));
};

/**
 * Joins reports (oldest first) into one: everything completed, once each; and what is still open, taken from the latest
 * report only, so something that was pending on Monday and finished on Wednesday isn't listed as pending.
 */
export function joinReports(reports: ReportLists[]): ReportLists {
  const completed = unique(reports.flatMap((r) => r.completed));
  const done = new Set(completed.map(keyOf));
  const last = reports.at(-1);
  const open = (items: string[] = []) => unique(items).filter((i) => !done.has(keyOf(i)));
  return { completed, pending: open(last?.pending), blocked: open(last?.blocked), waiting: open(last?.waiting) };
}

const items = z.array(z.string().trim().min(1)).default([]);
export const weeklyReportSchema = z
  .object({
    /** Any date in the week; the server uses that week's Monday. */
    week: z.string().refine(isYmd, "Pick a week"),
    completed: items,
    pending: items,
    blocked: items,
    waiting: items,
    note: z.string().trim().max(4000, "Keep the note under 4,000 characters").default(""),
  })
  .refine((v) => v.note || v.completed.length || v.pending.length || v.blocked.length || v.waiting.length, "Write something in the report first");
export type WeeklyReportInput = z.input<typeof weeklyReportSchema>;

export type WeeklyReport = ReportLists & { note: string; submittedAt: string; updatedAt: string };
export type MyWeekView = {
  weekStart: string;
  weekEnd: string;
  dueDay: string;
  /** The Monday of the current week. */
  thisWeek: string;
  /** Founders report to no one, so they file none. */
  exempt: boolean;
  /** This week and last week can be sent or updated. */
  editable: boolean;
  /** Whether this person can read anyone else's reports. */
  seesTeam: boolean;
  report: WeeklyReport | null;
  /** Joined from the week's end-of-day reports. */
  draft: ReportLists;
  dailyFiled: number;
  /** Working days so far (not today, holidays or leave) with no end-of-day report: the draft has gaps for these. */
  missingDays: string[];
};
export type ReportPerson = { id: string; name: string; role: string; department: string | null };
export type TeamWeekView = { weekStart: string; weekEnd: string; dueDay: string; thisWeek: string; people: (ReportPerson & { report: WeeklyReport | null })[] };
export type MonthReportPerson = ReportPerson & {
  isMe: boolean;
  /** Weeks up to now, oldest first; report null = none sent. */
  weeks: { weekStart: string; weekEnd: string; report: WeeklyReport | null }[];
  /** All the month's weekly reports joined. */
  total: ReportLists;
};
export type MonthReportView = { month: string; thisMonth: string; people: MonthReportPerson[] };
