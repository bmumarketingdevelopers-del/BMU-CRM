"use client";

/**
 * A client's timeline calendar: used by Command Centre → Clients → Timeline (in a pop-up) and by the Timeline tab
 * on the team Client 360 page (for Client Managers).
 *
 * The period counted:
 * - Monthly retainer: from the service's start date to the same date next month (e.g. 5 Dec → 5 Jan, both counted).
 *   When that date comes, the next month's period starts on it.
 * - One time project: from the start date to the end date (when one is set).
 * Days of the period up to today are filled circles; the rest of the period are open circles. Days of cycles already
 * completed (earlier months, or the whole timeline once it has ended) are a faint green.
 *
 * Payments: a green cash icon beside the day a payment came in, amber (red when late) beside an unpaid due date.
 * Founder, Branch Manager, Finance, HR and Client Managers see them, and below the calendar can record a payment,
 * correct one already recorded, or move a due date.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { formatINR, paymentMethodLabels, type ClientPaymentDates, type ClientsListRow } from "@bmu/shared";
import { PillGroup, PillToggle } from "@/components/tasks/task-design";
import { addDays, addMonths, longDay, monthName, todayIst, weekStart } from "@/components/clients/client-task-calendar";
import { DueDateDialog, EditPaymentDialog, PaymentEntryDialog, RecordPaymentDialog } from "@/components/clients/client-timeline-payment-dialogs";
import { LoadState } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

export type TimelineKind = "monthly" | "one_time";
export const TIMELINE_KINDS: { value: TimelineKind; label: string }[] = [
  { value: "monthly", label: "Monthly retainers" },
  { value: "one_time", label: "One time projects" },
];

// ---------------------------------------------------------------------------------------------------------- period

/** start / end are IST dates (YYYY-MM-DD); end is null for a one-time project with no end date yet. */
export type Period = { start: string; end: string | null };

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
export const shortDate = (ymd: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));

/** The same day of the month, n months on (the 31st becomes the last day of a shorter month). */
function sameDayMonthsOn(ymd: string, n: number) {
  const [y, m, d] = ymd.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y!, m! - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y!, m! - 1 + n, Math.min(d!, lastDay))).toISOString().slice(0, 10);
}

/** The whole span of this client's services of one kind: the first start date, and the end date when all have one. */
export function spanOf(client: ClientsListRow, kind: TimelineKind): Period | null {
  const services = client.services.filter((s) => s.billingType === kind && s.startDate);
  if (!services.length) return null;
  const start = services.map((s) => s.startDate!).sort()[0]!;
  const ends = services.map((s) => s.endDate).filter((e): e is string => !!e);
  // An end date counts only when every service of this kind has one (one still running keeps the timeline open).
  return { start, end: ends.length === services.length ? ends.sort().at(-1)! : null };
}

/** The period to show for this client's services of one kind, or null when none has a start date. */
export function periodOf(client: ClientsListRow, kind: TimelineKind, today: string): Period | null {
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
export function progressOf(p: Period, today: string) {
  const total = p.end ? dayDiff(p.start, p.end) + 1 : null;
  if (today < p.start) return { badge: `Starts ${shortDate(p.start)}`, detail: total ? `${total} days` : "End date not set" };
  if (p.end && today > p.end) return { badge: "Completed", detail: `${total} days` };
  const day = dayDiff(p.start, today) + 1;
  if (!total) return { badge: `Day ${day}`, detail: "End date not set", day };
  const left = total - day;
  return { badge: `Day ${day} of ${total}`, detail: left === 0 ? "Last day" : `${left} day${left === 1 ? "" : "s"} left`, day, total };
}

// ---------------------------------------------------------------------------------------------------------- money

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

/** Green for a payment received, amber for one due, red once it is late. */
const entryTone = (e: { kind: string; overdue: boolean }) => (e.kind === "paid" ? "text-[#34a74c]" : e.overdue ? "text-red" : "text-amber");

/** The payments (or unpaid invoices) of each day, keyed by YYYY-MM-DD. */
function groupByDate<T extends { date: string }>(rows: T[]) {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(r.date, [...(m.get(r.date) ?? []), r]);
  return m;
}

type Paid = ClientPaymentDates["paid"][number];
type Due = ClientPaymentDates["due"][number];
/** v85: a payment received or due entered by hand (no invoice). */
type Entry = ClientPaymentDates["entries"][number];
type Editing = { kind: "record" | "due"; row: Due } | { kind: "edit"; row: Paid } | { kind: "entry"; row?: Entry; date?: string } | null;

/**
 * The comment box over a day with money on it: shown while the day is hovered or focused (tap on a phone).
 * `align` keeps it inside the pop-up: the first two weekdays open to the right, the last two to the left.
 */
function PaymentBubble({ paid, due, entries, align }: { paid?: Paid[]; due?: Due[]; entries?: Entry[]; align: "left" | "center" | "right" }) {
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
      {entries?.map((e) => (
        <div key={e.id} className="flex items-start gap-2">
          <CashIcon className={`mt-0.5 ${entryTone(e)}`} />
          <div className="min-w-0">
            <div className={`font-semibold ${entryTone(e)}`}>{e.kind === "paid" ? "Payment received" : e.overdue ? "Payment overdue" : "Payment due"}</div>
            <div>
              <span className="font-semibold">{formatINR(e.amountPaise)}</span>
              {e.kind === "paid" && e.method ? ` · ${paymentMethodLabels[e.method] ?? e.method}` : e.kind === "due" ? " to pay" : ""}
            </div>
            <div className="text-ink-muted">{e.note ? `Entered by hand · ${e.note}` : "Entered by hand (no invoice)"}</div>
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

const rowAction = "rounded-full border border-border px-2.5 py-0.5 text-xs hover:border-ink";
/** The Paid / Overdue line above the calendar: each part is a button that opens its day. */
const moneyPill = "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2 py-0.5 -mx-2 text-left hover:bg-ui-accent-soft";

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-ink-muted" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 20h4L19 9l-4-4L4 16v4z" />
      <path d="m13.5 6.5 4 4" />
    </svg>
  );
}
const listHeading = "mb-1.5 text-[10px] font-semibold tracking-wider text-ink-muted uppercase";

/** An unpaid invoice: Record payment and Change due date (for the people who may change payments). */
function DueRow({ d, canEdit, onEdit }: { d: Due; canEdit: boolean; onEdit: (e: Editing) => void }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2">
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <CashIcon className={d.overdue ? "text-red" : "text-amber"} />
        <span className="font-semibold">{formatINR(d.balancePaise)}</span>
        <span className="text-ink-muted">
          · {d.invoiceNumber} · {d.overdue ? "overdue since" : "due"} {shortDate(d.date)}
        </span>
      </span>
      {canEdit && (
        <span className="flex gap-1.5">
          <button type="button" className={rowAction} onClick={() => onEdit({ kind: "record", row: d })} data-testid="timeline-record-payment-open">
            Record payment
          </button>
          <button type="button" className={rowAction} onClick={() => onEdit({ kind: "due", row: d })} data-testid="timeline-due-date-open">
            Change due date
          </button>
        </span>
      )}
    </li>
  );
}

/** A payment received: Correct (offline payments only; online ones are changed by the gateway). */
function PaidRow({ p, canEdit, onEdit }: { p: Paid; canEdit: boolean; onEdit: (e: Editing) => void }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2">
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <CashIcon className="text-[#34a74c]" />
        <span className="font-semibold">{formatINR(p.amountPaise)}</span>
        <span className="text-ink-muted">
          · {paymentMethodLabels[p.method] ?? p.method} · {p.invoiceNumber} · {shortDate(p.date)}
          {p.ref ? ` · ${p.ref}` : ""}
        </span>
      </span>
      {canEdit &&
        (p.editable ? (
          <button type="button" className={rowAction} onClick={() => onEdit({ kind: "edit", row: p })} data-testid="timeline-edit-payment-open">
            Correct
          </button>
        ) : (
          <span className="text-ink-muted" title="Online payments are changed by the payment gateway. Ask Finance for a credit note or refund.">
            Online payment
          </span>
        ))}
    </li>
  );
}

/** v85: a payment received or due entered by hand: Edit (change it, mark as received, or remove it). */
function EntryRow({ e, canEdit, onEdit }: { e: Entry; canEdit: boolean; onEdit: (x: Editing) => void }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2" data-testid="timeline-entry-row">
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <CashIcon className={entryTone(e)} />
        <span className="font-semibold">{formatINR(e.amountPaise)}</span>
        <span className="text-ink-muted">
          · {e.kind === "paid" ? (e.method ? (paymentMethodLabels[e.method] ?? e.method) : "Received") : e.overdue ? "overdue since" : "due"} {e.kind === "paid" ? `· ${shortDate(e.date)}` : shortDate(e.date)}
          {e.ref ? ` · ${e.ref}` : ""}
          {e.note ? ` · ${e.note}` : ""} · <span title={e.by ? `Last changed by ${e.by}` : undefined}>by hand</span>
        </span>
      </span>
      {canEdit && (
        <button type="button" className={rowAction} onClick={() => onEdit({ kind: "entry", row: e })} data-testid="timeline-entry-edit">
          {e.kind === "due" ? "Edit / mark received" : "Edit"}
        </button>
      )}
    </li>
  );
}

const RECENT = 5;
type Received = { t: "invoice"; p: Paid } | { t: "entry"; e: Entry };
const receivedKey = (r: Received) => (r.t === "invoice" ? r.p.id : r.e.id);
const receivedDate = (r: Received) => (r.t === "invoice" ? r.p.date : r.e.date);

/**
 * Below the calendar:
 * - The day picked on the calendar, when it has money on it: its payments and dues, with their buttons.
 * - Unpaid: invoices still owed (Record payment, Change due date) and payments due entered by hand (Edit).
 * - Recent payments: the latest few from any month, from invoices (Correct) or entered by hand (Edit).
 * - "+ Add payment entry": a payment received or due entered by hand, for a client with no invoice (or one billed
 *   outside the CRM). A client with no invoices also gets "+ New invoice" for those who may raise one.
 */
function PaymentsList({ clientId, money, day, onEdit, onClearDay }: { clientId: string; money: ClientPaymentDates; day: string | null; onEdit: (e: Editing) => void; onClearDay: () => void }) {
  const [all, setAll] = useState(false);
  const due = [...money.due].sort((a, b) => a.date.localeCompare(b.date));
  const dueEntries = money.entries.filter((e) => e.kind === "due").sort((a, b) => a.date.localeCompare(b.date));
  const received: Received[] = [...money.paid.map((p): Received => ({ t: "invoice", p })), ...money.entries.filter((e) => e.kind === "paid").map((e): Received => ({ t: "entry", e }))].sort((a, b) =>
    receivedDate(b).localeCompare(receivedDate(a)),
  );
  const dayDue = day ? due.filter((d) => d.date === day) : [];
  const dayReceived = day ? received.filter((r) => receivedDate(r) === day) : [];
  const dayEntriesDue = day ? dueEntries.filter((e) => e.date === day) : [];
  const shown = all ? received : received.slice(0, RECENT);
  const { issued, drafts } = money.invoices;
  const draftNote = drafts ? `${drafts} draft invoice${drafts === 1 ? "" : "s"} waiting to be issued: payments can be recorded on ${drafts === 1 ? "it" : "them"} once issued.` : "";
  const receivedRow = (r: Received) => (r.t === "invoice" ? <PaidRow key={receivedKey(r)} p={r.p} canEdit={money.canEdit} onEdit={onEdit} /> : <EntryRow key={receivedKey(r)} e={r.e} canEdit={money.canEdit} onEdit={onEdit} />);
  return (
    <div className="mt-4 grid gap-3 border-t border-border pt-3 text-xs" data-testid="timeline-payments-list">
      {day && (dayReceived.length > 0 || dayDue.length > 0 || dayEntriesDue.length > 0) && (
        <div className="rounded-xl bg-ui-accent-soft px-3 py-2.5" data-testid="timeline-day-money">
          <p className={`${listHeading} flex items-center justify-between`}>
            <span>On {shortDate(day)}</span>
            <button type="button" className="tracking-normal normal-case underline" onClick={onClearDay}>
              Clear
            </button>
          </p>
          <ul className="grid gap-1.5">
            {dayDue.map((d) => (
              <DueRow key={d.invoiceId} d={d} canEdit={money.canEdit} onEdit={onEdit} />
            ))}
            {dayEntriesDue.map((e) => (
              <EntryRow key={e.id} e={e} canEdit={money.canEdit} onEdit={onEdit} />
            ))}
            {dayReceived.map(receivedRow)}
          </ul>
          {money.canEdit && (
            <button type="button" className={`${rowAction} mt-2 bg-surface-raised`} onClick={() => onEdit({ kind: "entry", date: day })} data-testid="timeline-day-add-entry">
              + Add entry on this day
            </button>
          )}
        </div>
      )}
      {money.canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-2" data-testid="timeline-add-entry-bar">
          <p className="text-ink-muted">{issued === 0 ? "No invoices for this client in the CRM. Enter payments received or due by hand." : "Paid or due outside an invoice? Enter it by hand."}</p>
          <span className="flex gap-1.5">
            <button type="button" className={rowAction} onClick={() => onEdit({ kind: "entry", date: day ?? undefined })} data-testid="timeline-add-entry">
              + Add payment entry
            </button>
            {issued === 0 && money.canCreateInvoice && (
              <Link href={`/team/invoices/new?clientId=${encodeURIComponent(clientId)}`} className={rowAction} data-testid="timeline-new-invoice">
                + New invoice
              </Link>
            )}
          </span>
        </div>
      )}
      {draftNote && <p className="text-amber">{draftNote}</p>}
      <div>
        <p className={listHeading}>Unpaid</p>
        {due.length || dueEntries.length ? (
          <ul className="grid gap-1.5">
            {due.map((d) => (
              <DueRow key={d.invoiceId} d={d} canEdit={money.canEdit} onEdit={onEdit} />
            ))}
            {dueEntries.map((e) => (
              <EntryRow key={e.id} e={e} canEdit={money.canEdit} onEdit={onEdit} />
            ))}
          </ul>
        ) : (
          <p className="text-ink-muted">Nothing unpaid.</p>
        )}
      </div>
      <div>
        <p className={listHeading}>Recent payments</p>
        {shown.length ? (
          <>
            <ul className="grid gap-1.5">{shown.map(receivedRow)}</ul>
            {received.length > RECENT && (
              <button type="button" className="mt-1.5 underline" onClick={() => setAll((v) => !v)}>
                {all ? "Show fewer" : `Show all ${received.length} payments`}
              </button>
            )}
          </>
        ) : (
          <p className="text-ink-muted">No payments received yet.</p>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------- calendar

/** One client's month: the work-calendar look, with a circle for each day. `onChanged` runs after a payment change. */
export function TimelineCalendar({ client, kind, period, detail, onChanged }: { client: ClientsListRow; kind: TimelineKind; period: Period | null; detail?: string; onChanged?: (message: string) => void }) {
  const today = todayIst();
  // Opens on the month that matters: this month while the period runs, else the month it starts or ended in.
  const [month, setMonth] = useState(() => (!period ? today : today < period.start ? period.start : period.end && today > period.end ? period.end : today).slice(0, 7));
  // The circle picked (one at a time; click it again to clear).
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);

  const start = `${month}-01`;
  const end = addDays(`${addMonths(month, 1)}-01`, -1);
  const cells: string[] = [];
  for (let d = weekStart(start); d <= end || cells.length % 7 !== 0; d = addDays(d, 1)) cells.push(d);
  const services = client.services.filter((s) => s.billingType === kind).map((s) => s.serviceName);
  const span = spanOf(client, kind);

  // Only people who may see client payments get them; for anyone else the calendar shows without.
  const money = useLoad(() => api.finance.clientPaymentDates(client.id).catch(() => null));
  const paidOn = useMemo(() => groupByDate(money.data?.paid ?? []), [money.data]);
  const dueOn = useMemo(() => groupByDate(money.data?.due ?? []), [money.data]);
  const entryOn = useMemo(() => groupByDate(money.data?.entries ?? []), [money.data]);
  // The Paid / Overdue line: invoice payments and dues, and those entered by hand.
  const entries = money.data?.entries ?? [];
  const lastPaid = [...(money.data?.paid ?? []).map((p) => ({ date: p.date, amountPaise: p.amountPaise })), ...entries.filter((e) => e.kind === "paid")].sort((a, b) => b.date.localeCompare(a.date))[0];
  const nextDue = [...(money.data?.due ?? []).map((d) => ({ date: d.date, amountPaise: d.balancePaise, overdue: d.overdue })), ...entries.filter((e) => e.kind === "due")].sort((a, b) => a.date.localeCompare(b.date))[0];
  const saved = (message: string) => {
    money.refresh();
    onChanged?.(message);
  };
  /** Pick a day (from a circle, or the Paid / Overdue line): go to its month and bring its payments into view. */
  const openDay = (d: string) => {
    setMonth(d.slice(0, 7));
    setSelected(d);
    setTimeout(() => document.querySelector('[data-testid="timeline-day-money"]')?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 0);
  };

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
          {/* Selecting either one opens its day under the calendar, with Correct / Record payment / Change due date. */}
          {lastPaid && (
            <button type="button" className={moneyPill} onClick={() => openDay(lastPaid.date)} title={money.data.canEdit ? "Select to correct this payment" : "Show this day"} data-testid="timeline-last-paid">
              <CashIcon className="text-[#34a74c]" />
              Paid <span className="font-semibold">{formatINR(lastPaid.amountPaise)}</span> on <span className="underline decoration-dotted underline-offset-2">{shortDate(lastPaid.date)}</span>
              {money.data.canEdit && <PencilIcon />}
            </button>
          )}
          {nextDue && (
            <button type="button" className={moneyPill} onClick={() => openDay(nextDue.date)} title={money.data.canEdit ? "Select to record the payment or change the due date" : "Show this day"} data-testid="timeline-next-due">
              <CashIcon className={nextDue.overdue ? "text-red" : "text-amber"} />
              {nextDue.overdue ? "Overdue" : "Next payment"} <span className="font-semibold">{formatINR(nextDue.amountPaise)}</span> {nextDue.overdue ? "since" : "due"} <span className="underline decoration-dotted underline-offset-2">{shortDate(nextDue.date)}</span>
              {money.data.canEdit && <PencilIcon />}
            </button>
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
            const invoicePaid = paidOn.get(d);
            const invoiceDue = dueOn.get(d);
            // v85: payments received or due entered by hand show on their day like invoice ones.
            const hand = entryOn.get(d);
            const handPaid = hand?.filter((x) => x.kind === "paid") ?? [];
            const handDue = hand?.filter((x) => x.kind === "due") ?? [];
            const paid = invoicePaid || handPaid.length > 0;
            const due = invoiceDue || handDue.length > 0;
            const dueLate = !!invoiceDue?.some((x) => x.overdue) || handDue.some((x) => x.overdue);
            const moneyNote = [
              ...(invoicePaid ?? []).map((x) => `Payment received ${formatINR(x.amountPaise)} (${x.invoiceNumber})`),
              ...(invoiceDue ?? []).map((x) => `${x.overdue ? "Payment overdue" : "Payment due"} ${formatINR(x.balancePaise)} (${x.invoiceNumber})`),
              ...(hand ?? []).map((x) => `${x.kind === "paid" ? "Payment received" : x.overdue ? "Payment overdue" : "Payment due"} ${formatINR(x.amountPaise)} (entered by hand)`),
            ];
            return (
              <div key={d} className="group relative flex justify-center">
                {(paid || due) && <PaymentBubble paid={invoicePaid} due={invoiceDue} entries={hand} align={i % 7 < 2 ? "left" : i % 7 > 4 ? "right" : "center"} />}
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
                  // A day with money opens its payments below the calendar (with "+ Add entry on this day"). An empty day
                  // opens the payment entry form for that date, for those who may change payments.
                  onClick={() => {
                    if (paid || due) return isPicked ? setSelected(null) : openDay(d);
                    setSelected(d);
                    if (money.data?.canEdit) setEditing({ kind: "entry", date: d });
                  }}
                  title={money.data?.canEdit ? (paid || due ? "See this day's payments" : "Enter a payment received or due on this day") : undefined}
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
      {money.data && <PaymentsList clientId={client.id} money={money.data} day={selected} onEdit={setEditing} onClearDay={() => setSelected(null)} />}
      {editing?.kind === "record" && <RecordPaymentDialog due={editing.row} onClose={() => setEditing(null)} onDone={saved} />}
      {editing?.kind === "due" && <DueDateDialog due={editing.row} onClose={() => setEditing(null)} onDone={saved} />}
      {editing?.kind === "edit" && <EditPaymentDialog paid={editing.row} onClose={() => setEditing(null)} onDone={saved} />}
      {editing?.kind === "entry" && <PaymentEntryDialog clientId={client.id} entry={editing.row} date={editing.date} onClose={() => setEditing(null)} onDone={saved} />}
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------- Client 360 tab

/** Client 360 → Timeline: the same calendar, on the page (Monthly retainers / One time projects when it has both). */
export function ClientTimelinePanel({ clientId, onChanged }: { clientId: string; onChanged?: (message: string) => void }) {
  const state = useLoad(() => api.clientsActions.list({ id: clientId, archived: "all", view: "timeline" }));
  const client = state.data?.[0] ?? null;
  const kinds = TIMELINE_KINDS.filter((k) => client?.services.some((s) => s.billingType === k.value));
  const [picked, setPicked] = useState<TimelineKind | null>(null);
  const kind = picked && kinds.some((k) => k.value === picked) ? picked : (kinds[0]?.value ?? null);
  if (state.loading || state.error) return <LoadState loading={state.loading} error={state.error} />;
  if (!client) return <p className="text-sm text-ink-muted">This client&apos;s timeline isn&apos;t part of your access.</p>;
  if (!kind) return <p className="text-sm text-ink-muted">No monthly retainer or one time project for this client yet.</p>;
  const today = todayIst();
  const period = periodOf(client, kind, today);
  const progress = period ? progressOf(period, today) : null;
  return (
    <section className="grid max-w-3xl gap-3" data-testid="client360-timeline">
      <div className="flex flex-wrap items-center gap-3">
        {kinds.length > 1 && (
          <PillGroup label="Client type">
            {kinds.map((k) => (
              <PillToggle key={k.value} active={kind === k.value} onClick={() => setPicked(k.value)}>
                {k.label}
              </PillToggle>
            ))}
          </PillGroup>
        )}
        {progress && (
          <span className="rounded-full bg-ui-accent-soft px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap" data-testid="timeline-progress">
            {progress.badge}
          </span>
        )}
      </div>
      <TimelineCalendar key={`${client.id}:${kind}`} client={client} kind={kind} period={period} detail={progress?.detail} onChanged={onChanged} />
    </section>
  );
}
