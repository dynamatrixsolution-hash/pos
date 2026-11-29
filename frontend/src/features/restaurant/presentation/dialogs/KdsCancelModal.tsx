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

  const [reason, setReason] = useState("Out of stock");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (cancellingTarget) {
      setReason("Out of stock");
    }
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    await submitCancelTarget(reason);
    setIsSubmitting(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#292320]/40 p-5 select-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kds-cancel-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) setCancellingTarget(null);
      }}
    >
      <div className="w-full max-w-md rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] p-5 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h4 id="kds-cancel-title" className="text-sm font-semibold text-[#292320]">
              {isLine
                ? `Cancel ${cancellingTarget.quantity}x ${cancellingTarget.itemName}?`
                : `Cancel Order (${cancellingTarget.tableNumber})?`}
            </h4>
            <p className="text-xs text-[#71675E] leading-relaxed">
              {isLine
                ? `This item will be removed from ${cancellingTarget.tableNumber}. The waiter and guest will be notified immediately.`
                : "All items in this order will be cancelled. The waiter and guest will be notified immediately."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCancellingTarget(null)}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="h-8 w-8 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F2ECE2] text-[#71675E] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="kds-cancel-reason" className="block text-xs font-medium text-[#292320]">
              Cancellation Reason
            </label>
            <div className="flex flex-wrap gap-2">
              {QUICK_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className={`h-8 px-2.5 rounded-sm text-xs font-medium border cursor-pointer transition-colors ${
                    reason === preset
                      ? "bg-[#292320] text-[#FFFCF7] border-[#292320]"
                      : "bg-[#FFFCF7] text-[#292320] border-[#D8CEC1] hover:bg-[#F2ECE2]"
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
              placeholder="Enter reason for waiter & guest..."
              className="w-full h-9 px-3 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] text-xs text-[#292320] focus:border-[#6B2837] focus:outline-none"
            />
          </div>

          <div className="pt-4 border-t border-[#EAE2D6] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCancellingTarget(null)}
              disabled={isSubmitting}
              className="h-9 px-4 text-xs font-medium rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F2ECE2] text-[#292320] cursor-pointer transition-colors"
            >
              Keep
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="h-9 px-4 text-xs font-semibold rounded-sm bg-[#B33432] hover:bg-[#992826] text-[#FFFCF7] cursor-pointer transition-colors disabled:opacity-50"
            >
              {isSubmitting ? "Cancelling..." : isLine ? "Cancel Item" : "Cancel Order"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
