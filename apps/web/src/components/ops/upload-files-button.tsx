"use client";

/** "Upload files" on client and project pages: opens the + New → File upload drawer with the client / project filled in. */
import Link from "next/link";
import { useActionsMaybe } from "@/components/actions/actions-provider";
import type { NewPrefill } from "@/components/actions/new-registry";

/** v73: `filesLink={false}` leaves out the "Files" link next to the button (Client 360 header). */
export function UploadFilesButton({ prefill, onSaved, filesLink = true }: { prefill: NewPrefill; onSaved?: () => void; filesLink?: boolean }) {
  const actions = useActionsMaybe();
  if (!actions?.canNew("file")) return null;
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={() => actions.openNew("file", prefill, onSaved)} className="border border-border bg-surface-raised px-3 py-1.5 text-sm hover:border-ink ui-soft-button" data-testid="upload-files-here">
        Upload files
      </button>
      {filesLink && (
        <Link href="/team/files" className="text-sm underline">
          Files
        </Link>
      )}
    </span>
  );
}
