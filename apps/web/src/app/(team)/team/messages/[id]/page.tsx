"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import type { ThreadView } from "@bmu/shared";
import { Chat } from "@/components/chat";
import { AiPanel } from "@/components/ai/ai-panel";
import { aiPlain } from "@/lib/ai";
import { when } from "@/components/request-bits";
import { Badge, LoadState, PageTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";
import { useActionsMaybe } from "@/components/actions/actions-provider";
import { RowMenu } from "@/components/actions/row-menu";
import { MessageToRequestDrawer } from "@/components/ops/message-to-request";

export default function TeamThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const loaded = useLoad(() => api.threads.get(id));
  const [fresh, setFresh] = useState<ThreadView>();
  const [draft, setDraft] = useState<{ n: number; text: string }>();
  const actions = useActionsMaybe();
  const [toRequest, setToRequest] = useState<{ id: string; body: string }>();
  const canRequest = !!actions?.me.roles.some((r) => ["founder", "admin", "am_lead", "account_manager"].includes(r));
  const isFounder = !!actions?.me.roles.includes("founder");
  const router = useRouter();
  const [openingOwner, setOpeningOwner] = useState(false);
  const [ownerError, setOwnerError] = useState<string>();
  const t = fresh ?? loaded.data;
  if (!t) return <LoadState loading={loaded.loading} error={loaded.error} />;
  const isOwnerChat = t.kind === "client_owner";

  /** Founder: open (or start) this client's private BMU Owner chat. */
  async function openOwnerChat(clientId: string) {
    setOpeningOwner(true);
    setOwnerError(undefined);
    try {
      const owner = await api.threads.ownerChat(clientId);
      router.push(`/team/messages/${owner.id}`);
    } catch (err) {
      setOwnerError((err as Error).message);
      setOpeningOwner(false);
    }
  }

  const status = t.awaitingReply ? `Waiting for a reply since ${when.format(new Date(t.awaitingReply.since))}. Reply by ${when.format(new Date(t.awaitingReply.due))} (same working day).` : null;
  return (
    <>
      <Link href="/team/messages" className="link-back link-plain text-sm underline">
        <span className="classic-only">← </span>Messages
      </Link>
      <PageTitle
        title={isOwnerChat ? `${t.client.name} · BMU Owner chat` : t.client.name}
        subtitle={
          isOwnerChat
            ? `${status ?? "All caught up."} Private chat between you (BMU Owner) and the client. Their Client Manager does not see it. The client sees it once you send the first message.`
            : (status ?? `Client Manager: ${t.am ?? "not assigned"}. All caught up.`)
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {t.awaitingReply && <Badge tone={t.awaitingReply.overdue ? "red" : "amber"}>{t.awaitingReply.overdue ? "Reply overdue" : "Awaiting reply"}</Badge>}
            {isFounder && !isOwnerChat && (
              <button type="button" onClick={() => openOwnerChat(t.client.id)} disabled={openingOwner} className="bg-charcoal px-3 py-1.5 text-sm font-medium text-ivory disabled:opacity-60" data-testid="open-owner-chat">
                {openingOwner ? "Opening…" : "Message as BMU Owner"}
              </button>
            )}
            <Link href={`/team/clients/${t.client.id}`} className="text-sm underline">
              Client 360
            </Link>
          </div>
        }
      />
      {ownerError && <p className="mb-3 text-sm text-red">{ownerError}</p>}
      {/* New look (Hari, 9 Dec): the same chat look as client Messages (globals.css client-chat-box), in a glass card that
          fills the screen. The chat itself, its menus and the internal note are unchanged. */}
      <div className="client-chat-box team-chat-box border border-border [&>div]:border-0" data-testid="team-chat-box">
        <Chat
          thread={t}
          allowInternal={!isOwnerChat}
          onSend={async (body, internal, files) => setFresh(await api.threads.send(id, body, internal, files))}
          onRefresh={async () => setFresh(await api.threads.get(id))}
          onUpload={(f) => api.service.uploadAttachment(f, id)}
          draft={draft}
          messageMenu={(m) =>
            (actions?.canNew("task") || canRequest) && m.body ? (
              <RowMenu
                label="Message actions"
                className="ml-1 align-middle"
                align={m.mine ? "right" : "left"}
                items={[
                  { key: "task", label: "Create task", hidden: !actions?.canNew("task"), onSelect: () => actions?.openNew("task", { title: m.body.split("\n")[0].slice(0, 120), description: m.body, source: `message:${m.id}`, clientId: t.client.id }) },
                  { key: "request", label: "Create request", hidden: !canRequest || m.internal, onSelect: () => setToRequest({ id: m.id, body: m.body }) },
                ]}
              />
            ) : null
          }
        />
      </div>
      {toRequest && <MessageToRequestDrawer message={toRequest} clientId={t.client.id} onClose={() => setToRequest(undefined)} onDone={async (msg) => (actions?.notify(msg), setFresh(await api.threads.get(id)))} />}
      <div className="mt-6 grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <AiPanel
          feature="reply_suggest"
          targetId={t.id}
          options={{ kind: "thread" }}
          title="Suggested reply"
          description="Drafted from the last messages. Insert puts it in the message box; you send it."
          buttonLabel="Suggest reply"
          insertLabel="Put in message box"
          onInsert={(text) => setDraft((d) => ({ n: (d?.n ?? 0) + 1, text: aiPlain(text) }))}
        />
        <AiPanel feature="sentiment" targetId={t.id} options={{ kind: "thread" }} title="How is the client feeling?" description="Tone of the client's recent messages. Unhappy or urgent threads also count in Client Health." buttonLabel="Check tone" />
      </div>
    </>
  );
}
