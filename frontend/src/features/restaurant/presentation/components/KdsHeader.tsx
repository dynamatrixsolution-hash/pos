"use client";

import React, { useState } from "react";
import { Volume2, VolumeX, Maximize2, Minimize2, RefreshCw, Monitor } from "lucide-react";
import { useRestaurantKdsStore } from "../../state/restaurant-kds.store";

const ORDER_TYPES = [
  { id: "ALL", label: "All Types" },
  { id: "DINE_IN", label: "Dine-In" },
  { id: "TAKEAWAY", label: "Takeaway" },
  { id: "DELIVERY", label: "Delivery" },
];

function countRounds(
  list: { id: string; order?: { id?: string; orderNumber?: string }; round?: { roundNumber: number } }[]
) {
  return new Set(
    list.map((t) => `${t.order?.id || t.order?.orderNumber || t.id}_R${t.round?.roundNumber || 1}`)
  ).size;
}

export const KdsHeader: React.FC<{
  isStandalone?: boolean;
  onOpenDisplayLinks?: () => void;
}> = ({ isStandalone = false, onOpenDisplayLinks }) => {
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

  const activeCount = React.useMemo(
    () =>
      selectedStationId !== "ALL"
        ? tickets.filter((t) => t.stationId === selectedStationId).length
        : countRounds(tickets),
    [tickets, selectedStationId]
  );

  const servedCount = React.useMemo(
    () =>
      selectedStationId !== "ALL"
        ? servedTickets.filter((t) => t.stationId === selectedStationId).length
        : countRounds(servedTickets),
    [servedTickets, selectedStationId]
  );

  const toggleFullscreen = () => {
    const action = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen();
    action.then(() => setIsFullscreen(Boolean(document.fullscreenElement))).catch(() => {});
  };

  const isStationLocked = Boolean(displayConfig?.stationId);

  const selectClass =
    "h-8 px-2.5 rounded-[4px] border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F7F3EC] text-xs font-medium text-[#292320] focus:border-[#6B2837] focus:outline-none cursor-pointer transition-colors";

  const iconBtnClass =
    "h-8 w-8 rounded-[4px] border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F7F3EC] inline-flex items-center justify-center text-[#71675E] hover:text-[#292320] transition-colors cursor-pointer";

  return (
    <header
      className={`bg-[#FFFCF7] border-b border-[#D8CEC1] px-5 py-3 flex flex-wrap items-center justify-between gap-4 select-none ${
        isStandalone ? "" : ""
      }`}
    >
      {/* Left: Brand / Display Identity + Active/Served Switcher */}
      <div className="flex items-center gap-4 flex-wrap">
        {displayConfig ? (
          <div className="flex items-center gap-3 pr-4 border-r border-[#E5DCCF]">
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold text-[#292320] capitalize">
                  {displayConfig.label}
                </h1>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#71675E]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      error ? "bg-[#946000]" : "bg-[#28634B]"
                    }`}
                  />
                  {error ? "Reconnecting" : "Live"}
                </span>
              </div>
              <p className="text-[11px] text-[#71675E]">
                {displayConfig.branchName}
                {isStationLocked && displayConfig.stationName ? ` · ${displayConfig.stationName}` : ""}
              </p>
            </div>
          </div>
        ) : (
          <div className="pr-4 border-r border-[#E5DCCF]">
            <h1 className="text-sm font-bold text-[#292320]">Kitchen Display</h1>
          </div>
        )}

        {/* Active / Served Segmented Control */}
        <div className="inline-flex items-center rounded-[4px] bg-[#EEE7DD] p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab("ACTIVE")}
            className={`h-7 px-3 rounded-[3px] text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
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
            className={`h-7 px-3 rounded-[3px] text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
              activeTab === "SERVED"
                ? "bg-[#6B2837] text-[#FFFCF7]"
                : "text-[#71675E] hover:text-[#292320]"
            }`}
          >
            Served ({servedCount})
          </button>
        </div>
      </div>

      {/* Right: Filters + Controls */}
      <div className="flex items-center gap-2 flex-wrap">
        {!isStationLocked && stations.length > 1 && (
          <select
            aria-label="Filter by station"
            value={selectedStationId}
            onChange={(e) => setSelectedStationId(e.target.value)}
            className={selectClass}
          >
            <option value="ALL">All Stations ({stations.length})</option>
            {stations.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}

        {floors.length > 1 && (
          <select
            aria-label="Filter by floor"
            value={selectedFloorId}
            onChange={(e) => setSelectedFloorId(e.target.value)}
            className={selectClass}
          >
            <option value="ALL">All Floors ({floors.length})</option>
            {floors.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="Filter by order type"
          value={selectedOrderType}
          onChange={(e) => setSelectedOrderType(e.target.value)}
          className={selectClass}
        >
          {ORDER_TYPES.map((ot) => (
            <option key={ot.id} value={ot.id}>
              {ot.label}
            </option>
          ))}
        </select>

        <div className="h-5 w-px bg-[#E5DCCF] mx-1 hidden sm:block" />

        {onOpenDisplayLinks && (
          <button
            type="button"
            onClick={onOpenDisplayLinks}
            className="h-8 px-3 rounded-[4px] border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F7F3EC] text-xs font-semibold text-[#292320] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Monitor className="h-3.5 w-3.5 text-[#6B2837]" />
            Display Links
          </button>
        )}

        <button
          type="button"
          onClick={() => setSoundEnabled(!soundEnabled)}
          aria-label={soundEnabled ? "Mute new order sound" : "Enable new order sound"}
          title={soundEnabled ? "Sound on" : "Muted"}
          className={iconBtnClass}
        >
          {soundEnabled ? (
            <Volume2 className="h-3.5 w-3.5 text-[#292320]" />
          ) : (
            <VolumeX className="h-3.5 w-3.5 text-[#B33432]" />
          )}
        </button>

        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label="Toggle fullscreen"
          title="Fullscreen"
          className={iconBtnClass}
        >
          {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => void loadKitchenData(false)}
          aria-label="Refresh orders"
          title="Refresh"
          className={iconBtnClass}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
        </button>
      </div>
    </header>
  );
};
