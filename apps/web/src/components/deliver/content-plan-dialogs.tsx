"use client";

import { useEffect, useRef, useState } from "react";
import {
  CONTENT_PLAN_TYPES,
  DELIVER_CHANNELS,
  contentPlanTypeLabels,
  deliverChannelLabels,
  parsePlanSheet,
  readSheetFile,
  sheetMonthOf,
  sortPlanTypes,
  weekdayNames,
  type ContentPlanItem,
  type ContentPlanType,
  type DeliverChannel,
  type SheetGrid,
} from "@bmu/shared";
import { ActionDialog, Field, TextArea, inputCls } from "@/components/actions/action-drawer";
import { monthLabel } from "@/components/workspace/format";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";
import { PlanItemText, PlanStatusButtons } from "./plan-status";

const longDay = (day: string) => `${weekdayNames[new Date(`${day}T00:00:00Z`).getUTCDay()]}, ${new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`))}`;
const shortDay = (day: string) => new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

/** "Post + Reel + Story" for a day, as the team writes it in Excel. Anything else shows its own words. */
export function planLabel(items: { type: ContentPlanType; title?: string | null }[]) {
  return [...new Set(sortPlanTypes(items).map((i) => (i.type === "other" ? i.title || contentPlanTypeLabels.other : contentPlanTypeLabels[i.type])))].join(" + ");
}

type Form = { day: string; types: ContentPlanType[]; title: string; channel: DeliverChannel | ""; caption: string };

/** One day of a client's plan: what goes out, with add, edit and remove. */
export function PlanDayDialog({ client, day, items, canManage, onClose, onChanged }: { client: { id: string; name: string }; day: string; items: ContentPlanItem[]; canManage: boolean; onClose: () => void; onChanged: () => void }) {
  const blank: Form = { day, types: [], title: "", channel: "", caption: "" };
  const [form, setForm] = useState<Form>(blank);
  const [editing, setEditing] = useState<string>();
  const [confirm, setConfirm] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      setForm(blank);
      setEditing(undefined);
      setConfirm(undefined);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = () => {
    if (!form.types.length) return setError("Pick what goes out, e.g. Reel and Story");
    const rest = { day: form.day, title: form.title.trim() || null, channel: form.channel || null, caption: form.caption.trim() || null };
    return run(() => (editing ? api.deliver.updatePlan(editing, { ...rest, type: form.types[0] }) : api.deliver.addPlan(client.id, { ...rest, types: form.types })));
  };

  return (
    <ActionDialog
      open
      title={`${client.name} · ${longDay(day)}`}
      onClose={onClose}
      testId="plan-day-dialog"
      footer={
        <>
          {canManage && (
            <Button type="button" disabled={busy} onClick={save}>
              {busy ? "Saving…" : editing ? "Save changes" : "Add to calendar"}
            </Button>
          )}
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      {notice && (
        <p role="status" className="border border-green bg-green/10 px-3 py-2 text-sm">
          {notice}
        </p>
      )}
      {items.length > 0 && (
        <ul className="divide-y divide-border border border-border">
          {items.map((i) => (
            <li key={i.id} className={`flex items-start justify-between gap-3 px-3 py-2 ${editing === i.id ? "bg-canvas" : ""}`} data-plan={i.id}>
              <div className="min-w-0">
                <PlanItemText item={i} />
                {canManage && (
                  <PlanStatusButtons
                    item={i}
                    onChanged={(message) => {
                      setNotice(message);
                      // Its date changed: an open edit of it would put the old date back.
                      if (editing === i.id) {
                        setEditing(undefined);
                        setForm(blank);
                      }
                      onChanged();
                    }}
                  />
                )}
              </div>
              {canManage && (
                <div className="flex shrink-0 gap-2 text-xs">
                  {confirm === i.id ? (
                    <>
                      <button type="button" className="text-red underline" disabled={busy} onClick={() => run(() => api.deliver.removePlan(i.id))}>
                        Yes, remove
                      </button>
                      <button type="button" className="text-ink-muted" onClick={() => setConfirm(undefined)}>
                        Keep
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="underline"
                        onClick={() => {
                          setEditing(i.id);
                          setForm({ day: i.day, types: [i.type], title: i.title ?? "", channel: i.channel ?? "", caption: i.caption ?? "" });
                        }}
                      >
                        Edit
                      </button>
                      <button type="button" className="text-ink-muted hover:text-red" onClick={() => setConfirm(i.id)}>
                        Remove
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {!canManage && items.length === 0 && <p className="text-ink-muted">Nothing is planned for this day.</p>}
      {canManage && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="font-medium">{editing ? "Edit content" : "Add content"}</p>
            {editing && (
              <button
                type="button"
                className="text-xs underline"
                onClick={() => {
                  setEditing(undefined);
                  setForm(blank);
                }}
              >
                Add new instead
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="What goes out">
            {CONTENT_PLAN_TYPES.map((t) => {
              const on = form.types.includes(t);
              return (
                <button
                  key={t}
                  type="button"
                  aria-pressed={on}
                  className={`border px-3 py-1.5 text-xs ${on ? "border-green bg-green/25 font-semibold" : "border-border hover:border-ink"}`}
                  onClick={() => setForm({ ...form, types: editing ? [t] : on ? form.types.filter((x) => x !== t) : [...form.types, t] })}
                >
                  {contentPlanTypeLabels[t]}
                </button>
              );
            })}
          </div>
          <Field label="Topic or title">
            <input className={inputCls} value={form.title} maxLength={200} placeholder="e.g. New cold coffee launch" aria-label="Topic or title" onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Date" required>
              <input type="date" className={inputCls} value={form.day} aria-label="Date" onChange={(e) => setForm({ ...form, day: e.target.value })} />
            </Field>
            <Field label="Channel">
              <select className={inputCls} value={form.channel} aria-label="Channel" onChange={(e) => setForm({ ...form, channel: e.target.value as DeliverChannel | "" })}>
                <option value="">Not decided</option>
                {DELIVER_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {deliverChannelLabels[c]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Caption or notes">
            <TextArea value={form.caption} maxLength={2200} aria-label="Caption or notes" onChange={(e) => setForm({ ...form, caption: e.target.value })} />
          </Field>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
    </ActionDialog>
  );
}

/** The month a sheet most likely means: its own month and year, else that month nearest to the one on screen. */
function guessMonth(sheet: SheetGrid, near: string) {
  const { month, year } = sheetMonthOf(sheet);
  if (!month) return near;
  const mm = String(month).padStart(2, "0");
  if (year) return `${year}-${mm}`;
  const [y, m] = near.split("-").map(Number);
  const best = [y - 1, y, y + 1].sort((a, b) => Math.abs((a - y) * 12 + month - m) - Math.abs((b - y) * 12 + month - m))[0];
  return `${best}-${mm}`;
}

/** Import a client's Excel calendar: pick the file, check what was read, then add it. */
export function ImportPlanDialog({ client, month, onClose, onDone }: { client: { id: string; name: string }; month: string; onClose: () => void; onDone: (month: string, message: string) => void }) {
  const [sheets, setSheets] = useState<SheetGrid[]>([]);
  const [fileName, setFileName] = useState("");
  const [at, setAt] = useState(0);
  const [target, setTarget] = useState(month);
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const latest = useRef(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function pick(file: File | undefined) {
    if (!file) return;
    const turn = ++latest.current;
    setError(undefined);
    setSheets([]);
    setFileName(file.name);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("The file is bigger than 10 MB. Remove pictures from it and try again.");
      const read = await readSheetFile(file.name, new Uint8Array(await file.arrayBuffer()));
      if (turn !== latest.current) return;
      if (!read.length) throw new Error("This workbook has no sheets to read");
      const first = Math.max(0, read.findIndex((s) => parsePlanSheet(s, guessMonth(s, month)).items.length > 0));
      setSheets(read);
      setAt(first);
      setTarget(guessMonth(read[first], month));
    } catch (e) {
      if (turn === latest.current) setError((e as Error).message);
    }
  }

  const sheet = sheets[at];
  const parsed = sheet && /^20\d\d-\d\d$/.test(target) ? parsePlanSheet(sheet, target) : undefined;
  const days = parsed ? [...new Set(parsed.items.map((i) => i.day))].sort() : [];
  const tooMany = (parsed?.items.length ?? 0) > 500;

  async function save() {
    if (!parsed) return;
    setBusy(true);
    setError(undefined);
    try {
      const r = await api.deliver.importPlan(client.id, { items: parsed.items, replace });
      const notes = [`${r.added} added to ${client.name}'s calendar`, r.skipped && `${r.skipped} already there`, r.removed && `${r.removed} old removed`].filter(Boolean);
      if (alive.current) onDone(days[0]?.slice(0, 7) ?? target, `${notes.join(", ")}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ActionDialog
      open
      title={`Import Excel · ${client.name}`}
      onClose={onClose}
      testId="plan-import-dialog"
      footer={
        <>
          <Button type="button" disabled={busy || !parsed?.items.length || tooMany} onClick={save}>
            {busy ? "Importing…" : parsed?.items.length ? `Import ${parsed.items.length} items` : "Import"}
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <p className="text-xs text-ink-muted">Use your monthly social calendar (weekdays across the top, “Reel + Story” under each date), or a list with Date, Type, Title, Channel and Caption columns.</p>
      <Field label="Excel file (.xlsx or .csv)" required>
        <input type="file" accept=".xlsx,.csv" className={inputCls} aria-label="Excel file" onChange={(e) => pick(e.target.files?.[0])} />
      </Field>
      {fileName && !sheets.length && !error && <p className="text-xs text-ink-muted">Reading {fileName}…</p>}
      {sheet && (
        <div className="grid grid-cols-2 gap-2">
          {sheets.length > 1 && (
            <Field label="Sheet">
              <select
                className={inputCls}
                value={at}
                aria-label="Sheet"
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setAt(n);
                  setTarget(guessMonth(sheets[n], month));
                }}
              >
                {sheets.map((s, n) => (
                  <option key={n} value={n}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Month" required>
            <input type="month" className={inputCls} value={target} aria-label="Month" onChange={(e) => setTarget(e.target.value)} />
          </Field>
        </div>
      )}
      {parsed?.warnings.map((w) => (
        <p key={w} className="border border-amber bg-amber/10 px-3 py-2 text-xs">
          {w}
        </p>
      ))}
      {tooMany && <p className="text-xs text-red">This is more than 500 items. Split the file and import it in parts.</p>}
      {parsed && days.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-medium">
            {days.length} {days.length === 1 ? "day" : "days"} found
          </p>
          <ul className="max-h-52 divide-y divide-border overflow-y-auto border border-border text-xs" data-testid="import-preview">
            {days.map((d) => (
              <li key={d} className="flex gap-3 px-3 py-1.5">
                <span className="w-24 shrink-0 text-ink-muted">{shortDay(d)}</span>
                <span className="font-medium">{planLabel(parsed.items.filter((i) => i.day === d))}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {parsed && parsed.items.length === 0 && !parsed.warnings.length && <p className="text-xs">The calendar on this sheet is empty.</p>}
      {parsed && days.length > 0 && (
        <label className="flex items-start gap-2 text-xs">
          <input type="checkbox" className="mt-0.5" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          <span>Replace everything already planned for {[...new Set(days.map((d) => d.slice(0, 7)))].map(monthLabel).join(", ")}, including what was typed in. What is marked posted stays, and approved and scheduled posts are not touched.</span>
        </label>
      )}
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
    </ActionDialog>
  );
}
