"use client";

import Link from "next/link";
import { useState } from "react";
import { deliverableStatusLabels, type DeliverableStatus } from "@bmu/shared";
import { Badge, Button, Input, LoadState, PageTitle, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

const order: DeliverableStatus[] = ["qc_passed", "ready_for_client", "changes_requested", "in_qc", "qc_failed", "in_production", "planned", "approved", "scheduled", "published"];

/** Due-date filter: a quick range, deliverables without a date, or a custom from/to range (IST days). */
type DateRange = "any" | "overdue" | "today" | "next7" | "this_month" | "none" | "custom";
const DATE_RANGES: [DateRange, string][] = [
  ["any", "Any date"],
  ["overdue", "Overdue"],
  ["today", "Due today"],
  ["next7", "Due in the next 7 days"],
  ["this_month", "Due this month"],
  ["none", "No due date"],
  ["custom", "Custom range…"],
];
type Filters = { client: string; range: DateRange; from: string; to: string };
const NO_FILTERS: Filters = { client: "", range: "any", from: "", to: "" };
/** Work that is finished is never "overdue". */
const DONE: string[] = ["approved", "scheduled", "published"];

/** "YYYY-MM-DD" of a moment in India time, so "today" and "this month" match the calendar people see. */
const istDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const shortDate = (ymd: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));

function matchesDate(due: string | null, status: string, f: Filters, today: string) {
  switch (f.range) {
    case "any":
      return true;
    case "none":
      return !due;
    case "overdue":
      return !!due && due < today && !DONE.includes(status);
    case "today":
      return due === today;
    case "next7":
      return !!due && due >= today && due <= addDays(today, 6);
    case "this_month":
      return !!due && due.slice(0, 7) === today.slice(0, 7);
    case "custom":
      return !!due && (!f.from || due >= f.from) && (!f.to || due <= f.to);
  }
}

/** Team side of the Review Studio: every deliverable from the tasks you can see, grouped by stage, filtered by client and due date. */
export default function TeamReviewsPage() {
  const tasks = useLoad(() => api.tasks.list("team"));
  const [f, setF] = useState<Filters>(NO_FILTERS);
  if (!tasks.data) return <LoadState loading={tasks.loading} error={tasks.error} />;

  type Row = NonNullable<(typeof tasks.data)[number]["deliverable"]> & { clientId: string; client: string; due: string | null };
  const seen = new Map<string, Row>();
  for (const t of tasks.data)
    if (t.deliverable && !seen.has(t.deliverable.id))
      seen.set(t.deliverable.id, { ...t.deliverable, clientId: t.client?.id ?? "", client: t.client?.name ?? "", due: t.deliverable.dueAt ? istDay(new Date(t.deliverable.dueAt)) : null });
  const all = [...seen.values()].sort((a, b) => order.indexOf(a.status as DeliverableStatus) - order.indexOf(b.status as DeliverableStatus));

  const clients = [...new Map(all.filter((d) => d.clientId).map((d) => [d.clientId, d.client])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const today = istDay(new Date());
  const rows = all.filter((d) => (!f.client || d.clientId === f.client) && matchesDate(d.due, d.status, f, today));
  const active = (f.client ? 1 : 0) + (f.range !== "any" ? 1 : 0);
  const set = (p: Partial<Filters>) => setF((cur) => ({ ...cur, ...p }));

  return (
    <>
      <PageTitle title="Review Studio" subtitle="Versions, pinned and time-coded comments, QC and client approvals for each deliverable." />
      <div className="mb-5 flex flex-wrap items-end gap-3" data-testid="review-filters">
        <label className="grid gap-1 text-xs text-ink-muted">
          Client
          <Select value={f.client} onChange={(e) => set({ client: e.target.value })} aria-label="Client" className="min-w-44 text-ink">
            <option value="">All clients</option>
            {clients.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </label>
        <label className="grid gap-1 text-xs text-ink-muted">
          Due date
          <Select value={f.range} onChange={(e) => set({ range: e.target.value as DateRange })} aria-label="Due date" className="min-w-48 text-ink">
            {DATE_RANGES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </label>
        {f.range === "custom" && (
          <>
            <label className="grid gap-1 text-xs text-ink-muted">
              From
              <Input type="date" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} aria-label="Due from" className="w-40 text-ink" />
            </label>
            <label className="grid gap-1 text-xs text-ink-muted">
              To
              <Input type="date" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} aria-label="Due to" className="w-40 text-ink" />
            </label>
          </>
        )}
        {active > 0 && (
          <Button variant="ghost" onClick={() => setF(NO_FILTERS)}>
            Clear filters ({active})
          </Button>
        )}
        <p className="ml-auto self-center text-xs text-ink-muted" aria-live="polite">
          {active > 0 ? `Showing ${rows.length} of ${all.length}` : `${all.length} deliverable${all.length === 1 ? "" : "s"}`}
        </p>
      </div>
      <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((d) => {
          const late = !!d.due && d.due < today && !DONE.includes(d.status);
          return (
            <Link key={d.id} href={`/team/deliverables/${d.id}`} className="border border-border bg-surface-raised p-4 hover:border-green">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{d.title}</span>
                <Badge tone={d.status === "approved" ? "green" : d.status === "qc_passed" ? "amber" : "neutral"}>{deliverableStatusLabels[d.status as DeliverableStatus]}</Badge>
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                {d.client} · <span className="capitalize">{d.type}</span>
                {d.due && <> · <span className={late ? "font-medium text-red" : undefined}>{late ? "Overdue, was due" : "Due"} {shortDate(d.due)}</span></>}
              </p>
            </Link>
          );
        })}
        {all.length === 0 && <p className="text-sm text-ink-muted">No deliverables yet. They appear when a client approves a plan.</p>}
        {all.length > 0 && rows.length === 0 && (
          <p className="text-sm text-ink-muted">
            No deliverables match these filters.{" "}
            <button type="button" className="underline" onClick={() => setF(NO_FILTERS)}>
              Clear filters
            </button>
          </p>
        )}
      </div>
    </>
  );
}
