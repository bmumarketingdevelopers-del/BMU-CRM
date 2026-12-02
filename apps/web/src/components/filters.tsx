"use client";

// Shared list filters for Team app pages (Projects, Requests inbox, Messages, Quotations, Documents…): a labelled
// dropdown, a date filter (one calendar date: pick a day, see the records of that day), and "Clear filters". Days
// are India-time days, so the date matches the calendar the team sees.
import type { ReactNode } from "react";
import { Button, Input, Select } from "@/components/ui";

/** "YYYY-MM-DD" of a moment in India time. */
export const istDay = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(typeof d === "string" ? new Date(d) : d);

/** The picked day as "YYYY-MM-DD", or "" for any date. */
export type DateFilterValue = string;
export const ANY_DATE: DateFilterValue = "";

/** Is this date (ISO or null) on the picked day? No day picked: everything matches. */
export function matchesDate(iso: string | null | undefined, day: DateFilterValue): boolean {
  if (!day) return true;
  return !!iso && istDay(iso) === day;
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

/** Date filter: one calendar. Pick a day to see that day's records; clear it to see every date. */
export function DateFilter({ label, value, onChange }: { label: string; value: DateFilterValue; onChange: (v: DateFilterValue) => void }) {
  return (
    <label className="grid gap-1 text-xs text-ink-muted">
      {label}
      <span className="flex items-center gap-1">
        <Input type="date" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className="w-44 text-ink" />
        {value && (
          <button type="button" onClick={() => onChange(ANY_DATE)} className="px-1 text-base leading-none text-ink-muted hover:text-ink" aria-label={`Clear ${label.toLowerCase()}`} title="Any date">
            ×
          </button>
        )}
      </span>
    </label>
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
