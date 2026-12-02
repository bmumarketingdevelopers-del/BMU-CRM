"use client";

import Link from "next/link";
import { useState } from "react";
import { deliverableStatusLabels, type DeliverableStatus } from "@bmu/shared";
import { DateFilter } from "@/components/filters";
import { Badge, Button, LoadState, PageTitle, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

const order: DeliverableStatus[] = ["qc_passed", "ready_for_client", "changes_requested", "in_qc", "qc_failed", "in_production", "planned", "approved", "scheduled", "published"];

type Filters = { client: string; day: string };
const NO_FILTERS: Filters = { client: "", day: "" };
/** Work that is finished is never "overdue". */
const DONE: string[] = ["approved", "scheduled", "published"];

/** "YYYY-MM-DD" of a moment in India time, so the picked day matches the calendar people see. */
const istDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
const shortDate = (ymd: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));

/** Team side of the Review Studio: every deliverable from the tasks you can see, grouped by stage, filtered by client and due date (one day picked on a calendar). */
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
  const rows = all.filter((d) => (!f.client || d.clientId === f.client) && (!f.day || d.due === f.day));
  const active = (f.client ? 1 : 0) + (f.day ? 1 : 0);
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
        <DateFilter label="Due date" value={f.day} onChange={(day) => set({ day })} />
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
