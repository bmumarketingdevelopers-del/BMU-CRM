"use client";

import Link from "next/link";
import { CheckCircle, Eye, FileText } from "@phosphor-icons/react";
import { IconTile } from "@/components/tasks/task-design";

/** The status word as a coloured pill (new look). */
const statusTone = (s: string): "green" | "amber" | "neutral" => (/approved|delivered|final/i.test(s) ? "green" : /change|waiting|review|ready/i.test(s) ? "amber" : "neutral");
import { Badge, Card, LoadState, PageTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

export default function ClientReviewsPage() {
  const list = useLoad(() => api.client.reviews());
  if (!list.data) return <LoadState loading={list.loading} error={list.error} />;
  const waiting = list.data.filter((r) => r.waitingOnYou);
  const rest = list.data.filter((r) => !r.waitingOnYou);
  return (
    <>
      <PageTitle title="Review Studio" subtitle="Look at drafts, pin comments right on the work, and approve when you're happy." />
      {waiting.length > 0 && <h2 className="client-section-title mb-2 font-semibold">Ready for your review <span className="client-section-count design-only-inline">{waiting.length}</span></h2>}
      <div className="mb-6 grid gap-2 md:grid-cols-2">
        {waiting.map((r) => (
          <Link key={r.id} href={`/client/reviews/${r.id}`} className="client-review-waiting border border-amber bg-surface-raised p-4 hover:border-green">
            <div className="flex items-start justify-between gap-2">
              <span className="flex min-w-0 items-center gap-3">
                <IconTile icon={Eye} tone="amber" />
                <span className="min-w-0">
                  <span className="client-review-title block font-medium">{r.title}</span>
                  <span className="client-review-service design-only-block text-xs text-ink-muted">{r.serviceName}</span>
                </span>
              </span>
              <Badge tone="amber">Version {r.latestVersion}</Badge>
            </div>
            <p className="classic-only mt-1 text-xs text-ink-muted">{r.serviceName}</p>
            <span className="client-review-open design-only-inline">Open and review →</span>
          </Link>
        ))}
      </div>
      <h2 className="client-section-title mb-2 font-semibold">All work <span className="client-section-count design-only-inline">{rest.length}</span></h2>
      <Card className="client-review-list p-0">
        <ul className="divide-y divide-border text-sm">
          {rest.map((r) => (
            <li key={r.id} className="client-review-row flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span className="flex min-w-0 items-center gap-3">
                <IconTile icon={statusTone(r.statusLabel) === "green" ? CheckCircle : FileText} tone={statusTone(r.statusLabel) === "green" ? "green" : "blue"} size="sm" />
                {r.latestVersion ? (
                  <Link href={`/client/reviews/${r.id}`} className="client-review-link underline">
                    {r.title}
                  </Link>
                ) : (
                  <span>{r.title}</span>
                )}
              </span>
              <span className="classic-only text-ink-muted">
                {r.serviceName} · {r.statusLabel}
              </span>
              <span className="client-review-meta design-only-inline items-center gap-2">
                <span className="client-chip">{r.serviceName}</span>
                <Badge tone={statusTone(r.statusLabel)}>{r.statusLabel}</Badge>
              </span>
            </li>
          ))}
          {rest.length === 0 && <li className="px-4 py-3 text-ink-muted">Nothing else yet.</li>}
        </ul>
      </Card>
    </>
  );
}
