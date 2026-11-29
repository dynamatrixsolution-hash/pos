"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { RefreshCw } from "lucide-react";
import { useVisibilityPolling } from "@/hooks/use-visibility-polling";
import { useRestaurantKdsStore } from "../state/restaurant-kds.store";
import { KdsHeader } from "./components/KdsHeader";
import { KdsTicketGrid } from "./components/KdsTicketGrid";
import { KdsCancelModal } from "./dialogs/KdsCancelModal";
import { KdsDisplayLinksModal } from "./dialogs/KdsDisplayLinksModal";

export interface KdsContainerProps {
  displayToken?: string;
}

const KDS_THEME_VARS: Record<"light" | "dark", React.CSSProperties> = {
  light: {
    colorScheme: "light",
    ["--kds-bg" as string]: "#F7F3EC",
    ["--kds-surface" as string]: "#FFFCF7",
    ["--kds-surface-muted" as string]: "#FAF6F0",
    ["--kds-track" as string]: "#EEE7DD",
    ["--kds-border" as string]: "#D8CEC1",
    ["--kds-divider" as string]: "#EEE7DD",
    ["--kds-text" as string]: "#292320",
    ["--kds-muted" as string]: "#71675E",
    ["--kds-primary" as string]: "#6B2837",
    ["--kds-primary-hover" as string]: "#541E2A",
    ["--kds-ink-btn" as string]: "#292320",
    ["--kds-ink-btn-text" as string]: "#FFFCF7",
    ["--kds-ink-btn-hover" as string]: "#3D3531",
    ["--kds-ready" as string]: "#28634B",
    ["--kds-warn" as string]: "#946000",
    ["--kds-danger" as string]: "#B33432",
    ["--kds-danger-bg" as string]: "#FAEAEC",
  },
  dark: {
    colorScheme: "dark",
    ["--kds-bg" as string]: "#1F1A18",
    ["--kds-surface" as string]: "#28211F",
    ["--kds-surface-muted" as string]: "#231D1B",
    ["--kds-track" as string]: "#332B28",
    ["--kds-border" as string]: "#3D3531",
    ["--kds-divider" as string]: "#352E2A",
    ["--kds-text" as string]: "#F7F3EC",
    ["--kds-muted" as string]: "#B0A69D",
    ["--kds-primary" as string]: "#9A3B50",
    ["--kds-primary-hover" as string]: "#823042",
    ["--kds-ink-btn" as string]: "#F7F3EC",
    ["--kds-ink-btn-text" as string]: "#1F1A18",
    ["--kds-ink-btn-hover" as string]: "#E6DDD1",
    ["--kds-ready" as string]: "#4DA681",
    ["--kds-warn" as string]: "#D99B26",
    ["--kds-danger" as string]: "#E05A58",
    ["--kds-danger-bg" as string]: "#3B2021",
  },
};

export const KdsContainer: React.FC<KdsContainerProps> = ({ displayToken }) => {
  const setDisplayToken = useRestaurantKdsStore((s) => s.setDisplayToken);
  const loadKitchenData = useRestaurantKdsStore((s) => s.loadKitchenData);
  const hasLoadedOnce = useRestaurantKdsStore((s) => s.hasLoadedOnce);
  const displayErrorStatus = useRestaurantKdsStore((s) => s.displayErrorStatus);
  const error = useRestaurantKdsStore((s) => s.error);
  const theme = useRestaurantKdsStore((s) => s.theme);
  const initTheme = useRestaurantKdsStore((s) => s.initTheme);

  const [linksModalOpen, setLinksModalOpen] = useState(false);
  const isStandalone = Boolean(displayToken);
  const { data: session } = useSession();
  const userRole = String((session?.user as any)?.role || "").toUpperCase();
  const canManageDisplayLinks =
    !isStandalone && ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN"].includes(userRole);

  useEffect(() => {
    initTheme();
  }, [initTheme]);

  useEffect(() => {
    setDisplayToken(displayToken ?? null);
    void loadKitchenData(true);
    return () => {
      if (displayToken) setDisplayToken(null);
    };
  }, [displayToken, setDisplayToken, loadKitchenData]);

  // Keep kitchen tablets awake while standalone display is open
  useEffect(() => {
    if (!isStandalone || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let sentinel: { release: () => Promise<void> } | null = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        if (document.visibilityState === "visible" && !cancelled) {
          sentinel = await (navigator as any).wakeLock.request("screen");
        }
      } catch {
        // Ignore browsers that deny Wake Lock without user gesture
      }
    };

    void acquire();
    const onVisibility = () => {
      if (document.visibilityState === "visible") void acquire();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      void sentinel?.release().catch(() => {});
    };
  }, [isStandalone]);

  useVisibilityPolling(() => loadKitchenData(false), 3000, {
    enabled: !(isStandalone && (displayErrorStatus === 401 || displayErrorStatus === 403)),
  });

  const themeStyle = KDS_THEME_VARS[theme];

  if (isStandalone && !hasLoadedOnce) {
    return (
      <div style={themeStyle} className="min-h-screen bg-[var(--kds-bg)] flex flex-col">
        <div className="h-16 bg-[var(--kds-surface)] border-b border-[var(--kds-border)] px-5 flex items-center justify-between">
          <div className="h-5 w-36 animate-pulse rounded-[4px] bg-[var(--kds-track)]" />
          <div className="h-8 w-52 animate-pulse rounded-[4px] bg-[var(--kds-track)]" />
          <div className="h-8 w-40 animate-pulse rounded-[4px] bg-[var(--kds-track)]" />
        </div>
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-60 animate-pulse rounded-[6px] bg-[var(--kds-track)]" />
          ))}
        </div>
      </div>
    );
  }

  if (isStandalone && (displayErrorStatus === 401 || displayErrorStatus === 403)) {
    return (
      <div
        style={themeStyle}
        className="min-h-screen bg-[var(--kds-bg)] text-[var(--kds-text)] flex flex-col items-center justify-center p-5 text-center"
      >
        <div className="w-full max-w-sm rounded-[6px] border border-[var(--kds-border)] bg-[var(--kds-surface)] p-6 space-y-4">
          <div className="space-y-1.5">
            <h1 className="text-base font-bold">Kitchen Display Unavailable</h1>
            <p className="text-xs text-[var(--kds-muted)] leading-relaxed">
              {error || "This link was disabled, expired, or replaced by an administrator."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDisplayToken(displayToken ?? null);
              void loadKitchenData(true);
            }}
            className="h-9 px-4 rounded-[4px] bg-[var(--kds-primary)] hover:bg-[var(--kds-primary-hover)] text-xs font-semibold text-[#FFFCF7] inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry Connection
          </button>
        </div>
        <div className="mt-6 flex items-center gap-4 text-[11px] text-[var(--kds-muted)]">
          <Link href="/terms" className="hover:text-[var(--kds-text)]">
            Terms
          </Link>
          <Link href="/privacy" className="hover:text-[var(--kds-text)]">
            Privacy
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      style={themeStyle}
      className={`flex flex-col bg-[var(--kds-bg)] text-[var(--kds-text)] transition-colors ${
        isStandalone ? "min-h-screen" : "min-h-[calc(100vh-3.5rem)]"
      }`}
    >
      <KdsHeader
        isStandalone={isStandalone}
        onOpenDisplayLinks={canManageDisplayLinks ? () => setLinksModalOpen(true) : undefined}
      />

      <main className="flex flex-1 flex-col p-5">
        <KdsTicketGrid />
      </main>

      <KdsCancelModal />

      {canManageDisplayLinks && (
        <KdsDisplayLinksModal open={linksModalOpen} onClose={() => setLinksModalOpen(false)} />
      )}

      {isStandalone && (
        <footer className="px-5 py-3 border-t border-[var(--kds-divider)] flex items-center justify-between text-[11px] text-[var(--kds-muted)]">
          <span>RestroInn Kitchen Display</span>
          <div className="flex items-center gap-4">
            <Link href="/terms" className="hover:text-[var(--kds-text)]">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-[var(--kds-text)]">
              Privacy
            </Link>
          </div>
        </footer>
      )}
    </div>
  );
};
