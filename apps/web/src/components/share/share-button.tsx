"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle, DownloadSimple, EnvelopeSimple, LinkSimple, PaperPlaneTilt, ShareNetwork, TelegramLogo, WarningCircle, WhatsappLogo, X } from "@phosphor-icons/react";
import { formatINR, type QuoteView, type ServiceTaxInvoice } from "@bmu/shared";
import { api } from "@/lib/api";
import { outfit } from "@/lib/design-font";
import { documentName } from "@/lib/print-title";

/**
 * Hari, 9 Dec: Share on quotations, invoices and files (team and client).
 * A Share button opens a glass pop-up:
 *  - "Share PDF" / "Share file": the phone's or computer's own share panel (WhatsApp, Telegram, Mail… whatever is
 *    installed) with the PDF or file attached. Only where the browser can share files.
 *  - WhatsApp, Telegram, Email tiles: open that app with a ready message (a web link cannot attach a file, so the
 *    note says to attach the downloaded copy).
 *  - Download: the same PDF or file, to attach by hand.
 *  - Email from BMU Hub: our server emails it with the PDF or file attached.
 * A quotation or invoice PDF is made here in the browser from the pages on screen (jsPDF + html2canvas-pro), so the
 * pages and "Download PDF" stay exactly as they are.
 */
export type ShareSource =
  | { type: "pdf"; sheetsSelector: string; fileName: string }
  | { type: "file"; url: string; fileName: string; kind?: string; mimeType?: string | null; sizeBytes?: number | null };

/** Bigger files are not attached in the browser (slow on phones); Download and Email from BMU Hub still work. */
const ATTACH_MAX_BYTES = 25 * 1024 * 1024;

type Prepared = { state: "working" } | { state: "ready"; file: File } | { state: "none"; reason: string };

async function makePdf(selector: string, fileName: string): Promise<File> {
  // The page may still be fitting text onto its sheets and loading fonts.
  await document.fonts?.ready;
  await new Promise((r) => setTimeout(r, 250));
  const sheets = [...document.querySelectorAll<HTMLElement>(selector)];
  if (!sheets.length) throw new Error("No pages to put in the PDF.");
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
  for (let i = 0; i < sheets.length; i++) {
    const canvas = await html2canvas(sheets[i], {
      scale: 2,
      useCORS: true,
      backgroundColor: "#ffffff",
      logging: false,
      // The copy is laid out like a laptop screen, so a phone gets the same full A4 page.
      windowWidth: 1280,
      onclone: (_doc, el) => {
        Object.assign(el.style, { width: "210mm", height: "297mm", minHeight: "0", maxWidth: "none", margin: "0", boxShadow: "none" });
      },
    });
    if (i) pdf.addPage();
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, 210, 297);
  }
  // "Coastal Brew Co." → "… Coastal Brew Co.pdf", not "Co..pdf".
  const name = fileName.toLowerCase().endsWith(".pdf") ? fileName : `${fileName.replace(/[.\s]+$/, "")}.pdf`;
  return new File([pdf.output("blob")], name, { type: "application/pdf" });
}

async function fetchFile(src: Extract<ShareSource, { type: "file" }>): Promise<Prepared> {
  if (src.kind === "link") return { state: "none", reason: "This is a link, so it is shared as a link." };
  if ((src.sizeBytes ?? 0) > ATTACH_MAX_BYTES || (src.kind === "video" && !src.sizeBytes)) return { state: "none", reason: "This file is large: use Download or Email from BMU Hub." };
  const res = await fetch(src.url, { credentials: "include" });
  if (!res.ok) throw new Error("Could not load the file.");
  const blob = await res.blob();
  if (blob.size > ATTACH_MAX_BYTES) return { state: "none", reason: "This file is large: use Download or Email from BMU Hub." };
  return { state: "ready", file: new File([blob], src.fileName, { type: src.mimeType || blob.type || "application/octet-stream" }) };
}

const absolute = (link?: string) => (link ? new URL(link, window.location.origin).href : undefined);

export function ShareButton({
  title,
  message,
  link,
  source,
  emailFromHub,
  autoOpen = false,
  variant = "pill",
  label = "Share",
}: {
  /** What is shared, e.g. "Quotation BMU-Q-2026-1003". */
  title: string;
  /** The text for WhatsApp, Telegram and Email. */
  message: string;
  /** A page in BMU Hub to add to the message (team → client), e.g. /client/quotes/…. */
  link?: string;
  source: ShareSource;
  /** Our server emails it. pdf is the made PDF (null for a stored file, which the server reads itself). */
  emailFromHub?: (input: { to: string; note?: string }, pdf: File | null) => Promise<{ message: string }>;
  /** Open straight away (a list's Share opens the detail page with ?share=1). */
  autoOpen?: boolean;
  variant?: "pill" | "icon";
  label?: string;
}) {
  const [open, setOpen] = useState(autoOpen);
  const [prepared, setPrepared] = useState<Prepared>({ state: "working" });
  const [copied, setCopied] = useState(false);
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ ok: boolean; text: string }>();
  const run = useRef(0);
  const isPdf = source.type === "pdf";
  const what = isPdf ? "PDF" : "file";

  const prepare = useCallback(async () => {
    // "Preparing…" is set when Share is pressed (openShare), so nothing here changes state before the await.
    const id = ++run.current;
    try {
      const next: Prepared = source.type === "pdf" ? { state: "ready", file: await makePdf(source.sheetsSelector, source.fileName) } : await fetchFile(source);
      if (run.current === id) setPrepared(next);
    } catch {
      if (run.current === id) setPrepared({ state: "none", reason: `Could not prepare the ${what}. You can still send the message.` });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source.type, source.fileName, source.type === "pdf" ? source.sheetsSelector : source.url]);

  useEffect(() => {
    if (!open) return;
    const start = setTimeout(() => void prepare(), 0);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      // Closing makes a PDF still being made ignored when it finishes (the newest count is wanted here).
      // eslint-disable-next-line react-hooks/exhaustive-deps
      run.current++;
      clearTimeout(start);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = before;
    };
  }, [open, prepare]);

  const openShare = () => {
    setPrepared({ state: "working" });
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    setSent(undefined);
    setCopied(false);
  };

  const file = prepared.state === "ready" ? prepared.file : null;
  const canShareFile = !!file && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [file] });
  const fullLink = open ? absolute(link) : undefined;
  const text = fullLink ? `${message}\n${fullLink}` : message;

  async function shareNative() {
    if (!file) return;
    try {
      await navigator.share({ files: [file], title, text: message });
    } catch {
      // Closing the share panel is not an error.
    }
  }
  function openApp(url: string) {
    window.open(url, "_blank", "noopener,noreferrer");
  }
  function download() {
    if (file) {
      const url = URL.createObjectURL(file);
      const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } else if (source.type === "file") {
      window.open(source.url, "_blank", "noopener,noreferrer");
    }
  }
  async function copyLink() {
    if (!fullLink) return;
    await navigator.clipboard?.writeText(fullLink);
    setCopied(true);
  }
  async function sendEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!emailFromHub) return;
    setSending(true);
    setSent(undefined);
    try {
      const r = await emailFromHub({ to: to.trim(), note: note.trim() || undefined }, isPdf ? file : null);
      setSent({ ok: true, text: r.message });
      setTo("");
      setNote("");
    } catch (err) {
      setSent({ ok: false, text: (err as Error).message });
    } finally {
      setSending(false);
    }
  }

  const apps = [
    { key: "whatsapp", label: "WhatsApp", icon: WhatsappLogo, onClick: () => openApp(`https://wa.me/?text=${encodeURIComponent(text)}`) },
    {
      key: "telegram",
      label: "Telegram",
      icon: TelegramLogo,
      onClick: () => openApp(fullLink ? `https://t.me/share/url?url=${encodeURIComponent(fullLink)}&text=${encodeURIComponent(message)}` : `https://t.me/share/url?url=${encodeURIComponent(message)}`),
    },
    { key: "email", label: "Email", icon: EnvelopeSimple, onClick: () => (window.location.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text)}`) },
    { key: "download", label: "Download", icon: DownloadSimple, onClick: download, disabled: isPdf && !file },
    ...(fullLink ? [{ key: "copy", label: copied ? "Copied" : "Copy link", icon: LinkSimple, onClick: copyLink }] : []),
  ];

  return (
    <>
      {variant === "icon" ? (
        <button type="button" onClick={openShare} aria-label={`${label} ${title}`} title={label} className="share-trigger-icon inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full" data-testid="share-open">
          <ShareNetwork size={17} weight="bold" aria-hidden />
        </button>
      ) : (
        <button type="button" onClick={openShare} className="share-trigger-pill inline-flex items-center gap-2 border border-border px-4 py-2 text-sm font-medium" data-testid="share-open">
          <ShareNetwork size={16} weight="bold" aria-hidden />
          {label}
        </button>
      )}
      {open &&
        createPortal(
          <div className={`share-dialog-overlay fixed inset-0 z-[90] flex items-end justify-center px-3 pb-3 sm:items-center sm:px-4 sm:pb-0 ${outfit.className}`} onMouseDown={close} data-testid="share-dialog">
            <div role="dialog" aria-modal="true" aria-labelledby="share-dialog-title" onMouseDown={(e) => e.stopPropagation()} className="share-dialog-card max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-[28px] p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span className="share-dialog-icon flex h-11 w-11 shrink-0 items-center justify-center rounded-full" aria-hidden>
                  <ShareNetwork size={22} weight="duotone" />
                </span>
                <div className="min-w-0 flex-1">
                  <p id="share-dialog-title" className="text-lg leading-tight font-semibold">
                    Share
                  </p>
                  <p className="share-dialog-subtitle mt-0.5 truncate text-sm">{title}</p>
                </div>
                <button type="button" onClick={close} aria-label="Close" className="share-dialog-close flex h-9 w-9 shrink-0 items-center justify-center rounded-full">
                  <X size={16} weight="bold" aria-hidden />
                </button>
              </div>

              <p className="share-dialog-status mt-4 flex items-center gap-2 text-xs" data-testid="share-status">
                {prepared.state === "working" ? (
                  <>
                    <span className="share-dialog-spinner h-3.5 w-3.5 rounded-full" aria-hidden />
                    Preparing the {what}…
                  </>
                ) : prepared.state === "ready" ? (
                  <>
                    <CheckCircle size={15} weight="fill" className="share-dialog-status-ok" aria-hidden />
                    {prepared.file.name} · {Math.max(1, Math.round(prepared.file.size / 1024)).toLocaleString("en-IN")} KB
                  </>
                ) : (
                  <>
                    <WarningCircle size={15} weight="fill" className="share-dialog-status-warn" aria-hidden />
                    {prepared.reason}
                  </>
                )}
              </p>

              {canShareFile && (
                <button type="button" onClick={shareNative} className="share-dialog-primary mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold" data-testid="share-native">
                  <ShareNetwork size={18} weight="bold" aria-hidden />
                  Share {what}
                </button>
              )}

              <div className={`share-dialog-apps mt-4 grid gap-2 ${apps.length > 4 ? "grid-cols-5" : "grid-cols-4"}`}>
                {apps.map((a) => (
                  <button key={a.key} type="button" onClick={a.onClick} disabled={a.disabled} className={`share-dialog-app share-dialog-app-${a.key} flex flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 text-[11px] font-medium disabled:opacity-50`} data-testid={`share-${a.key}`}>
                    <span className="share-dialog-app-icon flex h-10 w-10 items-center justify-center rounded-full" aria-hidden>
                      <a.icon size={20} weight="fill" />
                    </span>
                    {a.label}
                  </button>
                ))}
              </div>
              {!canShareFile && <p className="share-dialog-hint mt-2 text-center text-xs">WhatsApp, Telegram and Email open with a message. To attach the {what}, download it and add it there.</p>}

              {emailFromHub && (
                <form onSubmit={sendEmail} className="share-dialog-email mt-5 rounded-2xl p-4" data-testid="share-email-form">
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    <EnvelopeSimple size={16} weight="duotone" aria-hidden />
                    Email from BMU Hub
                  </p>
                  <p className="share-dialog-hint mt-0.5 text-xs">We email it with the {what} attached.</p>
                  <input type="email" required value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@example.com" aria-label="Email address" className="share-dialog-input mt-3 h-11 w-full rounded-xl px-3 text-sm" />
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} placeholder="A short note (optional)" aria-label="Note" className="share-dialog-input mt-2 w-full resize-none rounded-xl px-3 py-2 text-sm" />
                  <button type="submit" disabled={sending || (isPdf && !file)} className="share-dialog-send mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold disabled:opacity-60" data-testid="share-email-send">
                    <PaperPlaneTilt size={16} weight="bold" aria-hidden />
                    {sending ? "Sending…" : "Send email"}
                  </button>
                  {sent && (
                    <p role="status" className={`mt-2 text-xs ${sent.ok ? "share-dialog-status-ok" : "share-dialog-status-warn"}`}>
                      {sent.text}
                    </p>
                  )}
                </form>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

/** Same rules as the server: a draft copy or a cancelled quotation is not shared. */
export const quoteShareable = (q: QuoteView) => !(q.status === "draft" && !q.finalized) && q.status !== "cancelled";
/** Same rules as the server: a draft, void or held (not signed yet) invoice is not shared. */
export const invoiceShareable = (t: ServiceTaxInvoice) => t.status !== "draft" && t.status !== "void" && !t.signing.held;

/** Share on a quotation page. mine: the client's own copy (no BMU Hub link in the message). */
export function QuoteShareButton({ q, mine = false, autoOpen }: { q: QuoteView; mine?: boolean; autoOpen?: boolean }) {
  if (!quoteShareable(q)) return null;
  const fileName = documentName(`Quotation ${q.number}`, q.client.name);
  const send = mine ? api.quotes.mineShareEmail : api.quotes.shareEmail;
  return (
    <ShareButton
      title={`Quotation ${q.number}`}
      message={`Quotation ${q.number}: ${q.content.title}, ${formatINR(q.totalPaise)} incl. GST.`}
      link={mine ? undefined : `/client/quotes/${q.id}`}
      source={{ type: "pdf", sheetsSelector: '[data-testid="quotation"] .qd-sheet', fileName }}
      emailFromHub={(input, pdf) => (pdf ? send(q.id, input, pdf, pdf.name) : Promise.reject(new Error("The PDF is not ready yet.")))}
      autoOpen={autoOpen}
    />
  );
}

/** Share on an invoice page. mine: the client's own copy. */
export function InvoiceShareButton({ t, mine = false, autoOpen }: { t: ServiceTaxInvoice; mine?: boolean; autoOpen?: boolean }) {
  if (!invoiceShareable(t)) return null;
  const fileName = documentName(`${t.title} ${t.number}`, t.buyer.legalName);
  const send = mine ? api.service.clientInvoiceShareEmail : api.service.cmInvoiceShareEmail;
  return (
    <ShareButton
      title={`${t.title} ${t.number}`}
      message={`${t.title} ${t.number}: ${formatINR(t.totalPaise)}${t.balancePaise > 0 ? `, ${formatINR(t.balancePaise)} to pay` : ", paid"}.`}
      link={mine ? undefined : `/client/billing/${t.id}`}
      source={{ type: "pdf", sheetsSelector: '[data-testid="tax-invoice"] :is(.inv-sheet, .qd-sheet)', fileName }}
      emailFromHub={(input, pdf) => (pdf ? send(t.id, input, pdf, pdf.name) : Promise.reject(new Error("The PDF is not ready yet.")))}
      autoOpen={autoOpen}
    />
  );
}
