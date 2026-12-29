"use client";

/**
 * Clients timeline: the payment changes Finance, HR and Client Managers make from a client's timeline.
 * - Record payment: an offline payment (bank, UPI, cash, cheque) on an unpaid invoice.
 * - Correct payment: the amount, date, method or reference of a payment already recorded (with a reason).
 * - Change due date: move an unpaid invoice's due date (with a reason).
 * - Payment entry (v85): a payment received or due entered by hand, with no invoice.
 * Every change is in the history, and changes by HR or a Client Manager are sent to Finance.
 *
 * Look: the redesign's pill fields, two columns on wider screens and one on a phone, buttons on the right (full width
 * on a phone). Each pop-up is drawn at the top of the app (a portal), so the Timeline pop-up under it can't clip it.
 */
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PAYMENT_METHODS, formatINR, paymentMethodLabels, type ClientPaymentDates } from "@bmu/shared";
import { ActionDialog, Field } from "@/components/actions/action-drawer";
import { designField, PillGroup, PillToggle, PrimaryPill, softPill } from "@/components/tasks/task-design";
import { api } from "@/lib/api";
import { todayIst } from "@/components/clients/client-task-calendar";

type Paid = ClientPaymentDates["paid"][number];
type Due = ClientPaymentDates["due"][number];
type Entry = ClientPaymentDates["entries"][number];
type Done = (message: string) => void;
type Method = (typeof PAYMENT_METHODS)[number];

const toPaise = (rupees: string) => Math.round(Number(rupees) * 100);
const toRupees = (paise: number) => String(paise / 100);
const validAmount = (rupees: string) => rupees.trim() !== "" && Number.isFinite(Number(rupees)) && Number(rupees) > 0;
const shortDay = (ymd: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));

// ---------------------------------------------------------------------------------------------------------- parts

/** The pop-up: an ActionDialog drawn at the top of the app, so a pop-up under it (the Timeline) can't clip it. */
function PaymentSheet({ title, testId, onClose, footer, children }: { title: string; testId: string; onClose: () => void; footer: ReactNode; children: ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <ActionDialog open title={title} onClose={onClose} testId={testId} footer={footer}>
      <div className="grid gap-4">{children}</div>
    </ActionDialog>,
    document.querySelector(".design-scope") ?? document.body,
  );
}

/** A short line of context at the top of a pop-up. */
function Hint({ children, tone = "soft" }: { children: ReactNode; tone?: "soft" | "green" }) {
  return <p className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${tone === "green" ? "bg-[rgb(52_167_76/0.12)] text-[#2a8a3e]" : "bg-ui-accent-soft text-ink-muted"}`}>{children}</p>;
}

/** Two fields side by side on wider screens, one under the other on a phone. */
function Row({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2">{children}</div>;
}

function AmountInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-sm text-ink-muted">₹</span>
      <input className={`${designField} pl-8`} inputMode="decimal" placeholder="0" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))} aria-label="Amount" />
    </div>
  );
}

function DateInput({ value, onChange, max, label }: { value: string; onChange: (v: string) => void; max?: string; label: string }) {
  return <input type="date" className={designField} value={value} max={max} onChange={(e) => onChange(e.target.value)} aria-label={label} />;
}

function MethodSelect({ value, onChange, methods = PAYMENT_METHODS, disabled }: { value: string; onChange: (v: string) => void; methods?: readonly string[]; disabled?: boolean }) {
  return (
    <select className={`${designField} disabled:opacity-60`} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} aria-label="How it was paid">
      {methods.map((m) => (
        <option key={m} value={m}>
          {paymentMethodLabels[m] ?? m}
        </option>
      ))}
    </select>
  );
}

function TextInput({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder?: string; label: string }) {
  return <input className={designField} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} aria-label={label} />;
}

/** Cancel and the main button on the right (full width, main on top, on a phone); an optional action on the left. */
function Footer({ busy, ok, label, onSave, onClose, left }: { busy: boolean; ok: boolean; label: string; onSave: () => void; onClose: () => void; left?: ReactNode }) {
  return (
    <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center">
      {left && <div className="flex justify-center sm:mr-auto sm:justify-start">{left}</div>}
      <button type="button" className={`${softPill} justify-center ${left ? "" : "sm:ml-auto"}`} onClick={onClose}>
        Cancel
      </button>
      <PrimaryPill className="justify-center" disabled={busy || !ok} onClick={onSave}>
        {busy ? "Saving…" : label}
      </PrimaryPill>
    </div>
  );
}

function ErrorLine({ error }: { error?: string }) {
  return error ? (
    <p className="rounded-2xl bg-[rgb(220_38_38/0.08)] px-3.5 py-2.5 text-sm text-red" role="alert">
      {error}
    </p>
  ) : null;
}

/** Runs a save, shows its error in the pop-up, and closes on success. */
function useSave(onDone: Done, onClose: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = async (save: () => Promise<{ message: string }>) => {
    setBusy(true);
    setError(undefined);
    try {
      const r = await save();
      onDone(r.message);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

// ---------------------------------------------------------------------------------------------------------- invoice payments

export function RecordPaymentDialog({ due, onClose, onDone }: { due: Due; onClose: () => void; onDone: Done }) {
  const [amount, setAmount] = useState(toRupees(due.balancePaise));
  const [method, setMethod] = useState<Method>("bank");
  const [ref, setRef] = useState("");
  const [at, setAt] = useState(todayIst());
  const { busy, error, run } = useSave(onDone, onClose);
  const ok = validAmount(amount) && ref.trim().length >= 3 && !!at;
  return (
    <PaymentSheet
      title="Record payment"
      testId="timeline-record-payment"
      onClose={onClose}
      footer={<Footer busy={busy} ok={ok} label="Record payment" onClose={onClose} onSave={() => run(() => api.finance.timelineRecordPayment(due.invoiceId, { amountPaise: toPaise(amount), method, ref: ref.trim(), at }))} />}
    >
      <Hint>
        Invoice <span className="font-semibold text-ink">{due.invoiceNumber}</span> · {formatINR(due.balancePaise)} {due.overdue ? "overdue since" : "due"} {shortDay(due.date)}
      </Hint>
      <Row>
        <Field label="Amount received" required>
          <AmountInput value={amount} onChange={setAmount} />
        </Field>
        <Field label="Date received" required>
          <DateInput value={at} max={todayIst()} onChange={setAt} label="Date received" />
        </Field>
      </Row>
      <Row>
        <Field label="How it was paid" required>
          <MethodSelect value={method} onChange={(v) => setMethod(v as Method)} />
        </Field>
        <Field label="Reference" required hint="Bank, UPI or cheque number">
          <TextInput value={ref} onChange={setRef} placeholder="e.g. UTR 4521…" label="Reference" />
        </Field>
      </Row>
      <ErrorLine error={error} />
    </PaymentSheet>
  );
}

export function EditPaymentDialog({ paid, onClose, onDone }: { paid: Paid; onClose: () => void; onDone: Done }) {
  const tds = paid.method === "tds";
  const [amount, setAmount] = useState(toRupees(paid.amountPaise));
  const [method, setMethod] = useState(paid.method);
  const [ref, setRef] = useState(paid.ref ?? "");
  const [at, setAt] = useState(paid.date);
  const [reason, setReason] = useState("");
  const { busy, error, run } = useSave(onDone, onClose);
  const ok = validAmount(amount) && (ref.trim() === "" || ref.trim().length >= 3) && !!at && reason.trim().length >= 3;
  const save = () =>
    api.finance.timelineEditPayment(paid.id, {
      amountPaise: toPaise(amount),
      method: method as Method | "tds",
      ...(ref.trim() ? { ref: ref.trim() } : {}),
      at,
      reason: reason.trim(),
    });
  return (
    <PaymentSheet title="Correct payment" testId="timeline-edit-payment" onClose={onClose} footer={<Footer busy={busy} ok={ok} label="Save correction" onClose={onClose} onSave={() => run(save)} />}>
      <Hint>
        Invoice <span className="font-semibold text-ink">{paid.invoiceNumber}</span> · recorded as {formatINR(paid.amountPaise)}, {paymentMethodLabels[paid.method] ?? paid.method}, on {shortDay(paid.date)}. The invoice&apos;s paid status follows the corrected amount.
      </Hint>
      <Row>
        <Field label="Amount" required>
          <AmountInput value={amount} onChange={setAmount} />
        </Field>
        <Field label="Date received" required>
          <DateInput value={at} max={todayIst()} onChange={setAt} label="Date received" />
        </Field>
      </Row>
      <Row>
        <Field label="How it was paid" required hint={tds ? "A TDS line stays TDS." : undefined}>
          <MethodSelect value={method} onChange={setMethod} methods={tds ? ["tds"] : PAYMENT_METHODS} disabled={tds} />
        </Field>
        <Field label="Reference">
          <TextInput value={ref} onChange={setRef} label="Reference" />
        </Field>
      </Row>
      <Field label="Why is it being corrected?" required>
        <TextInput value={reason} onChange={setReason} placeholder="e.g. Entered ₹35,000 instead of ₹35,400" label="Reason" />
      </Field>
      <ErrorLine error={error} />
    </PaymentSheet>
  );
}

export function DueDateDialog({ due, onClose, onDone }: { due: Due; onClose: () => void; onDone: Done }) {
  const [date, setDate] = useState(due.date);
  const [reason, setReason] = useState("");
  const { busy, error, run } = useSave(onDone, onClose);
  const ok = !!date && date !== due.date && reason.trim().length >= 3;
  return (
    <PaymentSheet
      title="Change due date"
      testId="timeline-due-date"
      onClose={onClose}
      footer={<Footer busy={busy} ok={ok} label="Change due date" onClose={onClose} onSave={() => run(() => api.finance.timelineChangeDueDate(due.invoiceId, { dueDate: date, reason: reason.trim() }))} />}
    >
      <Hint>
        Invoice <span className="font-semibold text-ink">{due.invoiceNumber}</span> · {formatINR(due.balancePaise)} due {shortDay(due.date)}. It shows as overdue from the day after the new date.
      </Hint>
      <Row>
        <Field label="New due date" required>
          <DateInput value={date} onChange={setDate} label="New due date" />
        </Field>
        <Field label="Why is it changing?" required>
          <TextInput value={reason} onChange={setReason} placeholder="e.g. Client pays after month-end" label="Reason" />
        </Field>
      </Row>
      <ErrorLine error={error} />
    </PaymentSheet>
  );
}

// ---------------------------------------------------------------------------------------------------------- entered by hand

/**
 * v85: a payment received or due entered by hand, for a client with no invoice behind it (e.g. billed outside the
 * CRM). Add one, or edit, mark as received or remove one already there. Not part of invoices, GST or Collections.
 */
export function PaymentEntryDialog({ clientId, entry, date: startDate, onClose, onDone }: { clientId: string; entry?: Entry; date?: string; onClose: () => void; onDone: Done }) {
  const [kind, setKind] = useState<"paid" | "due">(entry?.kind ?? (startDate && startDate > todayIst() ? "due" : "paid"));
  const [amount, setAmount] = useState(entry ? toRupees(entry.amountPaise) : "");
  const [date, setDate] = useState(entry?.date ?? startDate ?? todayIst());
  const [method, setMethod] = useState<Method>((entry?.method as Method | null) ?? "bank");
  const [ref, setRef] = useState(entry?.ref ?? "");
  const [note, setNote] = useState(entry?.note ?? "");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const { busy, error, run } = useSave(onDone, onClose);
  const paid = kind === "paid";
  const futurePaid = paid && date > todayIst();
  const ok = validAmount(amount) && !!date && !futurePaid;
  const body = { kind, amountPaise: toPaise(amount), date, ...(paid ? { method, ...(ref.trim() ? { ref: ref.trim() } : {}) } : {}), ...(note.trim() ? { note: note.trim() } : {}) };
  const save = () => (entry ? api.finance.timelineEditEntry(entry.id, body) : api.finance.timelineAddEntry(clientId, body));
  const remove = entry ? (
    confirmRemove ? (
      <span className="flex items-center gap-2 text-sm">
        <span className="text-ink-muted">Remove it?</span>
        <button type="button" className="rounded-full bg-red px-3.5 py-1.5 text-sm font-semibold text-white disabled:opacity-40" disabled={busy} onClick={() => run(() => api.finance.timelineRemoveEntry(entry.id))} data-testid="timeline-entry-remove-confirm">
          Yes, remove
        </button>
        <button type="button" className="text-sm text-ink-muted underline" onClick={() => setConfirmRemove(false)}>
          No
        </button>
      </span>
    ) : (
      <button type="button" className="text-sm text-ink-muted hover:text-red" onClick={() => setConfirmRemove(true)} data-testid="timeline-entry-remove">
        Remove entry
      </button>
    )
  ) : undefined;
  return (
    <PaymentSheet
      title={entry ? "Edit payment entry" : "Add payment entry"}
      testId="timeline-entry"
      onClose={onClose}
      footer={<Footer busy={busy} ok={ok} label={entry ? "Save changes" : "Add entry"} onClose={onClose} onSave={() => run(save)} left={remove} />}
    >
      <Hint>No invoice needed. It shows on this client&apos;s timeline only; invoices, GST and Collections are not changed.</Hint>
      <div className="[&_.design-pill-group]:flex [&_.design-pill-group]:w-full">
        <PillGroup label="Received or due">
          {(["paid", "due"] as const).map((k) => (
            <PillToggle key={k} active={kind === k} onClick={() => setKind(k)} className="flex-1" data-testid={`timeline-entry-kind-${k}`}>
              {k === "paid" ? "Payment received" : "Payment due"}
            </PillToggle>
          ))}
        </PillGroup>
      </div>
      {entry?.kind === "due" && paid && <Hint tone="green">This marks the payment as received. Set the date it came in.</Hint>}
      <Row>
        <Field label="Amount" required>
          <AmountInput value={amount} onChange={setAmount} />
        </Field>
        <Field label={paid ? "Date received" : "Due date"} required error={futurePaid ? "Can't be in the future. Pick Payment due instead." : null}>
          <DateInput value={date} max={paid ? todayIst() : undefined} onChange={setDate} label={paid ? "Date received" : "Due date"} />
        </Field>
      </Row>
      {paid && (
        <Row>
          <Field label="How it was paid" required>
            <MethodSelect value={method} onChange={(v) => setMethod(v as Method)} />
          </Field>
          <Field label="Reference" hint="Optional">
            <TextInput value={ref} onChange={setRef} placeholder="UTR, UPI or cheque no." label="Reference" />
          </Field>
        </Row>
      )}
      <Field label="Note" hint="Optional">
        <TextInput value={note} onChange={setNote} placeholder={paid ? "e.g. December retainer" : "e.g. January retainer, pays on the 10th"} label="Note" />
      </Field>
      <ErrorLine error={error} />
    </PaymentSheet>
  );
}
