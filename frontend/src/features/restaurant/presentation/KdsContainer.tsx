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
      <div className="min-h-screen bg-[#F7F3EC] p-5 space-y-5">
        <div className="h-14 w-full animate-pulse rounded-sm bg-[#EEE7DD]" />
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
          <div className="h-64 animate-pulse rounded-sm bg-[#EEE7DD]" />
          <div className="h-64 animate-pulse rounded-sm bg-[#EEE7DD]" />
          <div className="h-64 animate-pulse rounded-sm bg-[#EEE7DD]" />
        </div>
      </div>
    );
  }

  if (isStandalone && (displayErrorStatus === 401 || displayErrorStatus === 403)) {
    return (
      <div className="min-h-screen bg-[#F7F3EC] text-[#292320] flex flex-col items-center justify-center p-5">
        <div className="w-full max-w-md rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] p-6 text-center space-y-4">
          <div className="mx-auto h-10 w-10 rounded-sm border border-[#D8CEC1] bg-[#F7F3EC] text-[#B33432] flex items-center justify-center">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-base font-semibold text-[#292320]">Kitchen Display Unavailable</h1>
            <p className="text-xs text-[#71675E] leading-relaxed">
              {error || "This kitchen display link is disabled, expired, or has been rotated by an administrator."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDisplayToken(displayToken ?? null);
              void loadKitchenData(true);
            }}
            className="h-9 px-4 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F2ECE2] text-xs font-semibold text-[#292320] inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry Connection</span>
          </button>
        </div>
        <div className="mt-6 flex items-center gap-3 text-xs text-[#71675E]">
          <Link href="/terms" className="hover:text-[#292320]">
            Terms
          </Link>
          <span>&middot;</span>
          <Link href="/privacy" className="hover:text-[#292320]">
            Privacy
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`p-5 space-y-5 bg-[#F7F3EC] text-[#292320] ${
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
        <footer className="pt-4 border-t border-[#D8CEC1] flex items-center justify-between text-xs text-[#71675E]">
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
