"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ThreadAttachment, ThreadMessage, ThreadView } from "@bmu/shared";
import { Button } from "@/components/ui";
import { when } from "@/components/request-bits";

const size = (b: number | null) => (b === null ? "" : b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/**
 * Client ↔ Client Manager conversation. Internal notes show only on the team side.
 * Refreshes itself every 15 seconds (pass `onRefresh`) so new replies appear without reloading the page.
 */
export function Chat({
  thread,
  allowInternal = false,
  onSend,
  onRefresh,
  onUpload,
  draft,
  messageMenu,
  attachMenu = false,
}: {
  thread: ThreadView;
  allowInternal?: boolean;
  onSend: (body: string, internal: boolean, attachmentIds: string[]) => Promise<void>;
  onRefresh?: () => Promise<void>;
  onUpload?: (file: File) => Promise<ThreadAttachment>;
  /** Text to put in the message box (e.g. an AI suggested reply); bump `n` to insert again. */
  draft?: { n: number; text: string };
  /** v11: a "⋯" menu per message (team side: "Create task"). */
  messageMenu?: (m: ThreadMessage) => ReactNode;
  /** Client Messages (Hari, 7 Dec): the paperclip first shows a small menu (Document / Photos & videos / Camera),
   *  like WhatsApp, instead of opening the file window straight away. */
  attachMenu?: boolean;
}) {
  const [body, setBody] = useState("");
  const [draftSeen, setDraftSeen] = useState(0);
  if (draft && draft.n !== draftSeen) {
    setDraftSeen(draft.n);
    setBody(draft.text);
  }
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [files, setFiles] = useState<ThreadAttachment[]>([]);
  const [error, setError] = useState<string>();
  const end = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const mediaPicker = useRef<HTMLInputElement>(null);
  const cameraPicker = useRef<HTMLInputElement>(null);
  const attachBox = useRef<HTMLDivElement>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const refresh = useRef(onRefresh);
  // A click outside the paperclip menu, or Esc, closes it.
  useEffect(() => {
    if (!attachOpen) return;
    const away = (e: MouseEvent) => !attachBox.current?.contains(e.target as Node) && setAttachOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAttachOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [attachOpen]);
  useEffect(() => {
    refresh.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [thread.messages.length]);

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") refresh.current?.().catch(() => {});
    }, 15_000);
    return () => clearInterval(t);
  }, []);

  async function attach(list: FileList | null) {
    if (!list?.length || !onUpload) return;
    setUploading(true);
    setError(undefined);
    try {
      for (const f of Array.from(list).slice(0, 5 - files.length)) {
        if (f.size > 25 * 1024 * 1024) throw new Error(`${f.name} is larger than 25 MB`);
        const a = await onUpload(f);
        setFiles((x) => [...x, a]);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
      for (const p of [picker, mediaPicker, cameraPicker]) if (p.current) p.current.value = "";
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim() && !files.length) {
      setError("Write a message or attach a file");
      return;
    }
    setBusy(true);
    setError(undefined);
    // Clear straight away so anything typed while sending is kept; put the text back if sending fails.
    const text = body;
    const attached = files;
    setBody("");
    setFiles([]);
    try {
      await onSend(text, internal, attached.map((f) => f.id));
      setInternal(false);
    } catch (err) {
      setBody((b) => b || text);
      setFiles(attached);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="chat-box flex flex-col border border-border bg-surface-raised">
      <div className="chat-scroll max-h-[60vh] min-h-64 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {thread.messages.map((m) => (
          <div key={m.id} className={`chat-row ${m.mine ? "chat-row-mine justify-end" : "chat-row-theirs justify-start"} flex`} data-testid="chat-message">
            <div
              className={`chat-bubble ${m.internal ? "chat-bubble-internal" : m.mine ? "chat-bubble-mine" : "chat-bubble-theirs"} max-w-[85%] px-3 py-2 text-sm sm:max-w-[80%] ${
                m.internal ? "border border-dashed border-amber bg-amber/10" : m.mine ? "bg-charcoal text-ivory" : m.isClient ? "bg-green/15" : "bg-canvas text-charcoal"
              }`}
            >
              {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
              {!!m.attachments?.length && (
                <ul className="mt-1.5 space-y-1">
                  {m.attachments.map((a) => (
                    <li key={a.id}>
                      {a.mimeType?.startsWith("image/") ? (
                        <a href={a.url} target="_blank" rel="noreferrer" className="block">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={a.url} alt={a.name} className="max-h-48 max-w-full border border-border" />
                        </a>
                      ) : (
                        <a href={`${a.url}?download=1`} className={`underline ${m.mine && !m.internal ? "text-ivory" : ""}`}>
                          📎 {a.name} <span className="text-[11px] opacity-70">{size(a.sizeBytes)}</span>
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <div className={`chat-meta mt-1 text-[11px] ${m.mine && !m.internal ? "text-grey" : "text-ink-muted"}`}>
                {m.internal && "🔒 Internal · "}
                {m.author} · {when.format(new Date(m.at))}
                {messageMenu?.(m)}
              </div>
            </div>
          </div>
        ))}
        {thread.messages.length === 0 && <p className="text-center text-sm text-ink-muted">No messages yet. Say hello.</p>}
        <div ref={end} />
      </div>
      <form onSubmit={submit} className="chat-composer grid gap-2 border-t border-border p-3">
        <textarea
          className="chat-input w-full border border-border bg-surface px-3 py-2 text-sm"
          rows={2}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={internal ? "Internal note for the team" : "Write a message"}
          aria-label="Message"
        />
        {files.length > 0 && (
          <ul className="chat-files flex flex-wrap gap-2 text-xs">
            {files.map((f) => (
              <li key={f.id} className="chat-file flex items-center gap-1 border border-border bg-canvas/50 px-2 py-1">
                📎 {f.name}
                <button type="button" className="ml-1 text-ink-muted hover:text-red" aria-label={`Remove ${f.name}`} onClick={() => setFiles((x) => x.filter((y) => y.id !== f.id))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="chat-actions flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy || uploading} className="chat-send">
            <svg aria-hidden viewBox="0 0 24 24" className="chat-button-icon hidden h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"><path d="M4 12 20 4l-4 16-4-6.5L4 12Zm8 1.5L20 4" /></svg>
            {busy ? "Sending…" : "Send"}
          </Button>
          {onUpload && (
            <div ref={attachBox} className="chat-attach-wrap relative">
              <input ref={picker} type="file" multiple className="hidden" onChange={(e) => attach(e.target.files)} aria-label="Attach files" data-testid="chat-file" />
              {attachMenu && (
                <>
                  <input ref={mediaPicker} type="file" multiple accept="image/*,video/*" className="hidden" onChange={(e) => attach(e.target.files)} aria-label="Attach photos and videos" />
                  <input ref={cameraPicker} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => attach(e.target.files)} aria-label="Take a photo" />
                </>
              )}
              {attachMenu && attachOpen && (
                <div role="menu" aria-label="Attach" className="chat-attach-menu" data-testid="chat-attach-menu">
                  {[
                    { label: "Document", hint: "PDF, Word, Excel…", ref: picker, tone: "violet", d: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4" },
                    { label: "Photos & videos", hint: "From this device", ref: mediaPicker, tone: "blue", d: "M3 5h18v14H3zM8.5 10.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM21 15l-5-5L5 19" },
                    { label: "Camera", hint: "Take a photo", ref: cameraPicker, tone: "rose", d: "M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" },
                  ].map((o) => (
                    <button
                      key={o.label}
                      type="button"
                      role="menuitem"
                      className="chat-attach-menu-item"
                      onClick={() => {
                        setAttachOpen(false);
                        o.ref.current?.click();
                      }}
                    >
                      <span className={`chat-attach-menu-icon chat-attach-menu-icon-${o.tone}`} aria-hidden>
                        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                          <path d={o.d} />
                        </svg>
                      </span>
                      <span className="min-w-0 text-left">
                        <span className="block font-medium">{o.label}</span>
                        <span className="block text-[11px] text-ink-muted">{o.hint}</span>
                      </span>
                    </button>
                  ))}
                  <p className="chat-attach-menu-note">Up to 5 files, 25 MB each.</p>
                </div>
              )}
              <Button
                type="button"
                variant="secondary"
                disabled={uploading || files.length >= 5}
                onClick={() => (attachMenu ? setAttachOpen((x) => !x) : picker.current?.click())}
                className="chat-attach"
                aria-haspopup={attachMenu ? "menu" : undefined}
                aria-expanded={attachMenu ? attachOpen : undefined}
              >
                <svg aria-hidden viewBox="0 0 24 24" className="chat-button-icon hidden h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"><path d="m20 11.5-7.8 7.8a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8" /></svg>
                {uploading ? "Uploading…" : "Attach file"}
              </Button>
            </div>
          )}
          {allowInternal && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> 🔒 Internal note (client never sees it)
            </label>
          )}
          {error && <span className="text-sm text-red">{error}</span>}
        </div>
      </form>
    </div>
  );
}
