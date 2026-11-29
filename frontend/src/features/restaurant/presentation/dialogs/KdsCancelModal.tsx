"use client";

import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useRestaurantKdsStore } from "../../state/restaurant-kds.store";

const QUICK_REASONS = [
  "Out of stock",
  "Ingredient unavailable",
  "Kitchen unable to prepare",
  "Duplicate order",
];

export const KdsCancelModal: React.FC = () => {
  const cancellingTarget = useRestaurantKdsStore((s) => s.cancellingTarget);
  const setCancellingTarget = useRestaurantKdsStore((s) => s.setCancellingTarget);
  const submitCancelTarget = useRestaurantKdsStore((s) => s.submitCancelTarget);

  const [reason, setReason] = useState(QUICK_REASONS[0]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (cancellingTarget) setReason(QUICK_REASONS[0]);
  }, [cancellingTarget]);

  useEffect(() => {
    if (!cancellingTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) setCancellingTarget(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cancellingTarget, isSubmitting, setCancellingTarget]);

  if (!cancellingTarget) return null;

  const isLine = cancellingTarget.kind === "LINE";
  const close = () => {
    if (!isSubmitting) setCancellingTarget(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return;
    setIsSubmitting(true);
    await submitCancelTarget(reason.trim());
    setIsSubmitting(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kds-cancel-title"
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-[6px] border border-[var(--kds-border)] bg-[var(--kds-surface)] text-[var(--kds-text)] p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="kds-cancel-title" className="text-base font-semibold">
              {isLine
                ? `Cancel ${cancellingTarget.quantity}× ${cancellingTarget.itemName}?`
                : `Cancel order for ${cancellingTarget.tableNumber}?`}
            </h2>
            <p className="mt-1 text-xs text-[var(--kds-muted)] leading-relaxed">
              {isLine
                ? "The waiter and guest are notified immediately."
                : "Every item in this order is cancelled. The waiter and guest are notified immediately."}
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={isSubmitting}
            aria-label="Close"
            className="h-8 w-8 -mr-1 -mt-1 rounded-[4px] inline-flex items-center justify-center text-[var(--kds-muted)] hover:bg-[var(--kds-track)] hover:text-[var(--kds-text)] cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <label htmlFor="kds-cancel-reason" className="mt-5 block text-xs font-medium">
          Reason
        </label>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {QUICK_REASONS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setReason(preset)}
              aria-pressed={reason === preset}
              className={`h-8 px-3 rounded-[4px] text-xs font-medium transition-colors cursor-pointer ${
                reason === preset
                  ? "bg-[var(--kds-ink-btn)] text-[var(--kds-ink-btn-text)]"
                  : "bg-[var(--kds-track)] text-[var(--kds-text)] hover:opacity-85"
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
        <input
          id="kds-cancel-reason"
          type="text"
          required
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Or type a reason"
          className="mt-2 w-full h-9 px-3 rounded-[4px] border border-[var(--kds-border)] bg-[var(--kds-surface)] text-sm text-[var(--kds-text)] focus:border-[var(--kds-primary)] focus:outline-none"
        />

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={close}
            disabled={isSubmitting}
            className="h-9 px-4 rounded-[4px] text-xs font-medium text-[var(--kds-text)] hover:bg-[var(--kds-track)] transition-colors cursor-pointer"
          >
            Keep
          </button>
          <button
            type="submit"
            disabled={isSubmitting || !reason.trim()}
            className="h-9 px-4 rounded-[4px] bg-[#B33432] hover:bg-[#992826] disabled:opacity-50 text-xs font-semibold text-[#FFFCF7] transition-colors cursor-pointer"
          >
            {isSubmitting ? "Cancelling…" : isLine ? "Cancel Item" : "Cancel Order"}
          </button>
        </div>
      </form>
    </div>
  );
};
