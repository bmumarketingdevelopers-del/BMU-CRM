"use client";

/**
 * Clients timeline: the three payment changes Finance, HR and Client Managers make from a client's timeline.
 * - Record payment: an offline payment (bank, UPI, cash, cheque) on an unpaid invoice.
 * - Correct payment: the amount, date, method or reference of a payment already recorded (with a reason).
 * - Change due date: move an unpaid invoice's due date (with a reason).
 * Every change is in the invoice's history, and changes by HR or a Client Manager are sent to Finance.
 */
import { useState } from "react";
import { PAYMENT_METHODS, formatINR, paymentMethodLabels, type ClientPaymentDates } from "@bmu/shared";
import { ActionDialog, Field, inputCls } from "@/components/actions/action-drawer";
import { api } from "@/lib/api";
import { todayIst } from "@/components/clients/client-task-calendar";

type Paid = ClientPaymentDates["paid"][number];
type Due = ClientPaymentDates["due"][number];
type Done = (message: string) => void;

const toPaise = (rupees: string) => Math.round(Number(rupees) * 100);
const toRupees = (paise: number) => String(paise / 100);
const validAmount = (rupees: string) => rupees.trim() !== "" && Number.isFinite(Number(rupees)) && Number(rupees) > 0;

function Footer({ busy, ok, label, onSave, onClose }: { busy: boolean; ok: boolean; label: string; onSave: () => void; onClose: () => void }) {
  return (
    <>
      <button type="button" className="bg-charcoal px-4 py-2 text-sm font-medium text-ivory disabled:opacity-40" disabled={busy || !ok} onClick={onSave}>
        {busy ? "Saving…" : label}
      </button>
      <button type="button" className="ui-soft-button border border-border px-3 py-2 text-sm" onClick={onClose}>
        Cancel
      </button>
    </>
  );
}

/** Runs a save, shows its error in the dialog, and closes on success. */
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

export function RecordPaymentDialog({ due, onClose, onDone }: { due: Due; onClose: () => void; onDone: Done }) {
  const [amount, setAmount] = useState(toRupees(due.balancePaise));
  const [method, setMethod] = useState<(typeof PAYMENT_METHODS)[number]>("bank");
  const [ref, setRef] = useState("");
  const [at, setAt] = useState(todayIst());
  const { busy, error, run } = useSave(onDone, onClose);
  const ok = validAmount(amount) && ref.trim().length >= 3 && !!at;
  return (
    <ActionDialog
      open
      title={`Record payment · ${due.invoiceNumber}`}
      onClose={onClose}
      testId="timeline-record-payment"
      footer={<Footer busy={busy} ok={ok} label="Record payment" onClose={onClose} onSave={() => run(() => api.finance.timelineRecordPayment(due.invoiceId, { amountPaise: toPaise(amount), method, ref: ref.trim(), at }))} />}
    >
      <p className="text-ink-muted">{formatINR(due.balancePaise)} is due on this invoice.</p>
      <Field label="Amount received (₹)" required>
        <input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount received" />
      </Field>
      <Field label="How it was paid" required>
        <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as typeof method)} aria-label="How it was paid">
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {paymentMethodLabels[m]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Reference" required hint="Bank, UPI or cheque number, or a note for cash">
        <input className={inputCls} value={ref} onChange={(e) => setRef(e.target.value)} aria-label="Reference" />
      </Field>
      <Field label="Date received" required>
        <input type="date" className={inputCls} value={at} max={todayIst()} onChange={(e) => setAt(e.target.value)} aria-label="Date received" />
      </Field>
      {error && <p className="text-red" role="alert">{error}</p>}
    </ActionDialog>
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
      method: method as (typeof PAYMENT_METHODS)[number] | "tds",
      ...(ref.trim() ? { ref: ref.trim() } : {}),
      at,
      reason: reason.trim(),
    });
  return (
    <ActionDialog
      open
      title={`Correct payment · ${paid.invoiceNumber}`}
      onClose={onClose}
      testId="timeline-edit-payment"
      footer={<Footer busy={busy} ok={ok} label="Save correction" onClose={onClose} onSave={() => run(save)} />}
    >
      <p className="text-ink-muted">
        Recorded as {formatINR(paid.amountPaise)} · {paymentMethodLabels[paid.method] ?? paid.method} on {paid.date}. The invoice&apos;s paid status follows the corrected amount.
      </p>
      <Field label="Amount (₹)" required>
        <input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount" />
      </Field>
      <Field label="How it was paid" required hint={tds ? "A TDS line stays TDS." : undefined}>
        <select className={inputCls} value={method} disabled={tds} onChange={(e) => setMethod(e.target.value)} aria-label="How it was paid">
          {(tds ? ["tds"] : PAYMENT_METHODS).map((m) => (
            <option key={m} value={m}>
              {paymentMethodLabels[m]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Reference">
        <input className={inputCls} value={ref} onChange={(e) => setRef(e.target.value)} aria-label="Reference" />
      </Field>
      <Field label="Date received" required>
        <input type="date" className={inputCls} value={at} max={todayIst()} onChange={(e) => setAt(e.target.value)} aria-label="Date received" />
      </Field>
      <Field label="Why is it being corrected?" required>
        <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Entered ₹35,000 instead of ₹35,400" aria-label="Reason" />
      </Field>
      {error && <p className="text-red" role="alert">{error}</p>}
    </ActionDialog>
  );
}

type Entry = ClientPaymentDates["entries"][number];

/**
 * v85: a payment received or due entered by hand, for a client with no invoice behind it (e.g. billed outside the
 * CRM). Add one, or edit, mark as received or remove one already there. Not part of invoices, GST or Collections.
 */
export function PaymentEntryDialog({ clientId, entry, date: startDate, onClose, onDone }: { clientId: string; entry?: Entry; date?: string; onClose: () => void; onDone: Done }) {
  const [kind, setKind] = useState<"paid" | "due">(entry?.kind ?? (startDate && startDate > todayIst() ? "due" : "paid"));
  const [amount, setAmount] = useState(entry ? toRupees(entry.amountPaise) : "");
  const [date, setDate] = useState(entry?.date ?? startDate ?? todayIst());
  const [method, setMethod] = useState<(typeof PAYMENT_METHODS)[number]>((entry?.method as (typeof PAYMENT_METHODS)[number] | null) ?? "bank");
  const [ref, setRef] = useState(entry?.ref ?? "");
  const [note, setNote] = useState(entry?.note ?? "");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const { busy, error, run } = useSave(onDone, onClose);
  const paid = kind === "paid";
  const futurePaid = paid && date > todayIst();
  const ok = validAmount(amount) && !!date && !futurePaid;
  const body = { kind, amountPaise: toPaise(amount), date, ...(paid ? { method, ...(ref.trim() ? { ref: ref.trim() } : {}) } : {}), ...(note.trim() ? { note: note.trim() } : {}) };
  const save = () => (entry ? api.finance.timelineEditEntry(entry.id, body) : api.finance.timelineAddEntry(clientId, body));
  return (
    <ActionDialog
      open
      title={entry ? "Edit payment entry" : "Add payment entry"}
      onClose={onClose}
      testId="timeline-entry"
      footer={
        <>
          <Footer busy={busy} ok={ok} label={entry ? "Save" : "Add entry"} onClose={onClose} onSave={() => run(save)} />
          {entry &&
            (confirmRemove ? (
              <button type="button" className="ml-auto bg-red px-3 py-2 text-sm font-medium text-ivory disabled:opacity-40" disabled={busy} onClick={() => run(() => api.finance.timelineRemoveEntry(entry.id))} data-testid="timeline-entry-remove-confirm">
                Yes, remove it
              </button>
            ) : (
              <button type="button" className="ml-auto px-2 py-2 text-sm text-ink-muted hover:text-red" onClick={() => setConfirmRemove(true)} data-testid="timeline-entry-remove">
                Remove
              </button>
            ))}
        </>
      }
    >
      <p className="text-ink-muted">For a payment with no invoice in the CRM. It shows on this client&apos;s timeline only; invoices, GST and Collections are not changed.</p>
      <div className="flex gap-2" role="radiogroup" aria-label="Received or due">
        {(["paid", "due"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => setKind(k)}
            className={`rounded-full border px-3 py-1 text-sm ${kind === k ? "border-ink bg-charcoal text-ivory" : "border-border hover:border-ink"}`}
          >
            {k === "paid" ? "Payment received" : "Payment due"}
          </button>
        ))}
      </div>
      {entry?.kind === "due" && paid && <p className="text-xs text-[#34a74c]">This marks the payment as received. Set the date it came in.</p>}
      <Field label="Amount (₹)" required>
        <input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount" />
      </Field>
      <Field label={paid ? "Date received" : "Due date"} required error={futurePaid ? "A payment received can't be in the future. Pick Payment due instead." : null}>
        <input type="date" className={inputCls} value={date} {...(paid ? { max: todayIst() } : {})} onChange={(e) => setDate(e.target.value)} aria-label={paid ? "Date received" : "Due date"} />
      </Field>
      {paid && (
        <>
          <Field label="How it was paid" required>
            <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as typeof method)} aria-label="How it was paid">
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {paymentMethodLabels[m]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Reference" hint="Bank, UPI or cheque number (optional)">
            <input className={inputCls} value={ref} onChange={(e) => setRef(e.target.value)} aria-label="Reference" />
          </Field>
        </>
      )}
      <Field label="Note">
        <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder={paid ? "e.g. December retainer" : "e.g. January retainer, client pays on the 10th"} aria-label="Note" />
      </Field>
      {error && <p className="text-red" role="alert">{error}</p>}
    </ActionDialog>
  );
}

export function DueDateDialog({ due, onClose, onDone }: { due: Due; onClose: () => void; onDone: Done }) {
  const [date, setDate] = useState(due.date);
  const [reason, setReason] = useState("");
  const { busy, error, run } = useSave(onDone, onClose);
  const ok = !!date && date !== due.date && reason.trim().length >= 3;
  return (
    <ActionDialog
      open
      title={`Change due date · ${due.invoiceNumber}`}
      onClose={onClose}
      testId="timeline-due-date"
      footer={<Footer busy={busy} ok={ok} label="Change due date" onClose={onClose} onSave={() => run(() => api.finance.timelineChangeDueDate(due.invoiceId, { dueDate: date, reason: reason.trim() }))} />}
    >
      <p className="text-ink-muted">
        {formatINR(due.balancePaise)} due on {due.date}. It shows as overdue from the day after the new date.
      </p>
      <Field label="New due date" required>
        <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} aria-label="New due date" />
      </Field>
      <Field label="Why is it changing?" required>
        <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Client asked to pay after their month-end" aria-label="Reason" />
      </Field>
      {error && <p className="text-red" role="alert">{error}</p>}
    </ActionDialog>
  );
}
