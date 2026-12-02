import { requireMe } from "@/lib/session";
import { TasksDailyList } from "./tasks-daily-list";

export const metadata = { title: "Tasks | BMU Hub" };

/**
 * Tasks (v75): a plain list, day by day. My work is added a whole day at once (self-assigned); managers also assign
 * work to others. Each task: status (In progress, Paused with reason, Waiting for QC reviewer, Completed), the QC
 * reviewer, and every step with its time. The old board (tasks-workspace.tsx) is no longer shown here.
 */
export default async function TasksPage() {
  await requireMe(["staff"]);
  return <TasksDailyList />;
}
