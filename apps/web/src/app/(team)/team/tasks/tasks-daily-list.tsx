"use client";

/**
 * v75/v76 Tasks: one list, day by day (no board), in Hari's v54 design (task-design.tsx: glass panels, pills, stat
 * tiles, status pills, initials, his search / Views / Export CSV toolbar and the glass Filters card). With the redesign
 * switched off (REDESIGN=off) the same page shows in the classic look.
 *
 * "+ Add task": write every task (Client work or Internal, client, priority), then pick the day (Today, Tomorrow or a
 * date on the calendar) and the QC reviewer. "+ Extra task for today": an urgent task that came in; it starts now and
 * asks to pause what's in progress. Managers also "Assign to someone" from Add task.
 * Each row: #, the task (self-assigned or assigned by), client or Internal, the person (Everything I can see), priority,
 * status (To do · In progress · Paused with its reason · Waiting for QC reviewer · Completed · Overdue), QC reviewer.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { taskFlowStatusLabels, type CoreTaskRow } from "@bmu/shared";
import { Badge } from "@/components/ui";
import { TaskExportDialog, type ExportColumn } from "@/components/actions/tasks/task-export-dialog";
import { FilterPanel } from "@/components/filter-panel";
import { api } from "@/lib/api";
import { useActions } from "@/components/actions/actions-provider";
import { Panel } from "@/components/dash";
import { AddTaskDialog, PRIORITY_LABELS, type TaskPriority } from "@/components/actions/tasks/task-day-plan-dialog";
import { PauseDialog, useStartWork } from "@/components/actions/tasks/task-pause-dialog";
import { DesignDate } from "@/components/tasks/design-date";
import { DesignSelect } from "@/components/tasks/design-select";
import { DesignPage, designField, designGlass, InitialsAvatar, PillGroup, PillToggle, PrimaryPill, softPill, StatTile, StatusPill } from "@/components/tasks/task-design";

const ASSIGN_ROLES = ["founder", "admin", "am_lead", "department_head", "account_manager", "strategist"];

const istDay = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
const todayIst = () => istDay(new Date().toISOString());
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const dayFmt = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const timeFmt = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const dayLabel = (ymd: string, today: string) => {
  const d = dayFmt.format(new Date(`${ymd}T00:00:00Z`));
  if (ymd === today) return { main: "Today", sub: d };
  if (ymd === addDays(today, 1)) return { main: "Tomorrow", sub: d };
  if (ymd === addDays(today, -1)) return { main: "Yesterday", sub: d };
  return { main: d, sub: "" };
};

/**
 * v76 views: My tasks (what I added for myself, and work waiting for my QC check) · Assigned to me (given by a Client
 * Manager, Department Head, the Founder…) · Team tasks (only for those who follow others' work).
 */
type View = "all" | "mine" | "assigned" | "review";
const VIEW_LABELS: Record<View, string> = { all: "all your tasks", mine: "your own tasks", assigned: "tasks assigned to you", review: "work you review" };
/** v84: someone else's work that names me as its QC reviewer (coming my way, or waiting for my check). */
const iReview = (t: CoreTaskRow, meId: string) => t.qc?.reviewer?.id === meId && t.owner?.id !== meId;
/**
 * v77: All tasks = My tasks + Assigned to me. My tasks: what I added for myself (and work waiting for my QC check).
 * v84: To review: everyone's work I am the QC reviewer for, from the moment it is added (not only once it is sent).
 */
const inView = (t: CoreTaskRow, view: View, meId: string) =>
  view === "review" ? iReview(t, meId) : view === "all" ? t.owner?.id === meId || !!t.qc?.mineToReview : view === "mine" ? (t.owner?.id === meId && !t.assignedBy) || !!t.qc?.mineToReview : t.owner?.id === meId && !!t.assignedBy;
/** The work type column: self task, or who assigned it. */
const workType = (t: CoreTaskRow) => (t.assignedBy ? "Assigned" : "Self task");
type Filters = { q: string; view: View; show: "open" | "completed"; clientId: string; ownerId: string; status: string; day: string };
const EMPTY: Filters = { q: "", view: "all", show: "open", clientId: "", ownerId: "", status: "", day: "" };
const STATUS_OPTIONS: [string, string][] = [
  ["todo", "To do"],
  ["in_progress", "In progress"],
  ["blocked", "Paused"],
  ["in_qc", "Waiting for QC reviewer"],
  ["to_check", "Waiting for my check"],
  ["overdue", "Overdue"],
  ["done", "Done"],
];
const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

/** The status a row shows: overdue first, then the reviewer's own "check this", then the plain status. */
export function flowStatus(t: Pick<CoreTaskRow, "status" | "overdue" | "qc">): { pill: string; label: string; tone: "neutral" | "green" | "amber" | "red" | "dark" } {
  if (t.overdue) return { pill: "blocked", label: `Overdue · ${t.status === "todo" ? "To do" : taskFlowStatusLabels[t.status]}`, tone: "red" };
  if (t.status === "in_qc" && t.qc?.mineToReview) return { pill: "waiting", label: "QC for you", tone: "amber" };
  // Paused waits (amber), it isn't a problem (Hari's coral "blocked" pill is kept for overdue).
  const pill = t.status === "blocked" ? "waiting" : t.status;
  const tone = t.status === "done" ? "green" : t.status === "blocked" || t.status === "in_qc" ? "amber" : t.status === "in_progress" ? "dark" : "neutral";
  return { pill, label: t.status === "todo" ? "To do" : taskFlowStatusLabels[t.status], tone };
}

/** Priority as a small pill: urgent in coral, high in amber, the rest soft. */
function PriorityPill({ priority, redesign }: { priority: string; redesign: boolean }) {
  const label = PRIORITY_LABELS[priority as TaskPriority] ?? priority;
  if (!redesign) return <Badge tone={priority === "urgent" ? "red" : priority === "high" ? "amber" : "neutral"}>{label}</Badge>;
  const bg = priority === "urgent" ? "bg-ui-status-blocked" : priority === "high" ? "bg-ui-status-waiting" : "bg-ui-status-todo";
  return <span className={`design-status-pill inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-ink ${bg}`}>{label}</span>;
}

export function TasksDailyList({ redesign = true }: { redesign?: boolean }) {
  const { me, notify, openNew, canNew, version, changed } = useActions();
  const router = useRouter();
  const canAssign = canNew("task") && me.roles.some((r) => ASSIGN_ROLES.includes(r));
  const [f, setFilters] = useState<Filters>(EMPTY);
  const set = (patch: Partial<Filters>) => setFilters((x) => ({ ...x, ...patch }));
  const [rows, setRows] = useState<CoreTaskRow[]>();
  const [error, setError] = useState<string>();
  const [n, setN] = useState(0);
  const [adding, setAdding] = useState<null | "plan" | "extra">(null);
  const [pausing, setPausing] = useState<CoreTaskRow>();
  const [exporting, setExporting] = useState(false);
  const reload = () => setN((x) => x + 1);
  const done = (message: string, undo?: Parameters<typeof notify>[1]) => {
    notify(message, undo ?? null);
    reload();
    changed();
  };
  const start = useStartWork(
    (m, u) => done(m, u),
    (m) => notify(m, null, "error"),
  );

  const completed = f.show === "completed" || f.status === "done";
  useEffect(() => {
    let live = true;
    // v84: my own work, plus others' work I am the QC reviewer for (the To review tab).
    const c = completed ? "1" : undefined;
    Promise.all([api.coreTasks.query({ scope: "mine", completed: c }), api.coreTasks.query({ scope: "review", completed: c })])
      .then(([mine, review]) => {
        if (!live) return;
        setRows([...new Map([...mine, ...review].map((t) => [t.id, t])).values()]);
        setError(undefined);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [completed, version, n]);

  const today = todayIst();
  const all = useMemo(
    () =>
      (rows ?? []).filter((t) => {
        if (!(t.kind === "work" || t.kind === "planning" || t.qc?.mineToReview || iReview(t, me.id)) || t.status === "cancelled") return false;
        return inView(t, f.view, me.id);
      }),
    [rows, f.view, me.id],
  );
  // v84: open work coming my way as QC reviewer (the To review count).
  const reviewCount = useMemo(() => (rows ?? []).filter((t) => iReview(t, me.id) && t.status !== "done" && t.status !== "cancelled").length, [rows, me.id]);
  // At a glance: In progress · Overdue · Waiting for QC · Done.
  const counts = useMemo(
    () => ({
      in_progress: all.filter((t) => t.status === "in_progress" && !t.overdue).length,
      overdue: all.filter((t) => t.overdue).length,
      in_qc: all.filter((t) => t.status === "in_qc").length,
      done: all.filter((t) => t.status === "done").length,
    }),
    [all],
  );
  const clients = useMemo(() => [...new Map(all.filter((t) => t.client).map((t) => [t.client!.id, t.client!.name])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [all]);

  const shown = all.filter((t) => {
    if (f.status === "overdue" && !t.overdue) return false;
    if (f.status === "to_check" && !t.qc?.mineToReview) return false;
    if (f.status && !["overdue", "to_check"].includes(f.status) && t.status !== f.status) return false;
    if (f.clientId && (f.clientId === "internal" ? !t.isInternal : t.client?.id !== f.clientId)) return false;
    if (f.ownerId && t.owner?.id !== f.ownerId) return false;
    if (f.day && (!t.deadline || istDay(t.deadline) !== f.day)) return false;
    if (f.q.trim() && !`${t.title} ${t.client?.name ?? ""} ${t.owner?.name ?? ""}`.toLowerCase().includes(f.q.trim().toLowerCase())) return false;
    return true;
  });

  // Day groups: today first, then the days ahead, then earlier days (newest first), then work with no date.
  // Inside a day: urgent first, then high, normal, low.
  const groups = useMemo(() => {
    const m = new Map<string, CoreTaskRow[]>();
    for (const t of shown) {
      const k = t.deadline ? istDay(t.deadline) : "none";
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    for (const list of m.values()) list.sort((a, b) => (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2));
    const rank = (k: string) => (k === "none" ? [3, 0] : k === today ? [0, 0] : k > today ? [1, Date.parse(k)] : [2, -Date.parse(k)]);
    return [...m.entries()].sort((a, b) => {
      const [ga, va] = rank(a[0]);
      const [gb, vb] = rank(b[0]);
      return ga - gb || va - vb;
    });
  }, [shown, today]);

  const active = [f.clientId, f.ownerId, f.status, f.day, f.show !== "open" ? "x" : ""].filter(Boolean).length;
  const filtered = active > 0 || !!f.q;
  // v77: what the export file holds.
  const exportColumns: ExportColumn[] = [
    { header: "Date", value: (r) => (r.deadline ? istDay(r.deadline) : "") },
    { header: "Task", value: (r) => r.title },
    { header: "Type", value: (r) => workType(r) },
    { header: "Assigned by", value: (r) => r.assignedBy ?? "" },
    { header: "Client", value: (r) => r.client?.name ?? (r.isInternal ? "Internal" : "") },
    { header: "Person", value: (r) => r.owner?.name },
    { header: "Priority", value: (r) => PRIORITY_LABELS[r.priority as TaskPriority] ?? r.priority },
    { header: "Status", value: (r) => flowStatus(r).label },
    { header: "Paused because", value: (r) => (r.status === "blocked" ? r.blockedReason : "") },
    { header: "QC reviewer", value: (r) => r.qc?.reviewer?.name },
  ];

  return (
    <Page redesign={redesign}>
      <header className="tasks-page-header flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="design-heading-fill text-3xl font-bold tracking-tight sm:text-4xl">Tasks</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-muted">Add your tasks for the day, keep each one&apos;s status up to date, and send finished work to your QC reviewer.</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <PrimaryPill onClick={() => setAdding("plan")} data-testid="add-task">
              <span aria-hidden className="text-base leading-none">+</span> Add task
            </PrimaryPill>
            <button type="button" className={softPill} onClick={() => setAdding("extra")} data-testid="extra-task">
              <span aria-hidden className="text-base leading-none">+</span> Extra task for today
            </button>
          </div>
        </div>
        {/* At a glance: Hari's big numbers beside the title (each number is also a filter). */}
        <div className="tasks-stat-row grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-[repeat(4,auto)]" data-testid="tasks-stats">
          {(
            [
              ["in_progress", "In progress", counts.in_progress, "default"],
              ["overdue", "Overdue", counts.overdue, counts.overdue ? "warn" : "default"],
              ["in_qc", "Waiting for QC", counts.in_qc, "default"],
              ["done", "Done", counts.done, "default"],
            ] as [string, string, number, "default" | "warn"][]
          ).map(([k, label, v, tone]) => (
            <button key={k} type="button" onClick={() => set({ status: f.status === k ? "" : k })} aria-pressed={f.status === k} title={f.status === k ? "Show all" : `Show only ${label}`} className={`tasks-stat-button text-left ${f.status === k ? "tasks-stat-button-on" : ""}`}>
              <StatTile value={v} label={label} tone={tone} testId={`tasks-stat-${k}`} />
            </button>
          ))}
        </div>
      </header>

      {/* Toolbar: search, whose tasks, Views, Export CSV (Hari's Tasks toolbar, without Board / List). */}
      <div className="tasks-toolbar mt-7 flex flex-wrap items-center gap-2">
        <label className="relative w-full sm:w-64">
          <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-ink-muted" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search tasks" aria-label="Search tasks" className={`${designField} pl-10 shadow-[var(--ui-card-shadow)]`} />
        </label>
        <PillGroup label="Whose tasks">
          <PillToggle active={f.view === "all"} onClick={() => set({ view: "all", ownerId: "" })} data-testid="view-all">
            All tasks
          </PillToggle>
          <PillToggle active={f.view === "mine"} onClick={() => set({ view: "mine", ownerId: "" })} data-testid="view-mine">
            My tasks
          </PillToggle>
          <PillToggle active={f.view === "assigned"} onClick={() => set({ view: "assigned", ownerId: "" })} data-testid="view-assigned">
            Assigned to me
          </PillToggle>
          {/* v84: shown once someone has picked me as a QC reviewer. */}
          {(f.view === "review" || reviewCount > 0) && (
            <PillToggle active={f.view === "review"} onClick={() => set({ view: "review", ownerId: "" })} data-testid="view-review">
              To review{reviewCount > 0 ? ` (${reviewCount})` : ""}
            </PillToggle>
          )}
        </PillGroup>
        {/* v77: export by week, month, or start and end date. */}
        <button type="button" className="csv-button border border-border px-3 py-1.5 text-sm text-ink-muted hover:text-ink" onClick={() => setExporting(true)} data-testid="task-export">
          <span aria-hidden className="csv-button-icon">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10" />
            </svg>
          </span>
          Export CSV
        </button>
      </div>

      {/* Filters: Hari's glass card. */}
      <FilterPanel active={active} className="tasks-filter-card design-glass-panel mt-4 mb-5 overflow-hidden rounded-3xl! [&>p]:px-5 [&>p]:pt-4 [&>div]:px-5 [&>div]:pb-5" testId="task-filters">
        <Select redesign={redesign} value={f.show} onChange={(v) => set({ show: v as Filters["show"] })} label="Show">
          <option value="open">Open and recent</option>
          <option value="completed">Completed (all time)</option>
        </Select>
        <Select redesign={redesign} value={f.clientId} onChange={(v) => set({ clientId: v })} label="Client">
          <option value="">Client</option>
          <option value="internal">Internal work</option>
          {clients.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        <Select redesign={redesign} value={f.status} onChange={(v) => set({ status: v })} label="Status">
          <option value="">Any status</option>
          {STATUS_OPTIONS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        {/* Date: just the field ("Select date"), no label (Hari, 3 Dec 2026). */}
        {redesign ? (
          <DesignDate className={designField} value={f.day} onChange={(v) => set({ day: v })} aria-label="Date" title="Tasks for this day" />
        ) : (
          <input type="date" className="w-full border border-border bg-surface-raised px-2 py-1.5 text-sm" value={f.day} onChange={(e) => set({ day: e.target.value })} aria-label="Date" title="Date" />
        )}
        {active > 0 && (
          <button type="button" className="link-plain self-center text-left text-xs font-medium text-ink underline" onClick={() => setFilters((x) => ({ ...EMPTY, q: x.q, view: x.view }))}>
            Clear filters
          </button>
        )}
      </FilterPanel>

      {error && (
        <p role="alert" className="mb-4 rounded-2xl border border-ui-danger/40 bg-ui-status-blocked px-4 py-3 text-sm text-ink">
          {error}{" "}
          <button type="button" className="font-medium underline" onClick={reload}>
            Try again
          </button>
        </p>
      )}
      {!rows && !error && <p className="ui-loading py-10 text-center text-sm text-ink-muted">Loading tasks…</p>}
      {rows && groups.length === 0 && (
        <div className={`${designGlass} tasks-empty-state flex flex-col items-center px-4 py-14 text-center text-sm`} data-testid="tasks-empty">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-ui-accent-soft text-ink" aria-hidden>
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="4" width="16" height="16" rx="4" />
              <path d="m8.5 12 2.5 2.5 4.5-5" />
            </svg>
          </span>
          <p className="text-ink-muted">{filtered ? "No tasks match these filters." : "No tasks yet. Add what you'll work on today."}</p>
          {!filtered && (
            <PrimaryPill className="mt-4" onClick={() => setAdding("plan")}>
              <span aria-hidden className="text-base leading-none">+</span> Add task
            </PrimaryPill>
          )}
        </div>
      )}

      <div className="space-y-7">
        {groups.map(([k, list]) => {
          const label = k === "none" ? { main: "No date", sub: "" } : dayLabel(k, today);
          return (
            // Each day is a glossy dashboard panel (components/dash Panel: .dash-panel glass, big rounded corners).
            <Panel
              key={k}
              flush
              className="tasks-day-panel overflow-hidden"
              title={label.main}
              subtitle={[label.sub, `${list.length} task${list.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
              action={
                k === today ? (
                  <button type="button" className={`${softPill} h-8! px-3! text-xs!`} onClick={() => setAdding("extra")}>
                    + Extra task
                  </button>
                ) : undefined
              }
            >
              <div className={`tasks-list-table ${TABLE}`}>
                {/* Column names: the header and every row share one grid (subgrid), so each heading sits over its column. */}
                <div className={`hidden items-center border-b border-ui-card-border px-5 py-3 text-xs font-medium tracking-wide text-ink-muted uppercase ${ROW}`}>
                  <span>T.No</span>
                  <span>Task</span>
                  <span>Type</span>
                  <span>Client</span>
                  <span>Priority</span>
                  <span>Status</span>
                  <span>QC reviewer</span>
                  <span className="text-right">Action</span>
                </div>
                <ul className={ROW}>
                  {list.map((t, i) => (
                    <TaskLine key={t.id} t={t} n={i + 1} mine={t.owner?.id === me.id} onOpen={() => router.push(`/team/tasks/${t.id}`)} onStart={() => start.begin(t)} onPause={() => setPausing(t)} busy={start.busy} redesign={redesign} />
                  ))}
                </ul>
              </div>
            </Panel>
          );
        })}
      </div>

      {adding && (
        <AddTaskDialog
          mode={adding}
          redesign={redesign}
          canAssign={canAssign}
          onAssign={() => {
            setAdding(null);
            // Straight to the assign form (the "+ New → Task" chooser is skipped).
            openNew("task", { assign: "1" }, () => reload());
          }}
          onClose={() => setAdding(null)}
          onSaved={(m, added) => {
            const wasExtra = adding === "extra";
            setAdding(null);
            setFilters((x) => ({ ...x, day: "", status: "", show: "open" }));
            done(m);
            // An extra task for today starts now: ask to pause what's in progress.
            if (wasExtra && added.ids[0]) void start.begin({ id: added.ids[0], title: added.titles[0] ?? "the new task" }, true);
          }}
        />
      )}
      {pausing && (
        <PauseDialog
          task={pausing}
          onClose={() => setPausing(undefined)}
          onDone={(m, u) => {
            setPausing(undefined);
            done(m, u);
          }}
        />
      )}
      {start.dialog}
      {exporting && <TaskExportDialog redesign={redesign} columns={exportColumns} keep={(t) => (t.kind === "work" || t.kind === "planning" || !!t.qc?.mineToReview) && t.status !== "cancelled" && inView(t, f.view, me.id)} viewLabel={VIEW_LABELS[f.view]} onClose={() => setExporting(false)} />}
    </Page>
  );
}

/** Hari's page wrapper in the new look; a plain one in the classic look. */
function Page({ redesign, children }: { redesign: boolean; children: ReactNode }) {
  return redesign ? <DesignPage testId="tasks-daily">{children}</DesignPage> : <div data-testid="tasks-daily">{children}</div>;
}

/** Hari's glass dropdown in the new look; a plain <select> in the classic look. */
function Select({ redesign, value, onChange, label, children }: { redesign: boolean; value: string; onChange: (v: string) => void; label: string; children: ReactNode }) {
  return redesign ? (
    <DesignSelect className={designField} value={value} onChange={onChange} aria-label={label}>
      {children}
    </DesignSelect>
  ) : (
    <select className="w-full border border-border bg-surface-raised px-2 py-1.5 text-sm" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {children}
    </select>
  );
}

/**
 * v76: one grid for the column names and every row, with fixed widths, so each heading sits exactly over its column:
 * # · Task (takes the room left) · Client · Priority · Status · QC reviewer · Action.
 */
// v77: # · Task · Type · Client · Priority · Status · QC reviewer · Action, with even room between them (gap-6).
// v77: # · Task · Type · Client · Priority · Status · QC reviewer · Action. Shown as a table only on wide screens (xl), where every
// column fits inside the panel; narrower screens get the task cards. Columns stretch with the room; gaps widen on very wide screens.
// One view, no scroll bar: the short columns are sized to what they hold (Status fits "Waiting for QC reviewer"), and Task and
// Client share the rest and can shrink (long names wrap), so the row always fits inside the panel.
// v78: one grid per day: every column is as wide as its widest entry, with the same space (gap-x) between all of them;
// Task takes whatever room is left. Header, list and each row are subgrids of it, so they all line up. No scroll bar.
// Hari, 3 Dec 2026: the same column widths on every day card, so Type, Client, Priority, Status… line up from one day
// to the next (auto widths made each day's columns sit in a different place). Task takes the room that is left.
// Hari, 18 Dec: on 1280–1400px laptops the fixed widths were wider than the card, so Action was cut off. Client and
// QC reviewer may now shrink a little (Client up to 10rem, QC reviewer up to 7rem as before), with smaller gaps until 2xl.
// Widths still depend only on the card's width, so every day card lines up the same.
const TABLE = "xl:grid xl:grid-cols-[2.75rem_minmax(8rem,1fr)_6.5rem_minmax(6rem,10rem)_5.5rem_9.5rem_minmax(6rem,7rem)_5.5rem] xl:gap-x-3 2xl:gap-x-4";
const ROW = "xl:col-span-full xl:grid xl:grid-cols-subgrid";

function TaskLine({ t, n, mine, onOpen, onStart, onPause, busy, redesign }: { t: CoreTaskRow; n: number; mine: boolean; onOpen: () => void; onStart: () => void; onPause: () => void; busy: boolean; redesign: boolean }) {
  const action: { label: string; run: () => void; primary: boolean } | null = !mine
    ? t.qc?.mineToReview
      ? { label: "Check", run: onOpen, primary: true }
      : null
    : t.status === "todo"
      ? { label: "Start", run: onStart, primary: true }
      : t.status === "blocked"
        ? { label: "Resume", run: onStart, primary: true }
        : t.status === "in_progress"
          ? { label: "Pause", run: onPause, primary: false }
          : null;
  const s = flowStatus(t);
  // Hari, 18 Dec: on a smaller laptop "Overdue · Waiting for QC reviewer" ran into the QC reviewer column. Now the pill may
  // take a second line, but only after the "·" (each part keeps its words together), and only when the column is too narrow.
  const label = s.label
    .split(" · ")
    .map((part) => part.replace(/ /g, "\u00a0"))
    .join("\u00a0· ");
  const pill = redesign ? <StatusPill status={s.pill} label={label} /> : <Badge tone={s.tone}>{label}</Badge>;
  const client = t.client?.name ?? "Internal";
  const button = action ? (
    action.primary ? (
      <PrimaryPill
        disabled={busy}
        className="h-8! px-4! text-xs!"
        onClick={(e) => {
          e.stopPropagation();
          action.run();
        }}
      >
        {action.label}
      </PrimaryPill>
    ) : (
      <button
        type="button"
        disabled={busy}
        onClick={(e) => {
          e.stopPropagation();
          action.run();
        }}
        className={`${softPill} h-8! px-4! text-xs!`}
      >
        {action.label}
      </button>
    )
  ) : null;
  const note =
    t.status === "blocked" && t.blockedReason ? (
      <p className="mt-1 truncate text-xs text-ink-muted" title={t.blockedReason}>
        {t.pausedAt ? `${timeFmt.format(new Date(t.pausedAt))} · ` : ""}
        {t.blockedReason}
      </p>
    ) : t.qc?.state === "failed" && t.status === "in_progress" ? (
      <p className="mt-1 truncate text-xs text-ui-danger" title={t.qc.note ?? undefined}>
        Rework: {t.qc.note}
      </p>
    ) : null;
  const title = (
    <>
      <a href={`/team/tasks/${t.id}`} onClick={(e) => e.preventDefault()} className="font-medium text-ink hover:underline">
        {t.title}
      </a>
      {/* Phone only: on the desktop the Type column says it. */}
      <p className="mt-0.5 text-xs text-ink-muted xl:hidden">{t.assignedBy ? `Assigned by ${t.assignedBy}` : "Self task"}</p>
    </>
  );
  const type = (
    <span className="min-w-0 max-w-[9rem]">
      <span className={`design-status-pill inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-ink ${t.assignedBy ? "bg-ui-status-progress" : "bg-ui-status-todo"}`}>{workType(t)}</span>
      {t.assignedBy && (
        <span className="mt-1 block truncate text-xs text-ink-muted" title={`Assigned by ${t.assignedBy}`}>
          by {t.assignedBy}
        </span>
      )}
    </span>
  );

  return (
    <li className={`tasks-list-row cursor-pointer border-b border-ui-card-border text-sm transition-colors last:border-b-0 hover:bg-ui-accent-soft/40 ${ROW}`} onClick={onOpen} data-testid="task-line">
      {/* Desktop: the columns. */}
      <div className={`hidden items-center px-5 py-3 ${ROW}`}>
        <span className="text-xs text-ink-muted tabular-nums">{n}.</span>
        <div className="min-w-0">{title}</div>
        {type}
        <span className="line-clamp-2 min-w-0 max-w-[13rem] text-ink-muted" title={client}>
          {client}
        </span>
        <span>
          <PriorityPill priority={t.priority} redesign={redesign} />
        </span>
        <div className="tasks-list-status-cell min-w-0 max-w-[12rem]">
          {pill}
          {note}
        </div>
        <span className="flex min-w-0 max-w-[11rem] items-center gap-2">
          {t.qc?.reviewer ? (
            <>
              <InitialsAvatar name={t.qc.reviewer.name} />
              <span className="truncate" title={t.qc.reviewer.name}>
                {t.qc.reviewer.name}
              </span>
            </>
          ) : (
            <span className="text-ink-muted">—</span>
          )}
        </span>
        <span className="flex justify-end">{button}</span>
      </div>

      {/* Phone: a small card. */}
      <div className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-x-2 gap-y-2 px-4 py-3 xl:hidden">
        <span className="pt-0.5 text-xs text-ink-muted">{n}.</span>
        <div className="min-w-0">{title}</div>
        <span className="tasks-list-status-cell max-w-[10rem] justify-self-end text-right">{pill}</span>
        <div className="col-span-2 col-start-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
          <span>{client}</span>
          <PriorityPill priority={t.priority} redesign={redesign} />
          {t.qc?.reviewer && <span>QC: {t.qc.reviewer.name}</span>}
          {note && <span className="w-full">{note}</span>}
        </div>
        <span className="col-start-3 row-start-2 self-end">{button}</span>
      </div>
    </li>
  );
}
