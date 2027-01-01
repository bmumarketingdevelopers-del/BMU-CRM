"use client";

// Who can be picked as the QC reviewer of a task (My work, + Extra task, Assign a task, Edit task, Send to QC reviewer).
import { useState } from "react";
import type { CoreTaskQcReviewerSetup } from "@bmu/shared";
import { Button, Card, Input } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

export function QcReviewersCard() {
  // Only the Founder and Branch Managers may choose; for everyone else the card stays hidden.
  const setup = useLoad(() => api.coreTasks.qcReviewerSetup());
  return setup.data ? <Editor setup={setup.data} onSaved={setup.reload} /> : null;
}

function Editor({ setup, onSaved }: { setup: CoreTaskQcReviewerSetup; onSaved: () => void }) {
  const [ids, setIds] = useState(setup.activeIds);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const picked = setup.people.filter((p) => ids.includes(p.id));
  const found = setup.people.filter((p) => !ids.includes(p.id) && p.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8);
  const change = (next: string[]) => {
    setIds(next);
    setMsg(undefined);
  };
  async function save() {
    setBusy(true);
    try {
      await api.settings.save("qcReviewers", { userIds: ids });
      setMsg({ ok: true, text: "Saved. Only these people can be picked now." });
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mb-6" data-testid="qc-reviewers">
      <Card>
        <p className="font-semibold">Who can be picked as QC reviewer</p>
        <p className="mt-1 text-sm text-ink-muted">
          Anyone adding a task, or sending one for QC, sees only these people.
          {!setup.pickedIds.length && " Nobody is chosen yet, so it shows the Founder, Branch Managers and HR."}
        </p>
        <ul className="mt-3 flex flex-wrap gap-2 text-sm" aria-label="QC reviewers">
          {picked.map((p) => (
            <li key={p.id} className="inline-flex items-center gap-2 border border-border bg-canvas px-3 py-1">
              {p.title ? `${p.name} · ${p.title}` : p.name}
              <button type="button" className="text-ink-muted hover:text-red" aria-label={`Remove ${p.name}`} onClick={() => change(ids.filter((id) => id !== p.id))}>
                ×
              </button>
            </li>
          ))}
        </ul>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name to add someone" aria-label="Add a QC reviewer" className="mt-3 max-w-sm" />
        {q.trim() && (
          <div className="mt-2 flex flex-wrap gap-2">
            {found.map((p) => (
              <Button
                key={p.id}
                type="button"
                variant="secondary"
                className="!px-3 !py-1 text-xs"
                onClick={() => {
                  change([...ids, p.id]);
                  setQ("");
                }}
              >
                + {p.title ? `${p.name} · ${p.title}` : p.name}
              </Button>
            ))}
            {!found.length && <p className="text-xs text-ink-muted">No one else by that name.</p>}
          </div>
        )}
        <div className="mt-3 flex items-center gap-2">
          <Button onClick={save} disabled={busy || !picked.length}>
            {busy ? "Saving…" : "Save reviewers"}
          </Button>
          {msg && <span className={`text-sm ${msg.ok ? "text-ink-muted" : "text-red"}`}>{msg.text}</span>}
        </div>
      </Card>
    </section>
  );
}
