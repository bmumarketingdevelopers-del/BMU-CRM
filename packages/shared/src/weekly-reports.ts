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

/** One of the person's tasks, as it counts for a week. */
export type WeekTask = { title: string; status: string; completedAt: Date | null; createdAt: Date; startedAt: Date | null; deadline: Date | null; archivedAt: Date | null };

/**
 * A week's draft: the titles of the person's own tasks (added by them or assigned to them), plus anything they wrote in
 * their end-of-day reports that isn't one of those tasks. The task's own status wins over what a daily report said.
 * `from` and `to` are the week's first moment and the first moment after it.
 */
export function draftWeek(tasks: WeekTask[], daily: ReportLists[], from: Date, to: Date): ReportLists {
  const out: ReportLists = { completed: [], pending: [], blocked: [], waiting: [] };
  const known: string[] = [];
  for (const t of tasks) {
    if (t.createdAt >= to) continue;
    if (t.status === "cancelled") {
      known.push(t.title);
      continue;
    }
    const done = t.status === "done";
    if (done && (!t.completedAt || t.completedAt < from)) continue;
    let box: keyof ReportLists;
    if (done && t.completedAt! < to) box = "completed";
    else if (t.archivedAt) continue;
    else if (t.status === "blocked") box = "blocked";
    else if (t.status === "waiting" || t.status === "in_qc") box = "waiting";
    else {
      // To do or in progress (or finished only after this week). Work planned for a later week isn't pending yet.
      const thisWeek = t.createdAt >= from || !t.deadline || t.deadline < to || (!!t.startedAt && t.startedAt < to);
      if (!thisWeek) continue;
      box = "pending";
    }
    out[box].push(t.title);
    known.push(t.title);
  }
  const titles = known.map(keyOf);
  // Daily reports write a blocked task as "Title (reason)".
  const extra = (list: string[]) => list.filter((i) => !titles.some((t) => keyOf(i) === t || keyOf(i).startsWith(`${t} (`)));
  const said = joinReports(daily);
  const box = (k: keyof ReportLists) => unique([...out[k], ...extra(said[k])]);
  return { completed: box("completed"), pending: box("pending"), blocked: box("blocked"), waiting: box("waiting") };
}

/** Proof of work: how many files, and how many links, one report can have. */
export const REPORT_PROOF_MAX = 20;
export const REPORT_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const REPORT_FILE_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", pdf: "application/pdf", zip: "application/zip" };
export const reportFileType = (name: string): string | undefined => {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  return Object.hasOwn(REPORT_FILE_TYPES, ext) ? REPORT_FILE_TYPES[ext] : undefined;
};
/** Why a file can't be added, or null when it can. */
export const reportFileProblem = (name: string, size: number): string | null =>
  !reportFileType(name) ? "Only PNG, JPG, PDF or ZIP files" : size > REPORT_FILE_MAX_BYTES ? "Larger than 10 MB. Share it as a link instead" : null;
export const isWebLink = (url: string) => url.length <= 2000 && /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url);

export type ReportFile = { id: string; name: string; url: string; mimeType: string | null; sizeBytes: number | null };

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
    /** Proof of work: ids from the upload endpoint, and links. */
    fileIds: z.array(z.string().min(1)).max(REPORT_PROOF_MAX, `Up to ${REPORT_PROOF_MAX} files`).default([]),
    links: z.array(z.string().trim().refine(isWebLink, "Paste the full link (starting with https://)")).max(REPORT_PROOF_MAX, `Up to ${REPORT_PROOF_MAX} links`).default([]),
  })
  .refine((v) => v.note || v.completed.length || v.pending.length || v.blocked.length || v.waiting.length || v.fileIds.length || v.links.length, "Write something in the report first");
export type WeeklyReportInput = z.input<typeof weeklyReportSchema>;

export type WeeklyReport = ReportLists & { note: string; files: ReportFile[]; links: string[]; submittedAt: string; updatedAt: string };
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
  /** From the week's tasks and end-of-day reports (see draftWeek). */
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
