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

export const KdsContainer: React.FC<KdsContainerProps> = ({ displayToken }) => {
  const setDisplayToken = useRestaurantKdsStore((s) => s.setDisplayToken);
  const loadKitchenData = useRestaurantKdsStore((s) => s.loadKitchenData);
  const hasLoadedOnce = useRestaurantKdsStore((s) => s.hasLoadedOnce);
  const displayErrorStatus = useRestaurantKdsStore((s) => s.displayErrorStatus);
  const error = useRestaurantKdsStore((s) => s.error);

  const [linksModalOpen, setLinksModalOpen] = useState(false);
  const isStandalone = Boolean(displayToken);
  const { data: session } = useSession();
  const userRole = String((session?.user as any)?.role || "").toUpperCase();
  const canManageDisplayLinks =
    !isStandalone && ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN"].includes(userRole);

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

  // 3-second visibility-aware poll for tickets only (avoids re-fetching static stations/floors)
  useVisibilityPolling(() => loadKitchenData(false), 3000, {
    enabled: !(isStandalone && (displayErrorStatus === 401 || displayErrorStatus === 403)),
  });

  if (isStandalone && !hasLoadedOnce) {
    return (
      <div className="min-h-screen bg-[#F7F3EC] p-5 space-y-5">
        <div className="flex items-center gap-6 border-b border-[#E5DCCF] pb-4">
          <div className="h-9 w-40 animate-pulse rounded-md bg-[#EEE7DD]" />
          <div className="h-8 w-48 animate-pulse rounded-md bg-[#EEE7DD]" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-56 animate-pulse rounded-md bg-[#EEE7DD]" />
          ))}
        </div>
      </div>
    );
  }

  if (isStandalone && (displayErrorStatus === 401 || displayErrorStatus === 403)) {
    return (
      <div className="min-h-screen bg-[#F7F3EC] text-[#292320] flex flex-col items-center justify-center p-5 text-center">
        <h1 className="text-base font-semibold text-[#292320]">Kitchen display unavailable</h1>
        <p className="mt-1.5 max-w-sm text-xs text-[#71675E] leading-relaxed">
          {error || "This link was disabled, expired, or replaced by an administrator."}
        </p>
        <button
          type="button"
          onClick={() => {
            setDisplayToken(displayToken ?? null);
            void loadKitchenData(true);
          }}
          className="mt-5 h-9 px-4 rounded-md bg-[#EEE7DD] hover:bg-[#E3D9CB] text-xs font-medium text-[#292320] inline-flex items-center gap-2 cursor-pointer transition-colors"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Try again
        </button>
        <div className="mt-10 flex items-center gap-4 text-[11px] text-[#71675E]">
          <Link href="/terms" className="hover:text-[#292320]">
            Terms
          </Link>
          <Link href="/privacy" className="hover:text-[#292320]">
            Privacy
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col gap-5 p-5 bg-[#F7F3EC] text-[#292320] ${
        isStandalone ? "min-h-screen" : "min-h-[calc(100vh-3.5rem)]"
      }`}
    >
      <KdsHeader
        onOpenDisplayLinks={canManageDisplayLinks ? () => setLinksModalOpen(true) : undefined}
      />
      <main className="flex flex-1 flex-col">
        <KdsTicketGrid />
      </main>
      <KdsCancelModal />
      {canManageDisplayLinks && (
        <KdsDisplayLinksModal open={linksModalOpen} onClose={() => setLinksModalOpen(false)} />
      )}
      {isStandalone && (
        <footer className="flex items-center justify-between text-[11px] text-[#71675E]">
          <span>RestroInn Kitchen Display</span>
          <div className="flex items-center gap-4">
            <Link href="/terms" className="hover:text-[#292320]">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-[#292320]">
              Privacy
            </Link>
          </div>
        </footer>
      )}
    </div>
  );
};
