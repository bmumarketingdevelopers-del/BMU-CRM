"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { coreTaskQcStateLabels, taskFlowStatusLabels as taskStatusLabels, type CoreTaskDetail, type CoreTaskFormOptions, type CoreTaskRow, type TaskStatus } from "@bmu/shared";
import { Badge } from "@/components/ui";
import { api } from "@/lib/api";
import { useActions, useActionShortcuts } from "@/components/actions/actions-provider";
import { HistoryTab } from "@/components/actions/history-tab";
import { RowMenu } from "@/components/actions/row-menu";
import { taskMenuItems, useTaskActionDialogs } from "@/components/actions/tasks/task-menu";
import { SendFileControls, SentFileList } from "@/components/sent-files";
import { PauseDialog, useStartWork } from "@/components/actions/tasks/task-pause-dialog";
import { TaskTimeline } from "@/components/actions/tasks/task-timeline";
import { SendQcDialog } from "@/components/actions/tasks/task-send-qc-dialog";
import { BackLink } from "@/components/back-link";

const day = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const dayTime = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
// v75: Paused is amber (waiting, with a reason), not red.
const statusTone = (s: string) => (s === "done" ? "green" : s === "waiting" || s === "in_qc" || s === "blocked" ? "amber" : s === "in_progress" ? "dark" : "neutral");
const btn = "ui-soft-button border border-border bg-surface-raised px-3 py-1.5 text-sm hover:border-ink disabled:opacity-40";
const primary = "bg-charcoal px-3 py-1.5 text-sm font-medium text-ivory disabled:opacity-40";

export function TaskDetailView({ id }: { id: string }) {
  const { me, openNew, notify, version } = useActions();
  const [pausing, setPausing] = useState(false);
  const [pickingQc, setPickingQc] = useState(false);
  const [task, setTask] = useState<CoreTaskDetail>();
  const [error, setError] = useState<string>();
  const [tab, setTab] = useState<"details" | "history">("details");
  const [busy, setBusy] = useState(false);
  const [n, setN] = useState(0);
  const reload = useCallback(() => setN((x) => x + 1), []);
  const { actions, dialogs } = useTaskActionDialogs(task, reload);
  // v75: Start / Resume asks to pause other work in progress (with a reason) first.
  const start = useStartWork(
    (m, u, mut) => {
      if (mut) setTask(mut.task);
      else reload();
      notify(m, u);
    },
    (m) => notify(m, null, "error"),
  );

  useEffect(() => {
    let live = true;
    api.coreTasks
      .get(id)
      .then((t) => {
        if (!live) return;
        setTask(t);
        setError(undefined);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [id, version, n]);

  // ?tab=history opens History; ?reassign=1 opens the reassign dialog once the task has loaded.
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("tab") === "history") queueMicrotask(() => setTab("history"));
    if (task && !opened && p.get("reassign") === "1" && actions) {
      queueMicrotask(() => setOpened(true));
      actions.reassign();
    }
  }, [task, opened, actions]);

  useActionShortcuts({ e: () => actions?.edit(), r: () => actions?.reassign(), d: () => actions?.deadline() });

  /** v77: send finished work to the task's QC reviewer. */
  async function sendQc() {
    if (!task) return;
    setBusy(true);
    try {
      const m = await api.coreTasks.sendQc(task.id);
      setTask(m.task);
      notify(m.message ?? "Sent for QC", m.undo);
    } catch (e) {
      notify((e as Error).message, null, "error");
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(status: TaskStatus) {
    if (!task) return;
    setBusy(true);
    try {
      const m = await api.coreTasks.status(task.id, status);
      setTask(m.task);
      notify(m.message ?? "Saved", m.undo);
    } catch (e) {
      notify((e as Error).message, null, "error");
    } finally {
      setBusy(false);
    }
  }

  if (error)
    return (
      <div className="py-10 text-center text-sm">
        <p role="alert" className="text-red">
          {error}
        </p>
        <Link href="/team/tasks" className="link-back link-plain mt-3 inline-block underline">
          Back to tasks
        </Link>
      </div>
    );
  if (!task || !actions) return <p className="ui-loading py-10 text-center text-sm text-ink-muted">Loading task…</p>;

  const t = task;
  const open = !["done", "cancelled"].includes(t.status) && !t.archivedAt && !t.isDraft;
  const manual = t.kind === "work" || t.kind === "planning";
  const items = taskMenuItems(t, actions).filter((i) => !["edit", "reassign", "deadline", "blocked"].includes(i.key));
  // v75: with a QC reviewer, finished work is sent to them, and needs the work attached first.
  const sendsToQc = !!t.qc?.reviewer && t.qc.reviewer.id !== t.owner?.id;
  const hasWork = (t.files?.length ?? 0) > 0;

  return (
    <div data-testid="task-detail">
      {/* v80: back to where you came from (e.g. Client 360 → Work), else Tasks. */}
      <BackLink href="/team/tasks" className="link-back text-xs text-ink-muted hover:underline">
        <span className="classic-only">← </span>Back
      </BackLink>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl md:text-3xl">{t.title}</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {t.engagement ? (
              <>
                <Link href={`/team/projects/${t.engagement.id}`} className="hover:underline">
                  {t.engagement.client} · {t.engagement.service}
                </Link>{" "}
                · Gate {t.engagement.gate}
              </>
            ) : t.client ? (
              t.client.name
            ) : t.isInternal ? (
              "Internal work"
            ) : null}
            {" · "}
            {t.assignedBy ? `Assigned by ${t.assignedBy}` : "Self-assigned"}
            {t.deadline ? ` · ${day.format(new Date(t.deadline))}` : ""}
            {t.deliverable && (
              <>
                {" "}
                ·{" "}
                <Link href={`/team/deliverables/${t.deliverable.id}`} className="hover:underline">
                  {t.deliverable.title}
                </Link>
              </>
            )}
            {t.parent && (
              <>
                {" "}
                · Subtask of{" "}
                <Link href={`/team/tasks/${t.parent.id}`} className="hover:underline">
                  {t.parent.title}
                </Link>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={t.overdue ? "red" : statusTone(t.status)}>{t.archivedAt ? "Archived" : t.isDraft ? "Draft" : t.overdue ? `Overdue · ${taskStatusLabels[t.status]}` : taskStatusLabels[t.status]}</Badge>
          {t.priority !== "normal" && <Badge tone={t.priority === "urgent" ? "red" : t.priority === "high" ? "amber" : "neutral"}>{t.priority}</Badge>}
          {t.qc?.state === "failed" && t.status !== "done" && (
            <span data-testid="qc-not-passed-badge">
              <Badge tone="red">QC not passed</Badge>
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {open && manual && t.can.status && (t.status === "todo" || t.status === "blocked" || t.status === "waiting") && (
          <button
            type="button"
            className={primary}
            disabled={busy || start.busy || !t.ready}
            title={t.ready ? undefined : `Waiting on ${t.waitingOn.join(", ")}`}
            onClick={() => (t.owner?.id === me.id ? start.begin(t) : setStatus("in_progress"))}
            data-testid="task-start"
          >
            {t.status === "todo" ? "Start" : "Resume"}
          </button>
        )}
        {/* v76: with a QC reviewer, "Send to … (QC)" sits below, under the attached work; here only "Mark completed". */}
        {open && manual && t.can.status && t.status === "in_progress" && !sendsToQc && (
          <button
            type="button"
            className={primary}
            disabled={busy || !!t.can.blocked.status || (!!sendsToQc && !hasWork)}
            title={t.can.blocked.status ?? (sendsToQc && !hasWork ? "Attach your work (a file or a link) first" : undefined)}
            onClick={() => setStatus("done")}
            data-testid="task-finish"
          >
            {sendsToQc ? `Send to ${t.qc!.reviewer!.name} (QC)` : "Mark completed"}
          </button>
        )}
        {open && manual && t.can.status && (t.status === "in_progress" || t.status === "todo") && (
          <button type="button" className={btn} onClick={() => setPausing(true)} data-testid="task-pause">
            Pause
          </button>
        )}
        {t.can.edit && !t.archivedAt && (
          <button type="button" className={btn} onClick={actions.edit} title="Edit (E)">
            Edit
          </button>
        )}
        {t.can.reassign && (
          <button type="button" className={btn} onClick={actions.reassign} title="Reassign (R)" disabled={!!t.can.blocked.reassign}>
            {t.owner ? "Reassign" : "Assign"}
          </button>
        )}
        {t.can.deadline && (
          <button type="button" className={btn} onClick={actions.deadline} title="Deadline (D)">
            {t.can.deadline === "request" ? "Ask for a new deadline" : "Change deadline"}
          </button>
        )}
        {t.can.handback && (
          <button type="button" className={btn} onClick={actions.handback}>
            Can&apos;t take this
          </button>
        )}
        <RowMenu label="More actions for this task" items={items} />
      </div>
      {t.can.blocked.status && open && <p className="mt-2 text-xs text-ink-muted">{t.can.blocked.status}</p>}

      {t.isDraft && <DraftBox task={t} onDone={reload} />}
      {t.archivedAt && (
        <p className="mt-4 border border-border bg-canvas px-4 py-3 text-sm">
          Archived{t.archivedReason ? `: ${t.archivedReason}` : ""}.{" "}
          {t.can.restore && (
            <button type="button" className="underline" onClick={actions.restore}>
              Restore
            </button>
          )}
        </p>
      )}
      {t.blocked && (
        <div className="mt-4 border border-amber bg-amber/10 px-4 py-3 text-sm" data-testid="blocked-box">
          <p className="font-semibold">Paused{t.blocked.since ? ` at ${dayTime.format(new Date(t.blocked.since))}` : ""}</p>
          {t.blocked.reason && <p>{t.blocked.reason}</p>}
          <p className="text-xs text-ink-muted">
            {t.blocked.waitingFor && `Waiting for ${t.blocked.waitingFor}`}
            {t.blocked.responsible && ` · ${t.blocked.responsible} can unblock it`}
            {t.blocked.expectedAt && ` · expected ${day.format(new Date(t.blocked.expectedAt))}`}
          </p>
        </div>
      )}
      {t.qc && <QcBox task={t} onSaved={(m) => { setTask(m.task); notify(m.message ?? "Saved", null); }} onError={(e) => notify(e, null, "error")} />}
      {t.pendingApprovals.length > 0 && (
        <div className="mt-4 border border-amber bg-amber/10 px-4 py-3 text-sm">
          {t.pendingApprovals.map((a) => (
            <p key={a.id}>Waiting for approval: {a.summary}</p>
          ))}
        </div>
      )}

      <div className="mt-6 flex gap-4 border-b border-border text-sm" role="tablist">
        {(["details", "history"] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-1 pb-2 ${tab === k ? "border-charcoal font-semibold" : "border-transparent text-ink-muted"}`}>
            {k === "details" ? "Details" : "History"}
          </button>
        ))}
      </div>

      {tab === "history" ? (
        <div className="mt-4">
          <HistoryTab entity="Task" id={t.id} assignments={t.assignments} />
        </div>
      ) : (
        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-6">
            {/* v75: the work itself comes first: attach it, then send it to the QC reviewer. */}
            <TaskFiles
              task={t}
              onSaved={setTask}
              notify={notify}
              footer={
                // v77: on every task in progress: with a QC reviewer it goes straight to them; without one, pick one first.
                open && manual && t.can.status && t.status === "in_progress" ? (
                  <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4" data-testid="send-qc-box">
                    <button
                      type="button"
                      className={primary}
                      disabled={busy || !!t.can.blocked.status || !hasWork}
                      title={t.can.blocked.status ?? (!hasWork ? "Attach your work (a file or a link) first" : undefined)}
                      onClick={() => (sendsToQc ? sendQc() : setPickingQc(true))}
                      data-testid="task-finish"
                    >
                      {sendsToQc ? `Send to ${t.qc!.reviewer!.name} (QC)` : "Send to QC reviewer"}
                    </button>
                    <p className="text-xs text-ink-muted">{t.can.blocked.status ?? (!hasWork ? "Attach your work above (a file or a link), then send it." : sendsToQc ? `Finished? ${t.qc!.reviewer!.name} will approve it, or send it back with a note.` : "Finished? Pick who checks it. They approve it, or send it back with a note.")}</p>
                  </div>
                ) : null
              }
            />
            {(t.description || t.brief) && (
              <section>
                {t.description && <p className="whitespace-pre-wrap text-sm">{t.description}</p>}
                {t.brief && (
                  <div className="mt-3">
                    <h2 className="text-sm font-semibold">Brief</h2>
                    <p className="whitespace-pre-wrap text-sm">{t.brief}</p>
                  </div>
                )}
              </section>
            )}
            {t.references.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold">References</h2>
                <ul className="mt-1 space-y-0.5 text-sm">
                  {t.references.map((r) => (
                    <li key={r} className="truncate">
                      {/^https?:\/\//.test(r) ? (
                        <a href={r} target="_blank" rel="noreferrer" className="underline">
                          {r}
                        </a>
                      ) : (
                        r
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <Checklist task={t} onSaved={setTask} />
            <Subtasks task={t} onAdd={() => openNew("task", { parentId: t.id, engagementId: t.engagementId ?? undefined, internal: t.isInternal ? "1" : undefined }, reload)} />
            <Dependencies task={t} onSaved={setTask} />
          </div>
          <aside className="space-y-5 text-sm">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
              <dt className="text-ink-muted">Owner</dt>
              <dd>{t.owner?.name ?? "Unassigned"}</dd>
              <dt className="text-ink-muted">Given by</dt>
              <dd>{t.assignedBy ?? "Self-assigned"}</dd>
              <dt className="text-ink-muted">Client</dt>
              <dd>{t.client?.name ?? "Internal"}</dd>
              <dt className="text-ink-muted">QC reviewer</dt>
              <dd>{t.qc?.reviewer?.name ?? "—"}</dd>
              <dt className="text-ink-muted">Deadline</dt>
              <dd className={t.overdue ? "font-semibold text-red" : ""}>{t.deadline ? `${day.format(new Date(t.deadline))}${t.overdue ? " (late)" : ""}` : "None"}</dd>
              <dt className="text-ink-muted">Department</dt>
              <dd>{t.department ?? "—"}</dd>
              {t.estimateHours != null && (
                <>
                  <dt className="text-ink-muted">Estimate</dt>
                  <dd>{t.estimateHours}h</dd>
                </>
              )}
              <dt className="text-ink-muted">Logged</dt>
              <dd>{Math.round((t.timeLoggedMin / 60) * 10) / 10}h</dd>
              <dt className="text-ink-muted">Added</dt>
              <dd>
                {day.format(new Date(t.createdAt))}
                {t.createdBy ? ` by ${t.createdBy}` : ""}
              </dd>
            </dl>
            <TaskTimeline entries={t.timeline} />
            <Tags task={t} onSaved={reload} />
          </aside>
        </div>
      )}
      {dialogs}
      {start.dialog}
      {pickingQc && (
        <SendQcDialog
          task={t}
          onClose={() => setPickingQc(false)}
          onDone={(m) => {
            setPickingQc(false);
            setTask(m.task);
            notify(m.message ?? "Sent for QC", m.undo);
          }}
        />
      )}
      {pausing && (
        <PauseDialog
          task={t}
          onClose={() => setPausing(false)}
          onDone={(m, u, mut) => {
            setPausing(false);
            if (mut) setTask(mut.task);
            notify(m, u);
          }}
        />
      )}
    </div>
  );
}

/**
 * v54: the QC check. Shows who checks it and the latest result (with the reviewer's notes when it didn't pass); the
 * reviewer passes it, or sends it back with what to fix.
 */
function QcBox({ task, onSaved, onError }: { task: CoreTaskDetail; onSaved: (m: { task: CoreTaskDetail; message?: string }) => void; onError: (m: string) => void }) {
  const qc = task.qc!;
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failing, setFailing] = useState(false);
  async function check(result: "pass" | "fail") {
    if (result === "fail" && note.trim().length < 3) return onError("Say what needs fixing");
    setBusy(true);
    try {
      onSaved(await api.coreTasks.qc(task.id, result, note.trim() || undefined));
      setNote("");
      setFailing(false);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const failed = qc.state === "failed" && task.status !== "done";
  const tone = failed ? "border-red bg-red/5" : qc.state === "passed" ? "border-green bg-green/5" : qc.state === "waiting" ? "border-amber bg-amber/10" : "border-border bg-canvas/40";
  return (
    <div className={`mt-4 border px-4 py-3 text-sm ${tone}`} data-testid="qc-box">
      <p className="font-semibold">
        {qc.state ? coreTaskQcStateLabels[qc.state] : "QC check"}
        {qc.reviewer && <span className="font-normal text-ink-muted"> · QC reviewer: {qc.reviewer.name}</span>}
      </p>
      {failed && qc.note && (
        <p className="mt-1 whitespace-pre-wrap" data-testid="qc-note">
          {qc.note}
        </p>
      )}
      {failed && <p className="mt-1 text-xs text-ink-muted">Rework it, attach the new version, then send it to the QC reviewer again.</p>}
      {qc.state === "passed" && qc.note && <p className="mt-1 whitespace-pre-wrap">{qc.note}</p>}
      {!qc.state && qc.reviewer && <p className="mt-1 text-xs text-ink-muted">When it is marked done, {qc.reviewer.name} checks it. It counts as done only once QC passes.</p>}
      {qc.state === "waiting" && !qc.mineToReview && <p className="mt-1 text-xs text-ink-muted">Waiting for {qc.reviewer?.name ?? "the reviewer"} to check it.</p>}
      {qc.mineToReview && (
        <div className="mt-3 grid gap-2" data-testid="qc-review">
          <textarea
            className="min-h-20 w-full border border-border bg-surface-raised p-2 text-sm"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={failing ? "What needs fixing (required)" : "Notes or edits (optional when it passes)"}
            aria-label="QC notes"
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primary} disabled={busy} onClick={() => check("pass")}>
              Approve
            </button>
            <button
              type="button"
              className={btn}
              disabled={busy}
              onClick={() => {
                setFailing(true);
                void check("fail");
              }}
            >
              Reject · send back for rework
            </button>
          </div>
        </div>
      )}
      {(task.qcHistory?.length ?? 0) > 0 && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-ink-muted">QC history ({task.qcHistory!.length})</summary>
          <ul className="mt-1 grid gap-1">
            {task.qcHistory!.map((h) => (
              <li key={h.id}>
                <span className={h.result === "pass" ? "text-green" : "text-red"}>{h.result === "pass" ? "Passed" : "Not passed"}</span> · {h.by} · {day.format(new Date(h.at))}
                {h.note && <span className="block whitespace-pre-wrap text-ink-muted">{h.note}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function DraftBox({ task, onDone }: { task: CoreTaskDetail; onDone: () => void }) {
  const { notify } = useActions();
  const [opts, setOpts] = useState<CoreTaskFormOptions>();
  const [pick, setPick] = useState("");
  useEffect(() => {
    if (task.engagementId) api.coreTasks.formOptions(task.engagementId).then(setOpts, () => undefined);
  }, [task.engagementId]);
  const addOns = (opts?.addOnRequests ?? []).filter((a) => a.engagementId === task.engagementId);
  async function activate() {
    try {
      const m = await api.coreTasks.activate(task.id, pick);
      notify(m.message ?? "Activated", m.undo);
      onDone();
    } catch (e) {
      notify((e as Error).message, null, "error");
    }
  }
  return (
    <div className="mt-4 border border-amber bg-amber/10 px-4 py-3 text-sm" data-testid="draft-box">
      <p className="font-semibold">Draft{task.draftReason === "out_of_scope" ? ": adds work beyond the agreed scope" : ""}</p>
      <p className="text-xs">{task.draftReason === "out_of_scope" ? "It becomes a real task once the client approves an add-on request for it." : "Finish the details and activate it."}</p>
      {task.draftReason === "out_of_scope" && task.can.edit && (
        <div className="mt-2 flex flex-wrap gap-2">
          <select className="border border-border bg-surface-raised px-2 py-1 text-sm" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Approved add-on request">
            <option value="">{addOns.length ? "Pick the approved add-on…" : "No approved add-on yet"}</option>
            {addOns.map((a) => (
              <option key={a.id} value={a.id}>
                {a.description}
              </option>
            ))}
          </select>
          <button type="button" className={primary} disabled={!pick} onClick={activate}>
            Activate
          </button>
        </div>
      )}
    </div>
  );
}

/** v38: files sent on the task. The owner, creator and watchers are told, and find them in Files ("Task"). */
function TaskFiles({ task, onSaved, notify, footer }: { task: CoreTaskDetail; onSaved: (t: CoreTaskDetail) => void; notify: (m: string) => void; /** v76: "Send to … (QC)", under the attached work. */ footer?: React.ReactNode }) {
  const done = (r: { message: string; task: CoreTaskDetail }) => {
    onSaved(r.task);
    notify(r.message);
  };
  const files = task.files ?? [];
  return (
    <section>
      <h2 className="text-sm font-semibold">Your work: files and links{files.length ? ` (${files.length})` : ""}</h2>
      {files.length ? <SentFileList files={files} /> : <p className="mt-1 text-xs text-ink-muted">Nothing attached yet. Attach the file of your work, or a link (Drive, Figma…), so the QC reviewer can check it.</p>}
      <div className="mt-2">
        <SendFileControls label="📎 Attach a file" upload={async (f) => done(await api.coreTasks.attachFile(task.id, f))} addLink={async (url) => done(await api.coreTasks.attachLink(task.id, { url }))} />
      </div>
      {footer}
    </section>
  );
}

function Checklist({ task, onSaved }: { task: CoreTaskDetail; onSaved: (t: CoreTaskDetail) => void }) {
  const { notify } = useActions();
  const [label, setLabel] = useState("");
  async function save(checklist: CoreTaskDetail["checklist"]) {
    try {
      onSaved((await api.coreTasks.edit(task.id, { checklist })).task);
    } catch (e) {
      notify((e as Error).message, null, "error");
    }
  }
  if (!task.checklist.length && !task.can.edit) return null;
  const done = task.checklist.filter((c) => c.done).length;
  return (
    <section>
      <h2 className="text-sm font-semibold">
        Checklist{" "}
        {task.checklist.length > 0 && (
          <span className="font-normal text-ink-muted">
            {done}/{task.checklist.length}
          </span>
        )}
      </h2>
      <ul className="mt-1 space-y-1">
        {task.checklist.map((c) => (
          <li key={c.id}>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={c.done} disabled={!task.can.edit || !!task.archivedAt} onChange={() => save(task.checklist.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)))} />
              <span className={c.done ? "text-ink-muted line-through" : ""}>{c.label}</span>
            </label>
          </li>
        ))}
      </ul>
      {task.can.edit && !task.archivedAt && (
        <form
          className="mt-2 flex gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (!label.trim()) return;
            save([...task.checklist, { id: Math.random().toString(36).slice(2, 10), label: label.trim(), done: false }]);
            setLabel("");
          }}
        >
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Add a checklist item" maxLength={200} className="min-w-0 flex-1 border border-border bg-surface-raised px-2 py-1 text-sm" aria-label="New checklist item" />
          <button type="submit" className={btn} disabled={!label.trim()}>
            Add
          </button>
        </form>
      )}
    </section>
  );
}

function Subtasks({ task, onAdd }: { task: CoreTaskDetail; onAdd: () => void }) {
  if (!task.subtasks.length && !task.can.addSubtask) return null;
  return (
    <section>
      <h2 className="flex items-center justify-between text-sm font-semibold">
        <span>
          Subtasks{" "}
          {task.subtasks.length > 0 && (
            <span className="font-normal text-ink-muted">
              {task.subtasks.length - task.subtasksOpen}/{task.subtasks.length} done
            </span>
          )}
        </span>
        {task.can.addSubtask && (
          <button type="button" className="text-xs font-normal text-ink-muted hover:text-ink" onClick={onAdd}>
            + Add subtask
          </button>
        )}
      </h2>
      {task.subtasks.length === 0 ? (
        <p className="mt-1 text-xs text-ink-muted">No subtasks. Split the work so the parent is done only when every piece is.</p>
      ) : (
        <ul className="mt-1 divide-y divide-border border border-border">
          {task.subtasks.map((s) => (
            <SubRow key={s.id} s={s} />
          ))}
        </ul>
      )}
    </section>
  );
}

function SubRow({ s }: { s: CoreTaskRow }) {
  return (
    <li className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
      <Link href={`/team/tasks/${s.id}`} className="min-w-0 truncate hover:underline">
        {s.title}
      </Link>
      <span className="flex shrink-0 items-center gap-2 text-xs text-ink-muted">
        {s.owner?.name ?? "Unassigned"}
        <Badge tone={statusTone(s.status)}>{taskStatusLabels[s.status]}</Badge>
      </span>
    </li>
  );
}

function Dependencies({ task, onSaved }: { task: CoreTaskDetail; onSaved: (t: CoreTaskDetail) => void }) {
  const { notify } = useActions();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<CoreTaskRow[]>([]);
  const canEdit = task.can.edit && !task.archivedAt;
  useEffect(() => {
    if (q.trim().length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      api.coreTasks
        .query({ q: q.trim(), scope: "team" })
        .then((r) => live && setFound(r.filter((x) => x.id !== task.id && !task.dependencies.some((d) => d.id === x.id)).slice(0, 6)))
        .catch(() => live && setFound([]));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, task.id, task.dependencies]);
  async function run(fn: () => Promise<{ task: CoreTaskDetail; message?: string }>) {
    try {
      const m = await fn();
      onSaved(m.task);
      setQ("");
      setFound([]);
    } catch (e) {
      notify((e as Error).message, null, "error");
    }
  }
  const shown = useMemo(() => (q.trim().length >= 2 ? found : []), [q, found]);
  if (!task.dependencies.length && !task.dependents.length && !canEdit) return null;
  return (
    <section>
      <h2 className="text-sm font-semibold">Waits on</h2>
      {task.dependencies.length === 0 && <p className="mt-1 text-xs text-ink-muted">Nothing. It can start any time.</p>}
      <ul className="mt-1 space-y-1">
        {task.dependencies.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-2 text-sm">
            <Link href={`/team/tasks/${d.id}`} className="min-w-0 truncate hover:underline">
              {d.title}
            </Link>
            <span className="flex shrink-0 items-center gap-2">
              <Badge tone={statusTone(d.status)}>{taskStatusLabels[d.status]}</Badge>
              {canEdit && (
                <button type="button" className="text-xs text-ink-muted hover:text-red" aria-label={`Remove ${d.title}`} onClick={() => run(() => api.coreTasks.removeDependency(task.id, d.id))}>
                  ✕
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className="relative mt-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add a task it waits on…" className="w-full border border-border bg-surface-raised px-2 py-1 text-sm" aria-label="Find a task it waits on" />
          {shown.length > 0 && (
            <ul className="absolute inset-x-0 top-full z-20 border border-border bg-surface shadow-lg">
              {shown.map((f) => (
                <li key={f.id}>
                  <button type="button" className="block w-full truncate px-2 py-1.5 text-left text-sm hover:bg-canvas" onClick={() => run(() => api.coreTasks.addDependency(task.id, f.id))}>
                    {f.title}
                    {f.client && <span className="text-xs text-ink-muted"> · {f.client.name}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {task.dependents.length > 0 && (
        <>
          <h2 className="mt-4 text-sm font-semibold">Blocks</h2>
          <ul className="mt-1 space-y-1 text-sm">
            {task.dependents.map((d) => (
              <li key={d.id}>
                <Link href={`/team/tasks/${d.id}`} className="hover:underline">
                  {d.title}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Tags({ task, onSaved }: { task: CoreTaskDetail; onSaved: () => void }) {
  const { notify } = useActions();
  const [name, setName] = useState("");
  async function save(tagIds: string[], names: string[] = []) {
    try {
      await api.actions.tags.set("task", task.id, { tagIds, names });
      setName("");
      onSaved();
    } catch (e) {
      notify((e as Error).message, null, "error");
    }
  }
  return (
    <section>
      <h2 className="font-semibold">Tags</h2>
      <div className="mt-1 flex flex-wrap gap-1">
        {task.tags.length === 0 && <span className="text-xs text-ink-muted">No tags</span>}
        {task.tags.map((g) => (
          <span key={g.id} className="flex items-center gap-1 border border-border px-1.5 py-0.5 text-xs">
            {g.name}
            {task.can.edit && (
              <button
                type="button"
                aria-label={`Remove tag ${g.name}`}
                className="text-ink-muted hover:text-red"
                onClick={() =>
                  save(
                    task.tags.filter((x) => x.id !== g.id).map((x) => x.id),
                    [],
                  )
                }
              >
                ✕
              </button>
            )}
          </span>
        ))}
      </div>
      {task.can.edit && (
        <form
          className="mt-2 flex gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim())
              save(
                task.tags.map((x) => x.id),
                [name.trim()],
              );
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Add a tag" maxLength={40} className="min-w-0 flex-1 border border-border bg-surface-raised px-2 py-1 text-xs" aria-label="New tag" />
          <button type="submit" className="ui-soft-button border border-border px-2 text-xs" disabled={!name.trim()}>
            Add
          </button>
        </form>
      )}
    </section>
  );
}
