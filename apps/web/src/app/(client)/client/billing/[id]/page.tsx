"use client";

import Link from "next/link";
import { use } from "react";
import { PayButton } from "@/components/pay-button";
import { TaxInvoice } from "@/components/service/tax-invoice";
import { InvoiceShareButton } from "@/components/share/share-button";
import { LoadState, PageTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

export default function ClientInvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ share?: string }> }) {
  const { id } = use(params);
  // Hari, 9 Dec: the list's Share opens this page with ?share=1, which opens the Share pop-up.
  const wantsShare = use(searchParams).share === "1";
  const state = useLoad(() => api.service.clientTaxInvoice(id));
  const t = state.data;
  return (
    <>
      <Link href="/client/billing" className="no-print text-sm underline">
        ← Billing
      </Link>
      <div className="no-print">
        <PageTitle title={t ? `Invoice ${t.number}` : "Invoice"} subtitle="Your GST tax invoice. Download it as a PDF for your accounts." />
      </div>
      {!t ? (
        <LoadState loading={state.loading} error={state.error} />
      ) : (
        <TaxInvoice
          t={t}
          actions={
            <>
              <InvoiceShareButton t={t} mine autoOpen={wantsShare} />
              {t.balancePaise > 0 && <PayButton invoiceId={t.id} amountPaise={t.balancePaise} onPaid={state.reload} />}
            </>
          }
        />
      )}
    </>
  );
}
