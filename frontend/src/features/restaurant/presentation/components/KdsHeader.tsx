"use client";

import React, { useState } from "react";
import {
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  RefreshCw,
  Monitor,
} from "lucide-react";
import { useRestaurantKdsStore } from "../../state/restaurant-kds.store";

export const KdsHeader: React.FC<{ onOpenDisplayLinks?: () => void }> = ({
  onOpenDisplayLinks,
}) => {
  const tickets = useRestaurantKdsStore((s) => s.tickets);
  const servedTickets = useRestaurantKdsStore((s) => s.servedTickets);
  const stations = useRestaurantKdsStore((s) => s.stations);
  const floors = useRestaurantKdsStore((s) => s.floors);
  const displayConfig = useRestaurantKdsStore((s) => s.displayConfig);
  const error = useRestaurantKdsStore((s) => s.error);

  const selectedStationId = useRestaurantKdsStore((s) => s.selectedStationId);
  const setSelectedStationId = useRestaurantKdsStore((s) => s.setSelectedStationId);
  const selectedFloorId = useRestaurantKdsStore((s) => s.selectedFloorId);
  const setSelectedFloorId = useRestaurantKdsStore((s) => s.setSelectedFloorId);
  const selectedOrderType = useRestaurantKdsStore((s) => s.selectedOrderType);
  const setSelectedOrderType = useRestaurantKdsStore((s) => s.setSelectedOrderType);

  const soundEnabled = useRestaurantKdsStore((s) => s.soundEnabled);
  const setSoundEnabled = useRestaurantKdsStore((s) => s.setSoundEnabled);
  const activeTab = useRestaurantKdsStore((s) => s.activeTab);
  const setActiveTab = useRestaurantKdsStore((s) => s.setActiveTab);
  const loadKitchenData = useRestaurantKdsStore((s) => s.loadKitchenData);
  const isLoading = useRestaurantKdsStore((s) => s.isLoading);

  const [isFullscreen, setIsFullscreen] = useState(false);

  const activeCount = React.useMemo(() => {
    if (selectedStationId !== "ALL") {
      return tickets.filter((t) => t.stationId === selectedStationId).length;
    }
    return new Set(
      tickets.map((t) => `${t.order?.id || t.order?.orderNumber || t.id}_R${t.round?.roundNumber || 1}`)
    ).size;
  }, [tickets, selectedStationId]);

  const servedCount = React.useMemo(() => {
    if (selectedStationId !== "ALL") {
      return servedTickets.filter((t) => t.stationId === selectedStationId).length;
    }
    return new Set(
      servedTickets.map(
        (t) => `${t.order?.id || t.order?.orderNumber || t.id}_R${t.round?.roundNumber || 1}`
      )
    ).size;
  }, [servedTickets, selectedStationId]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement
        .requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(() => {});
    } else {
      document
        .exitFullscreen()
        .then(() => setIsFullscreen(false))
        .catch(() => {});
    }
  };

  const isStationLocked = Boolean(displayConfig?.stationId);

  return (
    <header className="rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 select-none">
      {/* Left: Standalone Identity + Active / Served Switcher + Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        {displayConfig && (
          <div className="flex items-center gap-3 pr-4 border-r border-[#D8CEC1]">
            <div className="leading-tight">
              <div className="text-sm font-semibold text-[#292320]">{displayConfig.label}</div>
              <div className="text-[11px] text-[#71675E]">
                {displayConfig.businessName} &middot; {displayConfig.branchName}
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#71675E]">
              <span
                className={`h-2 w-2 rounded-full ${error ? "bg-[#946000]" : "bg-[#28634B]"}`}
              />
              <span>{error ? "Reconnecting" : "Live"}</span>
            </span>
          </div>
        )}

        <div className="inline-flex items-center border border-[#D8CEC1] rounded-sm bg-[#F7F3EC] p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab("ACTIVE")}
            className={`h-8 px-3 rounded-sm text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
              activeTab === "ACTIVE"
                ? "bg-[#6B2837] text-[#FFFCF7]"
                : "text-[#71675E] hover:text-[#292320]"
            }`}
          >
            Active ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("SERVED")}
            className={`h-8 px-3 rounded-sm text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
              activeTab === "SERVED"
                ? "bg-[#6B2837] text-[#FFFCF7]"
                : "text-[#71675E] hover:text-[#292320]"
            }`}
          >
            Served ({servedCount})
          </button>
        </div>

        <div className="h-5 w-px bg-[#D8CEC1] hidden sm:block" />

        {isStationLocked ? (
          <span className="h-9 px-3 rounded-sm border border-[#D8CEC1] bg-[#F7F3EC] text-xs font-medium text-[#292320] inline-flex items-center">
            {displayConfig?.stationName || "Assigned Station"}
          </span>
        ) : (
          <select
            id="kds-station-filter"
            aria-label="Filter by station"
            value={selectedStationId}
            onChange={(e) => setSelectedStationId(e.target.value)}
            className="h-9 px-3 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] text-xs font-medium text-[#292320] focus:border-[#6B2837] focus:outline-none cursor-pointer"
          >
            <option value="ALL">All Stations ({stations.length})</option>
            {stations.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}

        <select
          id="kds-floor-filter"
          aria-label="Filter by floor"
          value={selectedFloorId}
          onChange={(e) => setSelectedFloorId(e.target.value)}
          className="h-9 px-3 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] text-xs font-medium text-[#292320] focus:border-[#6B2837] focus:outline-none cursor-pointer"
        >
          <option value="ALL">All Floors ({floors.length})</option>
          {floors.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>

        <div className="inline-flex items-center border border-[#D8CEC1] rounded-sm bg-[#F7F3EC] p-0.5">
          {[
            { id: "ALL", label: "All" },
            { id: "DINE_IN", label: "Dine-In" },
            { id: "TAKEAWAY", label: "Takeaway" },
            { id: "DELIVERY", label: "Delivery" },
          ].map((ot) => (
            <button
              key={ot.id}
              type="button"
              onClick={() => setSelectedOrderType(ot.id)}
              className={`h-8 px-2.5 rounded-sm text-xs font-medium transition-colors cursor-pointer ${
                selectedOrderType === ot.id
                  ? "bg-[#FFFCF7] text-[#292320] font-semibold"
                  : "text-[#71675E] hover:text-[#292320]"
              }`}
            >
              {ot.label}
            </button>
          ))}
        </div>
      </div>

      {/* Right: Utility Controls */}
      <div className="flex items-center gap-2">
        {onOpenDisplayLinks && (
          <button
            type="button"
            onClick={onOpenDisplayLinks}
            className="h-9 px-3 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F2ECE2] text-[#292320] text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
            title="Generate standalone kitchen display links"
          >
            <Monitor className="h-3.5 w-3.5 text-[#71675E]" />
            <span>Display Links</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setSoundEnabled(!soundEnabled)}
          aria-label={soundEnabled ? "Mute audio chimes" : "Enable audio chimes"}
          title={soundEnabled ? "Sound On" : "Muted"}
          className={`h-9 px-3 rounded-sm border transition-colors inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
            soundEnabled
              ? "border-[#D8CEC1] bg-[#FFFCF7] text-[#292320] hover:bg-[#F2ECE2]"
              : "border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E] hover:text-[#292320]"
          }`}
        >
          {soundEnabled ? (
            <Volume2 className="h-3.5 w-3.5 text-[#292320]" />
          ) : (
            <VolumeX className="h-3.5 w-3.5 text-[#B33432]" />
          )}
          <span className="hidden sm:inline">{soundEnabled ? "Sound" : "Muted"}</span>
        </button>

        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label="Toggle fullscreen"
          title="Toggle fullscreen"
          className="h-9 w-9 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F2ECE2] text-[#292320] flex items-center justify-center transition-colors cursor-pointer"
        >
          {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => void loadKitchenData(false)}
          aria-label="Refresh kitchen orders"
          title="Sync"
          className="h-9 w-9 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F2ECE2] text-[#71675E] hover:text-[#292320] flex items-center justify-center transition-colors cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
        </button>
      </div>
    </header>
  );
};
