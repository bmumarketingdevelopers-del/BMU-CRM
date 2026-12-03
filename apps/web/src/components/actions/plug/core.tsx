// "+ New" entries built by core: Task, Note (client notes from the Manager workspace) and Meeting (v23: a real meeting).
import { useState } from "react";
import { canOpenCraftManager, coreCanAddTask, opsCanAddLead } from "@bmu/shared";
import type { NewDrawerProps, NewEntry } from "../new-registry";
import { useActions } from "../actions-provider";
import { AddTaskDialog, Shell } from "../tasks/task-day-plan-dialog";
import { ClientNoteDrawer } from "../client-note-drawer";
import { MeetingDrawer } from "../meeting-drawer";
import { TaskDrawer } from "../tasks/task-drawer";

export const coreNewEntries: NewEntry[] = [
  { id: "task", label: "Task", hint: "For a client or internal", allowed: (me) => coreCanAddTask(me), Drawer: NewTaskEntry },
  { id: "note", label: "Note", hint: "On a client's record", allowed: (me) => me.type === "staff" && (canOpenCraftManager(me) || opsCanAddLead(me)), Drawer: (p) => <ClientNoteDrawer {...p} kind="note" /> },
  // v23: a real meeting (on Meetings, with a Google Meet link), not a client note with a reminder.
  { id: "meeting", label: "Meeting", hint: "With a Google Meet link", allowed: (me) => me.type === "staff" && (canOpenCraftManager(me) || opsCanAddLead(me)), Drawer: MeetingDrawer },
];

/** Who can give work to others (the same roles as "Assign to someone" on the Tasks page). */
const ASSIGN_ROLES = ["founder", "admin", "am_lead", "department_head", "account_manager", "strategist"];

/**
 * Hari, 3 Dec 2026: "+ New → Task" first asks what kind: Self task (Dhanush's Add task flow: plan your own work for a
 * day) or Assign to someone (the task form, shown as a glossy card). People who can't assign go straight to Self task.
 * Anything opened with details already filled in (a client, a parent task, a date, a message, or "assign") goes straight
 * to the task form, since only it can carry them. The form, its fields and its rules are unchanged.
 */
function NewTaskEntry(props: NewDrawerProps) {
  const { me } = useActions();
  const canAssign = me.roles.some((r) => ASSIGN_ROLES.includes(r));
  const prefilled = Object.values(props.prefill ?? {}).some((v) => v !== undefined && v !== "");
  const [step, setStep] = useState<"choose" | "self" | "assign">(prefilled ? "assign" : canAssign ? "choose" : "self");
  // The glossy look follows the app's new design (the classic look keeps the plain form).
  const redesign = typeof document !== "undefined" && !!document.querySelector(".design-scope");

  if (step === "assign")
    return (
      <div className="task-form-card">
        <TaskDrawer {...props} />
      </div>
    );
  if (step === "self")
    return (
      <AddTaskDialog
        mode="plan"
        redesign={redesign}
        canAssign={canAssign}
        onAssign={() => setStep("assign")}
        onClose={props.onClose}
        onSaved={(message) => {
          props.onSaved(undefined, message);
          props.onClose();
        }}
      />
    );
  const option = (key: "self" | "assign", title: string, hint: string, icon: string) => (
    <button key={key} type="button" onClick={() => setStep(key)} className="new-task-choice" data-testid={`new-task-${key}`}>
      <span aria-hidden className={`new-task-choice-icon new-task-choice-icon-${key}`}>
        {icon}
      </span>
      <span className="min-w-0 text-left">
        <span className="block text-base font-semibold">{title}</span>
        <span className="block text-xs text-ink-muted">{hint}</span>
      </span>
    </button>
  );
  return (
    <Shell title="New task" onClose={props.onClose} redesign={redesign} testId="new-task-chooser">
      <div className="new-task-choices grid gap-3 sm:grid-cols-2">
        {option("self", "Self task", "Plan your own work for a day.", "🙋")}
        {option("assign", "Assign to someone", "Give work to a teammate, with a deadline.", "👥")}
      </div>
    </Shell>
  );
}
