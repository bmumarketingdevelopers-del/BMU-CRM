"use client";

import Link from "next/link";
import { formatINR } from "@bmu/shared";
import { PayButton } from "@/components/pay-button";
import { when } from "@/components/request-bits";
import { Badge, Button, Card, LoadState, PageTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";
import { useMemo, useState } from "react";
import { FileText, ImageSquare, VideoCamera } from "@phosphor-icons/react";
import { IconTile, PillGroup, PillToggle, designField } from "@/components/tasks/task-design";
import { DesignSelect } from "@/components/tasks/design-select";
import { ClientUploads } from "@/components/ops/client-uploads";
import { ViewOnlyViewer, canViewOnly } from "@/components/view-only";
import { ShareButton } from "@/components/share/share-button";

/** Final delivery (Gate 5) and the file library. Final files unlock after sign-off and the final payment. */
export default function ClientFilesPage() {
  const delivery = useLoad(() => api.client.delivery());
  const files = useLoad(() => api.client.files());
  const [watching, setWatching] = useState<NonNullable<typeof files.data>[number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // Hari, 8 Dec: filter the file list by type, service and status, and sort it. Only changes what is shown, never the files.
  const [kind, setKind] = useState<"all" | "image" | "video" | "document">("all");
  const [service, setService] = useState("");
  const [status, setStatus] = useState<"" | "ready" | "locked">("");
  const [sort, setSort] = useState<"newest" | "oldest" | "name">("newest");
  const services = useMemo(() => [...new Set((files.data ?? []).map((f) => f.serviceName))].sort(), [files.data]);
  const shown = useMemo(() => {
    const kindOf = (k: string) => (k === "image" || k === "video" ? k : "document");
    // The list comes newest first; "Oldest first" turns it round, "Name A–Z" sorts by the work's name.
    const list = (files.data ?? []).filter((f) => (kind === "all" || kindOf(f.kind) === kind) && (!service || f.serviceName === service) && (!status || (status === "ready") === Boolean(f.downloadUrl)));
    if (sort === "oldest") return [...list].reverse();
    if (sort === "name") return [...list].sort((a, b) => a.deliverable.localeCompare(b.deliverable));
    return list;
  }, [files.data, kind, service, status, sort]);

  const reload = () => (delivery.reload(), files.reload());

  async function signOff(id: string) {
    setBusy(true);
    setError(undefined);
    try {
      await api.client.signOff(id);
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const ready = delivery.data?.filter((d) => d.allApproved) ?? [];

  return (
    <>
      <PageTitle title="Files" subtitle="Every approved file in one place. Final files unlock once you sign off and the final invoice is paid." />
      <ClientUploads />

      {ready.length > 0 && (
        <div className="mb-10 grid gap-4 md:grid-cols-2">
          {ready.map((d) => (
            <Card key={d.engagementId} className={`client-final-card ${d.filesReleased ? "client-final-card-done" : "border-amber"}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.12em] text-ink-muted">Final delivery</p>
                  <h2 className="mt-1 font-medium">{d.serviceName}</h2>
                </div>
                {d.filesReleased ? <Badge tone="green">Delivered</Badge> : <Badge tone="amber">{d.signedOffAt || d.balanceInvoice?.status === "paid" || !d.balanceInvoice ? "One step left" : "Two steps left"}</Badge>}
              </div>
              <ol className="client-final-steps mt-5 space-y-3 text-sm">
                <li className="flex items-center justify-between gap-3">
                  <span>{d.signedOffAt ? "✓" : "1."} Sign off the finished work</span>
                  {d.signedOffAt ? (
                    <span className="text-xs text-ink-muted">{when.format(new Date(d.signedOffAt))}</span>
                  ) : d.can.signOff ? (
                    <Button className="py-1.5" disabled={busy} onClick={() => signOff(d.engagementId)}>
                      Sign off
                    </Button>
                  ) : (
                    <span className="text-xs text-ink-muted">Your account owner signs off</span>
                  )}
                </li>
                <li className="flex items-center justify-between gap-3">
                  <span>
                    {d.balanceInvoice?.status === "paid" || !d.balanceInvoice ? "✓" : "2."} Pay the final invoice
                    {d.balanceInvoice && <span className="block text-xs text-ink-muted">{d.balanceInvoice.number}</span>}
                  </span>
                  {d.balanceInvoice && d.balanceInvoice.status !== "paid" && (
                    <PayButton invoiceId={d.balanceInvoice.id} amountPaise={d.balanceInvoice.totalPaise - d.balanceInvoice.paidPaise} onPaid={reload} />
                  )}
                  {d.balanceInvoice?.status === "paid" && <span className="text-xs text-ink-muted">{formatINR(d.balanceInvoice.totalPaise)} paid</span>}
                </li>
              </ol>
              <Link href={`/client/handover/${d.engagementId}`} className={`mt-5 inline-block text-sm ${d.filesReleased ? "bg-charcoal px-4 py-2 font-medium text-ivory" : "underline"}`}>
                {d.filesReleased ? "Open final delivery and download all" : "See what is in your handover pack"}
              </Link>
            </Card>
          ))}
        </div>
      )}
      {error && <p className="mb-4 text-sm text-red">{error}</p>}

      <LoadState loading={files.loading && !files.data} error={files.error} />
      {files.data && files.data.length > 0 && (
        <div className="client-file-filters mb-4 flex flex-wrap items-center gap-2">
          <PillGroup label="File type">
            {([["all", "All"], ["image", "Images"], ["video", "Videos"], ["document", "Documents"]] as const).map(([k, label]) => (
              <PillToggle key={k} active={kind === k} onClick={() => setKind(k)}>
                {label}
              </PillToggle>
            ))}
          </PillGroup>
          <div className="client-file-filter-selects flex flex-1 flex-wrap justify-end gap-2">
            <DesignSelect className={`${designField} client-file-filter-select`} value={service} onChange={setService} aria-label="Service">
              <option value="">All services</option>
              {services.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </DesignSelect>
            <DesignSelect className={`${designField} client-file-filter-select`} value={status} onChange={(v) => setStatus(v as typeof status)} aria-label="Status">
              <option value="">Any status</option>
              <option value="ready">Ready to download</option>
              <option value="locked">Locked</option>
            </DesignSelect>
            <DesignSelect className={`${designField} client-file-filter-select`} value={sort} onChange={(v) => setSort(v as typeof sort)} aria-label="Sort">
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name">Name A–Z</option>
            </DesignSelect>
          </div>
        </div>
      )}
      {files.data && (
        <div className="client-file-list border-t border-border">
          {shown.map((f) => (
            <div key={f.id} className="client-file-row flex flex-wrap items-center justify-between gap-3 border-b border-border py-4 text-sm">
              <div className="flex min-w-0 items-center gap-3">
                <IconTile icon={f.kind === "video" ? VideoCamera : f.kind === "image" ? ImageSquare : FileText} tone={f.kind === "video" ? "rose" : f.kind === "image" ? "violet" : "blue"} size="sm" />
              <div className="min-w-0">
                <p className="truncate font-medium">{f.deliverable}</p>
                <p className="text-xs text-ink-muted">
                  {f.serviceName} · v{f.version} · {f.name}
                </p>
              </div>
              </div>
              <div className="flex items-center gap-4">
                {/* v39: before the final payment, a project's work is view only, in the in-app viewer. */}
                {f.preview ? (
                  canViewOnly(null, f.kind) && (
                    <button type="button" className="text-ink-muted underline hover:text-ink" onClick={() => setWatching(f)}>
                      {f.kind === "video" ? "Watch" : "View"}
                    </button>
                  )
                ) : (
                  <a href={f.url} target="_blank" rel="noreferrer" className="text-ink-muted underline hover:text-ink">
                    View
                  </a>
                )}
                {f.downloadUrl ? (
                  <>
                    <a href={f.downloadUrl} className="font-medium underline">
                      Download
                    </a>
                    {/* Hari, 9 Dec: Share only once the file can be downloaded (view-only work is never shared). */}
                    {f.kind !== "link" && (
                      <ShareButton
                        variant="icon"
                        title={f.deliverable}
                        message={`${f.deliverable} (${f.serviceName}, v${f.version}): ${f.name}`}
                        source={{ type: "file", url: f.downloadUrl, fileName: f.name, kind: f.kind }}
                        emailFromHub={(input) => api.client.shareEmailFile(f.id, input)}
                      />
                    )}
                  </>
                ) : (
                  <span className="client-file-lock text-xs text-ink-muted" title="Unlocks after sign-off and final payment">
                    🔒 {f.preview ? (canViewOnly(null, f.kind) ? "View only until the final payment" : "Opens after the final payment") : "Locked"}
                  </span>
                )}
              </div>
            </div>
          ))}
          {watching && <ViewOnlyViewer file={{ url: watching.url, name: watching.name, kind: watching.kind }} onClose={() => setWatching(null)} />}
          {files.data.length > 0 && shown.length === 0 && <p className="client-empty py-8 text-center text-sm text-ink-muted">No files match these filters.</p>}
          {files.data.length === 0 && (
            <p className="client-empty client-empty-files py-8 text-center text-sm text-ink-muted">
              Approved work appears here. See drafts in <Link href="/client/reviews" className="underline">Review Studio</Link>.
            </p>
          )}
        </div>
      )}
    </>
  );
}
