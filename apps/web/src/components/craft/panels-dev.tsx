"use client";
import { useState } from "react";
import Link from "next/link";
import type { CraftDevPanels } from "@bmu/shared";
import { CsvButton, Insight } from "@/components/charts";
import { DataTable, Empty, Grid, Meter, Panel } from "@/components/dash";
import { Badge } from "@/components/ui";
import { api } from "@/lib/api";
import { ErrorLine, StageBoard, dueLabel, fmtDay, useAction } from "./craft-bits";

type QcItem = CraftDevPanels["qc"][number]["items"][number];

/**
 * A page's QC checks fitted to the table's columns (the first page's checklist), so the Result is always in the Result
 * column. A longer checklist (e.g. the 6-point web self-check) shares the last column: ✓ only when all of those passed,
 * ✗ when any failed, · while any is not checked (hover shows which). A shorter one gets empty cells.
 */
function fitQcItems(items: QcItem[], columns: number): (QcItem | null)[] {
  if (columns > 0 && items.length > columns) {
    const rest = items.slice(columns - 1);
    const ok = rest.some((i) => i.ok === false) ? false : rest.every((i) => i.ok === true) ? true : null;
    const note = rest.map((i) => i.note).filter(Boolean).join("; ") || null;
    return [...items.slice(0, columns - 1), { label: rest.map((i) => i.label).join(" · "), ok, note }];
  }
  return [...items, ...Array.from({ length: Math.max(0, columns - items.length) }, () => null)];
}

export function DevPanels({ p, readOnly, onChanged }: { p: CraftDevPanels; readOnly: boolean; onChanged: () => void }) {
  const over = p.hours.filter((h) => h.loggedHours > h.estimateHours);
  // QC table columns: the first page's checklist (as before). Every row is fitted to it, so all results line up.
  const qcColumns = p.qc.find((q) => q.items.length)?.items ?? [];
  return (
    <>
      <Panel title="Web projects" subtitle="Milestones = pages approved by the client. Open a project for its full plan.">
        {p.projects.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {p.projects.map((pr) => (
              <div key={pr.engagementId} className="border border-border p-4">
                <div className="mb-1 flex items-baseline justify-between gap-2">
                  <Link href={pr.href} className="text-sm font-semibold hover:opacity-80">
                    {pr.client}
                  </Link>
                  <span className="text-xs text-ink-muted">{pr.deadline ? `last page due ${fmtDay(pr.deadline)}` : ""}</span>
                </div>
                <p className="mb-2 text-xs text-ink-muted">
                  {pr.service} · {pr.done} of {pr.total} pages approved
                </p>
                <Meter value={pr.pct} tone={pr.pct >= 75 ? "good" : "default"} />
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {pr.deliverables.map((d) => (
                    <li key={d.id}>
                      <Link href={d.href} title={d.statusLabel} className={`block border px-2 py-0.5 text-[11px] hover:border-ink ${["approved", "scheduled", "published"].includes(d.status) ? "border-green bg-green/10" : d.status === "planned" ? "border-border text-ink-muted" : "border-border"}`}>
                        {d.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <Empty>No web projects assigned to you.</Empty>
        )}
      </Panel>

      <Panel title="Task board" subtitle="Your build tasks: backlog, in progress, with QC or the client, and done.">
        <StageBoard stages={p.board} empty="Empty" />
      </Panel>

      <Grid>
        <Panel title="Bugs & change requests" subtitle="Change and urgent requests from clients on your web projects." flush>
          <DataTable
            rows={p.changes}
            rowKey={(r) => r.id}
            rowHref={(r) => r.href}
            empty="No change requests right now."
            columns={[
              { key: "d", header: "Request", cell: (r) => <span className="line-clamp-2">{r.description}</span> },
              { key: "p", header: "Page", cell: (r) => <span className="text-ink-muted">{r.deliverable ?? r.client}</span> },
              { key: "s", header: "Status", cell: (r) => <Badge tone={r.overdue ? "red" : ["done", "declined"].includes(r.status) ? "green" : "amber"}>{r.overdue ? "Reply overdue" : r.status.replace(/_/g, " ")}</Badge> },
            ]}
          />
        </Panel>
        <Links links={p.links} readOnly={readOnly} onChanged={onChanged} />
      </Grid>

      <Panel title="Web QC checklist" subtitle="Latest QC result per page: responsive, speed, SEO basics, forms and links.">
        {p.qc.length ? (
          <div className="-mx-5 overflow-x-auto px-5">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.1em] text-ink-muted">
                  <th className="py-2 pr-3 font-medium">Page</th>
                  {qcColumns.map((i) => (
                    <th key={i.label} className="px-2 py-2 text-center font-medium" title={i.label}>
                      {i.label.split(/[ ,(]/)[0]}
                    </th>
                  ))}
                  <th className="w-36 px-3 py-2 text-center font-medium">Result</th>
                </tr>
              </thead>
              <tbody>
                {p.qc.map((q) => (
                  <tr key={q.deliverableId} className="border-b border-border last:border-0">
                    <td className="py-2 pr-3">
                      <Link href={q.href} className="hover:opacity-80">
                        {q.title}
                      </Link>
                      <span className="block text-xs text-ink-muted">{q.client}</span>
                    </td>
                    {fitQcItems(q.items, qcColumns.length).map((i, k) =>
                      i ? (
                        <td key={k} className="px-2 py-2 text-center" title={`${i.label}${i.note ? `: ${i.note}` : ""}`}>
                          {i.ok === null ? <span className="text-ink-muted">·</span> : i.ok ? <span className="text-[#5f8a12]">✓</span> : <span className="font-semibold text-red">✗</span>}
                        </td>
                      ) : (
                        <td key={k} className="px-2 py-2" />
                      ),
                    )}
                    <td className="px-3 py-2 text-center">
                      {q.result ? <Badge tone={q.result === "pass" ? "green" : "red"}>{q.result === "pass" ? "Passed" : "Failed"}</Badge> : <Badge>Not checked</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No pages have been through QC yet.</Empty>
        )}
      </Panel>

      <Panel
        title="Hours vs estimate"
        subtitle="Time logged on current and recently finished build tasks vs the flow template estimate (6 focused hours per working day)."
        action={<CsvButton rows={p.hours} filename="dev-hours" columns={[{ header: "Task", value: (r) => r.title }, { header: "Client", value: (r) => r.client }, { header: "Logged h", value: (r) => r.loggedHours }, { header: "Estimate h", value: (r) => r.estimateHours }]} />}
      >
        {p.hours.length ? (
          <ul className="space-y-3">
            {p.hours.map((h) => (
              <li key={h.taskId}>
                <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                  <Link href={h.href} className="truncate hover:opacity-80">
                    {h.title}
                  </Link>
                  <span className={`shrink-0 text-xs tabular-nums ${h.loggedHours > h.estimateHours ? "font-medium text-red" : "text-ink-muted"}`}>
                    {h.loggedHours}h / {h.estimateHours}h{h.done ? " · done" : ""}
                  </span>
                </div>
                <Meter value={(h.loggedHours / Math.max(1, h.estimateHours)) * 100} tone={h.loggedHours > h.estimateHours ? "bad" : "default"} />
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No build time logged in this period.</Empty>
        )}
        <Insight tone={over.length ? "warn" : "default"}>
          {p.totals.loggedHours}h logged against {p.totals.estimateHours}h estimated.{" "}
          {over.length ? `${over.length} task${over.length === 1 ? " is" : "s are"} over estimate — usually a sign of scope creep worth raising with the CM.` : "Everything is within its estimate."}
        </Insight>
      </Panel>
    </>
  );
}

/** Staging and live links per page, stored as link versions. Adding a staging link sends that build to QC. */
/**
 * The "opens in a new tab" arrow on build links: a small round bubble in the link's colour (live = BMU green, staging =
 * sky blue; both follow light and dark mode) with an arrow that hops up-right when the link is hovered.
 */
function OpenLinkArrow({ tone }: { tone: "live" | "staging" }) {
  return (
    <>
      <span aria-hidden className={`open-link-arrow inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${tone === "live" ? "bg-[var(--ui-tint-work-bg)]" : "bg-[var(--ui-tint-plan-bg)]"}`}>
        <svg className="h-2.5 w-2.5 transition-transform duration-150 ease-out group-hover:translate-x-px group-hover:-translate-y-px" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.5 8.5 8.5 3.5M4.75 3.5H8.5v3.75" />
        </svg>
      </span>
      <span className="sr-only">(opens in a new tab)</span>
    </>
  );
}

function Links({ links, readOnly, onChanged }: { links: CraftDevPanels["links"]; readOnly: boolean; onChanged: () => void }) {
  const [adding, setAdding] = useState<string>();
  const [url, setUrl] = useState("");
  const { busy, error, run, setError } = useAction();
  /** ✕ (or Esc in the link field): close the staging link form and forget what was typed. */
  const closeForm = () => {
    setAdding(undefined);
    setUrl("");
    setError(undefined);
  };
  return (
    <Panel title="Staging & live links" subtitle="Latest staging build per page, and the live link once the client approves.">
      {links.length ? (
        <ul className="divide-y divide-border">
          {links.map((l) => (
            <li key={l.deliverableId} className="py-2.5" data-links={l.deliverableId}>
              <div className="flex items-baseline justify-between gap-2">
                <Link href={l.href} className="truncate text-sm font-medium hover:opacity-80">
                  {l.title}
                </Link>
                <span className="shrink-0 text-xs text-ink-muted">{l.client}</span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                {l.live ? (
                  <a href={l.live.url} target="_blank" rel="noreferrer" className="group inline-flex items-center gap-1 font-medium text-[var(--ui-tint-work-ink)] hover:opacity-80" data-link-kind="live">
                    Live (build {l.live.number})
                    <OpenLinkArrow tone="live" />
                  </a>
                ) : l.staging ? (
                  <a href={l.staging.url} target="_blank" rel="noreferrer" className="group inline-flex items-center gap-1 font-medium text-[var(--ui-tint-plan-ink)] hover:opacity-80" data-link-kind="staging">
                    Staging build {l.staging.number} · {dueLabel(l.staging.at)}
                    <OpenLinkArrow tone="staging" />
                  </a>
                ) : (
                  <span className="text-ink-muted">No staging link yet</span>
                )}
                {!readOnly && l.canAdd && adding !== l.deliverableId && (
                  <button
                    type="button"
                    className="inline-flex h-6 items-center gap-1.5 rounded-full border border-[var(--ui-glass-edge)] bg-[var(--ui-field)] pr-2.5 pl-1 text-xs font-medium text-ink shadow-[0_2px_8px_-4px_rgba(18,31,47,0.28)] transition-[background-color,transform] duration-150 hover:bg-[var(--ui-accent-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent)] active:scale-[0.97]"
                    onClick={() => (setAdding(l.deliverableId), setUrl(""))}
                    data-testid="new-staging-link"
                  >
                    <span aria-hidden className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--ui-tint-work-bg)] text-[var(--ui-tint-work-ink)]">
                      <svg className="h-2.5 w-2.5" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                        <path d="M6 2.75v6.5M2.75 6h6.5" />
                      </svg>
                    </span>
                    New staging link
                  </button>
                )}
              </div>
              {adding === l.deliverableId && (
                <form
                  className="staging-link-composer mt-2 flex items-center gap-1.5 rounded-full border border-[var(--ui-glass-edge)] bg-[var(--ui-glass-sheen)] p-1 pl-1.5 backdrop-blur-xl"
                  data-testid="staging-link-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const r = await run(l.deliverableId, () => api.deliverables.addLinkVersion(l.deliverableId, url, "Staging build"));
                    if (r) {
                      setAdding(undefined);
                      onChanged();
                    }
                  }}
                >
                  <span aria-hidden className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--ui-tint-plan-bg)] text-[var(--ui-tint-plan-ink)]">
                    <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
                      <path d="M6.5 9.5a3 3 0 0 0 4.24 0l2-2a3 3 0 0 0-4.24-4.24l-.75.75M9.5 6.5a3 3 0 0 0-4.24 0l-2 2a3 3 0 0 0 4.24 4.24l.75-.75" />
                    </svg>
                  </span>
                  <input
                    aria-label="Staging URL"
                    type="url"
                    required
                    placeholder="https://staging.example.com/page"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && closeForm()}
                    className="h-8 min-w-0 flex-1 bg-transparent px-1 text-sm text-ink outline-none placeholder:text-ink-muted"
                  />
                  <button
                    type="submit"
                    disabled={!!busy}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-[#10200a] transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.97] disabled:opacity-60"
                    style={{ background: "linear-gradient(180deg, #b0e26a 0%, #8cc63f 48%, #6fae2a 100%)", boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.6), inset 0 -1px 0 rgba(0, 0, 0, 0.08), 0 6px 14px -6px rgba(92, 154, 28, 0.7)" }}
                  >
                    <svg aria-hidden className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                      <path d="M2.5 7.5 13.5 2.5 9.5 13.5 7.5 9.5 2.5 7.5ZM7.5 9.5l6-7" />
                    </svg>
                    {busy ? "Saving…" : "Send to QC"}
                  </button>
                  <button
                    type="button"
                    onClick={closeForm}
                    aria-label="Close"
                    title="Close"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--ui-glass-edge)] bg-[var(--ui-field)] text-ink-muted transition-colors duration-150 hover:bg-[var(--ui-status-blocked)] hover:text-ink"
                    data-testid="staging-link-close"
                  >
                    <svg aria-hidden className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                      <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
                    </svg>
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No pages in progress.</Empty>
      )}
      <ErrorLine error={error} />
    </Panel>
  );
}
