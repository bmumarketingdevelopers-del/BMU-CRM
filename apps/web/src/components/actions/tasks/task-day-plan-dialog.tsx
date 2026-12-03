"use client";

/**
 * v76 task flow: "Add task", in Hari's v54 glass design (classic look when the redesign is switched off).
 *
 *   AddTaskDialog mode="plan"  - My work: write every task first (the work, Client work or Internal, the client, the
 *                                priority), then pick the day: Today, Tomorrow, or any date on the calendar. One QC
 *                                reviewer checks it all. Managers can switch to "Assign to someone" (the usual task form).
 *   AddTaskDialog mode="extra" - an extra task for today (an urgent one that came in): it starts at once, and you're
 *                                asked to pause what you're working on.
 *
 * Today's work starts In progress; another day's work starts To do. Due by the end of that day.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { CoreTaskDayPlanOptions } from "@bmu/shared";
import { api } from "@/lib/api";
import { inputCls } from "../action-drawer";
import { DesignDate } from "@/components/tasks/design-date";
import { DesignSelect } from "@/components/tasks/design-select";
import { designField, designFont, PillGroup, PillToggle, PrimaryPill, softPill } from "@/components/tasks/task-design";

const todayIst = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const longDay = (ymd: string) => new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));
const REVIEWER_KEY = "bmu.dayPlan.qcReviewer";

export type TaskPriority = "urgent" | "high" | "normal" | "low";
export const PRIORITY_LABELS: Record<TaskPriority, string> = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };

/** Hari's glass dropdown in the new look, a plain <select> in the classic look. */
function Choose({ redesign, value, onChange, label, children, id }: { redesign: boolean; value: string; onChange: (v: string) => void; label: string; children: ReactNode; id?: string }) {
  return redesign ? (
    <DesignSelect className={designField} value={value} onChange={onChange} aria-label={label}>
      {children}
    </DesignSelect>
  ) : (
    <select id={id} className={inputCls} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {children}
    </select>
  );
}

/** The main button: Hari's PrimaryPill in the new look. */
function MainButton({ redesign, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { redesign: boolean }) {
  return redesign ? (
    <PrimaryPill {...rest}>{children}</PrimaryPill>
  ) : (
    <button type="button" {...rest} className="bg-charcoal px-4 py-2 text-sm font-medium text-ivory disabled:opacity-40">
      {children}
    </button>
  );
}

/** A secondary button: Hari's soft glass pill in the new look. */
function SoftButton({ redesign, children, className = "", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { redesign: boolean }) {
  return (
    <button type="button" {...rest} className={redesign ? `${softPill} ${className}` : `rounded-full border border-border px-4 py-2 text-sm font-medium hover:border-ink hover:bg-canvas disabled:opacity-40 ${className}`}>
      {children}
    </button>
  );
}

/** Pill toggles: Hari's glass track in the new look. */
function Toggles<T extends string>({ redesign, value, onChange, options, label, small = false }: { redesign: boolean; value: T; onChange: (v: T) => void; options: { value: T; label: string; testId?: string }[]; label: string; small?: boolean }) {
  if (redesign)
    return (
      <PillGroup label={label}>
        {options.map((o) => (
          <PillToggle key={o.value} active={value === o.value} className={small ? "h-7! px-3! text-xs!" : ""} onClick={() => onChange(o.value)} data-testid={o.testId}>
            {o.label}
          </PillToggle>
        ))}
      </PillGroup>
    );
  return (
    <span className="inline-flex overflow-hidden rounded-full border border-border" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} data-testid={o.testId} className={`px-3 py-1.5 text-xs font-medium ${value === o.value ? "bg-charcoal text-ivory" : "text-ink-muted hover:text-ink"}`}>
          {o.label}
        </button>
      ))}
    </span>
  );
}

/** The dialog frame: a rounded glass sheet in the new look (globals.css .design-scope [role=dialog]). */
export function Shell({ title, onClose, children, footer, testId, redesign }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; testId?: string; redesign: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="task-plan-overlay fixed inset-0 z-[70] flex items-end justify-center bg-charcoal/30 backdrop-blur-[2px] sm:items-center sm:px-4" onMouseDown={onClose} data-testid={testId}>
      <div role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()} className={`task-plan-dialog relative flex max-h-[92vh] overflow-hidden w-full flex-col border border-border bg-surface shadow-xl sm:max-w-4xl ${redesign ? `${designFont} rounded-t-3xl sm:rounded-3xl` : ""}`}>
        {/* New look only: our glass waves flowing behind the content (globals.css: task-plan-waves). */}
        {redesign && (
          <svg aria-hidden className="task-plan-waves" viewBox="0 0 1000 600" preserveAspectRatio="none" fill="none">
            <defs>
              <linearGradient id="task-plan-wave-a" x1="0" y1="0" x2="1000" y2="0" gradientUnits="userSpaceOnUse">
                <stop stopColor="#8cc63f" stopOpacity=".28" />
                <stop offset=".55" stopColor="#7cc4ff" stopOpacity=".26" />
                <stop offset="1" stopColor="#ffffff" stopOpacity=".1" />
              </linearGradient>
              <linearGradient id="task-plan-wave-b" x1="1000" y1="0" x2="0" y2="0" gradientUnits="userSpaceOnUse">
                <stop stopColor="#7cc4ff" stopOpacity=".3" />
                <stop offset="1" stopColor="#8cc63f" stopOpacity=".12" />
              </linearGradient>
            </defs>
            <path d="M-20 430C180 330 360 500 560 410S860 250 1020 300V620H-20Z" fill="url(#task-plan-wave-a)" />
            <path d="M-20 430C180 330 360 500 560 410S860 250 1020 300" stroke="#ffffff" strokeOpacity=".85" strokeWidth="2" />
            <path d="M-20 520C220 450 420 580 640 500S900 420 1020 460V620H-20Z" fill="url(#task-plan-wave-b)" />
            <path d="M-20 520C220 450 420 580 640 500S900 420 1020 460" stroke="#ffffff" strokeOpacity=".7" strokeWidth="1.5" />
            <path d="M600 -20C700 90 840 120 1020 70" stroke="#ffffff" strokeOpacity=".6" strokeWidth="1.5" />
          </svg>
        )}
        <header className="task-plan-head flex items-center justify-between gap-3 border-b border-border px-5 py-3">
          <div className={redesign ? "task-plan-title text-lg font-semibold tracking-tight" : "font-display text-lg"}>{title}</div>
          <button type="button" onClick={onClose} className="task-plan-close px-2 text-ink-muted hover:text-ink" aria-label="Close">
            ✕
          </button>
        </header>
        <div className="task-plan-body min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4 text-sm">{children}</div>
        {footer && <footer className="task-plan-foot flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

type Line = { key: number; title: string; kind: "client" | "internal"; clientId: string; priority: TaskPriority };
let seq = 0;
const blank = (kind: Line["kind"] = "client", priority: TaskPriority = "normal"): Line => ({ key: ++seq, title: "", kind, clientId: "", priority });

export function AddTaskDialog({
  mode = "plan",
  onClose,
  onSaved,
  redesign = false,
  canAssign = false,
  onAssign,
}: {
  mode?: "plan" | "extra";
  onClose: () => void;
  /** ids: the tasks added (an extra task for today then asks to pause other work). */
  onSaved: (message: string, added: { ids: string[]; titles: string[]; date: string }) => void;
  redesign?: boolean;
  canAssign?: boolean;
  onAssign?: () => void;
}) {
  const extra = mode === "extra";
  const [opts, setOpts] = useState<CoreTaskDayPlanOptions>();
  const [lines, setLines] = useState<Line[]>(() => (extra ? [blank("client", "urgent")] : [blank(), blank()]));
  const [reviewer, setReviewer] = useState("");
  const [when, setWhen] = useState<"today" | "tomorrow" | "other">("today");
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const inputs = useRef(new Map<number, HTMLInputElement>());
  const focusKey = useRef<number | null>(null);

  useEffect(() => {
    api.coreTasks.dayPlanOptions().then(
      (o) => {
        setOpts(o);
        const last = typeof window !== "undefined" ? window.localStorage.getItem(REVIEWER_KEY) : null;
        if (last && o.reviewers.some((r) => r.id === last)) setReviewer(last);
      },
      (e: Error) => setError(e.message),
    );
  }, []);
  useEffect(() => {
    if (focusKey.current == null) return;
    inputs.current.get(focusKey.current)?.focus();
    focusKey.current = null;
  });

  const today = opts?.today ?? todayIst();
  const date = extra || when === "today" ? today : when === "tomorrow" ? addDays(today, 1) : other || today;
  const dayWord = date === today ? "today" : date === addDays(today, 1) ? "tomorrow" : longDay(date);
  const filled = lines.filter((l) => l.title.trim());
  const set = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  function addLine(after?: number) {
    if (extra) return;
    const prev = lines.find((l) => l.key === after) ?? lines[lines.length - 1];
    const n = blank(prev?.kind ?? "client");
    focusKey.current = n.key;
    setLines((ls) => {
      const i = after == null ? ls.length : ls.findIndex((l) => l.key === after) + 1;
      return [...ls.slice(0, i), n, ...ls.slice(i)];
    });
  }

  async function save() {
    setError(undefined);
    if (!filled.length) return setError(extra ? "Write what the task is" : "Write at least one task");
    const noClient = filled.find((l) => l.kind === "client" && !l.clientId);
    if (noClient) return setError(`Pick the client for "${noClient.title.trim()}", or mark it Internal`);
    if (!reviewer) return setError("Pick the QC reviewer who will check this work");
    if (date < today) return setError("Pick today or a later day");
    setBusy(true);
    try {
      const r = await api.coreTasks.dayPlan({ date, qcReviewerId: reviewer, items: filled.map((l) => ({ title: l.title.trim(), clientId: l.kind === "client" ? l.clientId : null, priority: l.priority })) });
      window.localStorage.setItem(REVIEWER_KEY, reviewer);
      onSaved(r.message, { ids: r.ids, titles: filled.map((l) => l.title.trim()), date });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const field = redesign ? designField : inputCls;
  const cols = "sm:grid-cols-[1.5rem_minmax(0,1fr)_auto_11rem_8rem_1.5rem]";
  return (
    <Shell
      redesign={redesign}
      title={extra ? "Extra task for today" : "Add task"}
      onClose={onClose}
      testId={extra ? "extra-task-dialog" : "add-task-dialog"}
      footer={
        <>
          <MainButton redesign={redesign} disabled={busy || !opts} onClick={save} data-testid="add-task-save">
            {busy ? "Adding…" : extra ? "Add and start now" : `Add ${filled.length ? `${filled.length} ` : ""}task${filled.length === 1 ? "" : "s"} for ${dayWord}`}
          </MainButton>
          <SoftButton redesign={redesign} onClick={onClose}>
            Cancel
          </SoftButton>
          <span className="ml-auto text-xs text-ink-muted">{date === today ? "Today's work starts In progress." : "It starts as To do; begin it on the day."}</span>
        </>
      }
    >
      {!extra && canAssign && onAssign && (
        <Toggles
          redesign={redesign}
          label="Whose task"
          value="mine"
          onChange={(v) => v === "assign" && onAssign()}
          options={[
            { value: "mine", label: "My work" },
            { value: "assign", label: "Assign to someone", testId: "assign-task" },
          ]}
        />
      )}
      {extra && <p className="text-ink-muted">A new task came in for today? Add it here. It starts now, and you&apos;ll be asked to pause what you&apos;re working on, with a short reason.</p>}

      {/* 1. The tasks */}
      <section className="grid gap-2" data-testid="add-task-lines">
        {!extra && (
          <p className="task-plan-step font-semibold">
            <span className="task-plan-step-no">1<span className="classic-only">.</span></span> Your tasks
          </p>
        )}
        <div className={`task-plan-cols hidden gap-2 text-xs text-ink-muted sm:grid ${cols}`}>
          <span>#</span>
          <span>Task</span>
          <span>Type</span>
          <span>Client</span>
          <span>Priority</span>
          <span />
        </div>
        {lines.map((l, i) => (
          <div key={l.key} className={`grid grid-cols-[1.5rem_minmax(0,1fr)_1.5rem] items-center gap-2 border-b border-border pb-3 sm:border-0 sm:pb-0 ${cols}`}>
            <span className="text-xs text-ink-muted">{i + 1}.</span>
            <input
              ref={(el) => {
                if (el) inputs.current.set(l.key, el);
                else inputs.current.delete(l.key);
              }}
              className={field}
              value={l.title}
              onChange={(e) => set(l.key, { title: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addLine(l.key);
                }
              }}
              maxLength={200}
              placeholder={i === 0 ? "e.g. Chiranvi package edit" : "What's the task?"}
              aria-label={`Task ${i + 1}`}
              autoFocus={i === 0}
            />
            <button type="button" className={`text-ink-muted hover:text-red sm:order-last ${extra ? "invisible" : ""}`} aria-label={`Remove task ${i + 1}`} onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : [blank()]))}>
              ✕
            </button>
            <div className="col-span-3 flex flex-wrap items-center gap-2 pl-8 sm:col-span-1 sm:contents sm:pl-0">
              <Toggles
                redesign={redesign}
                small
                label={`Type of task ${i + 1}`}
                value={l.kind}
                onChange={(v) => set(l.key, v === "internal" ? { kind: v, clientId: "" } : { kind: v })}
                options={[
                  { value: "client", label: "Client work" },
                  { value: "internal", label: "Internal" },
                ]}
              />
              <span className="min-w-40 flex-1 sm:min-w-0">
                {l.kind === "client" ? (
                  <Choose redesign={redesign} value={l.clientId} onChange={(v) => set(l.key, { clientId: v })} label={`Client for task ${i + 1}`}>
                    <option value="">Pick the client…</option>
                    {opts?.clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Choose>
                ) : (
                  <span className="px-2 text-xs text-ink-muted">No client</span>
                )}
              </span>
              <span className="w-32 sm:w-auto">
                <Choose redesign={redesign} value={l.priority} onChange={(v) => set(l.key, { priority: v as TaskPriority })} label={`Priority of task ${i + 1}`}>
                  {(Object.keys(PRIORITY_LABELS) as TaskPriority[]).map((p) => (
                    <option key={p} value={p}>
                      {PRIORITY_LABELS[p]}
                    </option>
                  ))}
                </Choose>
              </span>
            </div>
          </div>
        ))}
        {!extra && (
          <>
            <SoftButton redesign={redesign} className="justify-self-start" onClick={() => addLine()} data-testid="add-task-line">
              + Add another task
            </SoftButton>
            <p className="text-xs text-ink-muted">Tip: press Enter after typing to add the next line.</p>
          </>
        )}
      </section>

      {/* 2. The day */}
      {!extra && (
        <section className="grid gap-2 border-t border-border pt-4" data-testid="add-task-when">
          <p className="task-plan-step font-semibold">
            <span className="task-plan-step-no">2<span className="classic-only">.</span></span> Which day are they for?
          </p>
          {/* v76: Today · Tomorrow · the calendar (picking a date there chooses it). */}
          <div className="flex flex-wrap items-center gap-2">
            <Toggles
              redesign={redesign}
              label="Day"
              value={when === "other" ? ("" as "today") : when}
              onChange={setWhen}
              options={[
                { value: "today", label: "Today", testId: "when-today" },
                { value: "tomorrow", label: "Tomorrow", testId: "when-tomorrow" },
              ]}
            />
            {/* v76: just wide enough for "Pick a date" and its calendar icon (no big gap between them). */}
            <span className={`w-40 rounded-full ${when === "other" ? "ring-2 ring-[var(--ui-accent)]" : ""}`} data-testid="when-calendar">
              {redesign ? (
                <DesignDate
                  className={designField}
                  value={when === "other" ? other : ""}
                  placeholder="Pick a date"
                  onChange={(v) => {
                    setOther(v);
                    setWhen("other");
                  }}
                  aria-label="Pick a date"
                />
              ) : (
                <input
                  type="date"
                  className={inputCls}
                  value={when === "other" ? other : ""}
                  min={today}
                  onChange={(e) => {
                    setOther(e.target.value);
                    setWhen("other");
                  }}
                  aria-label="Pick a date"
                />
              )}
            </span>
          </div>
          <p className="text-xs text-ink-muted">{longDay(date)}</p>
        </section>
      )}

      {/* 3. The QC reviewer */}
      <section className="grid gap-1.5 border-t border-border pt-4">
        <label htmlFor="add-task-reviewer" className="task-plan-step font-semibold">
          {extra ? (
            "QC reviewer"
          ) : (
            <>
              <span className="task-plan-step-no">3<span className="classic-only">.</span></span> QC reviewer for this work
            </>
          )}{" "}
          <span className="text-red">*</span>
        </label>
        <Choose redesign={redesign} id="add-task-reviewer" value={reviewer} onChange={setReviewer} label="QC reviewer">
          <option value="">Pick who checks your work…</option>
          {opts?.reviewers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.department ? `${p.name} · ${p.department}` : p.name}
            </option>
          ))}
        </Choose>
        <p className="text-xs text-ink-muted">When you finish a task, attach your files or links and send it to them. They approve it, or send it back with a note.</p>
      </section>

      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
    </Shell>
  );
}
