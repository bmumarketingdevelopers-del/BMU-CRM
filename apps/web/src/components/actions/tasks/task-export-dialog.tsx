"use client";

/**
 * v77: Export tasks to a CSV file for a period: a week (this week or an earlier one), a month (this month or one of the
 * last 12), or a start date and an end date. Takes every task in that period (open and done, by its date), keeps the
 * ones the page shows (All tasks / My tasks / Assigned to me), and downloads them.
 */
import { useState } from "react";
import type { CoreTaskRow } from "@bmu/shared";
import { api } from "@/lib/api";
import { ActionDialog, Field, inputCls } from "../action-drawer";
import { DesignDate } from "@/components/tasks/design-date";
import { DesignSelect } from "@/components/tasks/design-select";
import { designField, PillGroup, PillToggle } from "@/components/tasks/task-design";

export type ExportColumn = { header: string; value: (row: CoreTaskRow) => string | number | null | undefined };

const todayIst = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const fmt = (ymd: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));
/** Monday of the week `back` weeks ago. */
const weekStart = (back: number) => {
  const t = todayIst();
  const dow = (new Date(`${t}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(t, -dow - back * 7);
};
const monthRange = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` };
};
const months = () => {
  const now = new Date(`${todayIst()}T00:00:00Z`);
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const ym = d.toISOString().slice(0, 7);
    return { ym, label: new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(d) };
  });
};

function download(rows: CoreTaskRow[], columns: ExportColumn[], filename: string) {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [columns.map((c) => esc(c.header)).join(","), ...rows.map((r) => columns.map((c) => esc(c.value(r))).join(","))].join("\n");
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function TaskExportDialog({ columns, keep, viewLabel, onClose, redesign = true }: { columns: ExportColumn[]; /** which tasks the page shows (All / My tasks / Assigned to me). */ keep: (t: CoreTaskRow) => boolean; viewLabel: string; onClose: () => void; redesign?: boolean }) {
  const [by, setBy] = useState<"week" | "month" | "dates">("week");
  const [week, setWeek] = useState("0");
  const [month, setMonth] = useState(() => todayIst().slice(0, 7));
  const [from, setFrom] = useState(() => weekStart(0));
  const [to, setTo] = useState(() => todayIst());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const range = by === "week" ? { from: weekStart(Number(week)), to: addDays(weekStart(Number(week)), 6) } : by === "month" ? monthRange(month) : { from, to };

  async function run() {
    setError(undefined);
    if (!range.from || !range.to) return setError("Pick the start date and the end date");
    if (range.from > range.to) return setError("The start date is after the end date");
    setBusy(true);
    try {
      // Open work and finished work in the period (by each task's date), without repeats.
      const [open, finished] = await Promise.all([api.coreTasks.query({ scope: "mine", from: range.from, to: range.to }), api.coreTasks.query({ scope: "mine", completed: "1", from: range.from, to: range.to })]);
      const rows = [...new Map([...open, ...finished].map((t) => [t.id, t])).values()].filter(keep).sort((a, b) => (a.deadline ?? "").localeCompare(b.deadline ?? ""));
      if (!rows.length) return setError(`No tasks in ${viewLabel} between ${fmt(range.from)} and ${fmt(range.to)}`);
      download(rows, columns, `tasks-${range.from}-to-${range.to}.csv`);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const field = redesign ? designField : inputCls;
  return (
    <ActionDialog
      open
      title="Export tasks"
      onClose={onClose}
      testId="task-export-dialog"
      footer={
        <>
          <button type="button" className="bg-charcoal px-4 py-2 text-sm font-medium text-ivory disabled:opacity-40" disabled={busy} onClick={run} data-testid="task-export-run">
            {busy ? "Preparing…" : "Download CSV"}
          </button>
          <button type="button" className="border border-border px-3 py-2 text-sm" onClick={onClose}>
            Cancel
          </button>
        </>
      }
    >
      <p className="text-ink-muted">Download {viewLabel} for a week, a month, or between two dates.</p>
      <PillGroup label="Export by">
        {(
          [
            ["week", "Week"],
            ["month", "Month"],
            ["dates", "Start & end date"],
          ] as const
        ).map(([k, l]) => (
          <PillToggle key={k} active={by === k} onClick={() => setBy(k)}>
            {l}
          </PillToggle>
        ))}
      </PillGroup>
      {by === "week" && (
        <Field label="Which week">
          <DesignSelect className={field} value={week} onChange={setWeek} aria-label="Week">
            {[0, 1, 2, 3].map((b) => (
              <option key={b} value={String(b)}>
                {b === 0 ? "This week" : b === 1 ? "Last week" : `${b} weeks ago`} · {fmt(weekStart(b))} – {fmt(addDays(weekStart(b), 6))}
              </option>
            ))}
          </DesignSelect>
        </Field>
      )}
      {by === "month" && (
        <Field label="Which month">
          <DesignSelect className={field} value={month} onChange={setMonth} aria-label="Month">
            {months().map((m) => (
              <option key={m.ym} value={m.ym}>
                {m.label}
              </option>
            ))}
          </DesignSelect>
        </Field>
      )}
      {by === "dates" && (
        <div className="grid grid-cols-2 gap-2">
          <Field label="Start date" required>
            <DesignDate className={field} value={from} onChange={setFrom} aria-label="Start date" placeholder="Start date" rangeStart={from} rangeEnd={to} />
          </Field>
          <Field label="End date" required>
            <DesignDate className={field} value={to} onChange={setTo} aria-label="End date" placeholder="End date" rangeStart={from} rangeEnd={to} />
          </Field>
        </div>
      )}
      <p className="text-xs text-ink-muted">
        {fmt(range.from || todayIst())} – {fmt(range.to || todayIst())}
      </p>
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
    </ActionDialog>
  );
}
