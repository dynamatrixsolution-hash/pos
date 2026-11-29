"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  QrCode,
  Bell,
  CheckCircle2,
  Truck,
  ShoppingBag,
  Camera,
  ChevronRight,
  Moon,
  Sun,
} from "lucide-react";
import { registerWebPushToken } from "@/lib/firebase-client";
import { QrCameraScannerModal } from "@/features/guest-portal/components/QrCameraScannerModal";

interface LastRestaurant {
  publicCode: string;
  businessName: string;
  businessLogo?: string | null;
  branchName?: string | null;
  locationLabel?: string | null;
  visitedAt?: number;
}

interface SavedOrderRef {
  orderId: string;
  orderNumber: string;
  phone: string;
  orderType: "DELIVERY" | "TAKEAWAY";
  publicCode: string;
  createdAt: number;
}

const LAST_RESTAURANT_KEY = "restroinn_last_guest_restaurant_v1";
const SAVED_CHANNEL_ORDERS_KEY = "restroinn_guest_channel_orders_v1";
const GUEST_THEME_KEY = "restroinn_guest_theme_v1";

export default function GuestAppHomePage() {
  const router = useRouter();
  const [lastVisited, setLastVisited] = useState<LastRestaurant | null>(null);
  const [recentOrders, setRecentOrders] = useState<SavedOrderRef[]>([]);
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(LAST_RESTAURANT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as LastRestaurant;
        if (parsed?.publicCode) setLastVisited(parsed);
      }
      const rawOrders = localStorage.getItem(SAVED_CHANNEL_ORDERS_KEY);
      if (rawOrders) {
        const parsedOrders = JSON.parse(rawOrders);
        if (Array.isArray(parsedOrders)) setRecentOrders(parsedOrders.slice(0, 3));
      }
      const savedTheme = localStorage.getItem(GUEST_THEME_KEY);
      if (savedTheme === "dark" || savedTheme === "light") {
        setTheme(savedTheme);
      } else if (window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
        setTheme("dark");
      }
    } catch {
      // ignore storage errors
    }

    if ("Notification" in window && Notification.permission === "granted") {
      setAlertsEnabled(true);
    }
  }, []);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      localStorage.setItem(GUEST_THEME_KEY, next);
    } catch {}
  };

  const handleEnableAlerts = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const token = await registerWebPushToken({ publicCode: lastVisited?.publicCode || null });
    if (token || Notification.permission === "granted") {
      setAlertsEnabled(true);
    }
  };

  return (
    <div
      data-theme={theme}
      className="guest-shell min-h-[100dvh] flex flex-col"
    >
      {/* Top App Bar — compact, flat, uncrushed title */}
      <header
        className="w-full px-4 py-2.5 shrink-0"
        style={{
          backgroundColor: "var(--guest-surface)",
          borderBottom: "1px solid var(--guest-border)",
        }}
      >
        <div className="max-w-lg md:max-w-xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <img
              src={lastVisited?.businessLogo || "/icons/icon-192.png"}
              alt={lastVisited?.businessName || "RestroInn"}
              className="w-9 h-9 rounded-[8px] object-cover shrink-0"
              style={{ border: "1px solid var(--guest-border)" }}
            />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-semibold leading-snug truncate">
                {lastVisited?.businessName || "RestroInn"}
              </h1>
              {lastVisited?.branchName && (
                <p
                  className="text-xs font-normal leading-snug truncate"
                  style={{ color: "var(--guest-muted)" }}
                >
                  {lastVisited.branchName}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="w-11 h-11 rounded-[8px] inline-flex items-center justify-center cursor-pointer transition-colors"
              style={{
                backgroundColor: "var(--guest-surface-subtle)",
                border: "1px solid var(--guest-border)",
                color: "var(--guest-fg)",
              }}
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleEnableAlerts}
              disabled={alertsEnabled}
              aria-label={alertsEnabled ? "Order alerts enabled" : "Enable order alerts"}
              title={alertsEnabled ? "Alerts On" : "Enable Alerts"}
              className="w-11 h-11 rounded-[8px] inline-flex items-center justify-center cursor-pointer transition-colors"
              style={
                alertsEnabled
                  ? {
                      backgroundColor: "var(--guest-success-bg)",
                      color: "var(--guest-success)",
                      border: "1px solid var(--guest-success-border)",
                    }
                  : {
                      backgroundColor: "var(--guest-surface-subtle)",
                      color: "var(--guest-accent-text)",
                      border: "1px solid var(--guest-border)",
                    }
              }
            >
              {alertsEnabled ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <Bell className="w-4 h-4 shrink-0" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Edge-to-edge subtle atmospheric backdrop — no floating card or duplicate title */}
      <div
        className="w-full h-32 sm:h-40 relative overflow-hidden shrink-0"
        style={{
          backgroundColor: "var(--guest-surface-subtle)",
          borderBottom: "1px solid var(--guest-border)",
        }}
      >
        <img
          src="/assets/clean-restaurant.jpg"
          alt={lastVisited?.businessName || "Dining room"}
          className="w-full h-full object-cover object-center"
        />
        <div
          className="absolute inset-0"
          style={{ backgroundColor: "rgba(24, 20, 18, 0.28)" }}
        />
      </div>

      {/* Main Content — flat, tight, purpose-only */}
      <main className="flex-1 w-full max-w-lg md:max-w-xl mx-auto px-4 py-4 flex flex-col gap-3">
        {lastVisited ? (
          <section className="space-y-2">
            <Link
              href={`/guest/qr/${encodeURIComponent(lastVisited.publicCode)}?mode=DELIVERY`}
              className="guest-btn-primary w-full px-3.5 py-2.5 flex items-center justify-between gap-3"
            >
              <span className="inline-flex items-center gap-3 min-w-0">
                <Truck className="w-4 h-4 shrink-0" />
                <span className="text-left min-w-0">
                  <span className="block text-sm font-semibold leading-snug">Order Delivery</span>
                  <span className="block text-xs font-normal opacity-85">COD / Online QR</span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </Link>

            <Link
              href={`/guest/qr/${encodeURIComponent(lastVisited.publicCode)}?mode=TAKEAWAY`}
              className="guest-btn-secondary w-full px-3.5 py-2.5 flex items-center justify-between gap-3"
            >
              <span className="inline-flex items-center gap-3 min-w-0">
                <ShoppingBag
                  className="w-4 h-4 shrink-0"
                  style={{ color: "var(--guest-accent-text)" }}
                />
                <span className="text-left min-w-0">
                  <span className="block text-sm font-semibold leading-snug">Order Takeaway</span>
                  <span className="block text-xs font-normal" style={{ color: "var(--guest-muted)" }}>
                    Counter pickup
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 shrink-0" style={{ color: "var(--guest-muted)" }} />
            </Link>

            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="guest-btn-secondary w-full px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer"
            >
              <span className="inline-flex items-center gap-3 min-w-0">
                <QrCode
                  className="w-4 h-4 shrink-0"
                  style={{ color: "var(--guest-accent-text)" }}
                />
                <span className="text-left min-w-0">
                  <span className="block text-sm font-semibold leading-snug">Scan Table QR</span>
                  <span className="block text-xs font-normal" style={{ color: "var(--guest-muted)" }}>
                    Dine-in ordering
                  </span>
                </span>
              </span>
              <Camera className="w-4 h-4 shrink-0" style={{ color: "var(--guest-muted)" }} />
            </button>
          </section>
        ) : (
          <section className="guest-card p-4 space-y-3 text-center">
            <QrCode
              className="w-7 h-7 mx-auto"
              style={{ color: "var(--guest-accent-text)" }}
            />
            <p className="text-sm font-semibold">Scan your table or room QR to order</p>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="guest-btn-primary w-full px-4 inline-flex items-center justify-center gap-2 text-sm cursor-pointer"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>Scan Table QR</span>
            </button>
          </section>
        )}

        {/* Recent Orders (only when present) */}
        {recentOrders.length > 0 && (
          <section className="guest-card p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--guest-muted)" }}>
                Recent Orders
              </h2>
              <span className="text-xs tabular-nums" style={{ color: "var(--guest-muted)" }}>
                {recentOrders.length}
              </span>
            </div>
            <div className="space-y-1.5">
              {recentOrders.map((ord) => (
                <Link
                  key={ord.orderNumber}
                  href={`/guest/qr/${encodeURIComponent(ord.publicCode)}?mode=${ord.orderType}&tab=TRACKER`}
                  className="min-h-[44px] px-3 py-2 rounded-[8px] flex items-center justify-between gap-3 transition-colors"
                  style={{
                    backgroundColor: "var(--guest-surface-subtle)",
                    border: "1px solid var(--guest-border)",
                  }}
                >
                  <div className="min-w-0">
                    <div
                      className="text-sm font-semibold tabular-nums truncate"
                      style={{ color: "var(--guest-accent-text)" }}
                    >
                      #{ord.orderNumber}
                    </div>
                    <div className="text-xs" style={{ color: "var(--guest-muted)" }}>
                      {ord.orderType === "DELIVERY" ? "Delivery" : "Takeaway"}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 shrink-0" style={{ color: "var(--guest-muted)" }} />
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer
        className="w-full py-2.5 px-4 text-center text-xs flex items-center justify-center gap-3 shrink-0"
        style={{
          backgroundColor: "var(--guest-surface)",
          borderTop: "1px solid var(--guest-border)",
          color: "var(--guest-muted)",
        }}
      >
        <Link href="/terms" className="min-h-[44px] inline-flex items-center underline underline-offset-4">
          Terms of Service
        </Link>
        <span aria-hidden="true">•</span>
        <Link href="/privacy" className="min-h-[44px] inline-flex items-center underline underline-offset-4">
          Privacy Policy
        </Link>
      </footer>

      {scannerOpen && (
        <QrCameraScannerModal
          onClose={() => setScannerOpen(false)}
          onDetected={(code) => {
            setScannerOpen(false);
            router.push(`/guest/qr/${encodeURIComponent(code)}`);
          }}
        />
      )}
    </div>
  );
}
