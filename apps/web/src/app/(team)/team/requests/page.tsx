"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useActions } from "@/components/actions/actions-provider";
import { RequestStatusBadge, RequestTypeLabel, SlaBadge, when } from "@/components/request-bits";
import { ANY_DATE, DateFilter, FilterBar, FilterSelect, choices, matchesDate, type DateFilterValue } from "@/components/filters";
import { LoadState, PageTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

type Sort = "urgent" | "newest" | "oldest" | "client";
const SORTS: [Sort, string][] = [
  ["urgent", "Most urgent first"],
  ["newest", "Newest first"],
  ["oldest", "Oldest first"],
  ["client", "Client A–Z"],
];

const OPEN = ["received", "scope_check", "in_scope", "quoted", "approved", "paid", "in_progress", "rescheduled"];

export default function TeamRequestsPage() {
  const list = useLoad(() => api.requests.list());
  const [tab, setTab] = useState<"open" | "closed">("open");
  const [client, setClient] = useState("");
  const [date, setDate] = useState<DateFilterValue>(ANY_DATE);
  const [sort, setSort] = useState<Sort>("urgent");
  const { canNew, openNew } = useActions();
  const router = useRouter();
  if (!list.data) return <LoadState loading={list.loading} error={list.error} />;
  const inTab = list.data.filter((r) => (tab === "open" ? OPEN.includes(r.status) : !OPEN.includes(r.status)));
  const urgency = (a: (typeof inTab)[number], b: (typeof inTab)[number]) => (a.sla.state === "overdue" ? -1 : 0) - (b.sla.state === "overdue" ? -1 : 0) || (a.type === "urgent" ? -1 : 0) - (b.type === "urgent" ? -1 : 0);
  const rows = inTab
    .filter((r) => (!client || r.client.id === client) && matchesDate(r.createdAt, date))
    .sort((a, b) =>
      sort === "newest" ? b.createdAt.localeCompare(a.createdAt) : sort === "oldest" ? a.createdAt.localeCompare(b.createdAt) : sort === "client" ? a.client.name.localeCompare(b.client.name) || b.createdAt.localeCompare(a.createdAt) : urgency(a, b),
    );
  const active = (client ? 1 : 0) + (date.range !== "any" ? 1 : 0);
  const overdue = list.data.filter((r) => r.sla.state === "overdue").length;
  return (
    <>
      <PageTitle
        title="Requests inbox"
        subtitle={overdue ? `${overdue} request${overdue > 1 ? "s" : ""} past the first-reply target.` : "First replies are counted in working hours, 9:30 to 6:30, Monday to Saturday."}
        action={
          <div className="flex flex-wrap gap-2 text-sm">
            {canNew("request") && (
              <button type="button" onClick={() => openNew("request", {}, (rid) => (rid ? router.push(`/team/requests/${rid}`) : list.reload()))} className="bg-charcoal px-3 py-1 font-medium text-ivory">
                + Raise request
              </button>
            )}
            {(["open", "closed"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={`border px-3 py-1 capitalize ${tab === t ? "border-ink" : "border-border text-ink-muted"}`}>
                {t}
              </button>
            ))}
          </div>
        }
      />
      <FilterBar
        active={active}
        onClear={() => {
          setClient("");
          setDate(ANY_DATE);
        }}
        shown={rows.length}
        total={inTab.length}
        noun="request"
        testId="request-filters"
      >
        <FilterSelect label="Client" value={client} onChange={setClient} all="All clients" items={choices(list.data, (r) => r.client)} />
        <DateFilter label="Received" value={date} onChange={setDate} />
        <label className="grid gap-1 text-xs text-ink-muted">
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort" className="ui-select min-w-40 border border-border bg-surface-raised px-2 py-1.5 text-sm text-ink">
            {SORTS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
      </FilterBar>
      <div className="border-t border-border">
        {rows.map((r) => (
          <Link key={r.id} href={`/team/requests/${r.id}`} className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-4 text-sm hover:bg-canvas/40">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{r.description}</p>
              <p className="text-xs text-ink-muted">
                <RequestTypeLabel type={r.type} side="team" /> · {r.client.name} · {r.engagement.serviceName} · {when.format(new Date(r.createdAt))}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {r.rating && <span title={r.rating.comment ?? undefined}>{r.rating.value === "up" ? "👍" : "👎"}</span>}
              {!!r.reopenCount && OPEN.includes(r.status) && <span className="text-xs text-amber">Reopened</span>}
              {OPEN.includes(r.status) && <SlaBadge sla={r.sla} />}
              <RequestStatusBadge status={r.status} side="team" />
            </div>
          </Link>
        ))}
        {rows.length === 0 && <p className="py-8 text-center text-sm text-ink-muted">{active ? "No requests match these filters." : "Nothing here."}</p>}
      </div>
    </>
  );
}
