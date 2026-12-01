"use client";

import { useState } from "react";
import { CONSENT_PURPOSES, DATA_REQUEST_KINDS, consentPurposeLabels, dataRequestCreateSchema, dataRequestKindLabels, type ConsentPurpose } from "@bmu/shared";
import { DesignSelect } from "@/components/tasks/design-select";
import { api } from "@/lib/api";

const field = "enquiry-field";
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

export function PrivacyRequestForm() {
  const [mode, setMode] = useState<"request" | "withdraw">("request");
  const [done, setDone] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  // The dashboard's glass dropdowns (look only): their choice goes into the form through a hidden field, as before.
  const [kind, setKind] = useState<string>("export");
  const [purpose, setPurpose] = useState<string>("marketing");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(undefined);
    setBusy(true);
    try {
      if (mode === "withdraw") {
        const email = String(f.get("email") ?? "").trim();
        const purpose = String(f.get("purpose")) as ConsentPurpose;
        if (!email.includes("@")) throw new Error("Enter the email you gave us");
        await api.publicPrivacy.withdraw(email, purpose);
        setDone(`Done. We will no longer use ${email} for: ${consentPurposeLabels[purpose].toLowerCase()}.`);
      } else {
        const parsed = dataRequestCreateSchema.safeParse({
          kind: f.get("kind"),
          requesterName: f.get("name"),
          requesterEmail: f.get("email"),
          details: String(f.get("details") ?? "") || undefined,
        });
        if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the form");
        const r = await api.publicPrivacy.request(parsed.data);
        setDone(`Thanks. Your request is logged and we will answer by ${day.format(new Date(r.dueAt))}. We may email you to confirm it is you.`);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done) return <p className="enquiry-sent text-sm">{done}</p>;
  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="flex flex-wrap gap-2 text-sm">
        <label className="privacy-mode-pill">
          <input type="radio" className="sr-only" checked={mode === "request"} onChange={() => setMode("request")} /> Copy, correct or delete my data
        </label>
        <label className="privacy-mode-pill">
          <input type="radio" className="sr-only" checked={mode === "withdraw"} onChange={() => setMode("withdraw")} /> Withdraw a consent
        </label>
      </div>
      {mode === "request" ? (
        <>
          <input type="hidden" name="kind" value={kind} />
          <DesignSelect aria-label="What would you like?" className={field} value={kind} onChange={setKind}>
            {DATA_REQUEST_KINDS.map((k) => (
              <option key={k} value={k}>
                {dataRequestKindLabels[k]}
              </option>
            ))}
          </DesignSelect>
          <input name="name" placeholder="Your name" aria-label="Your name" className={field} required />
          <input name="email" type="email" placeholder="Email you used with us" aria-label="Email" className={field} required />
          <textarea name="details" rows={3} placeholder="Anything that helps us find your data or what to correct (optional)" aria-label="Details" className={field} />
        </>
      ) : (
        <>
          <input name="email" type="email" placeholder="Email you used with us" aria-label="Email" className={field} required />
          <input type="hidden" name="purpose" value={purpose} />
          <DesignSelect aria-label="Which consent?" className={field} value={purpose} onChange={setPurpose}>
            {CONSENT_PURPOSES.filter((p) => p !== "service").map((p) => (
              <option key={p} value={p}>
                {consentPurposeLabels[p]}
              </option>
            ))}
          </DesignSelect>
        </>
      )}
      {error && <p className="enquiry-error">{error}</p>}
      <button type="submit" disabled={busy} className="home-button home-button-navy enquiry-submit">
        {busy ? "Sending..." : mode === "request" ? "Send request" : "Withdraw consent"}
      </button>
    </form>
  );
}
