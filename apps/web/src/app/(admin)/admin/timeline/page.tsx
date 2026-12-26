"use client";

/**
 * Clients timeline (Command Centre → Clients → Timeline).
 *
 * Two lists: Monthly retainers (clients with a monthly service, e.g. social media) and One time projects (clients with
 * a one-time service, e.g. website development). A client with both is in both lists. Pick a client to see their
 * timeline in a pop-up: a month calendar whose days are circles, with "Day X of N" beside the client's name.
 *
 * The period counted:
 * - Monthly retainer: from the service's start date to the same date next month (e.g. 5 Dec → 5 Jan, both counted).
 *   When that date comes, the next month's period starts on it.
 * - One time project: from the start date to the end date (when one is set).
 * Days of the period up to today are filled circles; the rest of the period are open circles. Days of cycles already
 * completed (earlier months, or the whole timeline once it has ended) are a faint green.
 */
import { Fragment, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { formatINR, paymentMethodLabels, type ClientPaymentDates, type ClientsListRow } from "@bmu/shared";
import { ActionDialog } from "@/components/actions/action-drawer";
import { LoadState } from "@/components/ui";
import { designField, PillGroup, PillToggle } from "@/components/tasks/task-design";
import { addDays, addMonths, longDay, monthName, todayIst, weekStart } from "@/components/clients/client-task-calendar";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

type Kind = "monthly" | "one_time";
const KINDS: { value: Kind; label: string }[] = [
  { value: "monthly", label: "Monthly retainers" },
  { value: "one_time", label: "One time projects" },
];

// ---------------------------------------------------------------------------------------------------------- period

/** start / end are IST dates (YYYY-MM-DD); end is null for a one-time project with no end date yet. */
type Period = { start: string; end: string | null };

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const shortDate = (ymd: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));

/** The same day of the month, n months on (the 31st becomes the last day of a shorter month). */
function sameDayMonthsOn(ymd: string, n: number) {
  const [y, m, d] = ymd.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y!, m! - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y!, m! - 1 + n, Math.min(d!, lastDay))).toISOString().slice(0, 10);
}

/** The whole span of this client's services of one kind: the first start date, and the end date when all have one. */
function spanOf(client: ClientsListRow, kind: Kind): Period | null {
  const services = client.services.filter((s) => s.billingType === kind && s.startDate);
  if (!services.length) return null;
  const start = services.map((s) => s.startDate!).sort()[0]!;
  const ends = services.map((s) => s.endDate).filter((e): e is string => !!e);
  // An end date counts only when every service of this kind has one (one still running keeps the timeline open).
  return { start, end: ends.length === services.length ? ends.sort().at(-1)! : null };
}

/** The period to show for this client's services of one kind, or null when none has a start date. */
function periodOf(client: ClientsListRow, kind: Kind, today: string): Period | null {
  const span = spanOf(client, kind);
  if (!span) return null;
  const { start, end } = span;
  if (kind === "one_time") return span;
  // Monthly: the month the reference day falls in (today, or the end date once the retainer has ended).
  const ref = end && end < today ? end : today;
  let n = 0;
  while (sameDayMonthsOn(start, n + 1) <= ref) n++;
  const periodStart = sameDayMonthsOn(start, n);
  const periodEnd = sameDayMonthsOn(start, n + 1);
  return { start: periodStart, end: end && end < periodEnd ? end : periodEnd };
}

/** "Day 5 of 32", "Starts 5 Jan 2027", "Completed", or "Day 12" for a project with no end date. */
function progressOf(p: Period, today: string) {
  const total = p.end ? dayDiff(p.start, p.end) + 1 : null;
  if (today < p.start) return { badge: `Starts ${shortDate(p.start)}`, detail: total ? `${total} days` : "End date not set" };
  if (p.end && today > p.end) return { badge: "Completed", detail: `${total} days` };
  const day = dayDiff(p.start, today) + 1;
  if (!total) return { badge: `Day ${day}`, detail: "End date not set", day };
  const left = total - day;
  return { badge: `Day ${day} of ${total}`, detail: left === 0 ? "Last day" : `${left} day${left === 1 ? "" : "s"} left`, day, total };
}

// ---------------------------------------------------------------------------------------------------------- work tags

/**
 * The tags on a client card, from this month's deliverables (done = approved, scheduled or published).
 * - A video service (name has "video", e.g. Video Editing) → Videos (reel, video).
 * - Any other service → Reels (reel), Posters (post, carousel, design) and Videos (video), each shown when the service
 *   has that work planned this month. A social media service always shows Reels and Posters, even with none planned.
 * Going by the work planned, not only the name, so services named differently (e.g. "Social & Personal Brand",
 * "UGC & Creator Marketing") still get their tags.
 */
const VIDEO_TAGS = [{ label: "Videos", types: ["reel", "video"] }];
const CONTENT_TAGS = [
  { label: "Reels", types: ["reel"] },
  { label: "Posters", types: ["post", "carousel", "design"] },
  { label: "Videos", types: ["video"] },
];

function tagsFor(s: ClientsListRow["services"][number]) {
  if (/video/i.test(s.serviceName)) return VIDEO_TAGS;
  const planned = new Set((s.thisCycle ?? []).filter((c) => c.total > 0).map((c) => c.type));
  const social = /social/i.test(s.serviceName);
  return CONTENT_TAGS.filter((t) => t.types.some((ty) => planned.has(ty)) || (social && t.label !== "Videos"));
}

function workCounts(client: ClientsListRow, kind: Kind) {
  const out = new Map<string, { label: string; done: number; total: number; todayDone: number; todayTotal: number }>();
  for (const s of client.services) {
    if (s.billingType !== kind) continue;
    for (const tag of tagsFor(s)) {
      const n = out.get(tag.label) ?? { label: tag.label, done: 0, total: 0, todayDone: 0, todayTotal: 0 };
      for (const c of s.thisCycle ?? []) {
        if (!tag.types.includes(c.type)) continue;
        n.done += c.done;
        n.total += c.total;
        n.todayDone += c.todayDone ?? 0;
        n.todayTotal += c.todayTotal ?? 0;
      }
      out.set(tag.label, n);
    }
  }
  return [...out.values()];
}

// ---------------------------------------------------------------------------------------------------------- page

export default function ClientsTimelinePage() {
  const state = useLoad(() => api.clientsActions.list());
  const [kind, setKind] = useState<Kind>("monthly");
  const [picked, setPicked] = useState<string | null>(null);
  // Find a client by name, within the list shown (Monthly retainers or One time projects).
  const [q, setQ] = useState("");

  const ofKind = useMemo(
    () => (state.data ?? []).filter((c) => c.services.some((s) => s.billingType === kind)).sort((a, b) => a.name.localeCompare(b.name)),
    [state.data, kind],
  );
  const clients = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? ofKind.filter((c) => c.name.toLowerCase().includes(needle)) : ofKind;
  }, [ofKind, q]);
  const client = clients.find((c) => c.id === picked) ?? null;
  const today = todayIst();
  const period = client ? periodOf(client, kind, today) : null;
  const progress = period ? progressOf(period, today) : null;

  return (
    <div data-testid="clients-timeline">
      <h1 className="page-title-heading font-display text-2xl sm:text-3xl">Clients timeline</h1>
      {/* 4px under the heading. */}
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <PillGroup label="Client type">
          {KINDS.map((k) => (
            <PillToggle key={k.value} active={kind === k.value} onClick={() => setKind(k.value)} data-testid={`timeline-kind-${k.value}`}>
              {k.label}
            </PillToggle>
          ))}
        </PillGroup>
        <label className="relative w-full sm:w-72">
          <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search client name"
            aria-label="Search client name"
            className={`${designField} pl-10`}
            data-testid="timeline-search"
          />
        </label>
      </div>

      <div className="mt-5">
        {state.loading || state.error ? (
          <LoadState loading={state.loading} error={state.error} />
        ) : clients.length ? (
          // Rectangular cards, three to a row (one on a phone).
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="group" aria-label={KINDS.find((k) => k.value === kind)!.label}>
            {clients.map((c) => {
              const on = c.id === picked;
              const services = c.services.filter((s) => s.billingType === kind).map((s) => s.serviceName);
              const p = periodOf(c, kind, today);
              const progress = p ? progressOf(p, today) : null;
              const counts = workCounts(c, kind);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicked(c.id)}
                  className={`flex min-w-0 cursor-pointer flex-col gap-2.5 px-4 py-3.5 text-left transition-colors ${on ? "text-ui-pill-active-ink" : "hover:bg-ui-accent-soft"}`}
                  // Set inline: the redesign rounds every `.border` box.
                  style={{
                    borderRadius: 12,
                    border: on ? "1px solid var(--ui-primary-border)" : "1px solid var(--color-border)",
                    ...(on ? { background: "var(--ui-primary-fill)", boxShadow: "var(--ui-primary-shadow)" } : {}),
                  }}
                  data-testid="timeline-client"
                >
                  {/* Line 1: the name, and the day count on the right. */}
                  <span className="flex w-full min-w-0 items-baseline justify-between gap-3">
                    <span className="truncate text-sm font-semibold" title={c.name}>
                      {c.name}
                    </span>
                    {progress && (
                      <span className="shrink-0 text-[13px] font-semibold whitespace-nowrap" data-testid="timeline-card-progress">
                        {progress.total ? (
                          <>
                            <span className={on ? "" : "text-green"}>Day {progress.day}</span>
                            <span className={`font-medium ${on ? "opacity-80" : "text-ink-muted"}`}> / {progress.total}</span>
                          </>
                        ) : (
                          <span className={on ? "" : "text-ink-muted"}>{progress.badge}</span>
                        )}
                      </span>
                    )}
                  </span>
                  {/* Line 2: each service on its own line. */}
                  <span className="flex min-w-0 flex-col gap-0.5">
                    {services.map((s, i) => (
                      <span key={`${s}-${i}`} className={`truncate text-xs ${on ? "opacity-80" : "text-ink-muted"}`} title={s}>
                        {s}
                      </span>
                    ))}
                  </span>
                  {/* Line 3 (social media / video editing): one row per type, done/due today and done/planned this month. */}
                  {counts.length > 0 && (
                    <span className="grid w-full grid-cols-[minmax(0,1fr)_4rem_4rem] gap-y-1 pt-2 text-xs" style={{ borderTop: "1px solid var(--color-border)" }} data-testid="timeline-card-counts">
                      <span />
                      <span className={`text-right text-[10px] font-semibold tracking-wider uppercase ${on ? "opacity-80" : "text-ink-muted"}`}>Today</span>
                      <span className={`text-right text-[10px] font-semibold tracking-wider uppercase ${on ? "opacity-80" : "text-ink-muted"}`}>Month</span>
                      {counts.map((k) => (
                        <Fragment key={k.label}>
                          <span className={on ? "opacity-80" : "text-ink-muted"}>{k.label}</span>
                          {/* Green when all of today's is done, amber while some is still to do; a dash when nothing is due today. */}
                          <span
                            className={`text-right font-semibold ${on ? "" : k.todayTotal === 0 ? "text-ink-muted" : k.todayDone >= k.todayTotal ? "text-green" : "text-amber"}`}
                            title={k.todayTotal ? `${k.todayDone} done of ${k.todayTotal} due today` : "Nothing due today"}
                          >
                            {k.todayTotal ? `${k.todayDone}/${k.todayTotal}` : "–"}
                          </span>
                          <span className="text-right font-semibold" title={`${k.done} done of ${k.total} planned this month`}>
                            {k.done}/{k.total}
                          </span>
                        </Fragment>
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-ink-muted">
            {q.trim() && ofKind.length ? `No client matches "${q.trim()}".` : kind === "monthly" ? "No clients on a monthly retainer yet." : "No clients with a one-time project yet."}
          </p>
        )}
      </div>

      {/* The calendar opens in a pop-up over the cards. Drawn at the top of the app, so no glass panel can trap it. */}
      {client &&
        typeof document !== "undefined" &&
        createPortal(
          <ActionDialog
            open
            wide
            title={`${client.name}'s timeline`}
            titleAside={
              progress && (
                <span className="rounded-full bg-ui-accent-soft px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap" data-testid="timeline-progress">
                  {progress.badge}
                </span>
              )
            }
            onClose={() => setPicked(null)}
            testId="timeline-popup"
          >
            <TimelineCalendar key={`${client.id}:${kind}`} client={client} kind={kind} period={period} detail={progress?.detail} />
          </ActionDialog>,
          document.querySelector(".design-scope") ?? document.body,
        )}
    </div>
  );
}

/** A small banknote, coloured by `className` (text colour). */
function CashIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`h-4 w-4 shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.6" />
      <path d="M6 9.5v.01M18 14.5v.01" />
    </svg>
  );
}

/** The payments (or unpaid invoices) of each day, keyed by YYYY-MM-DD. */
function groupByDate<T extends { date: string }>(rows: T[]) {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(r.date, [...(m.get(r.date) ?? []), r]);
  return m;
}

type Paid = ClientPaymentDates["paid"][number];
type Due = ClientPaymentDates["due"][number];

/**
 * The comment box over a day with money on it: shown while the day is hovered or focused (tap on a phone).
 * `align` keeps it inside the pop-up: the first two weekdays open to the right, the last two to the left.
 */
function PaymentBubble({ paid, due, align }: { paid?: Paid[]; due?: Due[]; align: "left" | "center" | "right" }) {
  const box = align === "left" ? "left-0" : align === "right" ? "right-0" : "left-1/2 -translate-x-1/2";
  const tail = align === "left" ? "left-4" : align === "right" ? "right-4" : "left-1/2 -translate-x-1/2";
  return (
    <div
      role="tooltip"
      className={`pointer-events-none absolute bottom-[calc(100%+10px)] z-20 hidden w-60 flex-col gap-2 bg-surface-raised p-3 text-left text-xs text-ink shadow-lg group-focus-within:flex group-hover:flex ${box}`}
      style={{ borderRadius: 12, border: "1px solid var(--color-border)" }}
      data-testid="timeline-payment-bubble"
    >
      {paid?.map((p, i) => (
        <div key={`p${i}`} className="flex items-start gap-2">
          <CashIcon className="mt-0.5 text-[#34a74c]" />
          <div className="min-w-0">
            <div className="font-semibold text-[#34a74c]">Payment received</div>
            <div>
              <span className="font-semibold">{formatINR(p.amountPaise)}</span> · {paymentMethodLabels[p.method] ?? p.method}
            </div>
            <div className="text-ink-muted">Invoice {p.invoiceNumber}</div>
          </div>
        </div>
      ))}
      {due?.map((p, i) => (
        <div key={`d${i}`} className="flex items-start gap-2">
          <CashIcon className={`mt-0.5 ${p.overdue ? "text-red" : "text-amber"}`} />
          <div className="min-w-0">
            <div className={`font-semibold ${p.overdue ? "text-red" : "text-amber"}`}>{p.overdue ? "Payment overdue" : "Payment due"}</div>
            <div>
              <span className="font-semibold">{formatINR(p.balancePaise)}</span> to pay
            </div>
            <div className="text-ink-muted">Invoice {p.invoiceNumber}</div>
          </div>
        </div>
      ))}
      {/* The tail pointing down at the circle. */}
      <span
        className={`absolute -bottom-1.5 h-3 w-3 rotate-45 bg-surface-raised ${tail}`}
        style={{ borderRight: "1px solid var(--color-border)", borderBottom: "1px solid var(--color-border)" }}
        aria-hidden
      />
    </div>
  );
}

/** One client's month: the work-calendar look, with a circle for each day. */
function TimelineCalendar({ client, kind, period, detail }: { client: ClientsListRow; kind: Kind; period: Period | null; detail?: string }) {
  const today = todayIst();
  // Opens on the month that matters: this month while the period runs, else the month it starts or ended in.
  const [month, setMonth] = useState(() => (!period ? today : today < period.start ? period.start : period.end && today > period.end ? period.end : today).slice(0, 7));
  // The circle picked (one at a time; click it again to clear). What picking a day does comes later.
  const [selected, setSelected] = useState<string | null>(null);

  const start = `${month}-01`;
  const end = addDays(`${addMonths(month, 1)}-01`, -1);
  const cells: string[] = [];
  for (let d = weekStart(start); d <= end || cells.length % 7 !== 0; d = addDays(d, 1)) cells.push(d);
  const services = client.services.filter((s) => s.billingType === kind).map((s) => s.serviceName);
  const span = spanOf(client, kind);

  // Payments: a green cash icon beside the day a payment came in, amber (red when late) beside an unpaid due date.
  // Only people with finance access get them; for anyone else the calendar shows without.
  const money = useLoad(() => api.finance.clientPaymentDates(client.id).catch(() => null));
  const paidOn = useMemo(() => groupByDate(money.data?.paid ?? []), [money.data]);
  const dueOn = useMemo(() => groupByDate(money.data?.due ?? []), [money.data]);
  const lastPaid = [...(money.data?.paid ?? [])].sort((a, b) => b.date.localeCompare(a.date))[0];
  const nextDue = [...(money.data?.due ?? [])].sort((a, b) => a.date.localeCompare(b.date))[0];

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
        {services.length > 0 && <span>{services.join(" · ")}</span>}
        {period ? (
          <span>
            {services.length > 0 && "· "}
            {shortDate(period.start)} – {period.end ? shortDate(period.end) : "no end date"}
            {detail && ` · ${detail}`}
          </span>
        ) : (
          <span>{services.length > 0 && "· "}No start date set for this service yet.</span>
        )}
      </div>
      {money.data && (lastPaid || nextDue) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" data-testid="timeline-payments">
          {lastPaid && (
            <span className="inline-flex items-center gap-1.5">
              <CashIcon className="text-[#34a74c]" />
              Paid <span className="font-semibold">{formatINR(lastPaid.amountPaise)}</span> on {shortDate(lastPaid.date)}
            </span>
          )}
          {nextDue && (
            <span className="inline-flex items-center gap-1.5">
              <CashIcon className={nextDue.overdue ? "text-red" : "text-amber"} />
              {nextDue.overdue ? "Overdue" : "Next payment"} <span className="font-semibold">{formatINR(nextDue.balancePaise)}</span> {nextDue.overdue ? "since" : "due"} {shortDate(nextDue.date)}
            </span>
          )}
        </div>
      )}
      <div data-testid="timeline-calendar">
        <div className="mb-3 flex items-center gap-2">
          <button type="button" className="rounded-full border border-border px-3 py-1 text-sm" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">
            ‹
          </button>
          <span className="min-w-36 text-center font-semibold">{monthName(month)}</span>
          <button type="button" className="rounded-full border border-border px-3 py-1 text-sm" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">
            ›
          </button>
          {month !== today.slice(0, 7) && (
            <button type="button" className="text-xs underline" onClick={() => setMonth(today.slice(0, 7))}>
              This month
            </button>
          )}
        </div>
        <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-medium text-ink-muted">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <span key={d} className="py-1">
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-2">
          {cells.map((d, i) => {
            // Only this month's own dates: the days before the 1st are empty spaces that keep the weekdays lined up.
            if (d < start || d > end) return <div key={d} aria-hidden />;
            const isToday = d === today;
            const isPicked = d === selected;
            const inPeriod = !!period && d >= period.start && (period.end ? d <= period.end : d <= today);
            // Filled: a day of the running period that has come. Open: a day of the period still ahead.
            // Past: a day of a cycle already completed (an earlier month, or the whole retainer once it has ended),
            // drawn in a faint green so the current cycle stands out.
            const running = !!period && today >= period.start && (!period.end || today <= period.end);
            const filled = running && inPeriod && d <= today;
            const ahead = inPeriod && d > today;
            const past = !filled && !!span && d >= span.start && d <= today && (!span.end || d <= span.end);
            const paid = paidOn.get(d);
            const due = dueOn.get(d);
            const dueLate = !!due?.some((x) => x.overdue);
            const moneyNote = [
              ...(paid ?? []).map((x) => `Payment received ${formatINR(x.amountPaise)} (${x.invoiceNumber})`),
              ...(due ?? []).map((x) => `${x.overdue ? "Payment overdue" : "Payment due"} ${formatINR(x.balancePaise)} (${x.invoiceNumber})`),
            ];
            return (
              <div key={d} className="group relative flex justify-center">
                {(paid || due) && <PaymentBubble paid={paid} due={due} align={i % 7 < 2 ? "left" : i % 7 > 4 ? "right" : "center"} />}
                {/* Beside the circle: green cash = paid this day; amber = payment due this day (red once late). */}
                {(paid || due) && (
                  <span
                    className="pointer-events-none absolute top-1/2 flex -translate-y-1/2 flex-col gap-0.5"
                    style={{ left: "calc(50% + 24px)" }}
                    aria-hidden
                    data-testid="timeline-day-payment"
                  >
                    {paid && <CashIcon className="text-[#34a74c]" />}
                    {due && <CashIcon className={dueLate ? "text-red" : "text-amber"} />}
                  </span>
                )}
                {/* Size, shape and outline set inline: the redesign gives every `.border` box 14px corners. */}
                <button
                  type="button"
                  aria-pressed={isPicked}
                  aria-label={`${longDay(d)}${filled ? " · done" : past ? " · completed cycle" : ahead ? " · ahead" : ""}${moneyNote.length ? ` · ${moneyNote.join(" · ")}` : ""}`}
                  onClick={() => setSelected(isPicked ? null : d)}
                  className={`flex shrink-0 cursor-pointer items-center justify-center text-xs transition-colors ${filled ? "font-semibold text-ui-pill-active-ink" : past ? "font-medium" : isToday || ahead ? "text-ink hover:bg-ui-accent-soft" : "text-ink-muted hover:bg-ui-accent-soft hover:text-ink"} ${isToday ? "font-bold" : ""}`}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: "9999px",
                    border: isToday
                      ? "2px solid var(--color-ink)"
                      : filled
                        ? "1px solid var(--ui-primary-border)"
                        : past
                          ? "1px solid rgb(52 167 76 / 0.4)"
                          : ahead
                            ? "1px solid var(--color-ink-muted)"
                            : "1px solid var(--color-border)",
                    ...(filled ? { background: "#34a74c", boxShadow: "var(--ui-primary-shadow)" } : {}),
                    // Completed cycle: about 18% green, a faint green edge and muted green-grey numbers.
                    ...(past ? { background: "rgb(52 167 76 / 0.18)", color: "rgb(52 167 76 / 0.7)" } : {}),
                    // Picked: a ring around the circle, so it shows on filled and open circles alike.
                    ...(isPicked ? { outline: "2px solid var(--color-ink)", outlineOffset: 2 } : {}),
                  }}
                  data-date={d}
                  data-state={filled ? "done" : past ? "past" : ahead ? "ahead" : "outside"}
                  data-testid="timeline-day"
                >
                  {Number(d.slice(8))}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}



