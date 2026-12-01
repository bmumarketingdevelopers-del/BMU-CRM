"use client";

import { useState } from "react";
import { enquirySchema } from "@bmu/shared";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

type State = { kind: "idle" } | { kind: "sending" } | { kind: "sent" } | { kind: "error"; message: string };

export function EnquiryForm() {
  const [state, setState] = useState<State>({ kind: "idle" });
  const services = useLoad(() => api.services());
  const [picked, setPicked] = useState<string[]>([]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const budget = form.get("budget");
    const parsed = enquirySchema.safeParse({
      name: form.get("name"),
      email: form.get("email"),
      phone: String(form.get("phone") ?? "").replace(/[\s-]/g, ""),
      company: form.get("company") || undefined,
      need: form.get("need"),
      budgetRupees: budget ? Number(budget) : undefined,
      serviceIds: picked,
      consentMarketing: form.get("consentMarketing") === "on",
      consentWhatsapp: form.get("consentWhatsapp") === "on",
      website: String(form.get("website") ?? "") || undefined,
    });
    if (!parsed.success) {
      setState({ kind: "error", message: parsed.error.issues[0]?.message ?? "Check the form" });
      return;
    }
    setState({ kind: "sending" });
    try {
      await api.createEnquiry(parsed.data);
      setState({ kind: "sent" });
    } catch (err) {
      const message = (err as Error).message;
      setState({ kind: "error", message: message && !/fetch/i.test(message) ? message : "We couldn't send your enquiry. Please check your internet connection and try again." });
    }
  }

  if (state.kind === "sent") {
    return (
      <div className="enquiry-sent">
        <p className="font-semibold">Thanks! Your enquiry is with our team.</p>
        <p className="mt-1 text-sm text-ink-muted">We&apos;ll call you within one working day to book your discovery call.</p>
      </div>
    );
  }

  const field = "enquiry-field";
  return (
    <form onSubmit={onSubmit} className="enquiry-form relative grid gap-3">
      <input name="name" placeholder="Your name" aria-label="Your name" className={field} required />
      <input name="email" type="email" placeholder="Email" aria-label="Email" className={field} required />
      <input name="phone" type="tel" placeholder="Mobile (10 digits)" aria-label="Mobile number" className={field} required />
      <input name="company" placeholder="Business name (optional)" aria-label="Business name" className={field} />
      <input name="budget" type="number" min={0} placeholder="Monthly budget in ₹ (optional)" aria-label="Monthly budget" className={field} />
      {services.data && services.data.length > 0 && (
        <fieldset className="enquiry-interest-box">
          <legend className="enquiry-interest-title">What are you interested in? (optional)</legend>
          <div className="grid gap-x-3 gap-y-1.5 sm:grid-cols-2">
            {services.data.map((s) => (
              <label key={s.id} className="enquiry-check-row">
                <input
                  type="checkbox"
                  className="enquiry-checkbox"
                  checked={picked.includes(s.id)}
                  onChange={() => setPicked((p) => (p.includes(s.id) ? p.filter((x) => x !== s.id) : [...p, s.id]))}
                />
                {s.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <textarea name="need" rows={4} placeholder="What do you need help with?" aria-label="What do you need help with?" className={field} required />
      {/* v20 bot trap: hidden from people, filled in by bots. */}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 opacity-0" />
      <div className="grid gap-1.5 text-sm text-ink-muted">
        <label className="enquiry-check-row items-start">
          <input type="checkbox" name="consentWhatsapp" className="enquiry-checkbox mt-0.5" />
          Send me updates about my enquiry on WhatsApp (optional)
        </label>
        <label className="enquiry-check-row items-start">
          <input type="checkbox" name="consentMarketing" className="enquiry-checkbox mt-0.5" />
          Send me occasional marketing tips and offers (optional)
        </label>
        <p className="text-xs text-ink-muted">
          We use your details to reply to this enquiry. See our{" "}
          <a href="/privacy" className="enquiry-link">
            privacy notice
          </a>{" "}
          for what we keep, why and for how long, and how to ask for a copy or deletion.
        </p>
      </div>
      {state.kind === "error" && <p className="enquiry-error">{state.message}</p>}
      <button type="submit" disabled={state.kind === "sending"} className="home-button home-button-navy enquiry-submit">
        {state.kind === "sending" ? "Sending..." : "Book my call"}
      </button>
    </form>
  );
}
