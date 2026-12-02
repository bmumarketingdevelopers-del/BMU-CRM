"use client";

// v29: the Client Manager's invoices: their own signature and signing password, the invoices of their clients that
// wait for a signature (sign them here; they go to the client once signed), and the latest ones.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { formatINR, INVOICE_IMAGE_MAX_BYTES, INVOICE_IMAGE_TYPES, invoiceKindLabels, type CmInvoiceRow, type SigningProfileView } from "@bmu/shared";
import { Panel } from "@/components/dash";
import { Badge, Button, Input, LoadState, PageTitle, Select } from "@/components/ui";
import { useActionsMaybe } from "@/components/actions/actions-provider";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";
import { SignInvoiceDialog } from "./sign-invoice-dialog";

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

export function CmInvoices() {
  const profile = useLoad(() => api.service.mySigning(), { live: false });
  const list = useLoad(() => api.service.cmInvoices(), { live: ["Invoice"] });
  const actions = useActionsMaybe();
  const [signing, setSigning] = useState<CmInvoiceRow | null>(null);
  const [msg, setMsg] = useState<string>();
  const ready = profile.data?.ready ?? false;
  return (
    <>
      <PageTitle
        title="Invoices"
        subtitle="Create invoices for your clients (+ New → Invoice) and sign them with your own signature and signing password. A signed invoice carries your signature, “Client Manager” and the company seal."
        action={
          actions ? (
            <Button onClick={() => actions.openNew("invoice")} data-testid="cm-new-invoice">
              New invoice
            </Button>
          ) : undefined
        }
      />
      {msg && (
        <p className="mb-4 border border-border bg-surface-raised px-4 py-2 text-sm" role="status">
          {msg}
        </p>
      )}
      <div className="space-y-8">
        {profile.data ? <MySigning initial={profile.data} onChange={profile.reload} /> : <LoadState loading={profile.loading} error={profile.error} />}
        {!list.data ? (
          <LoadState loading={list.loading} error={list.error} />
        ) : (
          <>
            {list.data.requireSignature && (
              <Panel title={`Waiting for your signature (${list.data.waiting.length})`} subtitle="These invoices go to the client only after they are signed." flush>
                <InvoiceTable rows={list.data.waiting} empty="Nothing waiting." onSign={ready ? setSigning : undefined} />
              </Panel>
            )}
            {/* v65: every invoice of your clients, in columns, with search and filters. */}
            <Panel title="All invoices" subtitle="Your clients' invoices, newest first. Search or filter by status, type and client." flush>
              <InvoiceBrowser rows={list.data.recent} onSign={ready ? setSigning : undefined} />
            </Panel>
          </>
        )}
      </div>
      {signing && (
        <SignInvoiceDialog
          invoice={{ id: signing.id, number: signing.number, totalPaise: signing.totalPaise, client: signing.client }}
          onClose={() => setSigning(null)}
          onSigned={(m) => {
            setMsg(m);
            list.reload();
          }}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// v65: invoices as a table (Invoice · Client · Type · Amount · Due date · Status), with search and filters.

type InvoiceState = "draft" | "waiting" | "sent" | "part_paid" | "paid" | "overdue" | "credit_noted";
const INVOICE_STATES: { value: InvoiceState; label: string; tone: "neutral" | "amber" | "green" | "red" | "dark" }[] = [
  { value: "draft", label: "Draft", tone: "neutral" },
  { value: "waiting", label: "Waiting for signature", tone: "amber" },
  { value: "sent", label: "Sent", tone: "dark" },
  { value: "part_paid", label: "Part paid", tone: "amber" },
  { value: "paid", label: "Paid", tone: "green" },
  { value: "overdue", label: "Overdue", tone: "red" },
  { value: "credit_noted", label: "Credit note", tone: "neutral" },
];
/** Today in India as YYYY-MM-DD (due dates are whole days). */
const todayIst = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const istDate = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10);

/** Where an invoice stands, in one word the team uses: a sent, unpaid invoice past its due date is Overdue. */
function invoiceState(r: CmInvoiceRow, today = todayIst()): InvoiceState {
  if (r.status === "draft") return "draft";
  if (r.held) return "waiting";
  if (r.status === "paid") return "paid";
  if (r.status === "credit_noted") return "credit_noted";
  if (r.status === "overdue" || ((r.status === "issued" || r.status === "partially_paid") && istDate(r.dueDate) < today)) return "overdue";
  if (r.status === "partially_paid") return "part_paid";
  return "sent";
}
const stateOf = (s: InvoiceState) => INVOICE_STATES.find((x) => x.value === s)!;

/** The search and filter bar above the invoices table, and the table. */
function InvoiceBrowser({ rows, onSign }: { rows: CmInvoiceRow[]; onSign?: (r: CmInvoiceRow) => void }) {
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [kind, setKind] = useState("");
  const [client, setClient] = useState("");
  const today = todayIst();
  const clients = useMemo(() => [...new Set(rows.map((r) => r.client))].sort(), [rows]);
  const kinds = useMemo(() => [...new Set(rows.map((r) => r.kind))], [rows]);
  const needle = q.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (!needle || [r.number, r.client, invoiceKindLabels[r.kind] ?? r.kind, r.signedBy].some((x) => x?.toLowerCase().includes(needle))) &&
      (!state || invoiceState(r, today) === state) &&
      (!kind || r.kind === kind) &&
      (!client || r.client === client),
  );
  const filtered = !!(needle || state || kind || client);
  return (
    <>
      <div className="grid gap-2 border-b border-border px-5 py-3 sm:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]" data-testid="cm-invoice-filters">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search invoice number or client" aria-label="Search invoices" />
        <Select value={state} onChange={(e) => setState(e.target.value)} aria-label="Status">
          <option value="">Any status</option>
          {INVOICE_STATES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
        <Select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type">
          <option value="">Any type</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {invoiceKindLabels[k] ?? k}
            </option>
          ))}
        </Select>
        <Select value={client} onChange={(e) => setClient(e.target.value)} aria-label="Client">
          <option value="">Any client</option>
          {clients.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </div>
      {filtered && (
        <p className="flex items-center justify-between px-5 pt-2 text-xs text-ink-muted">
          <span>
            Showing {shown.length} of {rows.length}
          </span>
          <button type="button" className="underline hover:text-ink" onClick={() => (setQ(""), setState(""), setKind(""), setClient(""))}>
            Clear
          </button>
        </p>
      )}
      <InvoiceTable rows={shown} empty={filtered ? "No invoices match." : "No invoices yet."} onSign={onSign} />
    </>
  );
}

function InvoiceTable({ rows, empty, onSign }: { rows: CmInvoiceRow[]; empty: string; onSign?: (r: CmInvoiceRow) => void }) {
  const router = useRouter();
  const today = todayIst();
  if (!rows.length) return <p className="px-5 py-6 text-center text-sm text-ink-muted">{empty}</p>;
  // A click anywhere on a row opens the invoice (not on its link or Sign button).
  const open = (e: React.MouseEvent, id: string) => {
    if ((e.target as HTMLElement).closest("a, button")) return;
    router.push(`/team/invoices/${id}`);
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm" data-testid="cm-invoice-rows">
        <thead>
          <tr className="border-b border-border text-left text-xs text-ink-muted">
            <th className="px-5 py-2 font-normal">Invoice</th>
            <th className="px-3 py-2 font-normal">Client</th>
            <th className="px-3 py-2 font-normal">Type</th>
            <th className="px-3 py-2 text-right font-normal">Amount</th>
            <th className="px-3 py-2 font-normal">Due date</th>
            <th className="px-3 py-2 font-normal">Status</th>
            <th className="px-5 py-2 font-normal">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const s = stateOf(invoiceState(r, today));
            return (
              <tr key={r.id} onClick={(e) => open(e, r.id)} className="cursor-pointer border-b border-border last:border-b-0 hover:bg-canvas/60">
                <td className="px-5 py-2.5 whitespace-nowrap">
                  <Link href={`/team/invoices/${r.id}`} className="link-plain font-medium underline">
                    {r.number}
                  </Link>
                </td>
                <td className="max-w-56 truncate px-3 py-2.5" title={r.client}>
                  {r.client}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap text-ink-muted">{invoiceKindLabels[r.kind] ?? r.kind}</td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">{formatINR(r.totalPaise)}</td>
                <td className={`px-3 py-2.5 whitespace-nowrap ${s.value === "overdue" ? "text-red" : ""}`}>{day.format(new Date(r.dueDate))}</td>
                <td className="px-3 py-2.5">
                  <Badge tone={s.tone}>{s.label}</Badge>
                  {r.signed && <span className="mt-0.5 block text-[11px] text-ink-muted">Signed{r.signedBy ? ` by ${r.signedBy}` : ""}</span>}
                </td>
                <td className="px-5 py-2.5 text-right">
                  {!r.signed && r.status !== "draft" && onSign && (
                    <Button variant="secondary" onClick={() => onSign(r)} data-testid="cm-sign">
                      Sign
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The Client Manager's own signature and signing password. */
function MySigning({ initial, onChange }: { initial: SigningProfileView; onChange: () => void }) {
  const [p, setP] = useState(initial);
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [changing, setChanging] = useState(!initial.passwordSet);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error: boolean }>();
  const input = useRef<HTMLInputElement>(null);
  const run = async (fn: () => Promise<SigningProfileView>, ok: string) => {
    setBusy(true);
    setMsg(undefined);
    try {
      setP(await fn());
      setMsg({ text: ok, error: false });
      onChange();
      return true;
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="My signature and signing password" subtitle={`Printed on invoices you sign: your signature, “${p.name}” and “${p.designation}”, with the company seal.`}>
      <div className="grid gap-6 md:grid-cols-2" data-testid="my-signing">
        <div className="min-w-0">
          <p className="text-sm font-medium">My signature</p>
          <div className="mt-2 flex h-32 items-center justify-center border border-dashed border-border bg-[#ffffff]">
            {/* eslint-disable-next-line @next/next/no-img-element -- signed-in image from the API, not optimisable */}
            {p.signature ? <img src={p.signature.url} alt="My signature" className="max-h-28 max-w-[90%] object-contain" /> : <span className="text-xs text-[#6b7280]">Not uploaded yet</span>}
          </div>
          <p className="mt-1 text-xs text-ink-muted">Sign on white paper, photograph or scan it and crop close. PNG with a transparent background looks best (2 MB max).</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              ref={input}
              type="file"
              accept={INVOICE_IMAGE_TYPES.join(",")}
              className="hidden"
              aria-label="Upload my signature"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                if (!INVOICE_IMAGE_TYPES.includes(f.type)) return setMsg({ text: "Use a PNG, JPG or WebP image", error: true });
                if (f.size > INVOICE_IMAGE_MAX_BYTES) return setMsg({ text: "The image must be 2 MB or smaller", error: true });
                void run(() => api.service.uploadMySignature(f), "Signature saved.");
              }}
            />
            <Button variant="secondary" disabled={busy} onClick={() => input.current?.click()} data-testid="upload-my-signature">
              {p.signature ? "Change" : "Upload"}
            </Button>
            {p.signature && (
              <Button variant="ghost" disabled={busy} onClick={() => window.confirm("Remove your signature?") && run(() => api.service.removeMySignature(), "Signature removed.")}>
                Remove
              </Button>
            )}
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium">My signing password</p>
          <p className="mt-1 text-xs text-ink-muted">Only you know it. You enter it each time you sign an invoice. Stored encrypted; change it any time.</p>
          {changing ? (
            <div className="mt-3 space-y-2">
              <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 8 characters" aria-label="My new signing password" />
              <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type it again" aria-label="Confirm my signing password" />
              <div className="flex gap-2">
                <Button
                  disabled={busy || pw.length < 8 || pw !== confirm}
                  data-testid="save-my-password"
                  onClick={async () => {
                    if (await run(() => api.service.setMySigningPassword(pw, confirm), p.passwordSet ? "Signing password changed." : "Signing password set.")) {
                      setPw("");
                      setConfirm("");
                      setChanging(false);
                    }
                  }}
                >
                  Save password
                </Button>
                {p.passwordSet && (
                  <Button variant="ghost" onClick={() => setChanging(false)}>
                    Cancel
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-3 flex items-center gap-3 text-sm">
              <span>Your signing password is set.</span>
              <Button variant="secondary" onClick={() => setChanging(true)}>
                Change password
              </Button>
            </div>
          )}
        </div>
      </div>
      <p className={`mt-4 text-sm ${p.ready ? "text-[#4a6e0c]" : "text-ink-muted"}`}>
        {p.ready ? "Ready: you can sign your clients' invoices." : !p.companySeal ? "Waiting for a Founder to upload the company seal." : "Upload your signature and set your signing password to sign invoices."}
      </p>
      {msg && <p className={`mt-2 text-sm ${msg.error ? "text-red" : "text-ink-muted"}`}>{msg.text}</p>}
    </Panel>
  );
}
