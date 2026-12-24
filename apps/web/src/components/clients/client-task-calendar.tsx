"use client";

/**
 * v80/v81 work calendars.
 *
 * ClientTaskCalendar - one client's Overview: every task for that client as a dot on its due day.
 * AllClientsCalendar - the Client 360 list: every visible client's tasks (loaded for the period shown), each with
 *                      its client's name, and a "Full view" that fills the screen.
 *
 * Dots: green = completed, orange = in progress (also waiting for QC), red = pending (not started or paused).
 * Click a day: its tasks in a pop-up, two to a row: who does it, who gave it, the client / project / deliverable and
 * its status. Views: Month (arrows), Date range (from – to) or a single Day.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import type { ClientCalendarTask, Client360 } from "@bmu/shared";
import { api } from "@/lib/api";
import { ActionDialog } from "@/components/actions/action-drawer";
import { Panel } from "@/components/dash";
import { DesignDate } from "@/components/tasks/design-date";
import { designField, designFont, PillGroup, PillToggle } from "@/components/tasks/task-design";

type Task = NonNullable<Client360["tasks"]>[number] & { client?: ClientCalendarTask["client"] };
type Group = "done" | "progress" | "pending";

const groupOf = (s: string): Group => (s === "done" ? "done" : s === "in_progress" || s === "in_qc" ? "progress" : "pending");
const GROUP: Record<Group, { label: string; dot: string; pill: string }> = {
  done: { label: "Completed", dot: "bg-[#22c55e]", pill: "bg-[#22c55e]/20 text-ink" },
  progress: { label: "In progress", dot: "bg-[#f97316]", pill: "bg-[#f97316]/20 text-ink" },
  pending: { label: "Pending", dot: "bg-[#ef4444]", pill: "bg-[#ef4444]/20 text-ink" },
};
/** The exact step, next to the colour. */
const STEP: Record<string, string> = { todo: "Not started", in_progress: "In progress", in_qc: "Waiting for QC", blocked: "Paused", waiting: "Waiting", done: "Completed" };

export const todayIst = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
export const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1 + n, 1)).toISOString().slice(0, 7);
};
export const monthName = (ym: string) => new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ym}-01T00:00:00Z`));
export const longDay = (ymd: string) => new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));
const shortDay = (ymd: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));
/** Monday of the week the day falls in. */
export const weekStart = (ymd: string) => addDays(ymd, -((new Date(`${ymd}T00:00:00Z`).getUTCDay() + 6) % 7));

/** One client's Overview calendar. */
export function ClientTaskCalendar({ tasks }: { tasks: Task[] }) {
  return <TaskCalendar tasks={tasks} title="Work calendar" subtitle="Every task for this client on its due day" />;
}

/** The Client 360 list: every visible client's tasks, loaded for the period shown, with a full-screen view. */
export function AllClientsCalendar() {
  const [span, setSpan] = useState<{ start: string; end: string }>();
  const [data, setData] = useState<{ key: string; tasks: Task[] }>();
  const [error, setError] = useState<string>();
  const [full, setFull] = useState(false);
  const key = span ? `${span.start}:${span.end}` : "";
  useEffect(() => {
    if (!span) return;
    let live = true;
    api.workspace.clientsCalendar(span.start, span.end).then(
      (r) => live && (setData({ key: `${span.start}:${span.end}`, tasks: r.tasks }), setError(undefined)),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [span]);
  const tasks = data?.key === key ? data.tasks : (data?.tasks ?? []);
  const loading = !!span && data?.key !== key && !error;
  const onSpan = useCallback((s: string, e: string) => setSpan((p) => (p?.start === s && p.end === e ? p : { start: s, end: e })), []);
  const common = { tasks, showClient: true, onSpan, loading, error };

  // On the page, with "Full view" opening it full screen on the page's own solid background (readable in dark).
  return (
    <>
      {!full && (
        <TaskCalendar
          {...common}
          title="All clients' work calendar"
          subtitle="Every task for every client on its due day"
          extra={
            <button type="button" className="rounded-full border border-border px-3 py-1 text-xs font-medium hover:border-ink" onClick={() => setFull(true)} data-testid="all-clients-calendar-full">
              ⤢ Full view
            </button>
          }
        />
      )}
      {full && (
        <Portal>
          <div className="fixed inset-0 z-[65] overflow-y-auto p-2 [background:var(--ui-page-bg)] sm:p-5" data-testid="all-clients-calendar-overlay">
            <div className={`${designFont} mx-auto w-full max-w-7xl`}>
              <TaskCalendar
                {...common}
                big
                title="All clients' work calendar"
                subtitle="Every task for every client on its due day"
                extra={
                  <button type="button" className="rounded-full border border-border px-3 py-1 text-xs font-medium hover:border-ink" onClick={() => setFull(false)} aria-label="Close the calendar">
                    ✕ Close
                  </button>
                }
              />
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}

/**
 * v81: draws its children at the top of the app (inside .design-scope, so the redesign still styles them), not inside
 * a glass panel: a backdrop-filter on a panel would trap a pop-up inside it, under the page.
 */
function Portal({ children }: { children: React.ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(children, document.querySelector(".design-scope") ?? document.body);
}

function TaskCalendar({
  tasks,
  title,
  subtitle,
  showClient = false,
  onSpan,
  loading = false,
  error,
  extra,
  big = false,
}: {
  tasks: Task[];
  title: string;
  subtitle: string;
  showClient?: boolean;
  /** Told the days shown, so the tasks for them can be loaded. */
  onSpan?: (start: string, end: string) => void;
  loading?: boolean;
  error?: string;
  extra?: React.ReactNode;
  big?: boolean;
}) {
  const today = todayIst();
  const [mode, setMode] = useState<"month" | "range" | "day">("month");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [from, setFrom] = useState(() => weekStart(today));
  const [to, setTo] = useState(() => addDays(weekStart(today), 13));
  const [day, setDay] = useState(today);
  const [open, setOpen] = useState<string | null>(null);
  // v81: find by client name (or the task's name) on the all-clients calendar.
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? tasks.filter((t) => `${t.client?.name ?? ""} ${t.title}`.toLowerCase().includes(needle)) : tasks;
  }, [tasks, q]);

  const byDay = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of shown) m.set(t.date, [...(m.get(t.date) ?? []), t]);
    return m;
  }, [shown]);

  // The days shown: a month grid, the weeks covering the range, or one day (listed, no grid).
  const span = mode === "month" ? { start: `${month}-01`, end: addDays(`${addMonths(month, 1)}-01`, -1) } : mode === "range" ? { start: from <= to ? from : to, end: from <= to ? to : from } : { start: day, end: day };
  useEffect(() => {
    onSpan?.(span.start, span.end);
  }, [onSpan, span.start, span.end]);
  const cells: string[] = [];
  if (mode !== "day") for (let d = weekStart(span.start); d <= span.end || cells.length % 7 !== 0; d = addDays(d, 1)) cells.push(d);
  const inSpan = shown.filter((t) => t.date >= span.start && t.date <= span.end);
  const counts = { done: inSpan.filter((t) => groupOf(t.status) === "done").length, progress: inSpan.filter((t) => groupOf(t.status) === "progress").length, pending: inSpan.filter((t) => groupOf(t.status) === "pending").length };
  const maxDots = big ? 16 : 8;

  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      <PillGroup label="Calendar view">
        {(
          [
            ["month", "Month"],
            ["range", "Date range"],
            ["day", "Day"],
          ] as const
        ).map(([k, l]) => (
          <PillToggle key={k} active={mode === k} onClick={() => setMode(k)} className="h-7! px-3! text-xs!">
            {l}
          </PillToggle>
        ))}
      </PillGroup>
      {showClient && (
        <label className="relative w-56">
          <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search client name" aria-label="Search client name" className={`${designField} h-8! pl-8 text-xs`} data-testid="calendar-client-search" />
        </label>
      )}
      {extra}
    </div>
  );

  return (
    <Panel title={title} subtitle={subtitle} action={controls} flush>
      <div className={big ? "p-5" : "p-4"} data-testid="task-calendar">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          {mode === "month" && (
            <div className="flex items-center gap-2">
              <button type="button" className="rounded-full border border-border px-3 py-1 text-sm" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">
                ‹
              </button>
              <span className="min-w-36 text-center font-semibold">{monthName(month)}</span>
              <button type="button" className="rounded-full border border-border px-3 py-1 text-sm" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">
                ›
              </button>
              {month !== today.slice(0, 7) && (
                <button type="button" className="text-xs underline" onClick={() => setMonth(today.slice(0, 7))}>
                  This month
                </button>
              )}
            </div>
          )}
          {mode === "range" && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span className="w-40">
                <DesignDate className={designField} value={from} onChange={setFrom} aria-label="From" placeholder="From" rangeStart={from} rangeEnd={to} />
              </span>
              to
              <span className="w-40">
                <DesignDate className={designField} value={to} onChange={setTo} aria-label="To" placeholder="To" rangeStart={from} rangeEnd={to} />
              </span>
            </div>
          )}
          {mode === "day" && (
            <span className="w-44">
              <DesignDate className={designField} value={day} onChange={setDay} aria-label="Day" placeholder="Pick a day" />
            </span>
          )}
          <p className="flex flex-wrap items-center gap-3 text-xs">
            {loading && <span className="ui-loading text-ink-muted">Loading…</span>}
            {(["done", "progress", "pending"] as Group[]).map((g) => (
              <span key={g} className="inline-flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${GROUP[g].dot}`} />
                {GROUP[g].label} <span className="text-ink-muted">{counts[g]}</span>
              </span>
            ))}
          </p>
        </div>
        {error && (
          <p role="alert" className="mb-3 text-sm text-red">
            {error}
          </p>
        )}

        {mode === "day" ? (
          <TaskCards tasks={byDay.get(day) ?? []} showClient={showClient} empty={`No tasks on ${longDay(day)}.`} />
        ) : (
          <>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-ink-muted">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <span key={d} className="py-1">
                  {d}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {cells.map((d) => {
                const outside = d < span.start || d > span.end;
                const list = byDay.get(d) ?? [];
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={!list.length}
                    onClick={() => setOpen(d)}
                    title={list.length ? `${list.length} task${list.length === 1 ? "" : "s"} · ${shortDay(d)}` : shortDay(d)}
                    className={`flex flex-col items-start gap-1.5 rounded-xl border p-2 text-left transition-colors enabled:hover:border-ink ${big ? "min-h-28" : "min-h-16"} ${d === today ? "border-ink" : "border-border"} ${outside ? "opacity-35" : ""}`}
                    data-testid="calendar-day"
                  >
                    <span className={`text-xs ${d === today ? "font-bold" : "text-ink-muted"}`}>{Number(d.slice(8))}</span>
                    {list.length > 0 && (
                      <span className="flex flex-wrap gap-1">
                        {list.slice(0, maxDots).map((t) => (
                          <span key={t.id} className={`h-2.5 w-2.5 rounded-full ${GROUP[groupOf(t.status)].dot}`} aria-hidden />
                        ))}
                        {list.length > maxDots && <span className="text-[10px] leading-none text-ink-muted">+{list.length - maxDots}</span>}
                      </span>
                    )}
                    {big && list.length > 0 && <span className="text-[11px] text-ink-muted">{list.length} task{list.length === 1 ? "" : "s"}</span>}
                  </button>
                );
              })}
            </div>
            {!inSpan.length && !loading && <p className="mt-3 text-center text-sm text-ink-muted">No tasks in this period.</p>}
          </>
        )}
      </div>

      {/* v81: drawn at the top of the app, so the glass panel can't trap it under the page. */}
      {open && (
        <Portal>
          <ActionDialog open wide title={`${longDay(open)} · ${(byDay.get(open) ?? []).length} task${(byDay.get(open) ?? []).length === 1 ? "" : "s"}`} onClose={() => setOpen(null)} testId="calendar-day-popup">
            <TaskCards tasks={byDay.get(open) ?? []} showClient={showClient} empty="No tasks on this day." />
          </ActionDialog>
        </Portal>
      )}
    </Panel>
  );
}

/** A day's tasks, two to a row: the work, the client / project / deliverable, who does it, who gave it, its status. */
function TaskCards({ tasks, empty, showClient }: { tasks: Task[]; empty: string; showClient: boolean }) {
  if (!tasks.length) return <p className="py-4 text-center text-sm text-ink-muted">{empty}</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {tasks.map((t) => {
        const g = GROUP[groupOf(t.status)];
        return (
          <li key={t.id} className="flex flex-col gap-2 rounded-2xl border border-border p-3.5 text-sm">
            {/* v81: the client first, then the task, then its due date. */}
            <div className="flex items-start justify-between gap-2">
              {showClient && t.client ? (
                <Link href={`/team/clients/${t.client.id}`} className="min-w-0 truncate rounded-full bg-ui-accent-soft px-2.5 py-0.5 text-xs font-semibold hover:underline" title={t.client.name}>
                  {t.client.name}
                </Link>
              ) : (
                <span />
              )}
              <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${g.pill}`}>
                <span className={`h-2 w-2 rounded-full ${g.dot}`} />
                {STEP[t.status] ?? g.label}
              </span>
            </div>
            <Link href={`/team/tasks/${t.id}`} className="line-clamp-2 font-semibold hover:underline" title={t.title}>
              {t.title}
            </Link>
            <p className={`text-xs ${t.overdue ? "font-semibold text-red" : "text-ink-muted"}`}>
              Due {shortDay(t.date)}
              {t.overdue ? " · Overdue" : ""}
            </p>
            <dl className="grid grid-cols-[6.5rem_1fr] gap-x-2 gap-y-1 text-xs">
              <dt className="text-ink-muted">Assigned to</dt>
              <dd className="truncate">{t.owner ?? "Not assigned yet"}</dd>
              <dt className="text-ink-muted">Assigned by</dt>
              <dd className="truncate">{t.assignedBy ?? (t.owner ? "Self task" : "—")}</dd>
              {(t.serviceName || t.deliverable) && (
                <>
                  <dt className="text-ink-muted">Work</dt>
                  <dd className="line-clamp-2">{[t.serviceName, t.deliverable].filter(Boolean).join(" · ")}</dd>
                </>
              )}
            </dl>
            {t.priority !== "normal" && <p className={`text-xs font-medium ${t.priority === "urgent" ? "text-red" : "text-ink-muted"}`}>{t.priority[0]!.toUpperCase() + t.priority.slice(1)} priority</p>}
          </li>
        );
      })}
    </ul>
  );
}
