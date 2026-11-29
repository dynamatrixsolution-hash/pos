"use client";

import React, { useState } from "react";
import { Volume2, VolumeX, Maximize2, Minimize2, RefreshCw, Link2 } from "lucide-react";
import { useRestaurantKdsStore } from "../../state/restaurant-kds.store";

const ORDER_TYPES = [
  { id: "ALL", label: "All order types" },
  { id: "DINE_IN", label: "Dine-in" },
  { id: "TAKEAWAY", label: "Takeaway" },
  { id: "DELIVERY", label: "Delivery" },
];

const selectClass =
  "h-8 pl-2.5 pr-7 rounded-md border-0 bg-[#EEE7DD]/70 hover:bg-[#EEE7DD] text-xs font-medium text-[#292320] focus:outline-none focus-visible:ring-1 focus-visible:ring-[#6B2837] cursor-pointer transition-colors";

const iconButtonClass =
  "h-8 w-8 rounded-md inline-flex items-center justify-center text-[#71675E] hover:bg-[#EEE7DD] hover:text-[#292320] transition-colors cursor-pointer";

function countRounds(list: { id: string; order?: { id?: string; orderNumber?: string }; round?: { roundNumber: number } }[]) {
  return new Set(list.map((t) => `${t.order?.id || t.order?.orderNumber || t.id}_R${t.round?.roundNumber || 1}`)).size;
}

export const KdsHeader: React.FC<{ onOpenDisplayLinks?: () => void }> = ({ onOpenDisplayLinks }) => {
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

  const tabs = [
    { id: "ACTIVE" as const, label: "Active", count: activeCount },
    { id: "SERVED" as const, label: "Served", count: servedCount },
  ];

  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-[#E5DCCF] pb-4 select-none">
      {displayConfig && (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-base font-semibold text-[#292320] truncate capitalize">
              {displayConfig.label}
            </h1>
            <span
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${error ? "bg-[#946000]" : "bg-[#28634B]"}`}
              title={error ? "Reconnecting" : "Live"}
              aria-label={error ? "Reconnecting" : "Live"}
            />
          </div>
          <p className="text-xs text-[#71675E] truncate">
            {displayConfig.branchName}
            {isStationLocked && displayConfig.stationName ? ` · ${displayConfig.stationName}` : ""}
          </p>
        </div>
      )}

      <nav className="flex items-center gap-5" aria-label="Order view">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-pressed={isActive}
              className={`h-8 inline-flex items-center gap-1.5 border-b-2 text-sm transition-colors cursor-pointer ${
                isActive
                  ? "border-[#6B2837] text-[#292320] font-semibold"
                  : "border-transparent text-[#71675E] hover:text-[#292320]"
              }`}
            >
              {tab.label}
              <span className="text-xs font-medium text-[#71675E] tabular-nums">{tab.count}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex flex-wrap items-center gap-2">
        {!isStationLocked && (
          <select
            aria-label="Filter by station"
            value={selectedStationId}
            onChange={(e) => setSelectedStationId(e.target.value)}
            className={selectClass}
          >
            <option value="ALL">All stations</option>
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
            <option value="ALL">All floors</option>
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
      </div>

      <div className="ml-auto flex items-center gap-1">
        {onOpenDisplayLinks && (
          <button
            type="button"
            onClick={onOpenDisplayLinks}
            className="h-8 px-2.5 mr-1 rounded-md inline-flex items-center gap-1.5 text-xs font-medium text-[#292320] hover:bg-[#EEE7DD] transition-colors cursor-pointer"
          >
            <Link2 className="h-3.5 w-3.5 text-[#71675E]" />
            Display links
          </button>
        )}
        <button
          type="button"
          onClick={() => setSoundEnabled(!soundEnabled)}
          aria-label={soundEnabled ? "Mute new order sound" : "Enable new order sound"}
          title={soundEnabled ? "Sound on" : "Muted"}
          className={iconButtonClass}
        >
          {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-[#B33432]" />}
        </button>
        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label="Toggle fullscreen"
          title="Fullscreen"
          className={iconButtonClass}
        >
          {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => void loadKitchenData(false)}
          aria-label="Refresh orders"
          title="Refresh"
          className={iconButtonClass}
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
        </button>
      </div>
    </header>
  );
};
