/**
 * Clients timeline in the team sidebar, for Client Managers and HR (the same board the Founder has in Command Centre
 * → Clients → Timeline): every client's month, with payments to record or correct and due dates to move.
 */
import { ClientsTimelineBoard } from "@/components/clients/clients-timeline-board";
import { requireMe } from "@/lib/session";

export const metadata = { title: "Clients timeline | BMU Hub" };

export default async function TeamClientsTimelinePage() {
  await requireMe(["staff"]);
  return <ClientsTimelineBoard />;
}
