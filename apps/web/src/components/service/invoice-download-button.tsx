"use client";

/**
 * v67/v68: "Download PDF" for an invoice. Only a finalized (issued) invoice can be downloaded, so a PDF never carries the
 * DRAFT marks. On a draft the button is replaced by a short note: finalize it first ("Finalize invoice" on its page).
 */
import { Button } from "@/components/ui";

export function InvoiceDownloadButton({ draft, label = "Download PDF" }: { draft: boolean; label?: string }) {
  if (draft)
    return (
      <span className="no-print text-sm text-ink-muted" data-testid="invoice-download-locked">
        Draft: <strong className="font-medium text-ink">finalize the invoice</strong> to download it.
      </span>
    );
  return (
    <Button type="button" onClick={() => window.print()} className="no-print" data-testid="invoice-download">
      {label}
    </Button>
  );
}
