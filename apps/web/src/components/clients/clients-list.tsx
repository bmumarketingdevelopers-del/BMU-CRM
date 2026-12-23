"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useState } from "react";
import { clientsCanAdd, clientsCanImport, clientsCanReassignAm, clientsOffboardStatusLabels, type ClientsListQuery, type ClientsListRow } from "@bmu/shared";
import { useActions } from "@/components/actions/actions-provider";
import { ActionDialog, Field, inputCls } from "@/components/actions/action-drawer";
import { BulkBar, BulkButton, bulkButtonCls, useSelection } from "@/components/actions/bulk-bar";
import { ImportWizard } from "@/components/actions/import-wizard";
import { SavedViewsMenu } from "@/components/actions/saved-views-menu";
import { CsvButton } from "@/components/charts";
import { StatRow, StatTile } from "@/components/dash";
import { Badge, LoadState } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";
import { healthLabel, healthTone } from "@/components/clients-table";
import { PillGroup, PillToggle } from "@/components/tasks/task-design";
import { AllClientsCalendar } from "@/components/clients/client-task-calendar";

type Filters = Required<Pick<ClientsListQuery, "am" | "health" | "industry" | "branch" | "status" | "tag" | "archived" | "service" | "onboardedFrom" | "onboardedTo" | "clientStatus" | "subService">>;
const EMPTY: Filters = { am: "", health: "", industry: "", branch: "", status: "", tag: "", archived: "", service: "", onboardedFrom: "", onboardedTo: "", clientStatus: "", subService: "" };
/** v81: a client's open work (deliverables not yet approved + open tasks) and finished work. */
const pendingOf = (c: ClientsListRow) => (c.work?.deliverables ?? 0) + (c.work?.tasks ?? 0);
const doneOf = (c: ClientsListRow) => (c.work?.doneDeliverables ?? 0) + (c.work?.doneTasks ?? 0);
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const toggleCls = (on: boolean) => `border px-2.5 py-1.5 text-xs ${on ? "border-charcoal bg-charcoal text-ivory" : "border-border text-ink-muted hover:text-ink"}`;
/** v64: compact filter fields: shorter than form fields, so up to five fit in a row on a wide screen. */
const filterCls = "w-full border border-border bg-surface-raised px-2.5 py-1.5 text-sm";

/** The Clients list: search, filters, saved views, bulk (reassign CM, tag, archive, export), add / migrate / import. */
export function ClientsList() {
  const { me, openNew, openReassign, notify, version, changed } = useActions();
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [panel, setPanel] = useState<"import" | "tag" | "archive" | "restore" | null>(null);
  const [list, setList] = useState<{ data?: ClientsListRow[]; error?: string; loading: boolean }>({ loading: true });
  useEffect(() => {
    let live = true;
    api.clientsActions
      .list({ ...filters })
      .then((data) => live && setList({ data, loading: false }))
      .catch((e: Error) => live && setList({ error: e.message, loading: false }));
    return () => {
      live = false;
    };
  }, [filters, version]);
  const opts = useLoad(() => (clientsCanAdd(me) || clientsCanReassignAm(me) ? api.clientsActions.formOptions() : Promise.resolve(null)));
  // v80: One-time project / Monthly retainer: clients with at least one project of that kind (per-unit counts as one-time).
  const [kind, setKind] = useState<"all" | "one_time" | "monthly">("all");
  const all = useMemo(() => (kind === "all" ? list.data : list.data?.filter((c) => c.services.some((s) => (s.billingType === "monthly" ? "monthly" : "one_time") === kind))), [list.data, kind]);
  const kindCount = (k: "one_time" | "monthly") => (list.data ?? []).filter((c) => c.services.some((s) => (s.billingType === "monthly" ? "monthly" : "one_time") === k)).length;
  // v81: the Pending works / Completed works cards filter the list to the clients with that work (most first).
  const [workView, setWorkView] = useState<"" | "pending" | "completed">("");
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const found = (all ?? []).filter((c) => !needle || `${c.name} ${c.industry ?? ""} ${c.am?.name ?? ""} ${c.contact.name ?? ""} ${c.contact.phone ?? ""} ${c.contact.email ?? ""}`.toLowerCase().includes(needle));
    if (!workView) return found;
    const n = workView === "pending" ? pendingOf : doneOf;
    return found.filter((c) => n(c) > 0).sort((a, b) => n(b) - n(a));
  }, [all, q, workView]);
  const ids = useMemo(() => rows.map((r) => r.id), [rows]);
  const sel = useSelection(ids);
  // v72: the actions show right under the client ticked last (with "select all": under the first selected one).
  const [lastPicked, setLastPicked] = useState<string>();
  const anchorId = lastPicked && sel.has(lastPicked) ? lastPicked : sel.ids[0];
  const set = (p: Partial<Filters>) => setFilters((f) => ({ ...f, ...p }));
  const active = Object.values(filters).filter(Boolean).length;
  const canAdd = clientsCanAdd(me);

  return (
    <div className="grid gap-4 [&>*]:min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        {canAdd && (
          <button type="button" data-testid="clients-add" onClick={() => openNew("client")} className="bg-charcoal px-3 py-1.5 text-sm font-medium text-ivory">
            + Add
          </button>
        )}
        {canAdd && opts.data?.canMigrate && (
          <button type="button" onClick={() => openNew("client", { mode: "migration" })} className="ui-soft-button border border-border px-3 py-1.5 text-sm">
            Migrate existing client
          </button>
        )}
        {clientsCanImport(me) && (
          <button type="button" onClick={() => setPanel("import")} className="ui-soft-button border border-border px-3 py-1.5 text-sm">
            Import CSV
          </button>
        )}
        <span className="hidden flex-1 sm:block" />
        <SavedViewsMenu entity="client" filters={filters} onApply={(f) => setFilters({ ...EMPTY, ...(f as Partial<Filters>) })} />
        <CsvButton
          filename="clients.csv"
          rows={rows}
          columns={[
            { header: "Client", value: (r) => r.name },
            { header: "Industry", value: (r) => r.industry },
            { header: "Client Manager", value: (r) => r.am?.name },
            { header: "Branch", value: (r) => r.branch },
            { header: "Contact", value: (r) => r.contact.name },
            { header: "Phone", value: (r) => r.contact.phone },
            { header: "Email", value: (r) => r.contact.email },
            { header: "Health", value: (r) => healthLabel(r.health) },
            { header: "Active services", value: (r) => r.activeServices },
            { header: "Services", value: (r) => r.services.map((s) => `${s.serviceName} (${s.currentGate})`).join("; ") },
            { header: "Open deliverables", value: (r) => r.work?.deliverables ?? 0 },
            { header: "Overdue deliverables", value: (r) => r.work?.overdue ?? 0 },
            { header: "Open tasks", value: (r) => r.work?.tasks ?? 0 },
            { header: "Tags", value: (r) => r.tags.map((t) => t.name).join("; ") },
            { header: "Onboarded", value: (r) => fmtDay(r.onboardedAt) },
            { header: "Added", value: (r) => r.createdAt.slice(0, 10) },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={toggleCls(!filters.archived)} onClick={() => set({ archived: "" })}>
          Current
        </button>
        <button type="button" className={toggleCls(filters.archived === "only")} onClick={() => set({ archived: "only" })}>
          Archived
        </button>
      </div>



      {!all ? (
        <LoadState loading={list.loading} error={list.error} />
      ) : (
        <>
          <StatRow cols={6}>
            <StatTile label="Clients" value={all.length} />
            <StatTile label="Active services" value={all.reduce((s, c) => s + c.activeServices, 0)} />
            <StatTile label="Payment pending" value={all.filter((c) => c.paymentStatus === "pending").length} tone={all.some((c) => c.paymentStatus === "pending") ? "warn" : "default"} />
            <StatTile label="Watch or at risk" value={all.filter((c) => c.health !== "green").length} tone={all.some((c) => c.health === "red") ? "bad" : all.some((c) => c.health !== "green") ? "warn" : "default"} />
            {/* v80: work across the clients shown. v81: a click lists only the clients with that work (click again: all). */}
            <StatTile
              label="Pending works"
              value={all.reduce((s, c) => s + pendingOf(c), 0)}
              tone={all.some((c) => (c.work?.overdue ?? 0) > 0) ? "warn" : "default"}
              hint={workView === "pending" ? "Showing clients with pending work" : `${all.reduce((s, c) => s + (c.work?.overdue ?? 0), 0)} deliverables overdue`}
              active={workView === "pending"}
              onClick={() => setWorkView(workView === "pending" ? "" : "pending")}
            />
            <StatTile
              label="Completed works"
              value={all.reduce((s, c) => s + doneOf(c), 0)}
              tone="good"
              hint={workView === "completed" ? "Showing clients with completed work" : "Approved deliverables and done tasks"}
              active={workView === "completed"}
              onClick={() => setWorkView(workView === "completed" ? "" : "completed")}
            />
          </StatRow>
          {/* v81: every client's tasks on one calendar (Full view fills the screen), then the Onboarded row. */}
          <AllClientsCalendar />
          {/* v81: "Onboarded [from] to [to]" with quick picks, under the cards (the other filters were removed). */}
      <div className="flex flex-wrap items-center gap-2" data-testid="clients-onboarded">
        <span className="text-xs text-ink-muted">Onboarded</span>
        <div className="w-36 shrink-0">
          <input type="date" className={filterCls} value={filters.onboardedFrom} max={filters.onboardedTo || undefined} onChange={(e) => set({ onboardedFrom: e.target.value })} aria-label="Onboarded from" />
        </div>
        <span className="text-xs text-ink-muted">to</span>
        <div className="w-36 shrink-0">
          <input type="date" className={filterCls} value={filters.onboardedTo} min={filters.onboardedFrom || undefined} onChange={(e) => set({ onboardedTo: e.target.value })} aria-label="Onboarded to" />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(filters.onboardedFrom || filters.onboardedTo) && (
            <button type="button" className="text-xs text-ink-muted underline" onClick={() => set({ onboardedFrom: "", onboardedTo: "" })}>
              Any date
            </button>
          )}
        </div>
            {active > 0 && (
              <button type="button" className="text-xs text-ink-muted underline" onClick={() => setFilters(EMPTY)}>
                Clear filters
              </button>
            )}
            {/* v81: the kind of project, small, at the right end of the Onboarded row. */}
            <span className="ml-auto">
              <PillGroup label="Kind of project">
                {(
                  [
                    ["all", "All projects", list.data?.length],
                    ["one_time", "One-time project", list.data ? kindCount("one_time") : undefined],
                    ["monthly", "Monthly retainer", list.data ? kindCount("monthly") : undefined],
                  ] as const
                ).map(([k, label, n]) => (
                  <PillToggle key={k} active={kind === k} onClick={() => setKind(k)} className="h-7! px-3! text-xs!" data-testid={`clients-kind-${k}`}>
                    {label}
                    {n !== undefined && <span className="ml-1.5 rounded-full bg-ui-accent-soft px-1.5 text-[10px] font-semibold">{n}</span>}
                  </PillToggle>
                ))}
              </PillGroup>
            </span>
          </div>
          {/* Find client: sits on top of the list it searches (name, industry, contact, phone, email, Client Manager). */}
          <div>
          <div className="-mb-px flex items-center gap-2 border border-border bg-surface-raised px-3 py-2" data-testid="clients-search">
            <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-ink-muted">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Find client…"
              aria-label="Find client"
              title="Search by client name, industry, contact name, phone, email or Client Manager"
              className="min-w-0 flex-1 bg-transparent py-1 text-sm outline-none"
            />
            {q && (
              <>
                <span className="shrink-0 text-xs text-ink-muted">
                  {rows.length} of {all.length}
                </span>
                <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="shrink-0 px-1 text-ink-muted hover:text-ink">
                  ×
                </button>
              </>
            )}
          </div>
          {rows.length === 0 ? (
            <div className="border border-border bg-surface-raised px-5 py-10 text-center text-sm" data-testid="clients-empty">
              {all.length || active || q ? (
                <p className="text-ink-muted">{q ? `No client matches "${q}".` : "No clients match these filters."}</p>
              ) : (
                <>
                  <p className="text-ink-muted">No clients yet</p>
                  {canAdd && (
                    <button type="button" onClick={() => openNew("client")} className="mt-3 bg-charcoal px-3 py-1.5 text-sm font-medium text-ivory">
                      Add client
                    </button>
                  )}
                </>
              )}
            </div>
          ) : (
            <ClientRows workView={workView}
              rows={rows}
              sel={sel}
              onPick={(id) => setLastPicked(sel.has(id) ? undefined : id)}
              onPickAll={() => setLastPicked(undefined)}
              anchorId={anchorId}
              bar={
                <BulkBar inline count={sel.count} onClear={sel.clear} label="clients">
                  {clientsCanReassignAm(me) && (
                    <BulkButton onClick={() => openReassign({ type: "client_am", ids: sel.ids, title: `Reassign Client Manager for ${sel.count} clients`, onDone: () => (sel.clear(), changed()) })}>Reassign CM</BulkButton>
                  )}
                  {clientsCanAdd(me) && <BulkButton onClick={() => setPanel("tag")}>Tag</BulkButton>}
                  {clientsCanImport(me) && filters.archived !== "only" && <BulkButton onClick={() => setPanel("archive")}>Archive</BulkButton>}
                  {clientsCanImport(me) && filters.archived === "only" && <BulkButton onClick={() => setPanel("restore")}>Restore</BulkButton>}
                  <CsvButton className={bulkButtonCls} filename="clients-selected.csv" label="Export" rows={rows.filter((r) => sel.has(r.id))} columns={[{ header: "Client", value: (r) => r.name }, { header: "Client Manager", value: (r) => r.am?.name }, { header: "Phone", value: (r) => r.contact.phone }, { header: "Email", value: (r) => r.contact.email }, { header: "Health", value: (r) => healthLabel(r.health) }]} />
                </BulkBar>
              }
            />
          )}
          </div>
        </>
      )}

      {panel === "import" && <ImportWizard entity="clients" open onClose={() => setPanel(null)} onDone={() => changed()} />}
      {(panel === "tag" || panel === "archive" || panel === "restore") && (
        <BulkClientsDialog
          action={panel}
          ids={sel.ids}
          onClose={() => setPanel(null)}
          onDone={(m, undo) => {
            setPanel(null);
            sel.clear();
            notify(m, undo);
            changed();
          }}
        />
      )}
    </div>
  );
}

function ClientRows({ rows, sel, onPick, onPickAll, anchorId, bar, workView = "" }: { workView?: "" | "pending" | "completed"; rows: ClientsListRow[]; sel: ReturnType<typeof useSelection>; onPick: (id: string) => void; onPickAll: () => void; /** v72: the row the actions sit under. */ anchorId?: string; bar: React.ReactNode }) {
  const router = useRouter();
  // v64: a click anywhere on a row opens that client (Ctrl/Cmd or middle click: a new tab), except on its checkbox or a link.
  const openRow = (e: React.MouseEvent, id: string) => {
    if ((e.target as HTMLElement).closest("input, a, button, label, select, textarea")) return;
    if (window.getSelection()?.toString()) return; // selecting text to copy is not a click
    const href = `/team/clients/${id}`;
    if (e.ctrlKey || e.metaKey || e.button === 1) window.open(href, "_blank");
    else router.push(href);
  };
  return (
    <div className="border border-border bg-surface-raised">
      <div className="hidden grid-cols-[2rem_minmax(0,2.4fr)_minmax(0,1.4fr)_minmax(0,2fr)_7rem] gap-2 border-b border-border bg-canvas/50 px-3 py-2 text-xs text-ink-muted md:grid">
        <input type="checkbox" checked={sel.allSelected} onChange={() => (onPickAll(), sel.toggleAll())} aria-label="Select all clients" />
        <span>Client</span>
        <span>Client Manager</span>
        <span>Services</span>
        <span>Health</span>
      </div>
      <ul>
        {rows.map((c) => (
          <Fragment key={c.id}>
          <li
            data-client-row={c.id}
            onClick={(e) => openRow(e, c.id)}
            onAuxClick={(e) => e.button === 1 && openRow(e, c.id)}
            title={`Open ${c.name}`}
            className="grid cursor-pointer grid-cols-[2rem_minmax(0,1fr)] items-start gap-2 border-b border-border px-3 py-2.5 text-sm transition-colors last:border-b-0 hover:bg-canvas/60 md:grid-cols-[2rem_minmax(0,2.4fr)_minmax(0,1.4fr)_minmax(0,2fr)_7rem] md:items-center"
          >
            <input type="checkbox" checked={sel.has(c.id)} onChange={() => (onPick(c.id), sel.toggle(c.id))} aria-label={`Select ${c.name}`} className="mt-1 md:mt-0" />
            <div className="min-w-0">
              <Link href={`/team/clients/${c.id}`} className="font-medium hover:underline">
                {c.name}
              </Link>
              <p className="flex flex-wrap gap-x-2 text-xs text-ink-muted">
                {c.industry && <span>{c.industry}</span>}
                {c.contact.name && <span>{c.contact.name}</span>}
                {c.branch && <span>{c.branch}</span>}
                <span>Onboarded {fmtDay(c.onboardedAt)}</span>
                {workView === "pending" && (
                  <span className="font-medium text-ink">
                    {pendingOf(c)} pending work{pendingOf(c) === 1 ? "" : "s"}
                    {c.work?.overdue ? <span className="text-red"> · {c.work.overdue} overdue</span> : null}
                  </span>
                )}
                {workView === "completed" && <span className="font-medium text-ink">{doneOf(c)} completed work{doneOf(c) === 1 ? "" : "s"}</span>}
              </p>
              <p className="mt-0.5 flex flex-wrap gap-1">
                {c.paymentStatus === "pending" && <Badge tone="amber">Payment pending</Badge>}
                {c.startMode === "migration" && <Badge>Migrated</Badge>}
                {c.offboarding && <Badge tone="red">{clientsOffboardStatusLabels[c.offboarding]}</Badge>}
                {c.archivedAt && <Badge>Archived</Badge>}
                {c.tags.map((t) => (
                  <Badge key={t.id}>{t.name}</Badge>
                ))}
              </p>
            </div>
            <div className="col-start-2 min-w-0 text-xs md:col-start-auto md:text-sm">{c.am?.name ?? <span className="text-ink-muted">Unassigned</span>}</div>
            <div className="col-start-2 min-w-0 text-xs md:col-start-auto">
              {c.services.length ? (
                <ul className="space-y-0.5">
                  {c.services.slice(0, 3).map((s) => (
                    <li key={s.id} className="truncate">
                      {s.serviceName} <span className="text-ink-muted">· {s.status.replace(/_/g, " ")} · {s.currentGate}</span>
                    </li>
                  ))}
                  {c.services.length > 3 && <li className="text-ink-muted">+{c.services.length - 3} more</li>}
                </ul>
              ) : (
                <span className="text-ink-muted">No services</span>
              )}
            </div>
            <div className="col-start-2 md:col-start-auto">
              <Badge tone={healthTone(c.health)}>{healthLabel(c.health)}</Badge>
            </div>
          </li>
          {/* v72: the selection's actions, right under the client ticked last (in line with the client's name). */}
          {anchorId === c.id && sel.count > 0 && (
            <li className="border-b border-border bg-canvas/40 py-2 pr-3 pl-[2.75rem] last:border-b-0" data-testid="clients-bulk-inline">
              {bar}
            </li>
          )}
          </Fragment>
        ))}
      </ul>
    </div>
  );
}

function BulkClientsDialog({ action, ids, onClose, onDone }: { action: "tag" | "archive" | "restore"; ids: string[]; onClose: () => void; onDone: (m: string, undo?: Parameters<ReturnType<typeof useActions>["notify"]>[1]) => void }) {
  const [tag, setTag] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const title = { tag: "Tag clients", archive: "Archive clients", restore: "Restore clients" }[action];
  async function submit() {
    setError(undefined);
    if (action === "tag" && !tag.trim()) return setError("Type a tag");
    if (action === "archive" && reason.trim().length < 3) return setError("Give a short reason (at least 3 characters)");
    setBusy(true);
    try {
      const r = await api.clientsActions.bulk({ ids, action, tag: tag.trim() || undefined, reason: reason.trim() || undefined });
      onDone(r.message, r.undo);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ActionDialog
      open
      title={`${title} (${ids.length})`}
      onClose={onClose}
      testId="clients-bulk-dialog"
      footer={
        <>
          <button type="button" className={`px-4 py-2 text-sm font-medium text-ivory disabled:opacity-40 ${action === "archive" ? "bg-red" : "bg-charcoal"}`} disabled={busy} onClick={submit}>
            {busy ? "Saving…" : "Apply"}
          </button>
          <button type="button" className="ui-soft-button border border-border px-3 py-2 text-sm" onClick={onClose}>
            Cancel
          </button>
        </>
      }
    >
      {action === "tag" && (
        <Field label="Tag" required>
          <input className={inputCls} value={tag} onChange={(e) => setTag(e.target.value)} maxLength={40} aria-label="Tag" />
        </Field>
      )}
      {action === "archive" && (
        <>
          <p className="text-sm text-ink-muted">Archived clients leave the list (you can restore them from Archived). Clients with running services can&apos;t be archived: offboard them first.</p>
          <Field label="Reason" required>
            <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" />
          </Field>
        </>
      )}
      {action === "restore" && <p className="text-sm text-ink-muted">These clients come back to the list.</p>}
      {error && <p className="text-sm text-red">{error}</p>}
    </ActionDialog>
  );
}
