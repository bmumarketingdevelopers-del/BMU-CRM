"use client";

// Shared list filters for Team app pages (Projects, Requests inbox, Messages, Quotations, Documents…): a labelled
// dropdown, a date filter (quick ranges or a custom from/to), and "Clear filters". Dates are India-time days, so
// "today" and "this month" match the calendar the team sees.
import type { ReactNode } from "react";
import { Button, Input, Select } from "@/components/ui";

/** "YYYY-MM-DD" of a moment in India time. */
export const istDay = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(typeof d === "string" ? new Date(d) : d);
const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export type DateRange = "any" | "today" | "last7" | "last30" | "this_month" | "last_month" | "none" | "custom";
export type DateFilterValue = { range: DateRange; from: string; to: string };
export const ANY_DATE: DateFilterValue = { range: "any", from: "", to: "" };

const RANGES: [DateRange, string][] = [
  ["any", "Any date"],
  ["today", "Today"],
  ["last7", "Last 7 days"],
  ["last30", "Last 30 days"],
  ["this_month", "This month"],
  ["last_month", "Last month"],
  ["custom", "Custom range…"],
];

/** Does a date (ISO or null) fall in the chosen range? `noneLabel` pages also offer "no date". */
export function matchesDate(iso: string | null | undefined, f: DateFilterValue): boolean {
  if (f.range === "any") return true;
  if (f.range === "none") return !iso;
  if (!iso) return false;
  const day = istDay(iso);
  const today = istDay(new Date());
  switch (f.range) {
    case "today":
      return day === today;
    case "last7":
      return day >= addDays(today, -6) && day <= today;
    case "last30":
      return day >= addDays(today, -29) && day <= today;
    case "this_month":
      return day.slice(0, 7) === today.slice(0, 7);
    case "last_month": {
      const first = `${today.slice(0, 7)}-01`;
      return day.slice(0, 7) === addDays(first, -1).slice(0, 7);
    }
    case "custom":
      return (!f.from || day >= f.from) && (!f.to || day <= f.to);
  }
}

/** A labelled dropdown: "All …" first, then the choices (value, label). */
export function FilterSelect({ label, value, onChange, all, items, className = "min-w-44" }: { label: string; value: string; onChange: (v: string) => void; all: string; items: [string, string][]; className?: string }) {
  return (
    <label className="grid gap-1 text-xs text-ink-muted">
      {label}
      <Select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={`${className} text-ink`}>
        <option value="">{all}</option>
        {items.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </Select>
    </label>
  );
}

/** Date filter: quick ranges, optionally "No date", or a custom From/To. */
export function DateFilter({ label, value, onChange, noneLabel }: { label: string; value: DateFilterValue; onChange: (v: DateFilterValue) => void; noneLabel?: string }) {
  const ranges = noneLabel ? [...RANGES.slice(0, -1), ["none", noneLabel] as [DateRange, string], RANGES[RANGES.length - 1]] : RANGES;
  return (
    <>
      <label className="grid gap-1 text-xs text-ink-muted">
        {label}
        <Select value={value.range} onChange={(e) => onChange({ ...value, range: e.target.value as DateRange })} aria-label={label} className="min-w-40 text-ink">
          {ranges.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
      </label>
      {value.range === "custom" && (
        <>
          <label className="grid gap-1 text-xs text-ink-muted">
            From
            <Input type="date" value={value.from} max={value.to || undefined} onChange={(e) => onChange({ ...value, from: e.target.value })} aria-label={`${label} from`} className="w-40 text-ink" />
          </label>
          <label className="grid gap-1 text-xs text-ink-muted">
            To
            <Input type="date" value={value.to} min={value.from || undefined} onChange={(e) => onChange({ ...value, to: e.target.value })} aria-label={`${label} to`} className="w-40 text-ink" />
          </label>
        </>
      )}
    </>
  );
}

/** The filter row: the controls, "Clear filters (n)" when any is set, and "Showing x of y" on the right. */
export function FilterBar({ children, active, onClear, shown, total, noun, testId }: { children: ReactNode; active: number; onClear: () => void; shown: number; total: number; noun: string; testId?: string }) {
  return (
    <div className="mb-5 flex flex-wrap items-end gap-3" data-testid={testId}>
      {children}
      {active > 0 && (
        <Button variant="ghost" onClick={onClear}>
          Clear filters ({active})
        </Button>
      )}
      <p className="ml-auto self-center text-xs text-ink-muted" aria-live="polite">
        {active > 0 ? `Showing ${shown} of ${total}` : `${total} ${noun}${total === 1 ? "" : "s"}`}
      </p>
    </div>
  );
}

/** Unique (id, name) pairs sorted by name, for a dropdown built from the rows themselves. */
export function choices<T>(rows: T[], pick: (r: T) => { id: string; name: string } | null | undefined): [string, string][] {
  const m = new Map<string, string>();
  for (const r of rows) {
    const c = pick(r);
    if (c?.id) m.set(c.id, c.name);
  }
  return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
}
