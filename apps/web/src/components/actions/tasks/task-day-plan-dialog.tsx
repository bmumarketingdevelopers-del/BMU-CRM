"use client";

/**
 * v75 task flow: "+ New task".
 *
 *   NewTaskChooser - two kinds of task: My work (self-assigned: pick Today, Tomorrow or any date on the calendar) or
 *                    Assign to someone (managers; opens the usual task form).
 *   DayPlanDialog  - everything I'll do that day, at once: each line is the work, and whether it's client work (pick
 *                    the client) or internal work. One QC reviewer checks it all. Today's work starts In progress.
 */
import { useEffect, useRef, useState } from "react";
import type { CoreTaskDayPlanOptions } from "@bmu/shared";
import { api } from "@/lib/api";
import { inputCls } from "../action-drawer";

const todayIst = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const longDay = (ymd: string) => new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));
const REVIEWER_KEY = "bmu.dayPlan.qcReviewer";

/** A wider dialog than ActionDialog (the plan is a small table). */
function Shell({ title, onClose, children, footer, wide = false, testId }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean; testId?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-charcoal/30 sm:items-center sm:px-4" onMouseDown={onClose} data-testid={testId}>
      <div role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()} className={`flex max-h-[92vh] w-full flex-col border border-border bg-surface shadow-xl ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}>
        <header className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 className="font-display text-lg">{title}</h2>
          <button type="button" onClick={onClose} className="px-2 text-ink-muted hover:text-ink" aria-label="Close">
            ✕
          </button>
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">{children}</div>
        {footer && <footer className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

export function NewTaskChooser({ canAssign, onAssign, onPlan, onClose }: { canAssign: boolean; onAssign: () => void; onPlan: (date: string) => void; onClose: () => void }) {
  const today = todayIst();
  const [other, setOther] = useState(addDays(today, 2));
  const card = "w-full border border-border bg-surface-raised p-4 text-left";
  const dayBtn = "rounded-full border border-border px-4 py-2 text-sm font-medium hover:border-ink hover:bg-canvas";
  return (
    <Shell title="New task" onClose={onClose} testId="new-task-chooser">
      <div className={card}>
        <p className="font-semibold">My work</p>
        <p className="mt-0.5 text-xs text-ink-muted">Add everything you&apos;ll work on for a day, all at once. Pick the day:</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" className={`${dayBtn} border-charcoal bg-charcoal text-ivory hover:bg-charcoal`} onClick={() => onPlan(today)} data-testid="plan-today">
            Today
          </button>
          <button type="button" className={dayBtn} onClick={() => onPlan(addDays(today, 1))} data-testid="plan-tomorrow">
            Tomorrow
          </button>
          <span className="flex items-center gap-1.5">
            <input type="date" className={`${inputCls} w-auto`} value={other} min={today} onChange={(e) => setOther(e.target.value)} aria-label="Pick a date" />
            <button type="button" className={dayBtn} disabled={!other || other < today} onClick={() => onPlan(other)} data-testid="plan-date">
              Plan this day
            </button>
          </span>
        </div>
      </div>
      {canAssign && (
        <button type="button" className={`${card} hover:border-ink`} onClick={onAssign} data-testid="assign-task">
          <p className="font-semibold">Assign to someone</p>
          <p className="mt-0.5 text-xs text-ink-muted">Give work to a person in your team, with a due date and QC reviewer.</p>
        </button>
      )}
    </Shell>
  );
}

type Line = { key: number; title: string; kind: "client" | "internal"; clientId: string };
let seq = 0;
const blank = (kind: Line["kind"] = "client"): Line => ({ key: ++seq, title: "", kind, clientId: "" });

export function DayPlanDialog({ date, onClose, onSaved }: { date: string; onClose: () => void; onSaved: (message: string) => void }) {
  const [opts, setOpts] = useState<CoreTaskDayPlanOptions>();
  const [lines, setLines] = useState<Line[]>(() => [blank(), blank()]);
  const [reviewer, setReviewer] = useState("");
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
  const dayName = date === today ? "Today" : date === addDays(today, 1) ? "Tomorrow" : null;
  const filled = lines.filter((l) => l.title.trim());
  const set = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  function addLine(after?: number) {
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
    if (!filled.length) return setError("Write at least one piece of work");
    const noClient = filled.find((l) => l.kind === "client" && !l.clientId);
    if (noClient) return setError(`Pick the client for "${noClient.title.trim()}", or mark it Internal`);
    if (!reviewer) return setError("Pick the QC reviewer who will check this work");
    setBusy(true);
    try {
      const r = await api.coreTasks.dayPlan({ date, qcReviewerId: reviewer, items: filled.map((l) => ({ title: l.title.trim(), clientId: l.kind === "client" ? l.clientId : null })) });
      window.localStorage.setItem(REVIEWER_KEY, reviewer);
      onSaved(r.message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const seg = (on: boolean) => `px-2.5 py-1.5 text-xs font-medium ${on ? "bg-charcoal text-ivory" : "text-ink-muted hover:text-ink"}`;
  return (
    <Shell
      wide
      title={`My work · ${dayName ?? "Plan"}`}
      onClose={onClose}
      testId="day-plan-dialog"
      footer={
        <>
          <button type="button" className="bg-charcoal px-4 py-2 text-sm font-medium text-ivory disabled:opacity-40" disabled={busy || !opts} onClick={save} data-testid="day-plan-save">
            {busy ? "Adding…" : filled.length ? `Add ${filled.length} task${filled.length === 1 ? "" : "s"}` : "Add tasks"}
          </button>
          <button type="button" className="border border-border px-3 py-2 text-sm" onClick={onClose}>
            Cancel
          </button>
          <span className="ml-auto text-xs text-ink-muted">{date === today ? "Today's work starts In progress." : "Starts as Not started; begin it on the day."}</span>
        </>
      }
    >
      <p className="text-base font-semibold">{longDay(date)}</p>

      <div className="grid gap-2" data-testid="day-plan-lines">
        <div className="hidden grid-cols-[1.5rem_minmax(0,1fr)_auto_12rem_1.5rem] gap-2 text-xs text-ink-muted sm:grid">
          <span>#</span>
          <span>Work</span>
          <span>Type</span>
          <span>Client</span>
          <span />
        </div>
        {lines.map((l, i) => (
          <div key={l.key} className="grid grid-cols-[1.5rem_minmax(0,1fr)_1.5rem] items-center gap-2 border-b border-border pb-2 sm:grid-cols-[1.5rem_minmax(0,1fr)_auto_12rem_1.5rem] sm:border-0 sm:pb-0">
            <span className="text-xs text-ink-muted">{i + 1}.</span>
            <input
              ref={(el) => {
                if (el) inputs.current.set(l.key, el);
                else inputs.current.delete(l.key);
              }}
              className={inputCls}
              value={l.title}
              onChange={(e) => set(l.key, { title: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addLine(l.key);
                }
              }}
              maxLength={200}
              placeholder={i === 0 ? "e.g. Chiranvi package edit" : "What's the work?"}
              aria-label={`Work ${i + 1}`}
              autoFocus={i === 0}
            />
            <button type="button" className="text-ink-muted hover:text-red sm:order-last" aria-label={`Remove work ${i + 1}`} onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : [blank()]))}>
              ✕
            </button>
            <div className="col-span-3 flex flex-wrap items-center gap-2 pl-8 sm:col-span-1 sm:contents sm:pl-0">
              <span className="inline-flex overflow-hidden rounded-full border border-border" role="group" aria-label={`Type of work ${i + 1}`}>
                <button type="button" className={seg(l.kind === "client")} aria-pressed={l.kind === "client"} onClick={() => set(l.key, { kind: "client" })}>
                  Client work
                </button>
                <button type="button" className={seg(l.kind === "internal")} aria-pressed={l.kind === "internal"} onClick={() => set(l.key, { kind: "internal", clientId: "" })}>
                  Internal
                </button>
              </span>
              {l.kind === "client" ? (
                <select className={`${inputCls} min-w-40 flex-1 sm:flex-none`} value={l.clientId} onChange={(e) => set(l.key, { clientId: e.target.value })} aria-label={`Client for work ${i + 1}`}>
                  <option value="">Pick the client…</option>
                  {opts?.clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="px-2 text-xs text-ink-muted">No client</span>
              )}
            </div>
          </div>
        ))}
        <button type="button" className="justify-self-start text-sm font-medium underline" onClick={() => addLine()} data-testid="day-plan-add-line">
          + Add more work
        </button>
        <p className="text-xs text-ink-muted">Tip: press Enter after typing to add the next line.</p>
      </div>

      <div className="grid gap-1 border-t border-border pt-4">
        <label htmlFor="day-plan-reviewer" className="text-xs font-medium">
          QC reviewer for this work <span className="text-red">*</span>
        </label>
        <select id="day-plan-reviewer" className={inputCls} value={reviewer} onChange={(e) => setReviewer(e.target.value)}>
          <option value="">Pick who checks your work…</option>
          {opts?.reviewers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.department ? ` · ${p.department}` : ""}
            </option>
          ))}
        </select>
        <p className="text-xs text-ink-muted">When you finish a task, attach your files or links and send it to them. They approve it, or send it back with a note.</p>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
    </Shell>
  );
}
