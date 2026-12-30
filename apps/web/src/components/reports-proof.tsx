"use client";
// v87 Proof of work on a weekly report: files (PNG, JPG, PDF, ZIP up to 10 MB) and links.
import { useRef, useState, type DragEvent } from "react";
import { CloudArrowUp, File as FileIcon, LinkSimple, Plus, X } from "@phosphor-icons/react";
import { isWebLink, REPORT_PROOF_MAX, reportFileProblem, type ReportFile } from "@bmu/shared";
import { fmtSize } from "@/components/ops/kit";
import { api } from "@/lib/api";

const chip = "inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-canvas/70 px-3 py-1 text-xs";
/** "figma.com/file/hero-ui": the link without https:// and www. */
const shortLink = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");

export function ProofChips({ files, links, onRemoveFile, onRemoveLink }: { files: ReportFile[]; links: string[]; onRemoveFile?: (id: string) => void; onRemoveLink?: (url: string) => void }) {
  if (!files.length && !links.length) return null;
  const remove = (label: string, onClick: () => void) => (
    <button type="button" onClick={onClick} aria-label={`Remove ${label}`} className="shrink-0 text-ink-muted hover:text-ink">
      <X size={12} weight="bold" aria-hidden />
    </button>
  );
  return (
    <ul className="flex flex-wrap gap-2" data-testid="proof-items">
      {files.map((f) => (
        <li key={f.id} className={chip}>
          <FileIcon size={14} aria-hidden className="shrink-0" />
          <a href={f.url} target="_blank" rel="noreferrer" className="truncate hover:underline">
            {f.name}
            {f.sizeBytes !== null && ` (${fmtSize(f.sizeBytes)})`}
          </a>
          {onRemoveFile && remove(f.name, () => onRemoveFile(f.id))}
        </li>
      ))}
      {links.map((l) => (
        <li key={l} className={chip}>
          <LinkSimple size={14} aria-hidden className="shrink-0" />
          <a href={l} target="_blank" rel="noreferrer" className="truncate hover:underline">
            {shortLink(l)}
          </a>
          {onRemoveLink && remove(shortLink(l), () => onRemoveLink(l))}
        </li>
      ))}
    </ul>
  );
}

export function ProofInput({ files, links, onFiles, onLinks, onBusy }: { files: ReportFile[]; links: string[]; onFiles: (update: (f: ReportFile[]) => ReportFile[]) => void; onLinks: (l: string[]) => void; onBusy: (busy: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState("");
  const [uploading, setUploading] = useState<string>();
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string>();

  const upload = async (picked: File[]) => {
    if (!picked.length || uploading) return;
    setError(undefined);
    const problems: string[] = [];
    let room = REPORT_PROOF_MAX - files.length;
    onBusy(true);
    for (const f of picked) {
      const problem = room <= 0 ? `Up to ${REPORT_PROOF_MAX} files` : reportFileProblem(f.name, f.size);
      if (problem) {
        problems.push(`${f.name}: ${problem}`);
        continue;
      }
      setUploading(f.name);
      try {
        const saved = await api.weeklyReports.uploadFile(f);
        onFiles((all) => [...all, saved]);
        room--;
      } catch (e) {
        problems.push(`${f.name}: ${(e as Error).message}`);
      }
    }
    setUploading(undefined);
    onBusy(false);
    if (problems.length) setError(problems.join(". "));
  };
  const addLink = () => {
    const typed = link.trim();
    if (!typed) return;
    const url = /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
    if (!isWebLink(url)) return setError("Paste a full link, for example https://drive.google.com/...");
    if (links.length >= REPORT_PROOF_MAX) return setError(`Up to ${REPORT_PROOF_MAX} links`);
    setError(undefined);
    if (!links.includes(url)) onLinks([...links, url]);
    setLink("");
  };
  const drag = (e: DragEvent, on: boolean) => {
    e.preventDefault();
    setOver(on);
  };
  return (
    <div className="mt-4">
      <p className="text-[11px] uppercase tracking-[0.1em] text-ink-muted">Proof of work / deliverables</p>
      <div className="mt-1.5 grid gap-4 rounded-xl border border-border p-3 md:grid-cols-2">
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => drag(e, true)}
          onDragLeave={(e) => drag(e, false)}
          onDrop={(e) => {
            drag(e, false);
            void upload([...e.dataTransfer.files]);
          }}
          disabled={!!uploading}
          className={`flex min-h-20 items-center gap-3 rounded-lg border border-dashed px-4 py-3 text-left ${over ? "border-ink bg-canvas" : "border-ink-muted/60 hover:bg-canvas/50"}`}
          data-testid="proof-drop"
        >
          <CloudArrowUp size={26} aria-hidden className="shrink-0 text-ink-muted" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{uploading ? `Uploading ${uploading}…` : "Drop files here or browse"}</span>
            <span className="block text-xs text-ink-muted">PNG, JPG, PDF, ZIP up to 10 MB</span>
          </span>
        </button>
        <input
          ref={input}
          id="wr-files"
          type="file"
          multiple
          hidden
          accept=".png,.jpg,.jpeg,.pdf,.zip"
          onChange={(e) => {
            const picked = [...(e.target.files ?? [])];
            e.target.value = "";
            void upload(picked);
          }}
        />
        <div className="grid min-w-0 content-start gap-2.5">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-raised py-1.5 pr-1.5 pl-3">
            <input
              id="wr-link"
              aria-label="Link to your work"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              placeholder="Paste Drive, Figma, GitHub, or live link..."
              value={link}
              maxLength={2000}
              onChange={(e) => setLink(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                addLink();
              }}
            />
            <button type="button" onClick={addLink} className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-charcoal px-3 py-1.5 text-xs font-medium text-ivory">
              <Plus size={12} weight="bold" aria-hidden />
              Add link
            </button>
          </div>
          <ProofChips files={files} links={links} onRemoveFile={(id) => onFiles((all) => all.filter((f) => f.id !== id))} onRemoveLink={(l) => onLinks(links.filter((x) => x !== l))} />
        </div>
      </div>
      {error && (
        <p className="mt-2 text-sm text-[#b4432c]" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
