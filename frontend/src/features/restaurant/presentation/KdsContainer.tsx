"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { ShieldAlert, RefreshCw } from "lucide-react";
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
      <div className="min-h-screen bg-[#F7F3EC] p-3 space-y-3">
        <div className="h-11 w-full animate-pulse rounded-md bg-[#EEE7DD]" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="h-64 animate-pulse rounded-lg bg-[#EEE7DD]" />
          <div className="h-64 animate-pulse rounded-lg bg-[#EEE7DD]" />
          <div className="h-64 animate-pulse rounded-lg bg-[#EEE7DD]" />
        </div>
      </div>
    );
  }

  if (isStandalone && (displayErrorStatus === 401 || displayErrorStatus === 403)) {
    return (
      <div className="min-h-screen bg-[#F7F3EC] text-[#292320] flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md rounded-lg border border-[#D8CEC1] bg-[#FFFCF7] p-6 text-center space-y-3">
          <div className="mx-auto h-10 w-10 rounded-md border border-[#E9B6B7] bg-[#FAEAEC] text-[#B33432] flex items-center justify-center">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h1 className="text-base font-bold text-[#292320]">Kitchen Display Unavailable</h1>
          <p className="text-xs text-[#71675E]">
            {error || "This kitchen display link is disabled, expired, or has been rotated by an administrator."}
          </p>
          <button
            type="button"
            onClick={() => {
              setDisplayToken(displayToken ?? null);
              void loadKitchenData(true);
            }}
            className="h-8 px-3 rounded-md border border-[#D8CEC1] bg-[#F7F3EC] hover:bg-[#EEE7DD] text-xs font-semibold text-[#292320] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry Connection</span>
          </button>
        </div>
        <div className="mt-6 flex items-center gap-3 text-[11px] text-[#71675E]">
          <Link href="/terms" className="hover:text-[#292320] underline">
            Terms
          </Link>
          <span>&middot;</span>
          <Link href="/privacy" className="hover:text-[#292320] underline">
            Privacy
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`space-y-2.5 p-2.5 sm:p-3 bg-[#F7F3EC] text-[#292320] ${
        isStandalone ? "min-h-screen flex flex-col" : "min-h-[calc(100vh-3.5rem)]"
      }`}
    >
      <KdsHeader
        onOpenDisplayLinks={canManageDisplayLinks ? () => setLinksModalOpen(true) : undefined}
      />
      <div className={isStandalone ? "flex-1" : ""}>
        <KdsTicketGrid />
      </div>
      <KdsCancelModal />
      {canManageDisplayLinks && (
        <KdsDisplayLinksModal open={linksModalOpen} onClose={() => setLinksModalOpen(false)} />
      )}
      {isStandalone && (
        <footer className="pt-2 border-t border-[#D8CEC1] flex items-center justify-between text-[11px] text-[#71675E]">
          <span>RestroInn Kitchen Display</span>
          <div className="flex items-center gap-3">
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
