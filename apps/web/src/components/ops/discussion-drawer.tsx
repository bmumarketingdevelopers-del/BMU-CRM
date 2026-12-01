"use client";

/** Start a discussion: a project thread (the client's team can see it), an internal one (only the people you add), or v53 a chat
 * with the client (they see it in Messages), on the clients you work on.
 * v62: clearer type cards, a searchable people picker grouped by department, and an optional first message. */
import { useState } from "react";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";
import { ActionDrawer, Field, inputCls } from "@/components/actions/action-drawer";
import { errMsg } from "./kit";
import { DiscussionPeoplePicker } from "./discussion-people-picker";

type Kind = "project" | "internal" | "client_staff";

/** v62: what each type is, in one line, shown on its card. */
const KINDS: { kind: Kind; label: string; hint: string }[] = [
  { kind: "internal", label: "Internal", hint: "Only the people you add" },
  { kind: "project", label: "Project (team)", hint: "Everyone on a client's team" },
  { kind: "client_staff", label: "Talk to the client", hint: "The client sees and replies" },
];
const TITLE_HINT: Record<Kind, string> = { internal: "e.g. Q4 content planning", project: "e.g. Website launch checklist", client_staff: "" };

export function DiscussionDrawer({ open, onClose, onSaved, prefill }: { open: boolean; onClose: () => void; onSaved: (id: string, message: string) => void; prefill?: { clientId?: string; engagementId?: string } }) {
  const opts = useLoad(() => api.ops.threads.options());
  // A discussion started from a client's page is about that client; otherwise the most common one, internal, comes first.
  const [kind, setKind] = useState<Kind>(prefill?.clientId ? "project" : "internal");
  const [clientOrgId, setClient] = useState(prefill?.clientId ?? "");
  const [engagementId, setEngagement] = useState(prefill?.engagementId ?? "");
  const [title, setTitle] = useState("");
  const [people, setPeople] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const client = opts.data?.clients.find((c) => c.id === clientOrgId);

  function pickKind(k: Kind) {
    setKind(k);
    setErrors({});
    // v59: internal discussions are team-only and have no client.
    if (k === "internal") {
      setClient("");
      setEngagement("");
    }
  }

  async function save() {
    const e: Record<string, string> = {};
    if (!clientOrgId && kind !== "internal") e.client = "Pick the client";
    if (kind !== "client_staff" && title.trim().length < 3) e.title = "Give the discussion a title (3 letters or more)";
    if (kind === "internal" && !people.length) e.people = "Add at least one person";
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    setError(undefined);
    try {
      const linked = kind !== "internal" && clientOrgId;
      const r = await api.ops.threads.create({
        kind,
        clientOrgId: linked || undefined,
        engagementId: (linked && engagementId) || undefined,
        title: kind === "client_staff" ? `Chat with ${client?.name ?? "the client"}` : title.trim(),
        participantIds: kind === "client_staff" ? [] : people,
        message: message.trim(),
      });
      onSaved(r.id, r.message);
      setTitle("");
      setPeople([]);
      setMessage("");
      onClose();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  }

  const subtitle =
    kind === "project" ? "Team only: everyone at BMU working on this client can read and reply. The client does not see it." : kind === "client_staff" ? "The client sees your messages in their Messages and can reply. Their Client Manager can read it too." : "Only the people you add (and leadership) can see it.";

  return (
    <ActionDrawer open={open} title="Start a discussion" subtitle={subtitle} onClose={onClose} onSubmit={save} saving={saving} error={error ?? opts.error} saveLabel="Start discussion" testId="discussion-drawer">
      <Field label="Type" required>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Discussion type">
          {KINDS.map((k) => {
            const on = kind === k.kind;
            return (
              <button key={k.kind} type="button" role="radio" aria-checked={on} onClick={() => pickKind(k.kind)} className={`rounded-lg border px-3 py-2 text-left transition-colors ${on ? "border-charcoal bg-charcoal text-ivory" : "border-border hover:border-ink"}`}>
                <span className="block text-sm font-medium">{k.label}</span>
                <span className={`block text-[11px] ${on ? "text-ivory/80" : "text-ink-muted"}`}>{k.hint}</span>
              </button>
            );
          })}
        </div>
      </Field>

      {kind !== "internal" && (
        <Field label="Client" required error={errors.client}>
          <select className={inputCls} value={clientOrgId} onChange={(e) => (setClient(e.target.value), setEngagement(""))} aria-label="Client">
            <option value="">{opts.loading ? "Loading…" : "Pick a client…"}</option>
            {opts.data?.clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {kind !== "internal" && client && client.engagements.length > 0 && (
        <Field label="Project">
          <select className={inputCls} value={engagementId} onChange={(e) => setEngagement(e.target.value)} aria-label="Project">
            <option value="">The whole account</option>
            {client.engagements.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </Field>
      )}

      {kind === "client_staff" ? (
        <p className="text-xs text-ink-muted">Only clients you work on are listed. If you already have a chat with this client, it opens.</p>
      ) : (
        <Field label="Title" required error={errors.title} hint={<span className="text-[11px] text-ink-muted">{title.length}/160</span>}>
          <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" maxLength={160} placeholder={TITLE_HINT[kind]} />
        </Field>
      )}

      {kind === "internal" && (
        <Field label="People" required error={errors.people}>
          <DiscussionPeoplePicker people={opts.data?.people ?? []} value={people} onChange={setPeople} loading={opts.loading} />
        </Field>
      )}

      <Field label="First message (optional)">
        <textarea className={`${inputCls} min-h-20 resize-y`} value={message} onChange={(e) => setMessage(e.target.value)} aria-label="First message" maxLength={4000} placeholder={kind === "client_staff" ? "Say hello to the client…" : "Start the conversation…"} />
      </Field>
    </ActionDrawer>
  );
}
