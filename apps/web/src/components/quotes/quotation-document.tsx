"use client";

// v45: BMU's quotation on A4. Page 1: header, from / prepared for / project, the cost breakdown, totals
// and amount in words. Then (only when added): what's included and the timeline. v46, last page, in this order: the
// payment box with a UPI QR, the fixed terms, the two signature lines and the thank-you card. Fixed colours so the app theme never changes the
// document; the print copy sits directly under <body> so "Save as PDF" gives only the quotation.
// v48: pages follow the content: long cost breakdowns continue on their own sheets (layoutQuote), the last page's blocks
// share the sheet so no gap is left under the thank-you card, and it joins the last cost sheet when there is room.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { formatINR, itemBillingLabels, quotePlanLabels, type QuoteView } from "@bmu/shared";
import { documentName, usePrintTitle } from "@/lib/print-title";

export const INK = "#121619";
export const GREEN = "#8cb63c";
const INSTAGRAM = "https://www.instagram.com/bmu_marketing_official/";
const PAPER = "#f7f6f2";
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const fmt = (iso: string) => day.format(new Date(iso.length === 10 ? `${iso}T00:00:00+05:30` : iso));
const money = (p: number) => formatINR(p).replace(/\.00$/, "");

export const QD_CSS = `
.qd { font-family: var(--font-albert-sans), "Segoe UI", Arial, sans-serif; color: ${INK}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.qd .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
.qd-sheet { width: 210mm; max-width: 100%; min-height: 297mm; background: ${PAPER}; box-shadow: 0 1px 3px rgba(0,0,0,.14); margin: 0 auto 24px; padding: 12mm 15mm 0; display: flex; flex-direction: column; box-sizing: border-box; position: relative; overflow: hidden; }
.qd-sheet::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 3.2mm; background: ${GREEN}; }
.qd-label { font-size: 8.5px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: ${GREEN}; }
.qd-card { background: #fff; border-radius: 6px; border: 1px solid #e7e5df; }
.qd-bar { background: #fff; border-left: 3px solid ${GREEN}; border-radius: 0 4px 4px 0; }
@media screen { .qd-print-root { display: none; } }
.qd[data-compact] .qd-sheet { padding-top: 9mm; }
.qd[data-compact] .qd-flow td { padding-top: 5px; padding-bottom: 5px; }
.qd[data-compact] [data-testid="quote-closing"] { gap: 8px; padding-top: 8px; }
.qd[data-compact] img[alt="UPI QR code"] { width: 15mm !important; height: 15mm !important; }
.qd[data-compact] .qd-sign { height: 16mm !important; }
@media screen and (max-width: 820px) { .qd-sheet { min-height: 0; padding: 20px 20px 28px; } }
@media print {
  @page { size: A4; margin: 0; }
  html, body { background: #fff !important; }
  body > *:not(.qd-print-root) { display: none !important; }
  .qd-print-root { display: block !important; }
  .qd-sheet { box-shadow: none; margin: 0; width: 210mm; height: 297mm; min-height: 0; break-after: page; page-break-after: always; }
  .qd-sheet:last-child { break-after: auto; page-break-after: auto; }
  /* A long cost breakdown runs on to the next page instead of being cut off. */
  .qd-flow { height: auto; min-height: 296.5mm; overflow: visible; }
  .qd-flow tr { break-inside: avoid; }
}`;

export function Logo({ white, h = 14 }: { white?: boolean; h?: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- a static brand image in /public
  return <img src={white ? "/bmu-logo-white.png" : "/bmu-logo.png"} alt="BMU Marketing" style={{ height: `${h}mm`, width: "auto" }} />;
}

/** v49: on every page: logo and website, page number, and the Instagram QR. */
export function DocFooter({ website, page }: { website: string; page: number }) {
  const site = website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  return (
    <footer className="mt-auto grid grid-cols-3 items-center gap-3 pb-[6mm] pt-3 text-[9px] text-[#6b7280]" data-testid="doc-footer">
      <div className="flex items-center gap-2.5">
        <Logo h={6} />
        <a href={`https://www.${site}`}>{site}</a>
      </div>
      <span className="num text-center">{String(page).padStart(2, "0")}</span>
      <a href={INSTAGRAM} className="flex items-center justify-end gap-2 text-right leading-tight">
        <span>
          Follow us on Instagram
          <br />
          @bmu_marketing_official
        </span>
        <QrImage uri={INSTAGRAM} alt="Instagram QR code" className="h-[11mm] w-[11mm]" />
      </a>
    </footer>
  );
}

/** v54: the signature on top of the seal, as when signed by hand (white around a photographed signature disappears). */
export function SignedSeal({ signature, seal, sealClass, signatureClass }: { signature: string | null; seal: string | null; sealClass: string; signatureClass: string }) {
  if (!signature && !seal) return null;
  return (
    <div className="grid h-full shrink-0 place-items-center [&>img]:col-start-1 [&>img]:row-start-1" data-testid="signed-seal">
      {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded image */}
      {seal && <img src={seal} alt="Seal" className={`object-contain ${sealClass}`} />}
      {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded image */}
      {signature && <img src={signature} alt="Signature" className={`relative z-10 object-contain mix-blend-multiply ${signatureClass}`} />}
    </div>
  );
}

/** v49: the line to sign on, with the signature and seal on it when there are any. */
export function SignBox({ signature, seal, compact, children }: { signature: string | null; seal: string | null; compact?: boolean; children?: React.ReactNode }) {
  return (
    <div className={`mt-1 flex items-end gap-3 border-b ${compact ? "h-[13mm]" : "h-[18mm]"}`} style={{ borderColor: INK }}>
      <SignedSeal
        signature={signature}
        seal={seal}
        sealClass={compact ? "h-[12.5mm] max-w-[20mm]" : "h-[17.5mm] max-w-[24mm]"}
        signatureClass={compact ? "max-h-[10mm] max-w-[34mm]" : "max-h-[13mm] max-w-[38mm]"}
      />
      {children}
    </div>
  );
}

/** v70: a draft that has not been finalized prints "DRAFT" (title, stamp, page headers). */
const isDraftCopy = (q: QuoteView) => q.status === "draft" && !q.finalized;

/** v70: the grey DRAFT stamp under the title (same look as on a draft invoice). */
function DraftStamp() {
  return (
    <span className="mt-1.5 inline-block rounded-sm border-2 border-[#718096] bg-[#f2f3f5] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#4a5568]" data-testid="quote-draft-stamp">
      Draft
    </span>
  );
}

function SmallHeader({ q }: { q: QuoteView }) {
  return (
    <header className="flex items-center justify-between border-b border-[#dcdad3] pb-2.5">
      <Logo h={7} />
      <span className="text-[9px] text-[#6b7280]">
        Quotation · {q.number}
        {isDraftCopy(q) && <strong className="ml-1 text-[#4a5568]">· DRAFT</strong>}
      </span>
    </header>
  );
}

function QrImage({ uri, alt, className }: { uri: string; alt: string; className: string }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    QRCode.toDataURL(uri, { margin: 0, width: 220, color: { dark: INK, light: "#ffffff" } }).then(setSrc, () => setSrc(undefined));
  }, [uri]);
  // eslint-disable-next-line @next/next/no-img-element -- a generated data URL
  return src ? <img src={src} alt={alt} className={className} /> : <span className={`inline-block ${className}`} />;
}

export function Qr({ uri }: { uri: string | null }) {
  if (!uri) return null;
  return (
    <div className="text-center">
      <QrImage uri={uri} alt="UPI QR code" className="mx-auto h-[20mm] w-[20mm]" />
      <p className="mt-1 text-[8px] text-[#6b7280]">Scan to pay via UPI</p>
    </div>
  );
}

/** The seller's address parts joined into a few short lines (about 34 characters), so the From column is not much taller than the others. */
export function packAddress(parts: string[], perLine = 34): string[] {
  return parts.reduce<string[]>((lines, part) => {
    const last = lines[lines.length - 1];
    if (last && `${last}, ${part}`.length <= perLine) lines[lines.length - 1] = `${last}, ${part}`;
    else lines.push(part);
    return lines;
  }, []);
}

/** The tax rows under the subtotal: IGST across states, else CGST and SGST (half each). */
const taxRows = (q: QuoteView): [string, number][] =>
  q.tax.interState
    ? [[`IGST @ ${q.gstRatePct}%`, q.tax.igstPaise]]
    : [
        [`CGST @ ${q.gstRatePct / 2}%`, q.tax.cgstPaise],
        [`SGST @ ${q.gstRatePct / 2}%`, q.tax.sgstPaise],
      ];

/** Sizes in mm on the A4 sheet, measured from printed quotations and rounded up. */
const MM = { bottom: 275, firstTop: 66, lineOfText: 3.7, nextTop: 34, totals: 34 };
const rowsOf = (text: string, perRow: number) => text.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perRow)), 0);
const rowMm = (l: QuoteView["content"]["lines"][number]) => 9.5 + (rowsOf(l.title, 80) - 1) * 4 + (l.details ? rowsOf(l.details, 92) * 3.5 : 0);

/**
 * v70: how tall the closing block (payment, notes, terms, signatures, thank-you) really is, from its content, instead of
 * one fixed size. `compact` is the tightened spacing the fit check can switch to.
 */
function closingMm(q: QuoteView, compact = false) {
  const c = q.content;
  const p = q.payment;
  const payRows = [p.accountName, p.accountNumber, p.ifsc, p.swift, p.bank, p.upiId].filter(Boolean).length;
  const payment = payRows || p.upiUri ? Math.max(compact ? 24 : 30, 10 + payRows * (compact ? 3.6 : 4.4)) : 0;
  const notes = c.notes ? 6 + rowsOf(c.notes, 120) * (compact ? 3.4 : 4) : 0;
  const termRows = c.terms.reduce((n, t) => n + rowsOf(`${/^\d+$/.test(t.title) ? "" : `${t.title}: `}${t.text}`, compact ? 135 : 120), 0);
  const terms = (compact ? 8 : 11) + termRows * (compact ? 3.5 : 4.6);
  const signatures = compact ? 32 : 40;
  const thanks = 16;
  const gaps = (compact ? 3 : 5) * 4 + (compact ? 4 : 5);
  return payment + notes + terms + signatures + thanks + gaps;
}

/** Which cost lines go on which sheet, and whether the last page fits under them. */
export function layoutQuote(q: QuoteView) {
  const { client: p, content: c, seller } = q;
  const party = 1 + (p.owner ? 1 : 0) + (p.email ? rowsOf(p.email, 30) : 0) + (p.address ? rowsOf(p.address, 32) : 0) + (p.gstin ? 1 : 0) + p.preparedFor.reduce((n, l) => n + rowsOf(l, 32), 0);
  const project = rowsOf(c.title, 30) + (c.planType ? 1 : 0) + c.projectLines.reduce((n, l) => n + rowsOf(l, 32), 0);
  let room = MM.bottom - MM.firstTop - Math.max(party, project, packAddress(seller.addressLines).length + 3) * MM.lineOfText - (c.overview ? 8 + rowsOf(c.overview, 110) * MM.lineOfText : 0) - (isDraftCopy(q) ? 7 : 0);
  const sheets: number[][] = [[]];
  c.lines.forEach((l, i) => {
    const h = rowMm(l);
    // v70: each page (page 1 too) takes as many items as fit; the rest continue on the next page.
    if (h > room && sheets[sheets.length - 1].length) {
      sheets.push([]);
      room = MM.bottom - MM.nextTop;
    }
    sheets[sheets.length - 1].push(i);
    room -= h;
  });
  // The totals never sit alone: the last line moves with them.
  const last = sheets[sheets.length - 1];
  if (room < MM.totals && last.length > 1) {
    const moved = last.pop()!;
    sheets.push([moved]);
    room = MM.bottom - MM.nextTop - rowMm(c.lines[moved]);
  }
  const extra = c.scope.length > 0 || c.timeline.length > 0;
  // The totals grow by a row for CGST + SGST and one for the place of supply; notes add their lines to the last page.
  const totals = MM.totals + 2 * MM.lineOfText;
  // v70: the closing block follows the totals on the same page whenever its real height fits (in its compact size if
  // need be: the fit check then tightens the spacing); otherwise it starts the next page. No page is left half empty.
  const fits = room - totals >= closingMm(q) || room - totals >= closingMm(q, true);
  return { sheets, closingOnLast: !extra && fits };
}

/**
 * v52: measures each sheet at the real paper scale (its width is 210 mm) and, if one would run past 297 mm, adds the
 * "compact" attribute that tightens spacing (smaller QR, signature and padding) so the document stays on its pages.
 * Runs on load, after the fonts load and on "beforeprint"; not while printing (it would measure at the wrong width).
 */
export function useCompactFit(root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const fit = () => {
      const el = root.current;
      if (!el || window.matchMedia("print").matches) return;
      el.removeAttribute("data-compact");
      const over = [...el.querySelectorAll<HTMLElement>(".qd-sheet")].some((sh) => sh.scrollHeight > (sh.getBoundingClientRect().width * 297) / 210 + 2);
      if (over) el.setAttribute("data-compact", "");
      // The print copy follows the screen copy.
      document.querySelectorAll(".qd-print-root .qd").forEach((p) => (over ? p.setAttribute("data-compact", "") : p.removeAttribute("data-compact")));
    };
    fit();
    void document.fonts?.ready.then(fit);
    window.addEventListener("beforeprint", fit);
    return () => window.removeEventListener("beforeprint", fit);
  }, [root]);
}

function CostPage({ q, rows, page, first, last, closing }: { q: QuoteView; rows: number[]; page: number; first: boolean; last: boolean; closing: boolean }) {
  const c = q.content;
  return (
    <section className="qd-sheet qd-flow" data-testid={`quote-page-${page}`}>
      {!first && <SmallHeader q={q} />}
      {first && (
        <>
      <header className="flex items-start justify-between gap-6">
        <Logo h={11} />
        <div className="text-right">
          <p className="text-[20px] font-bold leading-none tracking-[0.04em]">QUOTATION{isDraftCopy(q) ? " · DRAFT" : ""}</p>
          {isDraftCopy(q) && <DraftStamp />}
          <dl className="mt-2 grid grid-cols-[auto_auto] justify-end gap-x-5 gap-y-0.5 text-[9.5px]">
            <dt className="text-[#6b7280]">Quote No.</dt>
            <dd className="num">{q.number}</dd>
            <dt className="text-[#6b7280]">Date</dt>
            <dd>{fmt(q.date)}</dd>
            <dt className="text-[#6b7280]">Valid until</dt>
            <dd>{fmt(q.validUntil)}</dd>
          </dl>
        </div>
      </header>
      <div className="mt-4 grid grid-cols-3 gap-6 border-t border-[#dcdad3] pt-4 text-[10px] leading-snug">
        <div>
          <p className="qd-label mb-1.5">From</p>
          <p className="font-semibold">{q.seller.name}</p>
          {packAddress(q.seller.addressLines).map((l) => (
            <p key={l}>{l}</p>
          ))}
          <p>{q.seller.website}</p>
          {q.seller.gstin && <p className="mt-1 text-[#6b7280]">GSTIN {q.seller.gstin}</p>}
        </div>
        <div>
          <p className="qd-label mb-1.5">Prepared for</p>
          <p className="font-semibold">{q.client.company}</p>
          {q.client.owner && <p>{q.client.owner}</p>}
          {q.client.email && <p className="break-words">{q.client.email}</p>}
          {q.client.address && <p className="whitespace-pre-line">{q.client.address}</p>}
          {q.client.gstin && <p className="mt-1 text-[#6b7280]">GSTIN {q.client.gstin}</p>}
          {q.client.preparedFor.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </div>
        <div>
          <p className="qd-label mb-1.5">Project</p>
          <p className="font-semibold">{c.title}</p>
          {c.planType && <p data-testid="quote-plan">{quotePlanLabels[c.planType]}</p>}
          {c.projectLines.map((l) => (
            <p key={l}>{l}</p>
          ))}
          {q.services.some((n) => !c.title.includes(n)) && <p className="mt-1 text-[#4b5563]" data-testid="quote-services-printed">{q.services.join(" · ")}</p>}
        </div>
      </div>
      {c.overview && (
        <div className="mt-4 border-t border-[#dcdad3] pt-3">
          <p className="qd-label mb-1">Project overview</p>
          <p className="text-[10px] leading-snug" data-testid="quote-overview">{c.overview}</p>
        </div>
      )}
      <h2 className="mt-6 text-[12px] font-bold">Cost breakdown</h2>
        </>
      )}
      <table className={`${first ? "mt-2" : "mt-4"} w-full border-collapse text-[10px]`} data-testid={first ? "quote-lines" : undefined}>
        <thead>
          <tr className="text-left text-[8.5px] font-bold uppercase tracking-[0.1em] text-white" style={{ background: INK }}>
            <th className="w-[9mm] px-3 py-2">#</th>
            <th className="px-3 py-2">Description</th>
            <th className="px-3 py-2">Qty</th>
            <th className="px-3 py-2">Rate</th>
            <th className="px-3 py-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody className="bg-white">
          {rows.map((i) => {
            const l = c.lines[i];
            return (
            <tr key={i} className="border-b border-[#e7e5df] align-top">
              <td className="num px-3 py-2">{String(i + 1).padStart(2, "0")}</td>
              <td className="px-3 py-2">
                <p className="font-semibold">{l.title}</p>
                {(l.service || l.billing) && <p className="text-[9px] text-[#4b5563]">{[l.service, l.billing ? itemBillingLabels[l.billing] : null].filter(Boolean).join(" · ")}</p>}
                {l.details && <p className="mt-0.5 text-[9.5px] leading-snug text-[#4b5563]">{l.details}</p>}
              </td>
              <td className="num px-3 py-2">{l.kind === "percent" ? `${l.pct}%` : l.qty}</td>
              <td className="num px-3 py-2">{l.kind === "percent" ? "on fees" : money(l.unitPricePaise)}</td>
              <td className="num px-3 py-2 text-right">{money(q.amounts[i] ?? 0)}</td>
            </tr>
            );
          })}
        </tbody>
      </table>
      {last && (
        <>
      <div className="mt-3 ml-auto w-[72mm] text-[10px]">
        <div className="flex justify-between border-b border-[#e7e5df] bg-white px-3 py-1.5">
          <span>{q.gstRatePct > 0 ? "Taxable value" : "Subtotal"}</span>
          <span className="num">{money(q.subtotalPaise)}</span>
        </div>
        {/* Same rule as tax invoices: CGST + SGST inside BMU's state, IGST anywhere else. */}
        {/* v52: no GST on this quotation: the GST line reads "Not added". */}
        {q.gstRatePct === 0 && (
          <div className="flex justify-between border-b border-[#e7e5df] bg-white px-3 py-1.5" data-testid="quote-tax-row">
            <span>GST</span>
            <span>Not added</span>
          </div>
        )}
        {q.gstRatePct > 0 && taxRows(q).map(([label, amount]) => (
          <div key={label} className="flex justify-between border-b border-[#e7e5df] bg-white px-3 py-1.5" data-testid="quote-tax-row">
            <span>{label}</span>
            <span className="num">{money(amount)}</span>
          </div>
        ))}
        <div className="mt-1 flex justify-between rounded-[4px] px-3 py-1.5 text-[11.5px] font-bold" style={{ background: GREEN }}>
          <span>Grand total</span>
          <span className="num">{money(q.totalPaise)}</span>
        </div>
      </div>
      <p className="mt-2 text-right text-[9px] text-[#4b5563]">Amount in words: {q.amountInWords}.</p>
      {q.tax.placeOfSupplyName && <p className="mt-0.5 text-right text-[9px] text-[#4b5563]">Place of supply: {q.tax.placeOfSupplyName}</p>}
        </>
      )}
      {closing && <Closing q={q} compact />}
      <DocFooter website={q.seller.website} page={page} />
    </section>
  );
}

function PageTwo({ q, page }: { q: QuoteView; page: number }) {
  const c = q.content;
  if (!c.scope.length && !c.timeline.length) return null;
  return (
    <section className="qd-sheet qd-flow" data-testid="quote-scope-page">
      <SmallHeader q={q} />
      {c.scope.length > 0 && (
        <>
          <p className="qd-label mt-4">Scope of work</p>
          <h2 className="mt-0.5 text-[16px] font-bold">What&apos;s included</h2>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {c.scope.map((s) => (
              <div key={s.title} className="qd-card border-t-2 px-4 py-3" style={{ borderTopColor: GREEN }}>
                <p className="text-[11px] font-bold">{s.title}</p>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[9.5px] leading-snug text-[#374151]">
                  {s.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </>
      )}
      {c.timeline.length > 0 && (
        <>
          <h2 className="mt-6 text-[12px] font-bold">Timeline</h2>
          <div className="mt-2 grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(4, c.timeline.length)}, minmax(0, 1fr))` }}>
            {c.timeline.map((t) => (
              <div key={t.label + t.title} className="rounded-[6px] px-3.5 py-3 text-white" style={{ background: INK }}>
                <p className="text-[8.5px] font-bold uppercase tracking-[0.14em]" style={{ color: GREEN }}>
                  {t.label}
                </p>
                <p className="mt-1 text-[11px] font-bold leading-snug">{t.title}</p>
                {t.text && <p className="mt-1 text-[9.5px] leading-snug text-white/75">{t.text}</p>}
              </div>
            ))}
          </div>
        </>
      )}
      <DocFooter website={q.seller.website} page={page} />
    </section>
  );
}

function Closing({ q, compact }: { q: QuoteView; compact?: boolean }) {
  const c = q.content;
  const pay = q.payment;
  const rows: [string, string | null][] = [
    ["Account name", pay.accountName],
    ["Account number", pay.accountNumber],
    ["IFSC", pay.ifsc],
    ["SWIFT code", pay.swift],
    ["Bank", pay.bank],
    ["UPI ID", pay.upiId],
  ];
  const shown = rows.filter((r): r is [string, string] => !!r[1]);
  return (
      // v70: everything follows the content with even spacing (payment, notes, terms, signatures, thank-you); no block is
      // pushed apart to fill the page.
      <div className={`flex flex-col pb-2 ${compact ? "gap-3 pt-4" : "gap-5 pt-5"}`} data-testid="quote-closing">
        {(shown.length > 0 || pay.upiUri) && (
          <div className={`qd-card flex items-center gap-6 border-l-[3px] px-5 ${compact ? "py-2" : "py-4"}`} style={{ borderLeftColor: GREEN }} data-testid="quote-payment">
            <div className="min-w-0 flex-1">
              <p className="qd-label mb-1">Payment details</p>
              <dl className={`grid grid-cols-[30mm_1fr] ${compact ? "gap-y-0.5 text-[9.5px]" : "gap-y-1 text-[10.5px]"}`}>
                {shown.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-[#6b7280]">{k}</dt>
                    <dd className="font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <Qr uri={pay.upiUri} />
          </div>
        )}
        {c.notes && (
          <div data-testid="quote-notes">
            <p className="qd-label">Notes</p>
            <p className={`mt-1 whitespace-pre-line text-[#374151] ${compact ? "text-[9px] leading-snug" : "text-[10.5px] leading-normal"}`}>{c.notes}</p>
          </div>
        )}
        <div>
          <p className="qd-label">Terms</p>
          <h2 className="mt-0.5 text-[16px] font-bold leading-tight">Terms &amp; conditions</h2>
          {/* v49: numbered terms; quotations sent before keep their titled terms. */}
          <ol className={`list-decimal pl-4 text-[#374151] ${compact ? "mt-1.5 space-y-0.5 text-[9px] leading-snug" : "mt-3 space-y-1.5 text-[10.5px] leading-normal"}`} data-testid="quote-terms">
            {c.terms.map((t) => (
              <li key={t.title + t.text}>
                {!/^\d+$/.test(t.title) && <strong>{t.title}: </strong>}
                {t.text}
              </li>
            ))}
          </ol>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-10">
          <div>
            <p className="qd-label">Accepted by client</p>
          <SignBox signature={q.acceptance.signatureUrl} seal={q.acceptance.sealUrl} compact={compact}>
            {q.acceptedName && (
              <p className="ml-auto pb-1 text-right text-[11px] font-semibold" data-testid="quote-accepted-by">
                {q.acceptedName}
                {q.acceptedAt ? <span className="block text-[9px] font-normal text-[#4b5563]">accepted on {fmt(q.acceptedAt)}</span> : null}
              </p>
            )}
          </SignBox>
          <p className="mt-1 text-[9px] text-[#6b7280]">Name, signature &amp; date</p>
        </div>
        <div>
          <p className="qd-label">For {q.seller.name}</p>
          <SignBox signature={q.signer.signatureUrl} seal={q.signer.sealUrl} compact={compact} />
          <p className="mt-1 text-[9px] text-[#6b7280]" data-testid="quote-signer">{[q.signer.name, q.signer.role].filter(Boolean).join(", ")}</p>
        </div>
      </div>
        <div className="flex items-center gap-5 rounded-[6px] px-5 py-3 text-white" style={{ background: INK }}>
          <Logo white h={8} />
          <div>
            <p className="text-[12.5px] font-bold leading-tight" style={{ color: GREEN }}>
              Thank you.
            </p>
            {c.footerLine && <p className="mt-0.5 text-[9.5px] text-white/85">{c.footerLine}</p>}
            <p className="text-[9.5px] text-white/85">{q.seller.website.replace(/^https?:\/\/(www\.)?/, "")}</p>
          </div>
        </div>
      </div>
  );
}

/** The pages alone (the print copy, and for checks). */
export function QuotationPages({ q }: { q: QuoteView }) {
  const { sheets, closingOnLast } = layoutQuote(q);
  const ref = useRef<HTMLDivElement>(null);
  useCompactFit(ref);
  const scope = q.content.scope.length > 0 || q.content.timeline.length > 0;
  const next = sheets.length + 1;
  return (
    <div className="qd" ref={ref} data-testid="quote-pages">
      {sheets.map((rows, i) => (
        <CostPage key={i} q={q} rows={rows} page={i + 1} first={i === 0} last={i === sheets.length - 1} closing={closingOnLast && i === sheets.length - 1} />
      ))}
      {scope && <PageTwo q={q} page={next} />}
      {!closingOnLast && (
        <section className="qd-sheet" data-testid="quote-last-page">
          <SmallHeader q={q} />
          <Closing q={q} />
          <DocFooter website={q.seller.website} page={scope ? next + 1 : next} />
        </section>
      )}
    </div>
  );
}

const noop = () => () => {};

/** The printable quotation. "Download PDF" opens the print window: choose "Save as PDF". */
export function QuotationDocument({ q, actions }: { q: QuoteView; actions?: React.ReactNode }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  usePrintTitle(documentName(`Quotation ${q.number}`, q.client.name));
  return (
    <>
      <style>{QD_CSS}</style>
      <div className="no-print mb-4 flex flex-wrap items-center gap-3">
        {/* v70: a draft downloads only as a marked DRAFT copy (to check a correction with someone); the clean PDF comes once finalized. */}
        {isDraftCopy(q) ? (
          <button type="button" onClick={() => window.print()} className="border border-border px-4 py-2 text-sm font-medium" data-testid="quote-pdf-draft">
            Download draft PDF
          </button>
        ) : (
          <button type="button" onClick={() => window.print()} className="bg-charcoal px-4 py-2 text-sm font-medium text-ivory" data-testid="quote-pdf">
            Download PDF
          </button>
        )}
        {actions}
        <span className="text-xs text-ink-muted">
          {isDraftCopy(q) ? "The draft PDF is marked DRAFT, for checking. Finalize the quotation to download the final copy." : "A4 pages. In the print window choose “Save as PDF” and turn off “Headers and footers”."}
        </span>
      </div>
      <div className="overflow-x-auto bg-[#e7e6e1] py-6" data-testid="quotation">
        <QuotationPages q={q} />
      </div>
      {mounted &&
        createPortal(
          <div className="qd-print-root" aria-hidden="true">
            <QuotationPages q={q} />
          </div>,
          document.body,
        )}
    </>
  );
}
