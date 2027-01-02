// Content calendar per client: what is planned for each day, typed in by the team or imported from the Excel
// "social calendar" (a month grid with "Reel + Story" under each date) or from a plain list (Date, Type, Title…).
import { z } from "zod";
import { DELIVER_CHANNELS, DELIVER_SOCIAL_TYPES, type DeliverChannel } from "./deliver-flows.js";
import type { SheetCell, SheetGrid } from "./xlsx-read.js";

export const CONTENT_PLAN_TYPES = [...DELIVER_SOCIAL_TYPES, "other"] as const;
export type ContentPlanType = (typeof CONTENT_PLAN_TYPES)[number];
export const contentPlanTypeLabels: Record<ContentPlanType, string> = { post: "Post", carousel: "Carousel", story: "Story", reel: "Reel", video: "Video", ad: "Ad", other: "Other" };
/** The order types are written in a day: "Post + Reel + Story". */
const ORDER: ContentPlanType[] = ["post", "carousel", "reel", "video", "story", "ad", "other"];
export const sortPlanTypes = <T extends { type: ContentPlanType }>(items: T[]) => [...items].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));

const day = z
  .string()
  .regex(/^20\d\d-\d\d-\d\d$/, "Pick a date")
  .refine((d) => new Date(`${d}T00:00:00Z`).toString() !== "Invalid Date" && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d, "That date does not exist");
const fields = {
  day,
  title: z.string().trim().max(200).nullable().optional(),
  channel: z.enum(DELIVER_CHANNELS).nullable().optional(),
  caption: z.string().trim().max(2200).nullable().optional(),
};
export const contentPlanAddSchema = z.object({ ...fields, types: z.array(z.enum(CONTENT_PLAN_TYPES)).min(1, "Pick what goes out").max(CONTENT_PLAN_TYPES.length) });
export type ContentPlanAdd = z.infer<typeof contentPlanAddSchema>;
export const contentPlanItemSchema = z.object({ ...fields, type: z.enum(CONTENT_PLAN_TYPES) });
export type ContentPlanInput = z.infer<typeof contentPlanItemSchema>;
export const contentPlanImportSchema = z.object({
  items: z.array(contentPlanItemSchema).min(1, "Nothing to import").max(500, "Import at most 500 items at a time"),
  /** Remove what is already planned in the same month(s) first. Real posts are never touched. */
  replace: z.boolean().default(false),
});
export type ContentPlanImport = z.input<typeof contentPlanImportSchema>;

export type ContentPlanItem = { id: string; day: string; type: ContentPlanType; title: string | null; channel: DeliverChannel | null; caption: string | null; imported: boolean; /** When the team marked it posted. */ postedAt: string | null; /** The day it was first planned for, when it was postponed. */ postponedFrom: string | null };
export type ContentPlanImportResult = { added: number; skipped: number; removed: number };

export const contentPlanPostedSchema = z.object({ posted: z.boolean() });
export const contentPlanPostponeSchema = z.object({ day });

export type ContentPlanState = "planned" | "postponed" | "missed" | "posted";
export const contentPlanStateLabels: Record<ContentPlanState, string> = { planned: "Planned", postponed: "Postponed", missed: "Not posted", posted: "Posted" };
/** Where one planned item stands on `today`: its day has passed without "Posted" → not posted. */
export const contentPlanState = (i: Pick<ContentPlanItem, "day" | "postedAt" | "postponedFrom">, today: string): ContentPlanState => (i.postedAt ? "posted" : i.day < today ? "missed" : i.postponedFrom ? "postponed" : "planned");

/** The common calendar: one month of planned content of every client the person may see. */
export type ContentPlanBoardItem = ContentPlanItem & { client: { id: string; name: string } };
export type ContentPlanBoard = { month: string; items: ContentPlanBoardItem[]; canManage: boolean; emptyReason: string | null };

/**
 * One card on the Content calendar page. The counts are for the current month, except `ready` and `due`.
 * `planned` is still to post, `missed` is the part of it whose day has passed, `published` includes plans marked posted.
 */
export type ContentCalendarClient = { id: string; name: string; industry: string | null; planned: number; missed: number; scheduled: number; published: number; ready: number; due: number };
export type ContentCalendarClients = { month: string; clients: ContentCalendarClient[]; canManage: boolean; /** Why there are no clients, in plain words. */ emptyReason: string | null };

// ------------------------------------------------------------------------------------------------ reading a sheet

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
export const weekdayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const monthNo = (word: string) => MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1;
const MONTH_WORD = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i;
const pad = (n: number) => String(n).padStart(2, "0");
const str = (c: SheetCell | undefined) => (c === null || c === undefined ? "" : String(c).trim());

/** "post+Reel + Story" → post, reel, story. Words we don't know are kept as "other" with their text as the title. */
export function parsePlanCell(text: string): { type: ContentPlanType; title: string | null }[] {
  const known = (w: string): ContentPlanType | null =>
    /^(static|image|graphic|creative)?\s*(post|posts|poste|poster|posters|static|creative|creatives)$/i.test(w)
      ? "post"
      : /^(carousel|carousal|carousels|carousel post)$/i.test(w)
        ? "carousel"
        : /^reels?$/i.test(w)
          ? "reel"
          : /^(story|stories|storys)$/i.test(w)
            ? "story"
            : /^videos?$/i.test(w)
              ? "video"
              : /^(ads?|advert|advertisement)$/i.test(w)
                ? "ad"
                : null;
  const out: { type: ContentPlanType; title: string | null }[] = [];
  for (const part of text.split(/[+&,;/\n\r|]+|\s+and\s+/i).map((s) => s.trim()).filter(Boolean)) {
    const type = known(part);
    if (type) {
      out.push({ type, title: null });
      continue;
    }
    // "Reel: behind the scenes" or "Reel - Diwali offer"
    const named = /^([a-z ]+?)\s*[:\-–]\s*(.+)$/i.exec(part);
    const namedType = named && known(named[1].trim());
    if (named && namedType) out.push({ type: namedType, title: named[2].trim().slice(0, 200) });
    else out.push({ type: "other", title: part.slice(0, 200) });
  }
  return out;
}

function serialDate(n: number, date1904?: boolean) {
  return new Date(Date.UTC(1899, 11, 30) + (Math.floor(n) + (date1904 ? 1462 : 0)) * 86_400_000).toISOString().slice(0, 10);
}
const isSerial = (c: SheetCell | undefined): c is number => typeof c === "number" && c > 20_000 && c < 80_000;
const isDayNumber = (c: SheetCell | undefined) => /^(0?[1-9]|[12]\d|3[01])$/.test(str(c));
const weekdayOf = (c: SheetCell | undefined) => {
  const m = /^(sun|mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|satur)(day)?$/i.exec(str(c));
  return m ? WEEKDAYS.indexOf(m[1].slice(0, 3).toLowerCase()) : -1;
};

export type ParsedPlan = { items: ContentPlanInput[]; /** Things to check before importing. */ warnings: string[]; /** The month the sheet names, 1-12, and its year when written. */ sheetMonth: number | null; sheetYear: number | null; layout: "month" | "list" };

function namedMonth(sheet: SheetGrid, rowsToLook: number) {
  const texts = [...sheet.rows.slice(0, rowsToLook).flatMap((r) => r.filter((c): c is string => typeof c === "string")), sheet.name];
  for (const t of texts) {
    const m = MONTH_WORD.exec(t);
    if (m) return { month: monthNo(m[1]), year: Number(/\b(20\d\d)\b/.exec(t)?.[1] ?? 0) || null };
  }
  return { month: null, year: null };
}

/** The month a sheet is for, when it says so. */
export function sheetMonthOf(sheet: SheetGrid): { month: number | null; year: number | null } {
  const header = sheet.rows.findIndex((r) => r.filter((c) => weekdayOf(c) >= 0).length >= 5);
  return namedMonth(sheet, header >= 0 ? header : 3);
}

/**
 * Reads a sheet into planned content for `month` ("2027-01"). A month grid puts each date's content on that date
 * number in the chosen month; a list uses its own dates (the chosen month's year when a date has none).
 */
export function parsePlanSheet(sheet: SheetGrid, month: string): ParsedPlan {
  const headers = sheet.rows.flatMap((r, i) => (r.filter((c) => weekdayOf(c) >= 0).length >= 5 ? [i] : []));
  return headers.length ? parseGrid(sheet, month, headers) : parseList(sheet, month);
}

function parseGrid(sheet: SheetGrid, month: string, headers: number[]): ParsedPlan {
  const warnings: string[] = [];
  const named = namedMonth(sheet, headers[0]);
  const [year, mon] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const cols = sheet.rows[headers[0]].flatMap((c, i) => (weekdayOf(c) >= 0 ? [{ from: i, weekday: weekdayOf(c) }] : []));
  const body = sheet.rows.slice(headers[0] + 1, headers[1]);
  // Each weekday owns its column and any merged or blank columns up to the next weekday.
  const cellsOf = (row: SheetCell[], i: number) => row.slice(cols[i].from, cols[i + 1]?.from ?? cols[i].from + Math.max(1, (cols[1]?.from ?? 1) - cols[0].from)).filter((c) => str(c) !== "");
  const perDay = body.map((row) => cols.map((_, i) => cellsOf(row, i)));
  const isDateRow = (cells: SheetCell[][]) => {
    const filled = cells.filter((c) => c.length);
    return filled.length > 0 && filled.every((c) => c.length === 1 && (isSerial(c[0]) || isDayNumber(c[0])));
  };
  const dateRows = perDay.map(isDateRow);

  // Real dates in the cells: the month most of them belong to is the sheet's month; the rest spill from its neighbours.
  const count = new Map<string, number>();
  perDay.forEach((cells, i) => dateRows[i] && cells.forEach((c) => isSerial(c[0]) && count.set(serialDate(c[0], sheet.date1904).slice(0, 7), (count.get(serialDate(c[0], sheet.date1904).slice(0, 7)) ?? 0) + 1)));
  const serialMonth = [...count].sort((a, b) => b[1] - a[1] || Number(b[0] === month) - Number(a[0] === month))[0]?.[0];

  const firstDayOne = perDay.some((cells, i) => dateRows[i] && cells.some((c) => str(c[0]) === "1"));
  let started = !firstDayOne;
  let ended = false;
  let prev = 0;
  let current: (number | null)[] = cols.map(() => null);
  let shifted: { day: number; weekday: number } | null = null;
  const items: ContentPlanInput[] = [];
  let lost = 0;
  let undated = 0;
  perDay.forEach((cells, r) => {
    if (dateRows[r]) {
      current = cells.map((c, i) => {
        if (!c.length) return null;
        let d: number;
        if (isSerial(c[0])) {
          const iso = serialDate(c[0], sheet.date1904);
          if (iso.slice(0, 7) !== serialMonth) return null;
          d = Number(iso.slice(8));
        } else {
          d = Number(str(c[0]));
          if (!started && d === 1) started = true;
          if (!started || ended) return null;
          if (d <= prev) {
            ended = true;
            return null;
          }
          prev = d;
        }
        if (!shifted && d <= lastDay && new Date(Date.UTC(year, mon - 1, d)).getUTCDay() !== cols[i].weekday) shifted = { day: d, weekday: cols[i].weekday };
        return d;
      });
      return;
    }
    cells.forEach((c, i) => {
      const text = c.map(str).join("\n");
      if (!text) return;
      const d = current[i];
      if (!d) undated++;
      else if (d > lastDay) lost++;
      else for (const p of parsePlanCell(text)) items.push({ day: `${month}-${pad(d)}`, ...p });
    });
  });

  const sheetMonth = named.month ?? (serialMonth ? Number(serialMonth.slice(5)) : null);
  if (sheetMonth && sheetMonth !== mon) warnings.push(`The sheet says ${MONTHS[sheetMonth - 1][0].toUpperCase()}${MONTHS[sheetMonth - 1].slice(1)}, but you picked another month.`);
  const s = shifted as { day: number; weekday: number } | null;
  if (s && items.length) {
    const real = new Date(Date.UTC(year, mon - 1, s.day)).getUTCDay();
    warnings.push(`In the sheet, date ${s.day} is a ${weekdayNames[s.weekday]}; in the month you picked it is a ${weekdayNames[real]}. Content is placed by date number, so check the weekdays.`);
  }
  if (lost) warnings.push(`${lost} ${lost === 1 ? "cell is" : "cells are"} on dates this month doesn't have, and will be left out.`);
  if (undated) warnings.push(`${undated} ${undated === 1 ? "cell is" : "cells are"} not under a date of this month, and will be left out.`);
  if (headers.length > 1) warnings.push("This sheet has more than one month on it. Only the first is read; put each month on its own sheet.");
  return { items, warnings, sheetMonth, sheetYear: named.year, layout: "month" };
}

/** "2027-01-05", "5/1/2027" (day first), "5 Jan", "Jan 5, 2027", or an Excel date. */
function listDate(c: SheetCell | undefined, year: number, date1904?: boolean): string | null {
  if (isSerial(c)) return serialDate(c, date1904);
  const s = str(c);
  let y = year;
  let m = 0;
  let d = 0;
  let x: RegExpExecArray | null;
  if ((x = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s))) [y, m, d] = [Number(x[1]), Number(x[2]), Number(x[3])];
  else if ((x = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2}|\d{4}))?$/.exec(s))) [d, m, y] = [Number(x[1]), Number(x[2]), x[3] ? Number(x[3]) : year];
  else if ((x = /(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3,9})\.?(?:[\s,-]+(\d{2}|\d{4}))?$/i.exec(s))) [d, m, y] = [Number(x[1]), monthNo(x[2]), x[3] ? Number(x[3]) : year];
  else if ((x = /([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:[\s,]+(\d{4}))?$/i.exec(s))) [m, d, y] = [monthNo(x[1]), Number(x[2]), x[3] ? Number(x[3]) : year];
  if (y < 100) y += 2000;
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  return day.safeParse(iso).success ? iso : null;
}

const asChannel = (s: string): DeliverChannel | null => {
  const t = s.toLowerCase();
  if (!t) return null;
  if (/insta|^ig$/.test(t)) return "instagram";
  if (/facebook|^fb$/.test(t)) return "facebook";
  if (/linked/.test(t)) return "linkedin";
  if (/youtube|^yt$/.test(t)) return "youtube";
  if (/twitter|^x$/.test(t)) return "x";
  if (/google|gmb|gbp/.test(t)) return "google_business";
  if (/web|blog/.test(t)) return "website";
  return "other";
};

function parseList(sheet: SheetGrid, month: string): ParsedPlan {
  const named = namedMonth(sheet, 3);
  const empty: ParsedPlan = { items: [], warnings: [], sheetMonth: named.month, sheetYear: named.year, layout: "list" };
  const find = (row: SheetCell[], re: RegExp) => row.findIndex((c) => re.test(str(c)));
  const head = sheet.rows.findIndex((r) => find(r, /^(posting |publish |post )?(date|day)$/i) >= 0 && r.filter((c) => str(c)).length >= 2);
  if (head < 0) return { ...empty, warnings: ["We couldn't find a calendar on this sheet. It needs a row with the weekdays (Sunday to Saturday) and the dates under it, or a list with a Date column and a Type column."] };
  const h = sheet.rows[head];
  const at = {
    date: find(h, /^(posting |publish |post )?(date|day)$/i),
    type: find(h, /^(type|format|content type|post type|deliverable|kind)$/i),
    title: find(h, /^(title|topic|idea|content|concept|subject|theme|post title)$/i),
    channel: find(h, /^(channel|platform|platforms)$/i),
    caption: find(h, /^(caption|description|copy|notes?|brief|details)$/i),
  };
  if (at.type < 0 && at.title < 0) return { ...empty, warnings: ["The list needs a Type column (Post, Reel, Story…) or a Title column next to the Date."] };
  const items: ContentPlanInput[] = [];
  let bad = 0;
  for (const row of sheet.rows.slice(head + 1)) {
    const cell = (i: number) => (i < 0 ? "" : str(row[i]));
    if (!cell(at.type) && !cell(at.title)) continue;
    const date = listDate(row[at.date], Number(month.slice(0, 4)), sheet.date1904);
    if (!date) {
      bad++;
      continue;
    }
    const title = cell(at.title).slice(0, 200) || null;
    const types = cell(at.type) ? parsePlanCell(cell(at.type)) : at.type < 0 ? parsePlanCell(cell(at.title)) : [{ type: "other" as const, title: null }];
    for (const t of types) items.push({ day: date, type: t.type, title: at.type < 0 ? t.title : (title ?? t.title), channel: asChannel(cell(at.channel)), caption: cell(at.caption).slice(0, 2200) || null });
  }
  const warnings = bad ? [`${bad} ${bad === 1 ? "row has" : "rows have"} a date we couldn't read, and will be left out.`] : [];
  const other = items.filter((i) => i.day.slice(0, 7) !== month).length;
  if (other) warnings.push(`${other} ${other === 1 ? "item is" : "items are"} dated outside the month you picked. They go on their own dates.`);
  return { ...empty, items, warnings };
}
