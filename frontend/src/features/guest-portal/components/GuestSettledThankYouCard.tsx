"use client";

import React from "react";
import { Star, ShoppingBag, Truck, QrCode, CheckCircle2, UtensilsCrossed } from "lucide-react";

interface GuestSettledThankYouCardProps {
  businessName: string;
  businessLogo?: string | null;
  branchName?: string | null;
  tableLabel?: string | null;
  hasGoogleReview?: boolean;
  takeawayEnabled?: boolean;
  deliveryEnabled?: boolean;
  onRateGoogle?: () => void;
  onStartTakeaway: () => void;
  onStartDelivery: () => void;
  onScanNewTable: () => void;
}

export function GuestSettledThankYouCard({
  businessName,
  businessLogo,
  branchName,
  tableLabel,
  hasGoogleReview,
  takeawayEnabled = true,
  deliveryEnabled = true,
  onRateGoogle,
  onStartTakeaway,
  onStartDelivery,
  onScanNewTable,
}: GuestSettledThankYouCardProps) {
  return (
    <div className="min-h-[85dvh] flex items-center justify-center px-4 py-6">
      <div className="guest-card w-full max-w-md overflow-hidden">
        {/* Restaurant Identity Header */}
        <div
          className="p-5 text-center space-y-2.5"
          style={{
            backgroundColor: "var(--guest-surface-subtle)",
            borderBottom: "1px solid var(--guest-border)",
          }}
        >
          <div
            className="w-12 h-12 rounded-[8px] mx-auto flex items-center justify-center overflow-hidden"
            style={{
              backgroundColor: "var(--guest-surface)",
              border: "1px solid var(--guest-border)",
            }}
          >
            {businessLogo ? (
              <img
                src={businessLogo}
                alt={businessName}
                className="w-full h-full object-cover"
              />
            ) : (
              <UtensilsCrossed className="w-5 h-5" style={{ color: "var(--guest-accent)" }} />
            )}
          </div>

          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[6px] text-xs font-semibold"
            style={{
              backgroundColor: "var(--guest-success-bg)",
              color: "var(--guest-success)",
              border: "1px solid var(--guest-success-border)",
            }}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Bill Settled</span>
          </span>

          <div className="space-y-0.5">
            <h1 className="text-lg font-semibold leading-snug">
              Thank you for dining with us
            </h1>
            <p className="text-xs font-normal" style={{ color: "var(--guest-muted)" }}>
              {businessName}
              {branchName ? ` • ${branchName}` : ""}
              {tableLabel ? ` • ${tableLabel}` : ""}
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="p-4 space-y-3">
          {hasGoogleReview && onRateGoogle && (
            <button
              type="button"
              onClick={onRateGoogle}
              className="guest-btn-primary w-full px-4 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Star className="w-4 h-4 shrink-0" />
              <span>Rate Us on Google</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            {deliveryEnabled && (
              <button
                type="button"
                onClick={onStartDelivery}
                className={
                  !hasGoogleReview
                    ? "guest-btn-primary px-3 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                    : "guest-btn-secondary px-3 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                }
              >
                <Truck className="w-4 h-4 shrink-0" />
                <span>Delivery</span>
              </button>
            )}
            {takeawayEnabled && (
              <button
                type="button"
                onClick={onStartTakeaway}
                className="guest-btn-secondary px-3 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShoppingBag
                  className="w-4 h-4 shrink-0"
                  style={{ color: "var(--guest-accent)" }}
                />
                <span>Takeaway</span>
              </button>
            )}
          </div>

          <div
            className="pt-2 text-center"
            style={{ borderTop: "1px solid var(--guest-border)" }}
          >
            <button
              type="button"
              onClick={onScanNewTable}
              className="min-h-[44px] px-3 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              style={{ color: "var(--guest-muted)" }}
            >
              <QrCode className="w-4 h-4 shrink-0" />
              <span>Scan Another Table QR</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
