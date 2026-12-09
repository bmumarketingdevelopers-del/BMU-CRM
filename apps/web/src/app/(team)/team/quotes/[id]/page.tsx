"use client";

// v45: one quotation: the document, and (for the client's CM, leadership and Finance) edit while a draft, send /
// send again, cancel, and raise the balance invoice once the client has accepted.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { use, useEffect, useRef, useState } from "react";
import { useActionsMaybe } from "@/components/actions/actions-provider";
import { formatINR, quoteDefaultValidUntil, quoteStatusLabels, type QuoteContent, type QuoteView } from "@bmu/shared";
import { QuotationDocument } from "@/components/quotes/quotation-document";
import { cleanContent, QuoteEditor, quoteProblem, SaveBar, useDocAutosave } from "@/components/quotes/quote-editor";
import { QuoteMetaForm, type QuoteMeta } from "@/components/quotes/quote-meta";
import { QuoteShareButton } from "@/components/share/share-button";
import { Badge, Button, LoadState, PageTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

/** v49: no signature to sign with yet. A Client Manager adds theirs here; a Founder's is the company signature. */
function SignatureNote({ onDone }: { onDone: () => void }) {
  const [error, setError] = useState<string>();
  const [isCm, setIsCm] = useState(true);
  return (
    <div className="mb-3 border border-[#9a6b00] bg-[#9a6b00]/10 px-3 py-2 text-sm" data-testid="quote-no-signature">
      <p>You have no signature on file, so this quotation would go out with a blank signature line.</p>
      {isCm ? (
        <label className="mt-1 inline-block cursor-pointer underline">
          Upload your signature
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) api.service.uploadMySignature(f).then(onDone, (x: Error) => (x.message === "For Client Managers" ? setIsCm(false) : setError(x.message)));
            }}
          />
        </label>
      ) : (
        <p>Add the company signature and seal in Command Centre → Finance → GST &amp; Invoice Settings.</p>
      )}
      {error && <p className="text-red">{error}</p>}
    </div>
  );
}

export default function QuotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const loaded = useLoad(() => api.quotes.get(id), { live: ["Quotation"] });
  const [fresh, setFresh] = useState<QuoteView>();
  const [editing, setEditing] = useState<{ meta: QuoteMeta; content: QuoteContent }>();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const router = useRouter();
  const actions = useActionsMaybe();
  const q = fresh ?? loaded.data;
  // v52: autosave while editing a draft (about 4 seconds after a change, and when the tab is hidden).
  const auto = useDocAutosave({
    enabled: !!editing,
    value: editing,
    problem: editing ? quoteProblem(editing.meta, editing.content) : null,
    save: async () => {
      if (!editing || !q) return;
      setFresh(await api.quotes.update(q.id, { ...cleanContent(editing.content), ...editing.meta, templateId: editing.meta.templateId || null }));
    },
  });
  // /team/quotes/<id>?edit=1 (where the first autosave of a new quotation lands) opens the editor straight away.
  const search = useSearchParams();
  const wantsEdit = search?.get("edit") === "1";
  // Hari, 9 Dec: the list's Share opens this page with ?share=1, which opens the Share pop-up.
  const wantsShare = search?.get("share") === "1";
  const opened = useRef(false);
  useEffect(() => {
    if (wantsEdit && q?.can.edit && !opened.current) {
      opened.current = true;
      startEdit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsEdit, q?.id, q?.can.edit]);
  if (!q) return <LoadState loading={loaded.loading} error={loaded.error} />;
  const run = async (fn: () => Promise<QuoteView & { message?: string }>, ok?: string) => {
    setBusy(true);
    setMsg(undefined);
    try {
      const r = await fn();
      setFresh(r);
      setMsg({ ok: true, text: r.message ?? ok ?? "Saved." });
      return true;
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };
  // v69: delete a draft quotation (sent ones are cancelled instead).
  async function deleteDraft() {
    if (!q || !window.confirm(`Delete draft ${q.number}? This can't be undone.`)) return;
    setBusy(true);
    setMsg(undefined);
    try {
      const r = await api.quotes.deleteDraft(q.id);
      actions?.notify(r.message);
      router.push("/team/quotes");
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
      setBusy(false);
    }
  }
  function startEdit() {
    if (!q) return;
    // Older drafts have no quotation date or GST rate of their own: start from what they show.
    setEditing({ meta: { clientOrgId: q.client.id, engagementIds: q.engagementIds, templateId: q.templateId ?? "", preparedFor: q.client.preparedFor, validUntil: q.validUntil }, content: { ...q.content, quoteDate: q.content.quoteDate ?? q.date.slice(0, 10), gstRatePct: (q.content.gstRatePct ?? q.gstRatePct) as QuoteContent["gstRatePct"] } });
  }
  // v70: a finalized draft (not sent yet) reads "Finalized".
  const status = q.status === "draft" && q.finalized ? "Finalized" : quoteStatusLabels[q.status].team;
  return (
    <>
      <Link href="/team/quotes" className="link-back link-plain text-sm underline">
        <span className="classic-only">← </span>Quotations
      </Link>
      <PageTitle
        title={`${q.number} · ${q.content.title}`}
        subtitle={`${q.client.name} · ${formatINR(q.totalPaise)} incl. GST${q.createdBy ? ` · by ${q.createdBy}` : ""}`}
        action={<Badge tone={q.status === "accepted" ? "green" : q.status === "sent" ? "amber" : q.status === "declined" ? "red" : "neutral"}>{status}</Badge>}
      />
      {q.changeRequest && (
        <p className="mb-3 border border-[#9a6b00] bg-[#9a6b00]/10 px-3 py-2 text-sm" data-testid="quote-change-request">
          The client asked for changes: <strong>{q.changeRequest}</strong> Edit it and send it again.
        </p>
      )}
      {q.status === "draft" && !q.signer.signatureUrl && <SignatureNote onDone={() => loaded.reload()} />}
      {q.paymentNotes.length > 0 && (
        <div className="mb-3 border border-border bg-surface-raised px-3 py-2 text-sm" data-testid="quote-payment-notes">
          <p className="font-medium">The client says they paid</p>
          {q.paymentNotes.map((n) => (
            <p key={n.at}>
              {formatINR(n.amountPaise)} · reference {n.reference} · {n.by}
            </p>
          ))}
          <p className="text-xs text-ink-muted">Check it reached the bank. Sending the invoice records this payment on it.</p>
        </div>
      )}
      {q.status === "accepted" && (
        <p className="mb-3 border border-green bg-green/10 px-3 py-2 text-sm" data-testid="quote-accepted">
          Accepted by <strong>{q.acceptedName}</strong>
          {q.acceptance.signedCopyUrl && (
            <>
              {" · "}
              <a href={q.acceptance.signedCopyUrl} className="underline">
                signed copy
              </a>
            </>
          )}
          {q.advanceInvoice ? ` · advance invoice ${q.advanceInvoice.number} (${formatINR(q.advanceInvoice.totalPaise)})` : ""}
          {q.balanceInvoice ? ` · balance invoice ${q.balanceInvoice.number} (${formatINR(q.balanceInvoice.totalPaise)})` : ""}
        </p>
      )}
      {q.status === "declined" && (
        <p className="mb-3 border border-red bg-red/10 px-3 py-2 text-sm">
          Declined by the client{q.declineReason ? `: ${q.declineReason}` : ""}
        </p>
      )}
      {msg && <p className={`mb-3 text-sm ${msg.ok ? "text-green" : "text-red"}`}>{msg.text}</p>}
      {editing ? (
        <div className="grid max-w-4xl gap-6">
          <QuoteEditor
            value={editing.content}
            onChange={(content) => setEditing((e) => e && { ...e, content })}
            gstRatePct={q.gstRatePct}
            clientOrgId={q.client.id}
            clientName={q.client.name}
            validUntil={editing.meta.validUntil || quoteDefaultValidUntil(editing.content.quoteDate || q.date.slice(0, 10))}
            onItemsEdited={() => undefined}
            details={
              <QuoteMetaForm
                meta={editing.meta}
                onChange={(meta) => setEditing((e) => e && { ...e, meta })}
                onServices={(update) => setEditing((e) => e && { ...e, content: update(e.content) })}
                fixedClient
                quoteDate={editing.content.quoteDate ?? ""}
                onQuoteDate={(quoteDate) => setEditing((e) => e && { ...e, content: { ...e.content, quoteDate } })}
              />
            }
          />
          <SaveBar busy={busy}>
            <Button
              disabled={busy}
              onClick={async () => {
                if (await run(() => api.quotes.update(q.id, { ...cleanContent(editing.content), ...editing.meta, templateId: editing.meta.templateId || null }), "Saved.")) setEditing(undefined);
              }}
              data-testid="quote-update"
            >
              Save changes
            </Button>
            <span className="text-xs text-ink-muted" data-testid="quote-autosave">
              {auto.status}
            </span>
            <Button variant="secondary" onClick={() => setEditing(undefined)}>
              Cancel
            </Button>
          </SaveBar>
        </div>
      ) : (
        <QuotationDocument
          q={q}
          actions={
            <>
              <QuoteShareButton q={q} autoOpen={wantsShare} />
              {q.can.edit && (
                <Button variant="secondary" onClick={startEdit} data-testid="quote-edit">
                  Edit
                </Button>
              )}
              {/* v70: finalize → the clean PDF (no DRAFT mark) and editing locks; reopen it to change it before sending. */}
              {q.can.finalize && (
                <Button disabled={busy} onClick={() => window.confirm("Finalize this quotation? Editing locks and you can download the final PDF without the DRAFT mark. (You can reopen it as a draft until it is sent.)") && run(() => api.quotes.finalize(q.id))} data-testid="quote-finalize">
                  Finalize
                </Button>
              )}
              {q.can.reopen && (
                <Button variant="secondary" disabled={busy} onClick={() => run(() => api.quotes.reopen(q.id))} data-testid="quote-reopen">
                  Reopen as draft
                </Button>
              )}
              {q.can.send && (
                <Button disabled={busy} onClick={() => run(() => api.quotes.send(q.id))} data-testid="quote-send">
                  {q.status === "sent" ? "Send again" : "Send to the client"}
                </Button>
              )}
              {q.can.raiseAdvance && (
                <Button
                  disabled={busy}
                  onClick={() => window.confirm(q.paymentNotes.length ? "Has the money reached the bank? The invoice goes to the client and their payment is recorded on it." : "The client has not said they paid. Send the invoice now?") && run(() => api.quotes.raiseAdvance(q.id))}
                  data-testid="quote-advance"
                >
                  Send {q.content.advancePct === 100 ? "" : "advance "}invoice
                </Button>
              )}
              {q.can.confirmPayment && (
                <Button disabled={busy} onClick={() => window.confirm("Has the money reached the bank? It will be recorded on the open invoice.") && run(() => api.quotes.confirmPayment(q.id))} data-testid="quote-confirm-payment">
                  Confirm payment
                </Button>
              )}
              {q.can.raiseBalance && (
                <Button disabled={busy} onClick={() => window.confirm(`Raise and send the balance invoice (${100 - q.content.advancePct}%) now?`) && run(() => api.quotes.raiseBalance(q.id))} data-testid="quote-balance">
                  Raise balance invoice
                </Button>
              )}
              {/* v69: a draft is deleted outright; a sent one is cancelled (the client may have seen it). */}
              {q.can.cancel && q.status === "draft" && (
                <button type="button" disabled={busy} onClick={deleteDraft} className="px-2 py-1.5 text-sm text-red underline hover:opacity-80 disabled:opacity-40" data-testid="quote-delete-draft">
                  Delete draft
                </button>
              )}
              {q.can.cancel && q.status !== "draft" && (
                <Button variant="secondary" disabled={busy} onClick={() => window.confirm("Cancel this quotation?") && run(() => api.quotes.cancel(q.id), "Cancelled.")}>
                  Cancel quotation
                </Button>
              )}
            </>
          }
        />
      )}
    </>
  );
}
