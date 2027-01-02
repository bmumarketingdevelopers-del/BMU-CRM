"use client";

import { useState } from "react";
import { contentPlanState, contentPlanStateLabels, contentPlanTypeLabels, deliverChannelLabels, type ContentPlanItem, type ContentPlanState } from "@bmu/shared";
import { inputCls } from "@/components/actions/action-drawer";
import { istToday } from "@/components/workspace/format";
import { Badge, Button } from "@/components/ui";
import { api } from "@/lib/api";

const tones: Record<ContentPlanState, "green" | "red" | "amber" | "neutral"> = { posted: "green", missed: "red", postponed: "amber", planned: "neutral" };
const addDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
export const planDayLabel = (day: string) => new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

export const PlanStateBadge = ({ item }: { item: ContentPlanItem }) => {
  const state = contentPlanState(item, istToday());
  return <Badge tone={tones[state]}>{contentPlanStateLabels[state]}</Badge>;
};

/** What one planned item is: type and status, topic and channel, where it was postponed from, caption. */
export function PlanItemText({ item }: { item: ContentPlanItem }) {
  return (
    <div className="min-w-0">
      <p className="flex flex-wrap items-center gap-2 font-medium">
        {contentPlanTypeLabels[item.type]} <PlanStateBadge item={item} />
      </p>
      {(item.title || item.channel) && <p className="text-xs text-ink-muted">{[item.title, item.channel && deliverChannelLabels[item.channel]].filter(Boolean).join(" · ")}</p>}
      {item.postponedFrom && <p className="text-xs text-ink-muted">Postponed from {planDayLabel(item.postponedFrom)}</p>}
      {item.caption && <p className="mt-1 text-xs whitespace-pre-wrap">{item.caption}</p>}
    </div>
  );
}

/** "Posted" and "Postponed" (which asks for the new date) for one planned item. Used on both calendars. */
export function PlanStatusButtons({ item, onChanged }: { item: ContentPlanItem; onChanged: (message: string) => void }) {
  const next = addDay(item.day);
  const [picking, setPicking] = useState(false);
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const name = `${contentPlanTypeLabels[item.type]}${item.title ? ` "${item.title}"` : ""}`;

  const run = async (fn: () => Promise<unknown>, message: string) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      setPicking(false);
      onChanged(message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2">
      {item.postedAt ? (
        <button type="button" className="text-xs text-ink-muted underline" disabled={busy} onClick={() => run(() => api.deliver.setPlanPosted(item.id, false), `${name} is no longer marked posted.`)}>
          Undo posted
        </button>
      ) : picking ? (
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" className={`${inputCls} w-auto!`} aria-label={`New date for ${name}`} min={next} value={to} onChange={(e) => setTo(e.target.value)} />
          <Button type="button" className="px-3 py-1.5 text-xs" disabled={busy || !to} onClick={() => run(() => api.deliver.postponePlan(item.id, to), `${name} moved to ${planDayLabel(to)}.`)}>
            {busy ? "Moving…" : "Move to this date"}
          </Button>
          <button type="button" className="text-xs text-ink-muted" onClick={() => setPicking(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="px-3 py-1.5 text-xs" disabled={busy} aria-label={`Posted: ${name}`} onClick={() => run(() => api.deliver.setPlanPosted(item.id, true), `${name} marked posted.`)}>
            Posted
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="px-3 py-1.5 text-xs"
            disabled={busy}
            aria-label={`Postponed: ${name}`}
            onClick={() => {
              // Suggest today or the day after it was planned, whichever is later.
              setTo(next > istToday() ? next : istToday());
              setPicking(true);
            }}
          >
            Postponed
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1 text-xs text-red">
          {error}
        </p>
      )}
    </div>
  );
}
