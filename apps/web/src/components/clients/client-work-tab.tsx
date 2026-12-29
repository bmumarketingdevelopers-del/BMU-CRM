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
import { DELIVERABLE_LOCKED_STATUSES, DELIVERABLE_TYPES, deliverableStatusLabels, deliverableTypeLabels, type Client360, type DeliverableStatus } from "@bmu/shared";
import { api } from "@/lib/api";
import { useActions } from "@/components/actions/actions-provider";
import { ActionDialog, Field, inputCls } from "@/components/actions/action-drawer";
import { Badge } from "@/components/ui";
import { Panel } from "@/components/dash";

type Kind = "one_time" | "monthly";
type Deliverable = Client360["deliverables"][number];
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
  const [editing, setEditing] = useState<Deliverable>();
  const [removing, setRemoving] = useState<Deliverable>();
  const services = c.services;
  const open = c.deliverables;
  const canAssign = canNew("task");
  const saved = (m: string) => {
    setAdding(null);
    setEditing(undefined);
    setRemoving(undefined);
    notify(m);
    onChanged();
  };

  const addTask = (d: Deliverable) =>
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
          <DeliverableList rows={open} canAssign={canAssign} canChange={!!c.canAddDeliverable} onAddTask={addTask} onEdit={setEditing} onRemove={setRemoving} />
        )}
      </Panel>

      {adding && <AddDeliverableDialog clientId={clientId} services={services} date={adding.date} onClose={() => setAdding(null)} onDone={saved} />}
      {editing && <AddDeliverableDialog clientId={clientId} services={services} editing={editing} onClose={() => setEditing(undefined)} onDone={saved} />}
      {removing && <RemoveDeliverableDialog clientId={clientId} d={removing} onClose={() => setRemoving(undefined)} onDone={saved} />}
    </div>
  );
}

/** v84: Edit / Remove on a deliverable row (Remove is off once the work is in QC or later). */
function RowMenu({ d, onEdit, onRemove }: { d: Deliverable; onEdit: () => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const locked = (DELIVERABLE_LOCKED_STATUSES as readonly string[]).includes(d.status);
  return (
    <span className="relative inline-block">
      <button type="button" className="rounded-full border border-border px-2.5 py-1 text-xs leading-none hover:border-ink" aria-label={`More for ${d.title}`} aria-expanded={open} onClick={() => setOpen((x) => !x)} onBlur={(e) => !e.currentTarget.parentElement?.contains(e.relatedTarget) && setOpen(false)} data-testid="deliverable-menu">
        ⋯
      </button>
      {open && (
        <span role="menu" className="absolute top-full right-0 z-20 mt-1 flex w-36 flex-col overflow-hidden rounded-xl border border-border bg-surface-raised text-left text-sm shadow-lg">
          <button type="button" role="menuitem" onMouseDown={(e) => e.preventDefault()} className="px-3 py-2 text-left hover:bg-surface" onClick={() => (setOpen(false), onEdit())} data-testid="deliverable-edit">
            Edit
          </button>
          <button type="button" role="menuitem" onMouseDown={(e) => e.preventDefault()} className="px-3 py-2 text-left text-red hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40" disabled={locked} title={locked ? `It is already ${statusLabel(d.status)}: it can be edited but not removed` : undefined} onClick={() => (setOpen(false), onRemove())} data-testid="deliverable-remove">
            Remove
          </button>
        </span>
      )}
    </span>
  );
}

/** Open deliverables: name and project, status, due date, "+ Add task" beside the date, and Edit / Remove. */
function DeliverableList({ rows, canAssign, canChange, onAddTask, onEdit, onRemove }: { rows: Deliverable[]; canAssign: boolean; canChange: boolean; onAddTask: (d: Deliverable) => void; onEdit: (d: Deliverable) => void; onRemove: (d: Deliverable) => void }) {
  if (!rows.length) return <p className="px-5 py-8 text-center text-sm text-ink-muted">Nothing in progress.</p>;
  const cols = "md:grid-cols-[minmax(0,1fr)_10rem_6rem_10rem]";
  return (
    <div>
      <div className={`hidden gap-4 border-b border-border px-5 py-3 text-xs font-medium tracking-wide text-ink-muted uppercase md:grid ${cols}`}>
        <span>Deliverable</span>
        <span>Status</span>
        <span className="text-right">Due</span>
        <span className="text-right">Actions</span>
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
            <span className="row-start-2 flex items-center justify-end gap-1.5 md:row-start-auto">
              {canAssign && (
                <button type="button" className="rounded-full border border-border px-3 py-1 text-xs font-medium whitespace-nowrap hover:border-ink" onClick={() => onAddTask(d)} data-testid="deliverable-add-task">
                  + Add task
                </button>
              )}
              {canChange && <RowMenu d={d} onEdit={() => onEdit(d)} onRemove={() => onRemove(d)} />}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

type DeliverableType = (typeof DELIVERABLE_TYPES)[number];
const asType = (t: string | undefined): DeliverableType => ((DELIVERABLE_TYPES as readonly string[]).includes(t ?? "") ? (t as DeliverableType) : "other");

/** "+ Add deliverable": project, name, kind, due date. v84: also Edit (same form, the project can't change). */
function AddDeliverableDialog({ clientId, services, date, editing, onClose, onDone }: { clientId: string; services: Client360["services"]; date?: string; editing?: Deliverable; onClose: () => void; onDone: (message: string) => void }) {
  const [engagementId, setEngagementId] = useState(editing?.engagementId ?? services[0]?.id ?? "");
  const [title, setTitle] = useState(editing?.title ?? "");
  const [type, setType] = useState<DeliverableType>(editing ? asType(editing.type) : "design");
  const [dueAt, setDueAt] = useState(editing?.dueAt ? istDay(editing.dueAt) : (date ?? todayIst()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function save() {
    setError(undefined);
    if (title.trim().length < 2) return setError("Write what the deliverable is");
    if (!engagementId) return setError("Pick the project");
    setBusy(true);
    try {
      const r = editing ? await api.workspace.updateDeliverable(clientId, editing.id, { title: title.trim(), type, dueAt }) : await api.workspace.addDeliverable(clientId, { engagementId, title: title.trim(), type, dueAt });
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
      title={editing ? "Edit deliverable" : "Add deliverable"}
      onClose={onClose}
      testId={editing ? "edit-deliverable-dialog" : "add-deliverable-dialog"}
      footer={
        <>
          <button type="button" className="bg-charcoal px-4 py-2 text-sm font-medium text-ivory disabled:opacity-40" disabled={busy} onClick={save}>
            {editing ? (busy ? "Saving…" : "Save changes") : busy ? "Adding…" : "Add deliverable"}
          </button>
          <button type="button" className="border border-border px-3 py-2 text-sm" onClick={onClose}>
            Cancel
          </button>
        </>
      }
    >
      <Field label="Project" required>
        <select className={inputCls} value={engagementId} onChange={(e) => setEngagementId(e.target.value)} aria-label="Project" disabled={!!editing} title={editing ? "The project can't change. Remove it and add it to the other project instead." : undefined}>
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
      <p className="text-xs text-ink-muted">
        {editing
          ? `Tasks already made from it keep their own deadlines.${editing.billingType === "monthly" ? " On a monthly retainer, a due date in another month moves it to that month." : ""}`
          : "It starts as Planned. Then use “+ Add task” on it to give it to a department or a person."}
      </p>
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
    </ActionDialog>
  );
}

/** v84: Remove a deliverable: a reason, and a warning when its open tasks will be cancelled. */
function RemoveDeliverableDialog({ clientId, d, onClose, onDone }: { clientId: string; d: Deliverable; onClose: () => void; onDone: (message: string) => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const openTasks = d.openTasks ?? 0;
  async function remove() {
    setError(undefined);
    if (reason.trim().length < 3) return setError("Say why it is being removed");
    setBusy(true);
    try {
      const r = await api.workspace.removeDeliverable(clientId, d.id, { reason: reason.trim() });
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
      title="Remove deliverable"
      onClose={onClose}
      testId="remove-deliverable-dialog"
      footer={
        <>
          <button type="button" className="bg-red px-4 py-2 text-sm font-medium text-white disabled:opacity-40" disabled={busy} onClick={remove}>
            {busy ? "Removing…" : "Remove"}
          </button>
          <button type="button" className="border border-border px-3 py-2 text-sm" onClick={onClose}>
            Cancel
          </button>
        </>
      }
    >
      <p className="text-sm">
        <span className="font-medium">{d.title}</span> <span className="text-ink-muted">· {d.serviceName}</span>
      </p>
      {openTasks > 0 && (
        <p role="status" className="rounded-xl border border-amber/40 bg-amber/10 px-3 py-2 text-sm">
          {openTasks} open task{openTasks > 1 ? "s" : ""} will be cancelled, and the people doing {openTasks > 1 ? "them" : "it"} will be told.
        </p>
      )}
      <Field label="Why remove it?" required>
        <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Added by mistake, client dropped it" aria-label="Why remove it?" autoFocus />
      </Field>
      <p className="text-xs text-ink-muted">It is hidden from the Work tab but kept in reports and the history.</p>
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
    </ActionDialog>
  );
}
