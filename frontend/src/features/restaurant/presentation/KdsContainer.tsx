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

  useVisibilityPolling(() => loadKitchenData(false), 3000, {
    enabled: !(isStandalone && (displayErrorStatus === 401 || displayErrorStatus === 403)),
  });

  if (isStandalone && !hasLoadedOnce) {
    return (
      <div className="min-h-screen bg-[#F7F3EC] flex flex-col">
        <div className="h-16 bg-[#FFFCF7] border-b border-[#D8CEC1] px-5 flex items-center justify-between">
          <div className="h-5 w-36 animate-pulse rounded-[4px] bg-[#EEE7DD]" />
          <div className="h-8 w-52 animate-pulse rounded-[4px] bg-[#EEE7DD]" />
          <div className="h-8 w-40 animate-pulse rounded-[4px] bg-[#EEE7DD]" />
        </div>
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-60 animate-pulse rounded-[6px] bg-[#EEE7DD]" />
          ))}
        </div>
      </div>
    );
  }

  if (isStandalone && (displayErrorStatus === 401 || displayErrorStatus === 403)) {
    return (
      <div className="min-h-screen bg-[#F7F3EC] text-[#292320] flex flex-col items-center justify-center p-5 text-center">
        <div className="w-full max-w-sm rounded-[6px] border border-[#D8CEC1] bg-[#FFFCF7] p-6 space-y-4">
          <div className="space-y-1.5">
            <h1 className="text-base font-bold text-[#292320]">Kitchen Display Unavailable</h1>
            <p className="text-xs text-[#71675E] leading-relaxed">
              {error || "This link was disabled, expired, or replaced by an administrator."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDisplayToken(displayToken ?? null);
              void loadKitchenData(true);
            }}
            className="h-9 px-4 rounded-[4px] bg-[#6B2837] hover:bg-[#541E2A] text-xs font-semibold text-[#FFFCF7] inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry Connection
          </button>
        </div>
        <div className="mt-6 flex items-center gap-4 text-[11px] text-[#71675E]">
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
      className={`flex flex-col bg-[#F7F3EC] text-[#292320] ${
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
        <footer className="px-5 py-3 border-t border-[#E5DCCF] flex items-center justify-between text-[11px] text-[#71675E]">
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
