"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "@phosphor-icons/react";
import { EnquiryForm } from "@/app/(marketing)/enquiry/enquiry-form";
import { outfit } from "@/lib/design-font";

// v55 (Hari, 1 Dec 2026): "Book a call" / "Book a free consultation" open the discovery-call form in a glossy popup
// instead of going to /enquiry (the page stays for old links). Same form, same checks, same send. Styles: globals.css
// section 31 (enquiry-*).

/** The popup itself. A native <dialog> (shown with showModal) sits above everything, keeps keyboard focus inside and
 *  closes on Escape. */
export function EnquiryPopup({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="enquiry-popup-title"
      className={`enquiry-popup ${outfit.variable} ${outfit.className}`}
      onClose={onClose}
      // A click on the dimmed area around the card closes it.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open && (
        <div className="enquiry-popup-card">
          <button type="button" className="enquiry-popup-close" onClick={onClose} aria-label="Close">
            <X size={18} weight="bold" aria-hidden />
          </button>
          <p className="enquiry-popup-eyebrow">Free consultation</p>
          <h2 id="enquiry-popup-title" className="enquiry-popup-title font-display">
            Book a discovery call
          </h2>
          <p className="enquiry-popup-lead">Tell us about your business. We&apos;ll call you within one working day.</p>
          <EnquiryForm />
        </div>
      )}
    </dialog>
  );
}

/** A button that opens the popup (for server pages like the home page). */
export function EnquiryPopupButton({ className, children }: { className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-haspopup="dialog">
        {children}
      </button>
      <EnquiryPopup open={open} onClose={() => setOpen(false)} />
    </>
  );
}
