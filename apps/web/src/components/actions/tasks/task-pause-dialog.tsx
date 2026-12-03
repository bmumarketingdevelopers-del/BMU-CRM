"use client";

/**
 * v75 task flow: pausing work, and starting new work while something else is in progress.
 *
 *   PauseDialog      - pause one task with a short reason (quick picks or your own words).
 *   StartWorkDialog  - starting a task while other work is In progress: tick what to pause, give one short reason,
 *                      then "Pause and start". Work left running without a reason turns overdue if it isn't finished
 *                      on its day.
 *   useStartWork()   - the Start / Resume button's logic: asks only when something else is in progress.
 */
import { useState } from "react";
import type { CoreTaskMutation, CoreTaskRow, CoreUndo } from "@bmu/shared";
import { api } from "@/lib/api";
import { ActionDialog, Field, inputCls } from "../action-drawer";

type Done = (message: string, undo: CoreUndo | null, m?: CoreTaskMutation) => void;
const QUICK_REASONS = ["Urgent work came in", "Waiting for the client", "Waiting for files or brief", "Moved to another day"];

function ReasonPicker({ reason, setReason }: { reason: string; setReason: (v: string) => void }) {
  return (
    <Field label="Why is it paused?" required hint="A few words are enough.">
      <div className="flex flex-wrap gap-1.5">
        {QUICK_REASONS.map((r) => (
          <button key={r} type="button" onClick={() => setReason(r)} className={`rounded-full border px-2.5 py-1 text-xs ${reason === r ? "border-charcoal bg-charcoal text-ivory" : "border-border hover:border-ink"}`}>
            {r}
          </button>
        ))}
      </div>
      <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Or write your own reason" aria-label="Pause reason" autoFocus />
    </Field>
  );
}

function Buttons({ busy, label, onSubmit, onClose, extra }: { busy: boolean; label: string; onSubmit: () => void; onClose: () => void; extra?: React.ReactNode }) {
  return (
    <>
      <button type="button" className="bg-charcoal px-4 py-2 text-sm font-medium text-ivory disabled:opacity-40" disabled={busy} onClick={onSubmit}>
        {busy ? "Saving…" : label}
      </button>
      {extra}
      <button type="button" className="border border-border px-3 py-2 text-sm" onClick={onClose}>
        Cancel
      </button>
    </>
  );
}

export function PauseDialog({ task, onClose, onDone }: { task: Pick<CoreTaskRow, "id" | "title">; onClose: () => void; onDone: Done }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function submit() {
    if (reason.trim().length < 3) return setError("Say in a few words why it is paused");
    setBusy(true);
    setError(undefined);
    try {
      const m = await api.coreTasks.pause(task.id, reason.trim());
      onDone(m.message ?? "Paused", m.undo, m);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ActionDialog open title="Pause this work" onClose={onClose} testId="pause-dialog" footer={<Buttons busy={busy} label="Pause" onSubmit={submit} onClose={onClose} />}>
      <p className="font-medium">{task.title}</p>
      <ReasonPicker reason={reason} setReason={setReason} />
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
    </ActionDialog>
  );
}

export function StartWorkDialog({ task, running, onClose, onDone, justAdded = false }: { task: Pick<CoreTaskRow, "id" | "title">; running: Pick<CoreTaskRow, "id" | "title">[]; onClose: () => void; onDone: Done; /** v76: an extra task for today, already started: only ask to pause the rest. */ justAdded?: boolean }) {
  const [picked, setPicked] = useState<Set<string>>(new Set(running.map((r) => r.id)));
  const [reason, setReason] = useState("Urgent work came in");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function start(pause: boolean) {
    if (pause && picked.size && reason.trim().length < 3) return setError("Say in a few words why the work is paused");
    setBusy(true);
    setError(undefined);
    try {
      if (pause) for (const id of picked) await api.coreTasks.pause(id, reason.trim());
      if (justAdded) {
        onDone(pause && picked.size ? `Paused ${picked.size}. "${task.title}" is in progress` : `"${task.title}" is in progress`, null);
        return;
      }
      const m = await api.coreTasks.status(task.id, "in_progress");
      onDone(pause && picked.size ? `Paused ${picked.size} and started "${task.title}"` : (m.message ?? "Started"), m.undo, m);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ActionDialog
      open
      title={justAdded ? "Pause your other work?" : "Start new work"}
      onClose={onClose}
      testId="start-work-dialog"
      footer={
        <Buttons
          busy={busy}
          label={justAdded ? "Pause" : picked.size ? "Pause and start" : "Start"}
          onSubmit={() => start(true)}
          onClose={onClose}
          extra={
            picked.size > 0 && (
              <button type="button" className="px-2 py-2 text-xs text-ink-muted underline" disabled={busy} onClick={() => start(false)}>
                {justAdded ? "Keep them running" : "Start without pausing"}
              </button>
            )
          }
        />
      }
    >
      <p>
        {justAdded ? "Now working on" : "You're starting"} <span className="font-semibold">{task.title}</span>. This work is still in progress. Pause it with a short reason:
      </p>
      <ul className="grid gap-1.5">
        {running.map((r) => (
          <li key={r.id}>
            <label className="flex items-center gap-2 border border-border px-3 py-2">
              <input
                type="checkbox"
                checked={picked.has(r.id)}
                onChange={() =>
                  setPicked((s) => {
                    const n = new Set(s);
                    if (n.has(r.id)) n.delete(r.id);
                    else n.add(r.id);
                    return n;
                  })
                }
              />
              <span className="min-w-0 truncate">{r.title}</span>
            </label>
          </li>
        ))}
      </ul>
      {picked.size > 0 && <ReasonPicker reason={reason} setReason={setReason} />}
      <p className="text-xs text-ink-muted">Work left in progress without a pause reason turns overdue if it isn&apos;t finished on its day.</p>
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
    </ActionDialog>
  );
}

/**
 * The Start / Resume button: starts at once when nothing else of mine is in progress; otherwise opens StartWorkDialog.
 *   const start = useStartWork(onDone);  ...  <button onClick={() => start.begin(task)}>Start</button>  {start.dialog}
 */
export function useStartWork(onDone: Done, onError: (message: string) => void) {
  const [ask, setAsk] = useState<{ task: Pick<CoreTaskRow, "id" | "title">; running: Pick<CoreTaskRow, "id" | "title">[]; justAdded: boolean }>();
  const [busy, setBusy] = useState(false);
  /** justAdded: the task was just added for today and is already in progress (only ask to pause the rest). */
  async function begin(task: Pick<CoreTaskRow, "id" | "title">, justAdded = false) {
    setBusy(true);
    try {
      const running = (await api.coreTasks.query({ scope: "mine", status: "in_progress" })).filter((r) => r.id !== task.id && r.owner && r.status === "in_progress");
      if (running.length) return setAsk({ task, running, justAdded });
      if (justAdded) return;
      const m = await api.coreTasks.status(task.id, "in_progress");
      onDone(m.message ?? "Started", m.undo, m);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const dialog = ask ? (
    <StartWorkDialog
      task={ask.task}
      running={ask.running}
      justAdded={ask.justAdded}
      onClose={() => setAsk(undefined)}
      onDone={(msg, undo, m) => {
        setAsk(undefined);
        onDone(msg, undo, m);
      }}
    />
  ) : null;
  return { begin, busy, dialog };
}
