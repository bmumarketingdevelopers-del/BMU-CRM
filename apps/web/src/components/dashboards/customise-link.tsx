import Link from "next/link";
import { SlidersHorizontal } from "@phosphor-icons/react/dist/ssr";

/** v12: shown on a dashboard to the Founder and Branch Managers, opens it in the Dashboard Studio. New look: the same
 *  glass pill with a green icon as "All tasks" on My workspace (globals.css section 18). */
export function CustomiseLink({ id }: { id: string }) {
  return (
    <Link href={`/admin/dashboards/${id}`} className="page-action-link text-sm text-ink-muted hover:text-ink" data-testid="customise-dashboard">
      <SlidersHorizontal className="page-action-icon" size={18} weight="duotone" aria-hidden />
      Customise this dashboard
    </Link>
  );
}
