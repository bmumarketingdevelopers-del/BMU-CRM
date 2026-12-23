"use client";

/**
 * v79 Client 360 → Work: the client's deliverables.
 *
 * - v81: every project's work together (the One-time / Monthly retainer filter is on the client list).
 * - List: the open deliverables (not yet approved) with status and due date, and "+ Add task" on each row, so the
 *   Client Manager or Founder assigns it straight to a department or a person (the task form opens with the
 *   project, the deliverable, its name and its date filled in).
 * - v80: the calendar moved to Overview (client-task-calendar.tsx), and shows the client's tasks.
 * - "+ Add deliverable": add one by hand to any of the client's projects (no plan approval needed).
 */
import { useState } from "react";
import Link from "next/link";
import { DELIVERABLE_TYPES, deliverableStatusLabels, deliverableTypeLabels, type Client360, type DeliverableStatus } from "@bmu/shared";
import { api } from "@/lib/api";
import { useActions } from "@/components/actions/actions-provider";
import { ActionDialog, Field, inputCls } from "@/components/actions/action-drawer";
import { Badge } from "@/components/ui";
import { Panel } from "@/components/dash";

type Kind = "one_time" | "monthly";
const kindOf = (billingType: string | undefined): Kind => (billingType === "monthly" ? "monthly" : "one_time");
const istDay = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
const todayIst = () => istDay(new Date().toISOString());
const fmtDay = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const statusTone = (s: string) => (s === "changes_requested" || s === "qc_failed" ? "amber" : s === "ready_for_client" ? "green" : s === "approved" || s === "scheduled" || s === "published" ? "green" : "neutral");
const statusLabel = (s: string) => deliverableStatusLabels[s as DeliverableStatus] ?? s.replace(/_/g, " ");

export function ClientWorkTab({ c, clientId, onChanged }: { c: Client360; clientId: string; onChanged: () => void }) {
  const { notify, openNew, canNew } = useActions();
  // v81: no One-time / Monthly toggle here (it filters the client list instead): every project's work, together.
  const [adding, setAdding] = useState<{ date?: string } | null>(null);
  const services = c.services;
  const open = c.deliverables;
  const canAssign = canNew("task");

  const addTask = (d: Client360["deliverables"][number]) =>
    openNew("task", { clientId, engagementId: d.engagementId, deliverableId: d.id, title: d.title, deadline: d.dueAt ? istDay(d.dueAt) : undefined }, () => onChanged());

  const action = (
    <div className="flex flex-wrap items-center gap-2">
      {c.canAddDeliverable && (
        <button type="button" className="border border-border bg-surface-raised px-3 py-1.5 text-sm hover:border-ink disabled:opacity-40" disabled={!services.length} title={services.length ? undefined : "This client has no projects yet"} onClick={() => setAdding({})} data-testid="add-deliverable">
          + Add deliverable
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-4" data-testid="client-work">
      <Panel title="Work in progress" subtitle="Deliverables not yet approved · the work calendar is on Overview" action={action} flush>
        {!services.length ? (
          <p className="px-5 py-8 text-center text-sm text-ink-muted">This client has no projects yet.</p>
        ) : (
          <DeliverableList rows={open} canAssign={canAssign} onAddTask={addTask} />
        )}
      </Panel>

      {adding && (
        <AddDeliverableDialog
          clientId={clientId}
          services={services}
          date={adding.date}
          onClose={() => setAdding(null)}
          onDone={(m) => {
            setAdding(null);
            notify(m);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

/** Open deliverables: name and project, status, due date, and "+ Add task" beside the date. */
function DeliverableList({ rows, canAssign, onAddTask }: { rows: Client360["deliverables"]; canAssign: boolean; onAddTask: (d: Client360["deliverables"][number]) => void }) {
  if (!rows.length) return <p className="px-5 py-8 text-center text-sm text-ink-muted">Nothing in progress.</p>;
  const cols = "md:grid-cols-[minmax(0,1fr)_10rem_6rem_8rem]";
  return (
    <div>
      <div className={`hidden gap-4 border-b border-border px-5 py-3 text-xs font-medium tracking-wide text-ink-muted uppercase md:grid ${cols}`}>
        <span>Deliverable</span>
        <span>Status</span>
        <span className="text-right">Due</span>
        <span className="text-right">Assign</span>
      </div>
      <ul>
        {rows.map((d) => (
          <li key={d.id} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 border-b border-border px-5 py-3 text-sm last:border-b-0 ${cols}`}>
            <Link href={`/team/deliverables/${d.id}`} className="min-w-0 hover:underline">
              <span className="font-medium">{d.title}</span>
              <span className="block text-xs text-ink-muted">{d.serviceName}</span>
            </Link>
            <span className="row-start-2 md:row-start-auto">
              <Badge tone={statusTone(d.status)}>{statusLabel(d.status)}</Badge>
            </span>
            <span className={`text-right ${d.overdue ? "font-medium text-red" : ""}`}>{d.dueAt ? fmtDay.format(new Date(d.dueAt)) : "—"}</span>
            <span className="row-start-2 text-right md:row-start-auto">
              {canAssign && (
                <button type="button" className="rounded-full border border-border px-3 py-1 text-xs font-medium whitespace-nowrap hover:border-ink" onClick={() => onAddTask(d)} data-testid="deliverable-add-task">
                  + Add task
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "+ Add deliverable": project, name, kind, due date. */
function AddDeliverableDialog({ clientId, services, date, onClose, onDone }: { clientId: string; services: Client360["services"]; date?: string; onClose: () => void; onDone: (message: string) => void }) {
  const [engagementId, setEngagementId] = useState(services[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [type, setType] = useState<(typeof DELIVERABLE_TYPES)[number]>("design");
  const [dueAt, setDueAt] = useState(date ?? todayIst());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function save() {
    setError(undefined);
    if (title.trim().length < 2) return setError("Write what the deliverable is");
    if (!engagementId) return setError("Pick the project");
    setBusy(true);
    try {
      const r = await api.workspace.addDeliverable(clientId, { engagementId, title: title.trim(), type, dueAt });
      onDone(r.message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ActionDialog
      open
      title="Add deliverable"
      onClose={onClose}
      testId="add-deliverable-dialog"
      footer={
        <>
          <button type="button" className="bg-charcoal px-4 py-2 text-sm font-medium text-ivory disabled:opacity-40" disabled={busy} onClick={save}>
            {busy ? "Adding…" : "Add deliverable"}
          </button>
          <button type="button" className="border border-border px-3 py-2 text-sm" onClick={onClose}>
            Cancel
          </button>
        </>
      }
    >
      <Field label="Project" required>
        <select className={inputCls} value={engagementId} onChange={(e) => setEngagementId(e.target.value)} aria-label="Project">
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.serviceName} · {kindOf(s.billingType) === "monthly" ? "Monthly retainer" : "One-time project"} · {s.status.replace(/_/g, " ")}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Deliverable" required>
        <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="e.g. Diwali offer poster" aria-label="Deliverable" autoFocus />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Kind">
          <select className={inputCls} value={type} onChange={(e) => setType(e.target.value as typeof type)} aria-label="Kind">
            {DELIVERABLE_TYPES.map((t) => (
              <option key={t} value={t}>
                {deliverableTypeLabels[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Due" required>
          <input className={inputCls} type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} aria-label="Due" />
        </Field>
      </div>
      <p className="text-xs text-ink-muted">It starts as Planned. Then use “+ Add task” on it to give it to a department or a person.</p>
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
    </ActionDialog>
  );
}
