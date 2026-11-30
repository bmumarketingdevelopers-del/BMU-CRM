"use client";

// v45: every quotation the person can see (a Client Manager: their clients; leadership and Finance: all).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { formatINR, quoteStatusLabels, type QuoteStatus } from "@bmu/shared";
import { ANY_DATE, DateFilter, matchesDate, type DateFilterValue } from "@/components/filters";
import { Badge, Input, LoadState, PageTitle, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

const tone: Record<QuoteStatus, "neutral" | "amber" | "green" | "red"> = { draft: "neutral", sent: "amber", accepted: "green", declined: "red", cancelled: "neutral", expired: "neutral" };
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export default function QuotesPage() {
  const router = useRouter();
  const [status, setStatus] = useState("");
  // v65: search (number, client, project, who made it) and a client filter, beside the status filter.
  const [q, setQ] = useState("");
  const [client, setClient] = useState("");
  // Quotation date: quick ranges or a custom from/to.
  const [date, setDate] = useState<DateFilterValue>(ANY_DATE);
  const list = useLoad(() => api.quotes.list(), { live: ["Quotation"] });
  const clients = useMemo(() => [...new Map((list.data ?? []).map((r) => [r.client.id, r.client.name])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [list.data]);
  const needle = q.trim().toLowerCase();
  const rows = (list.data ?? []).filter(
    (r) => (!status || r.status === status) && (!client || r.client.id === client) && matchesDate(r.date, date) && (!needle || [r.number, r.client.name, r.title, r.createdBy].some((x) => x?.toLowerCase().includes(needle))),
  );
  const filtered = !!(status || client || needle || date.range !== "any");
  // A click anywhere on a row opens the quotation (not on its link).
  const open = (e: React.MouseEvent, id: string) => {
    if ((e.target as HTMLElement).closest("a, button")) return;
    router.push(`/team/quotes/${id}`);
  };
  return (
    <>
      <PageTitle
        title="Quotations"
        subtitle="Make a quotation from a template, send it, and the client accepts it in their app. The advance invoice is created when they accept; raise the balance invoice later from the quotation."
        action={
          <Link href="/team/quotes/new" className="bg-charcoal px-4 py-2 text-sm font-medium text-ivory" data-testid="quote-new">
            New quotation
          </Link>
        }
      />
      <div className="mb-2 grid items-end gap-2 sm:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]" data-testid="quote-filters">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search number, client, project or who made it" aria-label="Search quotations" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">Any status</option>
          {(Object.keys(quoteStatusLabels) as QuoteStatus[]).map((s) => (
            <option key={s} value={s}>
              {quoteStatusLabels[s].team}
            </option>
          ))}
        </Select>
        <Select value={client} onChange={(e) => setClient(e.target.value)} aria-label="Client">
          <option value="">Any client</option>
          {clients.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        <DateFilter label="Quotation date" value={date} onChange={setDate} />
      </div>
      {filtered && list.data && (
        <p className="mb-2 flex items-center justify-between text-xs text-ink-muted">
          <span>
            Showing {rows.length} of {list.data.length}
          </span>
          <button type="button" className="underline hover:text-ink" onClick={() => (setQ(""), setStatus(""), setClient(""), setDate(ANY_DATE))}>
            Clear
          </button>
        </p>
      )}
      {!list.data ? (
        <LoadState loading={list.loading} error={list.error} />
      ) : rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-muted">{filtered ? "No quotations match." : "No quotations yet."}</p>
      ) : (
        <div className="overflow-x-auto border border-border bg-surface-raised">
          <table className="w-full min-w-[720px] text-sm" data-testid="quote-list">
            <thead>
              <tr className="border-b border-border text-left text-xs text-ink-muted">
                <th className="px-4 py-2 font-normal">Quotation</th>
                <th className="px-4 py-2 font-normal">Client</th>
                <th className="px-4 py-2 font-normal">Project</th>
                <th className="px-4 py-2 text-right font-normal">Total</th>
                <th className="px-4 py-2 font-normal">Valid until</th>
                <th className="px-4 py-2 font-normal">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={(e) => open(e, r.id)} className="cursor-pointer border-b border-border last:border-b-0 hover:bg-canvas/60">
                  <td className="px-4 py-2">
                    <Link href={`/team/quotes/${r.id}`} className="font-medium underline">
                      {r.number}
                    </Link>
                    <span className="block text-xs text-ink-muted">
                      {day.format(new Date(r.date))}
                      {r.createdBy ? ` · ${r.createdBy}` : ""}
                    </span>
                  </td>
                  <td className="px-4 py-2">{r.client.name}</td>
                  <td className="px-4 py-2">{r.title}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatINR(r.totalPaise)}</td>
                  <td className="px-4 py-2">{day.format(new Date(`${r.validUntil}T00:00:00+05:30`))}</td>
                  <td className="px-4 py-2">
                    {/* v70: a finalized draft (not sent yet) reads "Finalized". */}
                    <Badge tone={r.status === "draft" && r.finalized ? "dark" : tone[r.status]}>{r.status === "draft" && r.finalized ? "Finalized" : quoteStatusLabels[r.status].team}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
