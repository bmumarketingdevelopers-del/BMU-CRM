"use client";

/** Start a discussion: a project thread (the client's team can see it), an internal one (only the people you add), or v53 a chat
 * with the client (they see it in Messages), on the clients you work on.
 * v62: clearer type cards, a searchable people picker grouped by department, and an optional first message.
 * v63 (Hari, 3 Dec 2026): the Discussions page starts one in its right-hand panel, WhatsApp style (DiscussionStartPanel):
 * the same fields, checks and result as the drawer, which both share through useDiscussionStart. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Buildings, PaperPlaneRight, PencilSimple, Tag, UsersThree, X, ArrowLeft } from "@phosphor-icons/react";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";
import { ActionDrawer, Field, inputCls } from "@/components/actions/action-drawer";
import { DesignSelect } from "@/components/tasks/design-select";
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

/** Everything a new discussion needs (state, checks and the save), shared by the drawer and the panel. */
function useDiscussionStart({ prefill, people: startPeople, onSaved }: { prefill?: { clientId?: string; engagementId?: string }; people?: string[]; onSaved: (id: string, message: string) => void }) {
  const opts = useLoad(() => api.ops.threads.options());
  // A discussion started from a client's page is about that client; otherwise the most common one, internal, comes first.
  const [kind, setKind] = useState<Kind>(prefill?.clientId ? "project" : "internal");
  const [clientOrgId, setClient] = useState(prefill?.clientId ?? "");
  const [engagementId, setEngagement] = useState(prefill?.engagementId ?? "");
  const [title, setTitle] = useState("");
  const [people, setPeople] = useState<string[]>(startPeople ?? []);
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

  /** Checks the form; returns the problems (empty when it can be sent). */
  async function save(): Promise<Record<string, string>> {
    const e: Record<string, string> = {};
    if (!clientOrgId && kind !== "internal") e.client = "Pick the client";
    if (kind !== "client_staff" && title.trim().length < 3) e.title = "Give the discussion a title (3 letters or more)";
    if (kind === "internal" && !people.length) e.people = "Add at least one person";
    setErrors(e);
    if (Object.keys(e).length) return e;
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
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
    return {};
  }

  const subtitle =
    kind === "project" ? "Team only: everyone at BMU working on this client can read and reply. The client does not see it." : kind === "client_staff" ? "The client sees your messages in their Messages and can reply. Their Client Manager can read it too." : "Only the people you add (and leadership) can see it.";

  return { opts, kind, pickKind, clientOrgId, setClient, engagementId, setEngagement, client, title, setTitle, people, setPeople, message, setMessage, errors, error, saving, save, subtitle };
}

export function DiscussionDrawer({ open, onClose, onSaved, prefill }: { open: boolean; onClose: () => void; onSaved: (id: string, message: string) => void; prefill?: { clientId?: string; engagementId?: string } }) {
  const f = useDiscussionStart({ prefill, onSaved: (id, m) => (onSaved(id, m), onClose()) });
  const { opts, kind, pickKind, clientOrgId, setClient, engagementId, setEngagement, client, title, setTitle, people, setPeople, message, setMessage, errors, error, saving, subtitle } = f;

  return (
    <ActionDrawer open={open} title="Start a discussion" subtitle={subtitle} onClose={onClose} onSubmit={() => void f.save()} saving={saving} error={error ?? opts.error} saveLabel="Start discussion" testId="discussion-drawer">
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

type Pop = "type" | "title" | "people" | "client";

/**
 * v63 (Hari, 3 Dec 2026): a new discussion in the right-hand panel, like a new chat in WhatsApp. The header shows what
 * it will be; Type, Title, People and Client are round icon buttons that open a small popup each; the message bar at
 * the bottom is the first message, and Send starts it. Same fields and checks as the drawer: a missing one glows red
 * and its popup opens.
 */
export function DiscussionStartPanel({ people: startPeople, onCancel, onSaved }: { people?: string[]; onCancel: () => void; onSaved: (id: string, message: string) => void }) {
  const f = useDiscussionStart({ people: startPeople, onSaved });
  const { opts, kind, pickKind, clientOrgId, setClient, engagementId, setEngagement, client, title, setTitle, people, setPeople, message, setMessage, errors, error, saving, subtitle } = f;
  const [pop, setPop] = useState<Pop | undefined>(startPeople?.length ? "title" : "type");
  const box = useRef<HTMLDivElement>(null);
  // A click outside the popup closes it (the dropdown lists open in a layer of their own, so they count as inside).
  useEffect(() => {
    if (!pop) return;
    const close = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (box.current?.contains(el) || el.closest(".design-select-list")) return;
      setPop(undefined);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [pop]);

  const picked = people.map((id) => opts.data?.people.find((p) => p.id === id)).filter((p): p is NonNullable<typeof p> => !!p);
  const kindLabel = KINDS.find((k) => k.kind === kind)!.label;
  // An internal discussion needs at least one person: Start waits until someone is added (Hari, 3 Dec 2026).
  const needsPeople = kind === "internal" && people.length === 0;
  const heading = kind === "client_staff" ? (client ? `Chat with ${client.name}` : "Talk to the client") : title.trim() || "New discussion";

  async function send() {
    const e = await f.save();
    // Open the first popup that still needs something.
    const firstMissing = (["client", "title", "people"] as const).find((k) => e[k]);
    if (firstMissing) setPop(firstMissing);
  }

  const iconButton = (key: Pop, icon: ReactNode, label: string, badge?: number) => (
    <button
      key={key}
      type="button"
      onClick={() => setPop(pop === key ? undefined : key)}
      aria-label={label}
      aria-expanded={pop === key}
      title={label}
      className={`discussion-start-icon ${pop === key ? "discussion-start-icon-on" : ""} ${errors[key] ? "discussion-start-icon-error" : ""}`}
      data-testid={`discussion-start-${key}`}
    >
      {icon}
      {!!badge && <span className="discussion-start-icon-badge">{badge}</span>}
    </button>
  );

  return (
    <div className="discussion-start relative flex flex-col lg:h-full" data-testid="discussion-start">
      {/* Header: what the new discussion will be, and the round buttons that set it. */}
      <div className="discussion-start-head flex items-center gap-3 border-b border-border px-4 py-3" ref={box}>
        <button type="button" onClick={onCancel} className="discussion-start-back lg:hidden" aria-label="Back to discussions">
          <ArrowLeft size={18} weight="bold" aria-hidden />
        </button>
        <span className="discussion-avatar discussion-avatar-new" aria-hidden>
          <PencilSimple size={18} weight="duotone" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold text-charcoal">{heading}</p>
          <p className="truncate text-xs text-ink-muted">
            {kindLabel}
            {kind === "internal" && ` · ${picked.length} ${picked.length === 1 ? "person" : "people"}`}
            {kind !== "internal" && client && ` · ${client.name}`}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {iconButton("type", <Tag size={18} weight="duotone" aria-hidden />, "Type")}
          {kind !== "internal" && iconButton("client", <Buildings size={18} weight="duotone" aria-hidden />, "Client and project")}
          {kind !== "client_staff" && iconButton("title", <PencilSimple size={18} weight="duotone" aria-hidden />, "Title")}
          {kind === "internal" && iconButton("people", <UsersThree size={18} weight="duotone" aria-hidden />, "People", picked.length)}
          <button type="button" onClick={onCancel} className="discussion-start-icon hidden lg:inline-flex" aria-label="Cancel" title="Cancel">
            <X size={18} weight="bold" aria-hidden />
          </button>
        </div>

        {/* The open popup */}
        {pop && (
          <div className="discussion-start-pop" role="dialog" aria-label={pop === "type" ? "Type" : pop === "client" ? "Client and project" : pop === "title" ? "Title" : "People"}>
            {pop === "type" && (
              <div className="grid gap-1.5" role="radiogroup" aria-label="Discussion type">
                {KINDS.map((k) => {
                  const on = kind === k.kind;
                  return (
                    <button key={k.kind} type="button" role="radio" aria-checked={on} onClick={() => (pickKind(k.kind), setPop(k.kind === "internal" ? "title" : "client"))} className={`discussion-start-option ${on ? "discussion-start-option-on" : ""}`}>
                      <span className="block text-sm font-semibold">{k.label}</span>
                      <span className="block text-[11px] opacity-75">{k.hint}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {pop === "client" && (
              <div className="grid gap-2.5">
                <label className="grid gap-1 text-xs font-semibold text-ink-muted">
                  Client
                  <DesignSelect aria-label="Client" className={inputCls} value={clientOrgId} onChange={(v) => (setClient(v), setEngagement(""))}>
                    <option value="">{opts.loading ? "Loading…" : "Pick a client…"}</option>
                    {(opts.data?.clients ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </DesignSelect>
                </label>
                {client && client.engagements.length > 0 && (
                  <label className="grid gap-1 text-xs font-semibold text-ink-muted">
                    Project
                    <DesignSelect aria-label="Project" className={inputCls} value={engagementId} onChange={setEngagement}>
                      <option value="">The whole account</option>
                      {client.engagements.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </DesignSelect>
                  </label>
                )}
                {kind === "client_staff" && <p className="text-xs text-ink-muted">Only clients you work on are listed. If you already have a chat with this client, it opens.</p>}
                {errors.client && <p className="text-xs text-red">{errors.client}</p>}
              </div>
            )}
            {pop === "title" && (
              <div className="grid gap-1">
                <input autoFocus className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && setPop(kind === "internal" ? "people" : undefined)} aria-label="Title" maxLength={160} placeholder={TITLE_HINT[kind]} />
                <span className="text-right text-[11px] text-ink-muted">{title.length}/160</span>
                {errors.title && <p className="text-xs text-red">{errors.title}</p>}
              </div>
            )}
            {pop === "people" && (
              <div className="grid gap-1.5">
                <DiscussionPeoplePicker people={opts.data?.people ?? []} value={people} onChange={setPeople} loading={opts.loading} />
                {errors.people && <p className="text-xs text-red">{errors.people}</p>}
              </div>
            )}
            {/* Closes the popup (on a phone it covers the chat, so there is nowhere else to tap). */}
            {pop !== "type" && (
              <div className="mt-3 flex justify-end">
                <button type="button" onClick={() => setPop(undefined)} className="discussion-start-done bg-charcoal px-4 py-1.5 text-sm font-medium text-ivory" data-testid="discussion-start-done">
                  Done
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* The conversation area: who can see it, and the people added so far. */}
      <div className="discussion-start-body flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <span className="discussion-start-note">{subtitle}</span>
        {needsPeople && (
          <div className="discussion-start-need grid justify-items-center gap-2" data-testid="discussion-start-need-people">
            <p className="text-sm font-medium text-ink">Add at least one person to start</p>
            <button type="button" onClick={() => setPop("people")} className="discussion-start-add-people inline-flex items-center gap-1.5 bg-green px-4 py-1.5 text-sm font-semibold text-charcoal">
              <UsersThree size={16} weight="duotone" aria-hidden />
              Add people
            </button>
          </div>
        )}
        {kind === "internal" && picked.length > 0 && (
          <div className="flex max-w-lg flex-wrap justify-center gap-1.5" aria-label="People added">
            {picked.map((p) => (
              <button key={p.id} type="button" onClick={() => setPeople(people.filter((x) => x !== p.id))} className="discussion-person-chip" aria-label={`Remove ${p.name}`}>
                {p.name}
                <X size={11} weight="bold" aria-hidden />
              </button>
            ))}
          </div>
        )}
        {(error ?? opts.error) && <p className="text-sm text-red">{error ?? opts.error}</p>}
      </div>

      {/* The first message, then Send starts the discussion. */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving) void send();
        }}
        className="discussion-reply-bar flex items-end gap-2 border-t border-border bg-paper p-3"
      >
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (!saving && !needsPeople) void send();
              else if (needsPeople) setPop("people");
            }
          }}
          aria-label="First message"
          rows={1}
          maxLength={4000}
          placeholder={kind === "client_staff" ? "Say hello to the client…" : "Start the conversation… (optional)"}
          className="discussion-reply-input max-h-40 min-h-11 flex-1 resize-none rounded-3xl border border-border bg-surface px-4 py-2.5 text-sm placeholder:text-ink-muted"
        />
        <button type="submit" disabled={saving || needsPeople} title={needsPeople ? "Add at least one person first" : "Start discussion (Enter)"} className="discussion-send flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-green px-4 text-sm font-semibold text-charcoal hover:opacity-90 disabled:opacity-50" aria-label="Start discussion" data-testid="discussion-start-send">
          <PaperPlaneRight size={16} weight="fill" aria-hidden />
          {saving ? "Starting…" : "Start"}
        </button>
      </form>
    </div>
  );
}
