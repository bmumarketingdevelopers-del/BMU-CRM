"use client";

/**
 * Clients timeline board: Command Centre → Clients → Timeline, and Timeline in the team sidebar (Client Managers, HR).
 *
 * Two lists: Monthly retainers (clients with a monthly service, e.g. social media) and One time projects (clients with
 * a one-time service, e.g. website development). A client with both is in both lists. Pick a client to see their
 * timeline in a pop-up: a month calendar whose days are circles, with "Day X of N" beside the client's name.
 *
 * The period, the calendar and the payments (with Record payment / Correct / Change due date for Finance, HR and
 * Client Managers) are in components/clients/client-timeline-calendar.tsx, shared with the Client 360 Timeline tab.
 */
import { Fragment, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { type ClientsListRow } from "@bmu/shared";
import { ActionDialog } from "@/components/actions/action-drawer";
import { useActions } from "@/components/actions/actions-provider";
import { LoadState } from "@/components/ui";
import { designField, PillGroup, PillToggle } from "@/components/tasks/task-design";
import { todayIst } from "@/components/clients/client-task-calendar";
import { periodOf, progressOf, TIMELINE_KINDS as KINDS, TimelineCalendar, type TimelineKind as Kind } from "@/components/clients/client-timeline-calendar";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

// ---------------------------------------------------------------------------------------------------------- work tags

/**
 * The tags on a client card, from this month's deliverables (done = approved, scheduled or published).
 * - A video service (name has "video", e.g. Video Editing) → Videos (reel, video).
 * - Any other service → Reels (reel), Posters (post, carousel, design) and Videos (video), each shown when the service
 *   has that work planned this month. A social media service always shows Reels and Posters, even with none planned.
 * Going by the work planned, not only the name, so services named differently (e.g. "Social & Personal Brand",
 * "UGC & Creator Marketing") still get their tags.
 */
const VIDEO_TAGS = [{ label: "Videos", types: ["reel", "video"] }];
const CONTENT_TAGS = [
  { label: "Reels", types: ["reel"] },
  { label: "Posters", types: ["post", "carousel", "design"] },
  { label: "Videos", types: ["video"] },
];

function tagsFor(s: ClientsListRow["services"][number]) {
  if (/video/i.test(s.serviceName)) return VIDEO_TAGS;
  const planned = new Set((s.thisCycle ?? []).filter((c) => c.total > 0).map((c) => c.type));
  const social = /social/i.test(s.serviceName);
  return CONTENT_TAGS.filter((t) => t.types.some((ty) => planned.has(ty)) || (social && t.label !== "Videos"));
}

function workCounts(client: ClientsListRow, kind: Kind) {
  const out = new Map<string, { label: string; done: number; total: number; todayDone: number; todayTotal: number }>();
  for (const s of client.services) {
    if (s.billingType !== kind) continue;
    for (const tag of tagsFor(s)) {
      const n = out.get(tag.label) ?? { label: tag.label, done: 0, total: 0, todayDone: 0, todayTotal: 0 };
      for (const c of s.thisCycle ?? []) {
        if (!tag.types.includes(c.type)) continue;
        n.done += c.done;
        n.total += c.total;
        n.todayDone += c.todayDone ?? 0;
        n.todayTotal += c.todayTotal ?? 0;
      }
      out.set(tag.label, n);
    }
  }
  return [...out.values()];
}

// ---------------------------------------------------------------------------------------------------------- page

export function ClientsTimelineBoard() {
  const state = useLoad(() => api.clientsActions.list({ view: "timeline" }));
  const { notify } = useActions();
  const [kind, setKind] = useState<Kind>("monthly");
  const [picked, setPicked] = useState<string | null>(null);
  // Find a client by name, within the list shown (Monthly retainers or One time projects).
  const [q, setQ] = useState("");

  const ofKind = useMemo(
    () => (state.data ?? []).filter((c) => c.services.some((s) => s.billingType === kind)).sort((a, b) => a.name.localeCompare(b.name)),
    [state.data, kind],
  );
  const clients = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? ofKind.filter((c) => c.name.toLowerCase().includes(needle)) : ofKind;
  }, [ofKind, q]);
  const client = clients.find((c) => c.id === picked) ?? null;
  const today = todayIst();
  const period = client ? periodOf(client, kind, today) : null;
  const progress = period ? progressOf(period, today) : null;

  return (
    <div data-testid="clients-timeline">
      <h1 className="page-title-heading font-display text-2xl sm:text-3xl">Clients timeline</h1>
      {/* 4px under the heading. */}
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <PillGroup label="Client type">
          {KINDS.map((k) => (
            <PillToggle key={k.value} active={kind === k.value} onClick={() => setKind(k.value)} data-testid={`timeline-kind-${k.value}`}>
              {k.label}
            </PillToggle>
          ))}
        </PillGroup>
        <label className="relative w-full sm:w-72">
          <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search client name"
            aria-label="Search client name"
            className={`${designField} pl-10`}
            data-testid="timeline-search"
          />
        </label>
      </div>

      <div className="mt-5">
        {state.loading || state.error ? (
          <LoadState loading={state.loading} error={state.error} />
        ) : clients.length ? (
          // Rectangular cards, three to a row (one on a phone).
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="group" aria-label={KINDS.find((k) => k.value === kind)!.label}>
            {clients.map((c) => {
              const on = c.id === picked;
              const services = c.services.filter((s) => s.billingType === kind).map((s) => s.serviceName);
              const p = periodOf(c, kind, today);
              const progress = p ? progressOf(p, today) : null;
              const counts = workCounts(c, kind);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicked(c.id)}
                  className={`flex min-w-0 cursor-pointer flex-col gap-2.5 px-4 py-3.5 text-left transition-colors ${on ? "text-ui-pill-active-ink" : "hover:bg-ui-accent-soft"}`}
                  // Set inline: the redesign rounds every `.border` box.
                  style={{
                    borderRadius: 12,
                    border: on ? "1px solid var(--ui-primary-border)" : "1px solid var(--color-border)",
                    ...(on ? { background: "var(--ui-primary-fill)", boxShadow: "var(--ui-primary-shadow)" } : {}),
                  }}
                  data-testid="timeline-client"
                >
                  {/* Line 1: the name, and the day count on the right. */}
                  <span className="flex w-full min-w-0 items-baseline justify-between gap-3">
                    <span className="truncate text-sm font-semibold" title={c.name}>
                      {c.name}
                    </span>
                    {progress && (
                      <span className="shrink-0 text-[13px] font-semibold whitespace-nowrap" data-testid="timeline-card-progress">
                        {progress.total ? (
                          <>
                            <span className={on ? "" : "text-green"}>Day {progress.day}</span>
                            <span className={`font-medium ${on ? "opacity-80" : "text-ink-muted"}`}> / {progress.total}</span>
                          </>
                        ) : (
                          <span className={on ? "" : "text-ink-muted"}>{progress.badge}</span>
                        )}
                      </span>
                    )}
                  </span>
                  {/* Line 2: each service on its own line. */}
                  <span className="flex min-w-0 flex-col gap-0.5">
                    {services.map((s, i) => (
                      <span key={`${s}-${i}`} className={`truncate text-xs ${on ? "opacity-80" : "text-ink-muted"}`} title={s}>
                        {s}
                      </span>
                    ))}
                  </span>
                  {/* Line 3 (social media / video editing): one row per type, done/due today and done/planned this month. */}
                  {counts.length > 0 && (
                    <span className="grid w-full grid-cols-[minmax(0,1fr)_4rem_4rem] gap-y-1 pt-2 text-xs" style={{ borderTop: "1px solid var(--color-border)" }} data-testid="timeline-card-counts">
                      <span />
                      <span className={`text-right text-[10px] font-semibold tracking-wider uppercase ${on ? "opacity-80" : "text-ink-muted"}`}>Today</span>
                      <span className={`text-right text-[10px] font-semibold tracking-wider uppercase ${on ? "opacity-80" : "text-ink-muted"}`}>Month</span>
                      {counts.map((k) => (
                        <Fragment key={k.label}>
                          <span className={on ? "opacity-80" : "text-ink-muted"}>{k.label}</span>
                          {/* Green when all of today's is done, amber while some is still to do; a dash when nothing is due today. */}
                          <span
                            className={`text-right font-semibold ${on ? "" : k.todayTotal === 0 ? "text-ink-muted" : k.todayDone >= k.todayTotal ? "text-green" : "text-amber"}`}
                            title={k.todayTotal ? `${k.todayDone} done of ${k.todayTotal} due today` : "Nothing due today"}
                          >
                            {k.todayTotal ? `${k.todayDone}/${k.todayTotal}` : "–"}
                          </span>
                          <span className="text-right font-semibold" title={`${k.done} done of ${k.total} planned this month`}>
                            {k.done}/{k.total}
                          </span>
                        </Fragment>
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-ink-muted">
            {q.trim() && ofKind.length ? `No client matches "${q.trim()}".` : kind === "monthly" ? "No clients on a monthly retainer yet." : "No clients with a one-time project yet."}
          </p>
        )}
      </div>

      {/* The calendar opens in a pop-up over the cards. Drawn at the top of the app, so no glass panel can trap it. */}
      {client &&
        typeof document !== "undefined" &&
        createPortal(
          <ActionDialog
            open
            wide
            title={`${client.name}'s timeline`}
            titleAside={
              progress && (
                <span className="rounded-full bg-ui-accent-soft px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap" data-testid="timeline-progress">
                  {progress.badge}
                </span>
              )
            }
            onClose={() => setPicked(null)}
            testId="timeline-popup"
          >
            <TimelineCalendar key={`${client.id}:${kind}`} client={client} kind={kind} period={period} detail={progress?.detail} onChanged={(m) => notify(m)} />
          </ActionDialog>,
          document.querySelector(".design-scope") ?? document.body,
        )}
    </div>
  );
}
