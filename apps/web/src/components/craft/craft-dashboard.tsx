"use client";
// v10 craft: the specialist workspace shell. My Day essentials as a strip, personal KPIs vs the previous period,
// "what to do next", the specialty's own panels and a weekly workload chart.
import { useEffect, useState, type ReactNode } from "react";
import { CheckCircle, Clock, HourglassMedium, NotePencil, PaperPlaneRight, Prohibit, SignIn, SignOut, X, type IconProps } from "@phosphor-icons/react";
import type { ComponentType } from "react";
import Link from "next/link";
import { dashboardDefaultLayout, type CraftDashboard as Dash, type CraftStrip, type MyDayView, type WorkloadPerson } from "@bmu/shared";
import { DashGrid, type DashLayoutProps } from "@/components/dashboards/grid";
import { Heatmap, Insight, LineChart, MonthDayCalendar, PeriodPicker, RidgeWeekChart, usePeriod } from "@/components/charts";
import { Panel, StatRow, StatTile, Tabs } from "@/components/dash";
import { Button, LoadState } from "@/components/ui";
import { api } from "@/lib/api";
import { ErrorLine, NextList, fmtDay, fmtKpi, fmtTime, kpiDelta, useAction } from "./craft-bits";
import { VideoPanels } from "./panels-video";
import { ScriptPanels } from "./panels-script";
import { SocialPanels } from "./panels-social";
import { DevPanels } from "./panels-dev";
import { UxPanels } from "./panels-ux";
import { GraphicPanels } from "./panels-graphic";

export function CraftDashboard({ userId, layout, wrap }: { userId?: string } & DashLayoutProps) {
  const { period, setPeriod } = usePeriod("30d");
  const [data, setData] = useState<Dash>();
  const [error, setError] = useState<string>();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    api.craft
      .dashboard({ userId, from: period.from, to: period.to })
      .then((d) => live && (setData(d), setError(undefined)))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [userId, period.from, period.to, tick]);

  if (!data) return <LoadState loading={!error} error={error} />;
  const reload = () => setTick((t) => t + 1);
  const d = data;

  const sections: Record<string, ReactNode> = {
    strip: <Strip strip={d.strip} readOnly={d.readOnly} onChanged={reload} />,
    kpis: (
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PeriodPicker value={period} onChange={setPeriod} />
          <p className="text-xs text-ink-muted">
            {fmtDay(d.period.from)} – {fmtDay(d.period.to)}, compared with {fmtDay(d.period.prevFrom)} – {fmtDay(d.period.prevTo)}
          </p>
        </div>
        {error && <ErrorLine error={error} />}
        <StatRow cols={5}>
          {d.kpis.map((k) => (
            <StatTile key={k.key} label={k.label} value={fmtKpi(k)} delta={kpiDelta(k)} hint={k.hint} href={k.href} />
          ))}
        </StatRow>
      </div>
    ),
    next: (
      <Panel className="h-full" title="What to do next" subtitle="Overdue first, then today, client feedback and anything blocked." flush>
        <div className="px-5">
          <NextList items={d.next} />
        </div>
      </Panel>
    ),
    insights: (
      <Panel className="h-full" title="What the numbers say" subtitle="Plain-English notes from your own work.">
        {d.insights.length ? (
          <div className="-mt-4">
            {d.insights.map((t) => (
              <Insight key={t} tone={/waiting|missing|late|failed|over|blocked|only/i.test(t) ? "warn" : /strong|up from|in a row/i.test(t) ? "good" : "default"}>
                {t}
              </Insight>
            ))}
          </div>
        ) : (
          <p className="text-sm text-ink-muted">Not enough history yet. Insights appear once you finish a few tasks.</p>
        )}
      </Panel>
    ),
    panels: d.specialty ? (
      <div className="grid gap-6 [&>*]:min-w-0">
        {d.specialty === "video_editor" && <VideoPanels p={d.panels} readOnly={d.readOnly} />}
        {d.specialty === "script_writer" && <ScriptPanels p={d.panels} readOnly={d.readOnly} onChanged={reload} />}
        {d.specialty === "social_media_manager" && <SocialPanels p={d.panels} readOnly={d.readOnly} onChanged={reload} />}
        {d.specialty === "developer" && <DevPanels p={d.panels} readOnly={d.readOnly} onChanged={reload} />}
        {d.specialty === "ux_ui_designer" && <UxPanels p={d.panels} readOnly={d.readOnly} />}
        {d.specialty === "graphic_designer" && <GraphicPanels p={d.panels} readOnly={d.readOnly} onChanged={reload} />}
      </div>
    ) : null,
    workload: <Workload d={d} />,
  };

  return (
    <div className="my-workspace grid gap-6 [&>*]:min-w-0" data-craft={d.specialty ?? "none"}>
      {d.readOnly && (
        <p className="border border-border bg-canvas/60 px-4 py-2.5 text-sm">
          You are viewing <strong>{d.person.name}</strong>&apos;s {d.person.specialtyLabel.toLowerCase() || "team"} dashboard (read-only). Actions are hidden.{" "}
          <Link href="/team/specialists" className="underline">
            Back to specialists
          </Link>
        </p>
      )}
      <DashGrid host="specialist" items={layout ?? dashboardDefaultLayout("specialist")} sections={sections} wrap={wrap} />
    </div>
  );
}

/**
 * v42: this person's assigned hours (the hours Department Heads gave their tasks) against their weekly hours, this
 * week and next: the same numbers as the Workload page.
 */
function AssignedWeek({ userId }: { userId: string }) {
  const [row, setRow] = useState<WorkloadPerson | null>();
  useEffect(() => {
    let live = true;
    api.capacity
      .workload({ weeks: "2" })
      .then((v) => live && setRow(v.mode === "assigned_tasks" ? (v.people.find((p) => p.userId === userId) ?? null) : null))
      .catch(() => live && setRow(null));
    return () => {
      live = false;
    };
  }, [userId]);
  if (!row) return null;
  const [now, next] = row.cells;
  const cell = (label: string, c: WorkloadPerson["cells"][number] | undefined) =>
    c && (
      <span>
        {label}: <strong>{Math.round(c.taskHours * 10) / 10}h</strong> of {Math.round(c.availableHours)}h{c.availableHours > 0 ? ` (${c.loadPct ?? 0}%)` : ""}
        {c.leaveDays ? ` · ${c.leaveDays}d leave` : ""}
        {c.noHoursTasks ? <span className="text-[#9a6b00]"> · {c.noHoursTasks} task{c.noHoursTasks === 1 ? "" : "s"} without hours</span> : null}
      </span>
    );
  const open = (row.tasks ?? []).filter((t) => t.status !== "done");
  return (
    <div className="mb-3 border border-border bg-canvas/40 px-3 py-2 text-sm" data-testid="assigned-week">
      <p className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <span className="font-medium">Your assigned work</span>
        {cell("This week", now)}
        {cell("Next week", next)}
        {/* A small glass pill; on hover it turns sky blue and the ↗ arrow slides in (same arrow as the board cards). */}
        <Link
          href="/team/workload"
          className="group inline-flex h-7 items-center rounded-full border border-[var(--ui-glass-edge)] bg-[var(--ui-field)] px-3 text-xs font-medium text-ink shadow-[0_2px_8px_-4px_rgba(18,31,47,0.28)] transition-colors duration-150 hover:bg-[var(--ui-tint-plan-bg)] hover:text-[var(--ui-tint-plan-ink)]"
          data-testid="workload-link"
        >
          Workload
          <span aria-hidden className="ml-0 inline-flex w-0 -translate-x-1 overflow-hidden opacity-0 transition-all duration-200 ease-out group-hover:ml-1.5 group-hover:w-2.5 group-hover:translate-x-0 group-hover:opacity-100">
            <svg className="h-2.5 w-2.5 shrink-0" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M3.5 8.5 8.5 3.5M4.75 3.5H8.5v3.75" />
            </svg>
          </span>
        </Link>
      </p>
      {open.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-xs text-ink-muted">
          {open.slice(0, 5).map((t) => (
            <li key={t.id}>
              {/* No underline: a small ↗ arrow marks the link; on hover the title and arrow turn sky blue. */}
              <Link href={`/team/tasks/${t.id}`} className="group inline-flex items-center gap-1 text-ink transition-colors duration-150 hover:text-[var(--ui-tint-plan-ink)]" data-testid="assigned-task-link">
                {t.title}
                <span aria-hidden className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-[var(--bmu-canvas)] text-ink-muted transition-colors duration-150 group-hover:bg-[var(--ui-tint-plan-bg)] group-hover:text-[var(--ui-tint-plan-ink)]">
                  <svg className="h-2 w-2 transition-transform duration-150 ease-out group-hover:translate-x-px group-hover:-translate-y-px" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3.5 8.5 8.5 3.5M4.75 3.5H8.5v3.75" />
                  </svg>
                </span>
              </Link>
              {[t.client, t.hours ? `${t.hours}h` : "no hours yet", t.deadline ? `due ${fmtDay(t.deadline)}` : null].filter(Boolean).map((x) => ` · ${x}`)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Workload({ d }: { d: Dash }) {
  const [view, setView] = useState<"hours" | "tasks" | "heat">("hours");
  const w = d.workload;
  const past = w.weeks.length - w.future;
  const hours = w.hours.filter((x): x is number => x !== null);
  const last4 = hours.slice(-4);
  const prev4 = hours.slice(-8, -4);
  const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : 0);
  const busiestRow = w.heat.values.map((r) => r.reduce<number>((s, x) => s + (x ?? 0), 0));
  const busiestDay = w.heat.rows[busiestRow.indexOf(Math.max(...busiestRow))];
  const nextDue = w.due.slice(past).reduce((s, x) => s + x, 0);
  return (
    <Panel
      title="Weekly workload"
      subtitle="Hours on finished tasks and tasks finished per week; shaded weeks are planned work still to come."
      action={<Tabs value={view} onChange={setView} options={[{ value: "hours", label: "Hours" }, { value: "tasks", label: "Tasks" }, { value: "heat", label: "By day" }]} />}
    >
      <AssignedWeek userId={d.person.id} />
      {view === "heat" ? (
        <>
          {/* Classic look: the week × weekday grid. New design: month calendars (Hari's calendar sample). */}
          <div className="workload-heatmap-classic">
            <Heatmap rows={w.heat.rows} cols={w.heat.cols} values={w.heat.values} cellTitle={(r, c, v) => `${w.heat.rows[r]}, week of ${w.heat.cols[c]}: ${v ?? 0} finished`} />
          </div>
          <MonthDayCalendar rows={w.heat.rows} cols={w.heat.cols} values={w.heat.values} />
        </>
      ) : (
        <>
          {/* Classic look: the line chart. New design: pill bars (globals.css, section 26 shows one or the other). */}
          <div className="workload-line-chart">
            <LineChart
              labels={w.weeks}
              splitAt={past}
              splitLabel="Planned"
              series={
                view === "hours"
                  ? [{ key: "hours", label: "Hours logged", values: w.hours, area: true }]
                  : [
                      { key: "done", label: "Tasks finished", values: w.done, area: true },
                      { key: "due", label: "Tasks due", values: w.due, color: "grey", dashed: true },
                    ]
              }
              format={(n) => (view === "hours" ? `${Math.round(n * 10) / 10}h` : String(Math.round(n)))}
            />
          </div>
          {/* New design (Hari's pick): 3D layered ridges on both tabs. Hours = one green ridge; Tasks = due at the back,
              finished at the front. The smooth curves (CurveWeekChart) and pill bars (PillWeekChart) stay available. */}
          {view === "hours" ? (
            <RidgeWeekChart
              key="hours"
              labels={w.weeks}
              splitAt={past}
              splitLabel="Planned"
              unit="Hours"
              format={(n) => `${Math.round(n * 10) / 10}h`}
              layers={[{ key: "hours", label: "Hours logged", values: w.hours, tone: "green" }]}
            />
          ) : (
            <RidgeWeekChart
              key="tasks"
              labels={w.weeks}
              splitAt={past}
              splitLabel="Planned"
              unit="Tasks"
              layers={[
                { key: "due", label: "Tasks due", values: w.due, tone: "sky" },
                { key: "done", label: "Tasks finished", values: w.done, tone: "green" },
              ]}
            />
          )}
        </>
      )}
      <Insight>
        {view === "heat"
          ? `${busiestDay} is when you finish the most work. ${nextDue ? `${nextDue} task${nextDue === 1 ? " is" : "s are"} due in the next two weeks.` : ""}`
          : `You averaged ${avg(last4)}h a week over the last four weeks${prev4.length ? ` (${avg(prev4)}h the four before)` : ""}. ${nextDue ? `${nextDue} task${nextDue === 1 ? " is" : "s are"} due in the next two weeks.` : "Nothing is scheduled for the next two weeks yet."}`}
      </Insight>
    </Panel>
  );
}

/** My Day essentials: check-in/out, overdue / today counts and the end-of-day report. */
export function Strip({ strip, readOnly, onChanged }: { strip: CraftStrip; readOnly: boolean; onChanged: () => void }) {
  const { busy, error, run } = useAction();
  const [eodOpen, setEodOpen] = useState(false);
  return (
    <div>
      <div className="strip-grid grid gap-px border border-border bg-border sm:grid-cols-[1.3fr_repeat(5,1fr)]">
        <div className="strip-attendance flex flex-wrap items-center justify-between gap-3 bg-surface-raised px-5 py-4">
          <div>
            <p className="text-[13px] text-ink-muted">Attendance</p>
            <p className="mt-1 text-sm font-medium">
              {!strip.checkIn ? (
                strip.offDay ? `${strip.offDay}, no check-in` : "Not checked in yet"
              ) : (
                <>
                  {strip.checkOut ? "Out at " : "In since "}
                  <span className="strip-time">{fmtTime(strip.checkOut ?? strip.checkIn)}</span>
                </>
              )}
            </p>
          </div>
          {!readOnly &&
            (!strip.checkIn ? (
              strip.canCheckIn === false ? null : (
              <Button className="strip-check-in px-3 py-1.5 text-xs" disabled={!!busy} onClick={() => run("in", () => api.myDay.checkIn()).then((r) => r && onChanged())}>
                <SignIn className="strip-button-icon" size={16} weight="bold" aria-hidden />
                Check in
              </Button>
              )
            ) : !strip.checkOut ? (
              <Button variant="secondary" className="strip-check-out px-3 py-1.5 text-xs" disabled={!!busy} onClick={() => run("out", () => api.myDay.checkOut()).then((r) => r && onChanged())}>
                <SignOut className="strip-button-icon" size={16} weight="bold" aria-hidden />
                Check out
              </Button>
            ) : null)}
        </div>
        <StripStat label="Overdue" value={strip.overdue} tone={strip.overdue ? "bad" : undefined} />
        <StripStat label="Due today" value={strip.dueToday} tone={strip.dueToday ? "warn" : undefined} />
        <StripStat label="Blocked" value={strip.blocked} tone={strip.blocked ? "bad" : undefined} />
        <div className="strip-report flex flex-col justify-center bg-surface-raised px-5 py-4">
          <p className="text-[13px] text-ink-muted">End-of-day report</p>
          {strip.eodSubmitted ? (
            <p className="mt-1 text-sm text-[#5f8a12]">Sent ✓</p>
          ) : readOnly ? (
            <p className="mt-1 text-sm">Not sent yet</p>
          ) : (
            <button className={`strip-eod mt-1 text-left text-sm underline underline-offset-2 link-plain ${eodOpen ? "strip-eod-close" : ""}`} onClick={() => setEodOpen((v) => !v)}>
              {eodOpen ? <X className="strip-button-icon" size={15} weight="bold" aria-hidden /> : <NotePencil className="strip-button-icon" size={16} weight="duotone" aria-hidden />}
              {eodOpen ? "Close" : "Write it now"}
            </button>
          )}
        </div>
        {/* v87: the weekly report has its own card, like the end-of-day one. */}
        <div className="strip-report flex flex-col justify-center bg-surface-raised px-5 py-4" data-testid="strip-weekly">
          <p className="text-[13px] text-ink-muted">Weekly report</p>
          {strip.weeklySubmitted ? (
            <p className="mt-1 text-sm text-[#5f8a12]">
              Sent ✓{" "}
              {!readOnly && (
                <Link href="/team/weekly-reports" className="link-plain text-ink-muted underline underline-offset-2">
                  Open
                </Link>
              )}
            </p>
          ) : readOnly ? (
            <p className="mt-1 text-sm">Not sent yet</p>
          ) : (
            <Link href="/team/weekly-reports" className="strip-eod link-plain mt-1 text-left text-sm underline underline-offset-2">
              <NotePencil className="strip-button-icon" size={16} weight="duotone" aria-hidden />
              Write it now
            </Link>
          )}
        </div>
      </div>
      <ErrorLine error={error} />
      {eodOpen && !readOnly && (
        <EodQuick
          onDone={() => {
            setEodOpen(false);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function StripStat({ label, value, tone }: { label: string; value: number; tone?: "bad" | "warn" }) {
  const cls = tone === "bad" ? "text-[#b4432c]" : tone === "warn" ? "text-[#9a6b00]" : "text-ink";
  return (
    <Link href="/team/tasks" className="flex flex-col justify-center bg-surface-raised px-5 py-4 hover:bg-canvas/50">
      <p className="text-[13px] text-ink-muted">{label}</p>
      <p className={`mt-1 text-2xl leading-none font-semibold tabular-nums ${cls}`}>{value}</p>
    </Link>
  );
}

const lines = (v: string) => v.split("\n").map((l) => l.trim()).filter(Boolean);

/** Compact end-of-day report, pre-filled from today's tasks (same report as My Day). */
function EodQuick({ onDone }: { onDone: () => void }) {
  const [day, setDay] = useState<MyDayView>();
  const [v, setV] = useState<Record<"completed" | "pending" | "blocked" | "waiting", string>>();
  const { busy, error, run } = useAction();
  useEffect(() => {
    api.myDay.get().then((d) => {
      setDay(d);
      setV({ completed: d.eod.completed.join("\n"), pending: d.eod.pending.join("\n"), blocked: d.eod.blocked.join("\n"), waiting: d.eod.waiting.join("\n") });
    });
  }, []);
  if (!day || !v) return <p className="ui-loading mt-3 text-sm text-ink-muted">Loading your day…</p>;
  // v54: each lane has an icon and a live count of its lines (shown only in the new design).
  const icons: Record<keyof typeof v, ComponentType<IconProps>> = { completed: CheckCircle, pending: HourglassMedium, blocked: Prohibit, waiting: Clock };
  const field = (k: keyof typeof v, label: string) => {
    const Icon = icons[k];
    return (
      <label className={`eod-lane eod-lane-${k} block text-sm`}>
        <span className="eod-lane-head">
          <span className="eod-lane-icon eod-design-only" aria-hidden>
            <Icon size={16} weight="duotone" />
          </span>
          <span className="eod-lane-label text-[11px] uppercase tracking-[0.1em] text-ink-muted">{label}</span>
          <span className="eod-lane-count eod-design-only" aria-hidden>
            {lines(v[k]).length}
          </span>
        </span>
        <textarea className="eod-lane-input mt-1 w-full border border-border bg-surface-raised px-3 py-2 text-sm" rows={3} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} placeholder="One item per line" />
      </label>
    );
  };
  return (
    <div className="eod-card mt-3 border border-border bg-surface-raised p-4" data-eod>
      <div className="eod-head eod-design-only">
        <span className="eod-head-icon" aria-hidden>
          <NotePencil size={20} weight="duotone" />
        </span>
        <div>
          <p className="eod-head-title">End-of-day report</p>
          <p className="eod-head-sub">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })} · One item per line</p>
        </div>
      </div>
      <div className="eod-lanes grid gap-3 md:grid-cols-4">
        {field("completed", "Completed")}
        {field("pending", "Pending")}
        {field("blocked", "Blocked")}
        {field("waiting", "Waiting")}
      </div>
      <Button
        className="eod-submit mt-3"
        disabled={!!busy}
        onClick={() => run("eod", () => api.myDay.submitEod({ completed: lines(v.completed), pending: lines(v.pending), blocked: lines(v.blocked), waiting: lines(v.waiting) })).then((r) => r && onDone())}
      >
        <PaperPlaneRight className="strip-button-icon" size={16} weight="fill" aria-hidden />
        {busy ? "Sending…" : "Submit report"}
      </Button>
      <ErrorLine error={error} />
    </div>
  );
}
