"use client";

// v29: a Client Manager's view of one of their clients' invoices, with "Sign invoice" when it waits for a signature.
// v52: a draft can be edited in the shared form, then issued; once issued, its items and amounts are locked.
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useActionsMaybe } from "@/components/actions/actions-provider";
import { SigningStatus } from "@/components/service/signing-status";
import { TaxInvoice } from "@/components/service/tax-invoice";
import { InvoiceShareButton } from "@/components/share/share-button";
import { Button, LoadState } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

export default function TeamInvoicePage() {
  const { id } = useParams<{ id: string }>()!;
  const router = useRouter();
  // Hari, 9 Dec: the list's Share opens this page with ?share=1, which opens the Share pop-up.
  const wantsShare = useSearchParams()?.get("share") === "1";
  const state = useLoad(() => api.service.cmTaxInvoice(id));
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);
  const actions = useActionsMaybe();
  // v68: "Finalize invoice" (the issue step): the draft becomes the final invoice, its items and amounts are locked,
  // and Download PDF appears (a PDF without the DRAFT marks).
  async function finalize() {
    if (!window.confirm("Finalize this invoice? Its items and amounts are locked, it becomes the final tax invoice for the client, and you can then download it.")) return;
    setBusy(true);
    setMsg(undefined);
    try {
      const r = await api.ops.finance.issue(id);
      setMsg({ ok: true, text: `${r.message.replace(/ issued$/, " finalized")}. You can download it now.` });
      state.reload();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }
  const draft = state.data?.status === "draft";
  // v69: delete a draft (the newest one is removed and its number reused; an older one is cancelled to keep the series).
  async function deleteDraft() {
    if (!window.confirm("Delete this draft invoice? This can't be undone. (If newer invoices follow it, it is cancelled instead so the invoice numbers have no gap.)")) return;
    setBusy(true);
    setMsg(undefined);
    try {
      const r = await api.ops.finance.deleteDraft(id);
      actions?.notify(r.message);
      router.push("/team/invoices");
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
      setBusy(false);
    }
  }
  // This is the Client Manager's view; Founders and Finance see invoices under Admin → Finance.
  useEffect(() => {
    if (state.error === "For Client Managers") router.replace(`/admin/finance/invoices/${id}`);
  }, [state.error, id, router]);
  return (
    <>
      <Link href="/team/invoices" className="no-print mb-4 inline-block text-sm underline link-back link-plain">
        <span className="classic-only">← </span>Invoices
      </Link>
      {msg && <p className={`no-print mb-3 text-sm ${msg.ok ? "text-green" : "text-red"}`}>{msg.text}</p>}
      {state.data ? (
        <>
          {draft && (
            <div className="no-print mb-4 flex flex-wrap items-center gap-3" data-testid="invoice-draft-actions">
              <Link href={`/team/invoices/${id}/edit`} className="border border-border px-3 py-1.5 text-sm hover:border-ink ui-soft-button" data-testid="invoice-edit">
                Edit
              </Link>
              <Button onClick={finalize} disabled={busy} data-testid="invoice-issue">
                {busy ? "Working…" : "Finalize invoice"}
              </Button>
              <button type="button" onClick={deleteDraft} disabled={busy} className="px-2 py-1.5 text-sm text-red underline hover:opacity-80 disabled:opacity-40" data-testid="invoice-delete-draft">
                Delete draft
              </button>
              <span className="text-xs text-ink-muted">Draft: change it as often as you like. Finalize it when it is ready; then it is locked and you can download it.</span>
            </div>
          )}
          <SigningStatus key={`${state.data.id}-${state.data.signing.signed}`} id={id} invoice={state.data} onSigned={state.reload} />
          <TaxInvoice t={state.data} actions={<InvoiceShareButton t={state.data} autoOpen={wantsShare} />} />
        </>
      ) : (
        <LoadState loading={state.loading} error={state.error} />
      )}
    </>
  );
}
