"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ContentCalendarClient } from "@bmu/shared";
import { Empty } from "@/components/dash";
import { initials, monthLabel } from "@/components/workspace/format";
import { Badge, Button, Input, LoadState } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";
import { ImportPlanDialog } from "./content-plan-dialogs";

/** Content calendar: one card per client. Open a card for that client's calendar, or import their Excel from it. */
export function CalendarClients() {
  const router = useRouter();
  const loaded = useLoad(() => api.deliver.calendarClients(), { live: ["ContentPlanItem", "Deliverable", "ClientOrg"] });
  const [q, setQ] = useState("");
  const [importing, setImporting] = useState<ContentCalendarClient>();
  const data = loaded.data;
  if (!data) return <LoadState loading={loaded.loading} error={loaded.error} />;
  if (!data.clients.length) return <Empty>{data.emptyReason}</Empty>;
  const shown = data.clients.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div data-testid="calendar-clients">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-muted">
          {data.clients.length} {data.clients.length === 1 ? "client" : "clients"} · {monthLabel(data.month)}
        </p>
        <Input type="search" className="max-w-xs" placeholder="Find a client" aria-label="Find a client" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {shown.length === 0 && <Empty>No client matches “{q}”.</Empty>}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((c) => (
          <li key={c.id} className="ui-card relative flex flex-col border border-border bg-surface-raised p-5 hover:border-ink" data-client-card={c.id}>
            <div className="flex items-start gap-3">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-green/20 text-sm font-semibold">
                {initials(c.name)}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-semibold">
                  {/* The whole card opens the calendar; the Import button sits above this link. */}
                  <Link href={`/team/content-calendar/${c.id}`} className="link-plain after:absolute after:inset-0">
                    {c.name}
                  </Link>
                </h2>
                <p className="truncate text-xs text-ink-muted">{c.industry || "Content calendar"}</p>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              {(
                [
                  ["Planned", c.planned],
                  ["Scheduled", c.scheduled],
                  ["Live", c.published],
                ] as const
              ).map(([label, n]) => (
                <div key={label} className="flex flex-col-reverse border border-border px-1 py-2">
                  <dt className="text-[11px] text-ink-muted">{label}</dt>
                  <dd className="text-lg font-semibold tabular-nums">{n}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex flex-1 flex-wrap items-end justify-between gap-2">
              <span className="flex flex-wrap gap-1">
                {c.missed > 0 && <Badge tone="red">{c.missed} not posted</Badge>}
                {c.due > 0 && <Badge tone="amber">{c.due} due to post</Badge>}
                {c.ready > 0 && <Badge tone="green">{c.ready} ready to schedule</Badge>}
              </span>
              {data.canManage && (
                <Button type="button" variant="secondary" className="relative z-10 px-3 py-1.5 text-xs" aria-label={`Import Excel for ${c.name}`} onClick={() => setImporting(c)}>
                  Import Excel
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {importing && <ImportPlanDialog client={importing} month={data.month} onClose={() => setImporting(undefined)} onDone={(month) => router.push(`/team/content-calendar/${importing.id}?month=${month}`)} />}
    </div>
  );
}
