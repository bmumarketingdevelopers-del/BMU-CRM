"use client";

/**
 * v77: "Send to QC reviewer" for a task that has no QC reviewer yet: pick who checks it, then it is sent
 * (status "Waiting for QC reviewer"; the reviewer is told). The last reviewer picked is remembered.
 */
import { useEffect, useState } from "react";
import type { CoreTaskDayPlanOptions, CoreTaskMutation, CoreTaskRow } from "@bmu/shared";
import { api } from "@/lib/api";
import { ActionDialog, Field, inputCls } from "../action-drawer";
import { DesignSelect } from "@/components/tasks/design-select";

const REVIEWER_KEY = "bmu.dayPlan.qcReviewer";

export function SendQcDialog({ task, onClose, onDone, redesign = true }: { task: Pick<CoreTaskRow, "id" | "title" | "owner">; onClose: () => void; onDone: (m: CoreTaskMutation) => void; redesign?: boolean }) {
  const [opts, setOpts] = useState<CoreTaskDayPlanOptions>();
  const [reviewer, setReviewer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    api.coreTasks.dayPlanOptions().then(
      (o) => {
        setOpts(o);
        const last = window.localStorage.getItem(REVIEWER_KEY);
        if (last && last !== task.owner?.id && o.reviewers.some((r) => r.id === last)) setReviewer(last);
      },
      (e: Error) => setError(e.message),
    );
  }, [task.owner?.id]);
  async function send() {
    if (!reviewer) return setError("Pick the QC reviewer who will check it");
    setBusy(true);
    setError(undefined);
    try {
      const m = await api.coreTasks.sendQc(task.id, reviewer);
      window.localStorage.setItem(REVIEWER_KEY, reviewer);
      onDone(m);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const people = (opts?.reviewers ?? []).filter((p) => p.id !== task.owner?.id);
  return (
    <ActionDialog
      open
      title="Send to QC reviewer"
      onClose={onClose}
      testId="send-qc-dialog"
      footer={
        <>
          <button type="button" className="bg-charcoal px-4 py-2 text-sm font-medium text-ivory disabled:opacity-40" disabled={busy || !opts} onClick={send}>
            {busy ? "Sending…" : "Send for QC"}
          </button>
          <button type="button" className="border border-border px-3 py-2 text-sm" onClick={onClose}>
            Cancel
          </button>
        </>
      }
    >
      <p className="font-medium">{task.title}</p>
      <Field label="Who checks it?" required hint="They approve it, or send it back with a note for rework.">
        {redesign ? (
          <DesignSelect className={inputCls} value={reviewer} onChange={setReviewer} aria-label="QC reviewer">
            <option value="">Pick the QC reviewer…</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.department ? `${p.name} · ${p.department}` : p.name}
              </option>
            ))}
          </DesignSelect>
        ) : (
          <select className={inputCls} value={reviewer} onChange={(e) => setReviewer(e.target.value)} aria-label="QC reviewer">
            <option value="">Pick the QC reviewer…</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.department ? `${p.name} · ${p.department}` : p.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
    </ActionDialog>
  );
}
