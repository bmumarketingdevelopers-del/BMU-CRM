"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ANY_DATE, DateFilter, FilterBar, FilterSelect, choices, matchesDate, type DateFilterValue } from "@/components/filters";
import { Badge, LoadState, PageTitle } from "@/components/ui";
import { when } from "@/components/request-bits";
import { InitialsAvatar } from "@/components/tasks/task-design";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

type Sort = "newest" | "oldest" | "waiting" | "client";
const SORTS: [Sort, string][] = [
  ["newest", "Latest message first"],
  ["oldest", "Oldest message first"],
  ["waiting", "Waiting for reply first"],
  ["client", "Client A–Z"],
];

export default function TeamMessagesPage() {
  const [client, setClient] = useState("");
  const [date, setDate] = useState<DateFilterValue>(ANY_DATE);
  const [sort, setSort] = useState<Sort>("newest");
  const list = useLoad(() => api.threads.list());
  const { reload } = list;
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && reload(), 30_000);
    return () => clearInterval(t);
  }, [reload]);
  if (!list.data) return <LoadState loading={list.loading} error={list.error} />;
  const waiting = list.data.filter((t) => t.awaitingReply);
  const overdue = waiting.filter((t) => t.awaitingReply?.overdue);
  const lastAt = (t: (typeof list.data)[number]) => t.lastMessage?.at ?? "";
  const rows = list.data
    .filter((t) => (!client || t.client.id === client) && matchesDate(t.lastMessage?.at ?? null, date))
    .sort((a, b) =>
      sort === "oldest"
        ? lastAt(a).localeCompare(lastAt(b))
        : sort === "client"
          ? a.client.name.localeCompare(b.client.name)
          : sort === "waiting"
            ? Number(!!b.awaitingReply?.overdue) - Number(!!a.awaitingReply?.overdue) || Number(!!b.awaitingReply) - Number(!!a.awaitingReply) || lastAt(b).localeCompare(lastAt(a))
            : lastAt(b).localeCompare(lastAt(a)),
    );
  const active = (client ? 1 : 0) + (date ? 1 : 0);
  return (
    <>
      <PageTitle
        action={
          <Link href="/team/discussions?new=1" className="bg-charcoal px-3 py-1.5 text-sm font-medium text-ivory" data-testid="start-discussion">
            Start discussion
          </Link>
        }
        title="Messages"
        subtitle={`Client conversations. Reply the same working day.${waiting.length ? ` ${waiting.length} waiting for you${overdue.length ? `, ${overdue.length} overdue` : ""}.` : " Nobody is waiting."}`}
      />
      <FilterBar
        active={active}
        onClear={() => {
          setClient("");
          setDate(ANY_DATE);
        }}
        shown={rows.length}
        total={list.data.length}
        noun="conversation"
        testId="message-filters"
      >
        <FilterSelect label="Client" value={client} onChange={setClient} all="All clients" items={choices(list.data, (t) => t.client)} />
        <DateFilter label="Last message" value={date} onChange={setDate} />
        <label className="grid gap-1 text-xs text-ink-muted">
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort" className="ui-select min-w-44 border border-border bg-surface-raised px-2 py-1.5 text-sm text-ink">
            {SORTS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
      </FilterBar>
      {/* New look (Hari, 9 Dec, like client Messages): each conversation is a glass row with the client's initials and a round unread count. */}
      <div className="team-message-list border-t border-border">
        {rows.map((t) => (
          <Link key={t.id} href={`/team/messages/${t.id}`} className={`team-message-row ${t.unread ? "team-message-row-unread" : ""} flex items-center justify-between gap-3 border-b border-border py-4 text-sm hover:bg-canvas/40`}>
            <span className="design-only-inline">
              <InitialsAvatar name={t.client.name} size="md" />
            </span>
            <div className="min-w-0 flex-1">
              <p className={t.unread ? "font-semibold" : "font-medium"}>
                {t.client.name}
                {t.kind === "client_owner" && (
                  <span className="ml-2 align-middle" data-testid="owner-chat-badge">
                    <Badge tone="dark">BMU Owner chat</Badge>
                  </span>
                )}
                {!!t.unread && (
                  <span className="team-message-unread ml-2 inline-flex h-5 min-w-5 items-center justify-center bg-green px-1.5 text-[11px] font-bold text-charcoal" aria-label={`${t.unread} unread`}>
                    {t.unread}
                  </span>
                )}
              </p>
              <p className="team-message-preview truncate text-xs text-ink-muted">{t.lastMessage ? `${t.lastMessage.author}: ${t.lastMessage.body}` : "No messages yet"}</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1 text-xs text-ink-muted sm:flex-row sm:items-center sm:gap-2">
              {t.awaitingReply && <Badge tone={t.awaitingReply.overdue ? "red" : "amber"}>{t.awaitingReply.overdue ? "Reply overdue" : "Awaiting reply"}</Badge>}
              {t.lastMessage && when.format(new Date(t.lastMessage.at))}
            </div>
          </Link>
        ))}
        {list.data.length === 0 && <p className="py-8 text-center text-sm text-ink-muted">No client conversations yet.</p>}
        {list.data.length > 0 && rows.length === 0 && <p className="py-8 text-center text-sm text-ink-muted">No conversations match these filters.</p>}
      </div>
    </>
  );
}
