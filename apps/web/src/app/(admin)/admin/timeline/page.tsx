/**
 * Clients timeline (Command Centre → Clients → Timeline). The board itself is shared with the team sidebar's
 * Timeline page: components/clients/clients-timeline-board.tsx.
 */
import { ClientsTimelineBoard } from "@/components/clients/clients-timeline-board";

export const metadata = { title: "Clients timeline | BMU Hub" };

export default function ClientsTimelinePage() {
  return <ClientsTimelineBoard />;
}
