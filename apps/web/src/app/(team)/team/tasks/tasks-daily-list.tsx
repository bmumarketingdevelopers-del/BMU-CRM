"use client";

/**
 * v75 Tasks: a plain list, day by day (no board).
 *
 * Two kinds of task: My work (self-assigned, added a whole day at once) and work assigned by someone (Founder, Client
 * Manager, Department Head…). Each row: the work, self / assigned by, client or Internal, the person, status (In
 * progress · Paused with its reason · Waiting for QC reviewer · Completed · Not started · Overdue) and the QC reviewer.
 * Click a row to open it: attach the work, send it to the QC reviewer, see every step with its time.
 *
 * The Founder, Branch Managers, Department Heads and Client Managers switch to "Team" to follow everyone's work.
 */
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { taskFlowStatusLabels, type CoreTaskRow, type TaskStatus } from "@bmu/shared";
import { Badge, PageTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { useActions } from "@/components/actions/actions-provider";
import { DayPlanDialog, NewTaskChooser } from "@/components/actions/tasks/task-day-plan-dialog";
import { PauseDialog, useStartWork } from "@/components/actions/tasks/task-pause-dialog";

const ASSIGN_ROLES = ["founder", "admin", "am_lead", "department_head", "account_manager", "strategist"];
const TEAM_ROLES = ["founder", "admin", "am_lead", "department_head", "account_manager", "strategist"];

const istDay = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
const todayIst = () => istDay(new Date().toISOString());
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const dayFmt = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const timeFmt = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const dayLabel = (ymd: string, today: string) => {
  const d = dayFmt.format(new Date(`${ymd}T00:00:00Z`));
  if (ymd === today) return `Today · ${d}`;
  if (ymd === addDays(today, 1)) return `Tomorrow · ${d}`;
  if (ymd === addDays(today, -1)) return `Yesterday · ${d}`;
  return d;
};

type StatusFilter = "" | "todo" | "in_progress" | "blocked" | "in_qc" | "done" | "overdue" | "to_check";
const STATUS_CHIPS: { key: StatusFilter; label: string }[] = [
  { key: "", label: "All" },
  { key: "in_progress", label: "In progress" },
  { key: "blocked", label: "Paused" },
  { key: "in_qc", label: "Waiting for QC" },
  { key: "overdue", label: "Overdue" },
  { key: "todo", label: "Not started" },
  { key: "done", label: "Completed" },
];

export function statusTone(t: Pick<CoreTaskRow, "status" | "overdue">): "neutral" | "green" | "amber" | "red" | "dark" {
  if (t.overdue) return "red";
  return t.status === "done" ? "green" : t.status === "blocked" || t.status === "in_qc" ? "amber" : t.status === "in_progress" ? "dark" : "neutral";
}
export const statusText = (t: Pick<CoreTaskRow, "status" | "overdue" | "qc">) => (t.overdue ? `Overdue · ${taskFlowStatusLabels[t.status]}` : t.status === "in_qc" && t.qc?.mineToReview ? "Waiting for your check" : taskFlowStatusLabels[t.status]);

export function TasksDailyList() {
  const { me, notify, openNew, canNew, version, changed } = useActions();
  const router = useRouter();
  const canTeam = me.roles.some((r) => TEAM_ROLES.includes(r));
  const canAssign = canNew("task") && me.roles.some((r) => ASSIGN_ROLES.includes(r));
  const [scope, setScope] = useState<"mine" | "team">("mine");
  const [status, setStatus] = useState<StatusFilter>("");
  const [q, setQ] = useState("");
  const [clientId, setClientId] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [day, setDay] = useState("");
  const [rows, setRows] = useState<CoreTaskRow[]>();
  const [error, setError] = useState<string>();
  const [n, setN] = useState(0);
  const [panel, setPanel] = useState<null | "choose" | { plan: string }>(null);
  const [pausing, setPausing] = useState<CoreTaskRow>();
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

  const completed = status === "done";
  useEffect(() => {
    let live = true;
    api.coreTasks
      .query({ scope, completed: completed ? "1" : undefined })
      .then((r) => {
        if (!live) return;
        setRows(r);
        setError(undefined);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [scope, completed, version, n]);

  const today = todayIst();
  const all = useMemo(() => (rows ?? []).filter((t) => t.kind === "work" || t.kind === "planning" || t.qc?.mineToReview), [rows]);
  const counts = useMemo(
    () => ({
      in_progress: all.filter((t) => t.status === "in_progress" && !t.overdue).length,
      blocked: all.filter((t) => t.status === "blocked").length,
      in_qc: all.filter((t) => t.status === "in_qc").length,
      overdue: all.filter((t) => t.overdue).length,
      to_check: all.filter((t) => t.qc?.mineToReview).length,
    }),
    [all],
  );
  const clients = useMemo(() => [...new Map(all.filter((t) => t.client).map((t) => [t.client!.id, t.client!.name])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [all]);
  const owners = useMemo(() => [...new Map(all.filter((t) => t.owner).map((t) => [t.owner!.id, t.owner!.name])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [all]);

  const shown = all.filter((t) => {
    if (status === "overdue" && !t.overdue) return false;
    if (status === "to_check" && !t.qc?.mineToReview) return false;
    if (status && !["overdue", "to_check", "done"].includes(status) && t.status !== status) return false;
    if (status === "" && t.status === "cancelled") return false;
    if (clientId && (clientId === "internal" ? !t.isInternal : t.client?.id !== clientId)) return false;
    if (ownerId && t.owner?.id !== ownerId) return false;
    if (day && (!t.deadline || istDay(t.deadline) !== day)) return false;
    if (q.trim() && !`${t.title} ${t.client?.name ?? ""} ${t.owner?.name ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())) return false;
    return true;
  });

  // Day groups: today first, then the days ahead, then earlier days (newest first), then work with no date.
  const groups = useMemo(() => {
    const m = new Map<string, CoreTaskRow[]>();
    for (const t of shown) {
      const k = t.deadline ? istDay(t.deadline) : "none";
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    const rank = (k: string) => (k === "none" ? [3, 0] : k === today ? [0, 0] : k > today ? [1, Date.parse(k)] : [2, -Date.parse(k)]);
    return [...m.entries()].sort((a, b) => {
      const [ga, va] = rank(a[0]);
      const [gb, vb] = rank(b[0]);
      return ga - gb || va - vb;
    });
  }, [shown, today]);

  const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${on ? "border-charcoal bg-charcoal text-ivory" : "border-border hover:border-ink"}`;
  const filtered = !!(q || clientId || ownerId || day || status);

  return (
    <div data-testid="tasks-daily">
      <PageTitle
        title="Tasks"
        subtitle="Add your work for the day, keep each task's status up to date, and send finished work to your QC reviewer."
        action={
          <button type="button" className="bg-charcoal px-4 py-2 text-sm font-medium text-ivory" onClick={() => setPanel("choose")} data-testid="new-task">
            + New task
          </button>
        }
      />

      {/* At a glance */}
      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {(
          [
            ["in_progress", "In progress", counts.in_progress],
            ["blocked", "Paused", counts.blocked],
            ["in_qc", "Waiting for QC", counts.in_qc],
            ["overdue", "Overdue", counts.overdue],
            ["to_check", "For me to check", counts.to_check],
          ] as [StatusFilter, string, number][]
        ).map(([k, label, v]) => (
          <button key={k} type="button" onClick={() => setStatus(status === k ? "" : k)} className={`border px-3 py-2 text-left ${status === k ? "border-charcoal" : "border-border"} ${k === "overdue" && v ? "bg-red/5" : "bg-surface-raised"}`} data-testid={`tasks-count-${k}`}>
            <span className={`block text-2xl font-semibold tabular-nums ${k === "overdue" && v ? "text-red" : ""}`}>{v}</span>
            <span className="text-xs text-ink-muted">{label}</span>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {canTeam && (
          <span className="inline-flex overflow-hidden rounded-full border border-border" role="group" aria-label="Whose tasks">
            {(["mine", "team"] as const).map((s) => (
              <button key={s} type="button" onClick={() => setScope(s)} aria-pressed={scope === s} className={`px-3 py-1.5 text-xs font-medium ${scope === s ? "bg-charcoal text-ivory" : "text-ink-muted hover:text-ink"}`}>
                {s === "mine" ? "My tasks" : "Team tasks"}
              </button>
            ))}
          </span>
        )}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks" aria-label="Search tasks" className="w-full border border-border bg-surface-raised px-3 py-1.5 text-sm sm:w-56" />
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Day" className="border border-border bg-surface-raised px-2 py-1.5 text-sm" />
        <select value={clientId} onChange={(e) => setClientId(e.target.value)} aria-label="Client" className="border border-border bg-surface-raised px-2 py-1.5 text-sm">
          <option value="">All clients</option>
          <option value="internal">Internal work</option>
          {clients.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        {scope === "team" && (
          <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} aria-label="Person" className="border border-border bg-surface-raised px-2 py-1.5 text-sm">
            <option value="">Everyone</option>
            {owners.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        {filtered && (
          <button
            type="button"
            className="text-xs underline"
            onClick={() => {
              setQ("");
              setClientId("");
              setOwnerId("");
              setDay("");
              setStatus("");
            }}
          >
            Clear filters
          </button>
        )}
      </div>
      <div className="mb-5 flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Status">
        {STATUS_CHIPS.map((c) => (
          <button key={c.key} type="button" className={chip(status === c.key)} aria-pressed={status === c.key} onClick={() => setStatus(c.key)}>
            {c.label}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mb-4 border border-red bg-red/5 px-4 py-2 text-sm">
          {error}
        </p>
      )}
      {!rows && !error && <p className="py-10 text-center text-sm text-ink-muted">Loading tasks…</p>}
      {rows && groups.length === 0 && (
        <div className="border border-border bg-surface-raised px-4 py-12 text-center text-sm" data-testid="tasks-empty">
          <p className="font-medium">{filtered ? "No tasks match these filters." : "No tasks yet."}</p>
          {!filtered && (
            <button type="button" className="mt-3 bg-charcoal px-4 py-2 text-sm font-medium text-ivory" onClick={() => setPanel({ plan: today })}>
              Add today&apos;s work
            </button>
          )}
        </div>
      )}

      <div className="space-y-6">
        {groups.map(([k, list]) => (
          <section key={k} aria-label={k === "none" ? "No date" : dayLabel(k, today)}>
            <h2 className="mb-2 flex items-baseline gap-2 text-sm font-semibold">
              {k === "none" ? "No date" : dayLabel(k, today)}
              <span className="font-normal text-ink-muted">
                {list.length} task{list.length === 1 ? "" : "s"}
              </span>
            </h2>
            <div className="border border-border bg-surface-raised">
              <div className={`hidden gap-3 border-b border-border px-4 py-2 text-xs text-ink-muted md:grid ${scope === "team" ? "md:grid-cols-[2rem_minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)_6.5rem]" : "md:grid-cols-[2rem_minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)_6.5rem]"}`}>
                <span>#</span>
                <span>Task</span>
                <span>Client</span>
                {scope === "team" && <span>Person</span>}
                <span>Status</span>
                <span>QC reviewer</span>
                <span />
              </div>
              <ul className="divide-y divide-border">
                {list.map((t, i) => (
                  <TaskLine key={t.id} t={t} n={i + 1} team={scope === "team"} mine={t.owner?.id === me.id} onOpen={() => router.push(`/team/tasks/${t.id}`)} onStart={() => start.begin(t)} onPause={() => setPausing(t)} busy={start.busy} />
                ))}
              </ul>
            </div>
          </section>
        ))}
      </div>

      {panel === "choose" && (
        <NewTaskChooser
          canAssign={canAssign}
          onClose={() => setPanel(null)}
          onPlan={(date) => setPanel({ plan: date })}
          onAssign={() => {
            setPanel(null);
            openNew("task", {}, () => reload());
          }}
        />
      )}
      {panel && typeof panel === "object" && (
        <DayPlanDialog
          date={panel.plan}
          onClose={() => setPanel(null)}
          onSaved={(m) => {
            setPanel(null);
            setDay("");
            setStatus("");
            done(m);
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
    </div>
  );
}

function TaskLine({ t, n, team, mine, onOpen, onStart, onPause, busy }: { t: CoreTaskRow; n: number; team: boolean; mine: boolean; onOpen: () => void; onStart: () => void; onPause: () => void; busy: boolean }) {
  const action: { label: string; run: () => void } | null = !mine
    ? t.qc?.mineToReview
      ? { label: "Check", run: onOpen }
      : null
    : t.status === "todo"
      ? { label: "Start", run: onStart }
      : t.status === "blocked"
        ? { label: "Resume", run: onStart }
        : t.status === "in_progress"
          ? { label: "Pause", run: onPause }
          : null;
  const status = t.status as TaskStatus;
  return (
    <li
      className={`grid cursor-pointer grid-cols-[2rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-4 py-3 text-sm hover:bg-canvas/50 md:items-center ${team ? "md:grid-cols-[2rem_minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)_6.5rem]" : "md:grid-cols-[2rem_minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)_6.5rem]"}`}
      onClick={onOpen}
      data-testid="task-line"
    >
      <span className="text-xs text-ink-muted">{n}.</span>
      <div className="min-w-0">
        <a href={`/team/tasks/${t.id}`} onClick={(e) => e.preventDefault()} className="font-medium hover:underline">
          {t.title}
        </a>
        <p className="text-xs text-ink-muted">
          {t.assignedBy ? `Assigned by ${t.assignedBy}` : "Self-assigned"}
          {t.priority === "urgent" || t.priority === "high" ? <span className="ml-1.5 font-semibold text-red">· {t.priority === "urgent" ? "Urgent" : "High priority"}</span> : null}
          {/* Phone: client and reviewer under the title */}
          <span className="md:hidden">
            {" · "}
            {t.client?.name ?? "Internal"}
            {team && t.owner ? ` · ${t.owner.name}` : ""}
          </span>
        </p>
      </div>
      <span className="col-start-3 row-start-1 md:hidden">
        <Badge tone={statusTone(t)}>{statusText(t)}</Badge>
      </span>
      <span className="hidden truncate md:block">{t.client?.name ?? <span className="text-ink-muted">Internal</span>}</span>
      {team && <span className="hidden truncate md:block">{t.owner?.name ?? "Unassigned"}</span>}
      <div className="col-span-2 col-start-2 min-w-0 md:col-span-1 md:col-start-auto">
        <span className="hidden md:inline">
          <Badge tone={statusTone(t)}>{statusText(t)}</Badge>
        </span>
        {status === "blocked" && t.blockedReason && (
          <p className="mt-0.5 truncate text-xs text-ink-muted" title={t.blockedReason}>
            {t.pausedAt ? `${timeFmt.format(new Date(t.pausedAt))}: ` : ""}
            {t.blockedReason}
          </p>
        )}
        {t.qc?.state === "failed" && status === "in_progress" && <p className="mt-0.5 truncate text-xs text-red">Rework: {t.qc.note}</p>}
      </div>
      <span className="col-span-2 col-start-2 truncate text-xs text-ink-muted md:col-span-1 md:col-start-auto md:text-sm md:text-ink">{t.qc?.reviewer ? <span><span className="md:hidden">QC: </span>{t.qc.reviewer.name}</span> : <span className="text-ink-muted">—</span>}</span>
      <span className="col-start-3 row-start-2 justify-self-end md:col-start-auto md:row-start-auto">
        {action && (
          <button
            type="button"
            disabled={busy}
            onClick={(e) => {
              e.stopPropagation();
              action.run();
            }}
            className={`rounded-full border px-3 py-1 text-xs font-medium disabled:opacity-40 ${action.label === "Pause" ? "border-border hover:border-ink" : "border-charcoal bg-charcoal text-ivory"}`}
          >
            {action.label}
          </button>
        )}
      </span>
    </li>
  );
}
