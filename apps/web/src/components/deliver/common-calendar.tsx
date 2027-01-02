"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { contentPlanState, contentPlanStateLabels, type ContentPlanBoard, type ContentPlanBoardItem, type ContentPlanState } from "@bmu/shared";
import { ActionDialog } from "@/components/actions/action-drawer";
import { Empty } from "@/components/dash";
import { istMonth, istToday, monthLabel, shiftMonth } from "@/components/workspace/format";
import { Button, LoadState, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { useAutoRefresh } from "@/lib/use-auto-refresh";
import { planLabel } from "./content-plan-dialogs";
import { PlanItemText, PlanStatusButtons, planDayLabel } from "./plan-status";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const STATES: ContentPlanState[] = ["planned", "postponed", "missed", "posted"];
const SHOWN = 4;
const pillTone: Record<ContentPlanState, string> = { posted: "border-green bg-green/25", missed: "border-red bg-red/10", postponed: "border-amber bg-amber/15", planned: "border-border bg-canvas" };

/** One line per client in a day; its colour is the most urgent status in it. */
function byClient(items: ContentPlanBoardItem[]) {
  const m = new Map<string, { client: { id: string; name: string }; items: ContentPlanBoardItem[] }>();
  for (const i of items) m.set(i.client.id, { client: i.client, items: [...(m.get(i.client.id)?.items ?? []), i] });
  return [...m.values()];
}
const stateOf = (items: ContentPlanBoardItem[], today: string) => (["missed", "postponed", "planned", "posted"] as const).find((s) => items.some((i) => contentPlanState(i, today) === s))!;

/** The common calendar: what is planned for every client, by day. A day opens its list, to mark it posted or postpone it. */
export function CommonCalendar({ startMonth, startState }: { startMonth?: string; startState?: string }) {
  const [month, setMonth] = useState(startMonth && /^20\d\d-(0[1-9]|1[0-2])$/.test(startMonth) ? startMonth : istMonth());
  const [data, setData] = useState<ContentPlanBoard>();
  const [error, setError] = useState<string>();
  const [clientId, setClientId] = useState("");
  const [state, setState] = useState<ContentPlanState | "">(STATES.find((s) => s === startState) ?? "");
  const [day, setDay] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const turn = useRef(0);

  const load = useCallback(() => {
    const mine = ++turn.current;
    api.deliver.planBoard(month).then(
      (d) => {
        if (mine !== turn.current) return;
        setData(d);
        setError(undefined);
      },
      (e: Error) => mine === turn.current && setError(e.message),
    );
  }, [month]);
  useEffect(load, [load]);
  useAutoRefresh(load, ["ContentPlanItem", "ClientOrg"]);

  if (!data) return <LoadState loading={!error} error={error} />;
  if (data.emptyReason) return <Empty>{data.emptyReason}</Empty>;

  const today = istToday();
  const ready = data.month === month;
  const all = ready ? data.items : [];
  const clients = [...new Map(all.map((i) => [i.client.id, i.client.name]))].sort((a, b) => a[1].localeCompare(b[1]));
  // A client with nothing this month stays picked, but would not be in the list.
  const picked = clients.some(([id]) => id === clientId) ? clientId : "";
  const ofClient = all.filter((i) => !picked || i.client.id === picked);
  const items = ofClient.filter((i) => !state || contentPlanState(i, today) === state);
  const blanks = new Date(`${month}-01T00:00:00Z`).getUTCDay();
  const length = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const days = Array.from({ length }, (_, n) => `${month}-${String(n + 1).padStart(2, "0")}`);
  // The open day lists everything for that day (of the picked client), so an item does not vanish when its status changes.
  const open = day ? byClient(ofClient.filter((i) => i.day === day)) : [];

  const go = (m: string) => {
    setMonth(m);
    setDay(undefined);
  };

  return (
    <div data-testid="common-calendar">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="secondary" className="px-2 py-1" aria-label="Previous month" onClick={() => go(shiftMonth(month, -1))}>
            ←
          </Button>
          <p className="min-w-36 text-center font-medium">{monthLabel(month)}</p>
          <Button variant="secondary" className="px-2 py-1" aria-label="Next month" onClick={() => go(shiftMonth(month, 1))}>
            →
          </Button>
          <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => go(istMonth())}>
            Today
          </Button>
        </div>
        <Select className="w-auto max-w-full" aria-label="Client" value={picked} onChange={(e) => setClientId(e.target.value)}>
          <option value="">All clients</option>
          {clients.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
      </div>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Status">
        {STATES.map((s) => (
          <button key={s} type="button" aria-pressed={state === s} data-state={s} onClick={() => setState(state === s ? "" : s)} className={`border px-3 py-1.5 text-xs ${pillTone[s]} ${state === s ? "ring-1 ring-ink" : ""}`}>
            {contentPlanStateLabels[s]} <span className="font-semibold tabular-nums">{ofClient.filter((i) => contentPlanState(i, today) === s).length}</span>
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mb-3 border border-red bg-red/10 px-3 py-2 text-sm">
          {error}
        </p>
      )}
      <div className="overflow-x-auto">
        <div className={`grid min-w-[760px] grid-cols-7 gap-px border border-border bg-border text-xs ${ready ? "" : "opacity-60"}`}>
          {WEEKDAYS.map((w) => (
            <div key={w} className="bg-canvas px-2 py-1.5 font-medium text-ink-muted">
              {w}
            </div>
          ))}
          {Array.from({ length: blanks }, (_, n) => (
            <div key={`b${n}`} className="bg-canvas/50" />
          ))}
          {days.map((d) => {
            const groups = byClient(items.filter((i) => i.day === d));
            return (
              <button
                key={d}
                type="button"
                data-common-day={d}
                disabled={!ready}
                aria-label={`${planDayLabel(d)}: ${groups.length ? groups.map((g) => `${g.client.name} ${planLabel(g.items)}`).join(", ") : "nothing planned"}`}
                onClick={() => {
                  setNotice(undefined);
                  setDay(d);
                }}
                className="flex min-h-28 min-w-0 flex-col gap-1 bg-surface-raised p-1.5 text-left hover:bg-canvas"
              >
                <span className={`text-[11px] ${d === today ? "font-semibold text-ink underline" : "text-ink-muted"}`}>{Number(d.slice(8))}</span>
                {groups.slice(0, SHOWN).map((g) => (
                  <span key={g.client.id} className={`block w-full border-l-2 px-1.5 py-1 ${pillTone[stateOf(g.items, today)]}`}>
                    <span className="block truncate text-[11px] font-semibold">{g.client.name}</span>
                    <span className="block truncate text-[10px] text-ink-muted">{planLabel(g.items)}</span>
                  </span>
                ))}
                {groups.length > SHOWN && <span className="text-[11px] text-ink-muted">+{groups.length - SHOWN} more</span>}
              </button>
            );
          })}
          {Array.from({ length: (7 - ((blanks + length) % 7)) % 7 }, (_, n) => (
            <div key={`e${n}`} className="bg-canvas/50" />
          ))}
        </div>
      </div>
      {ready && all.length === 0 && <p className="mt-3 text-sm text-ink-muted">Nothing is planned for {monthLabel(month)} yet. Open a client to add content or import their Excel.</p>}

      {day && (
        <ActionDialog
          open
          title={`All content · ${planDayLabel(day)}`}
          onClose={() => setDay(undefined)}
          testId="common-day-dialog"
          footer={
            <Button type="button" variant="secondary" onClick={() => setDay(undefined)}>
              Close
            </Button>
          }
        >
          {notice && (
            <p role="status" className="border border-green bg-green/10 px-3 py-2 text-sm">
              {notice}
            </p>
          )}
          {open.length === 0 && <p className="text-ink-muted">Nothing is planned for this day.</p>}
          {open.map((g) => (
            <section key={g.client.id}>
              <h3 className="mb-1 font-semibold">
                <Link href={`/team/content-calendar/${g.client.id}?month=${month}`} className="underline">
                  {g.client.name}
                </Link>
              </h3>
              <ul className="divide-y divide-border border border-border">
                {g.items.map((i) => (
                  <li key={i.id} className="px-3 py-2" data-plan={i.id}>
                    <PlanItemText item={i} />
                    {data.canManage && (
                      <PlanStatusButtons
                        item={i}
                        onChanged={(message) => {
                          setNotice(`${g.client.name}: ${message}`);
                          load();
                        }}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </ActionDialog>
      )}
    </div>
  );
}
