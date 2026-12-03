"use client";

/** v75: a task's steps with their times (added, started, paused with reason, sent to QC, approved / rejected, completed). */
import type { CoreTaskTimelineEntry } from "@bmu/shared";

const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

const dot: Record<CoreTaskTimelineEntry["kind"], string> = {
  created: "bg-ink-muted",
  started: "bg-charcoal",
  resumed: "bg-charcoal",
  paused: "bg-amber",
  sent_qc: "bg-amber",
  approved: "bg-green",
  completed: "bg-green",
  rejected: "bg-red",
  file: "bg-border",
  deadline: "bg-border",
  reassigned: "bg-border",
  other: "bg-border",
};

export function TaskTimeline({ entries }: { entries: CoreTaskTimelineEntry[] | undefined }) {
  const list = entries ?? [];
  return (
    <section data-testid="task-timeline">
      <h2 className="font-semibold">Timeline</h2>
      {list.length === 0 ? (
        <p className="mt-1 text-xs text-ink-muted">Nothing yet.</p>
      ) : (
        <ol className="mt-2 border-l border-border pl-4">
          {list.map((e) => (
            <li key={e.id} className="relative pb-3 last:pb-0">
              <span aria-hidden className={`absolute top-1.5 -left-[21px] h-2.5 w-2.5 rounded-full ring-2 ring-surface ${dot[e.kind]}`} />
              <p className="text-sm font-medium">{e.label}</p>
              <p className="text-xs text-ink-muted">
                {when.format(new Date(e.at))}
                {e.by ? ` · ${e.by}` : ""}
              </p>
              {e.note && <p className="mt-0.5 text-xs whitespace-pre-wrap">“{e.note}”</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
