"use client";

import React, { useEffect, useState } from "react";
import {
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  RefreshCw,
  Monitor,
  Moon,
  Sun,
} from "lucide-react";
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

function formatClock(date: Date): string {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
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
  const theme = useRestaurantKdsStore((s) => s.theme);
  const toggleTheme = useRestaurantKdsStore((s) => s.toggleTheme);
  const activeTab = useRestaurantKdsStore((s) => s.activeTab);
  const setActiveTab = useRestaurantKdsStore((s) => s.setActiveTab);
  const loadKitchenData = useRestaurantKdsStore((s) => s.loadKitchenData);
  const isLoading = useRestaurantKdsStore((s) => s.isLoading);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [clockText, setClockText] = useState<string>("");

  useEffect(() => {
    if (!isStandalone) return;
    setClockText(formatClock(new Date()));
    const timer = setInterval(() => setClockText(formatClock(new Date())), 15_000);
    return () => clearInterval(timer);
  }, [isStandalone]);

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
    "h-8 px-2.5 rounded-[4px] border border-[var(--kds-border)] bg-[var(--kds-surface)] hover:bg-[var(--kds-bg)] text-xs font-medium text-[var(--kds-text)] focus:border-[var(--kds-primary)] focus:outline-none cursor-pointer transition-colors";

  const iconBtnClass =
    "h-8 w-8 rounded-[4px] border border-[var(--kds-border)] bg-[var(--kds-surface)] hover:bg-[var(--kds-bg)] inline-flex items-center justify-center text-[var(--kds-muted)] hover:text-[var(--kds-text)] transition-colors cursor-pointer";

  return (
    <header className="bg-[var(--kds-surface)] border-b border-[var(--kds-border)] px-5 py-3 flex flex-wrap items-center justify-between gap-4 select-none">
      {/* Left: Display Identity + Active/Served Switcher */}
      <div className="flex items-center gap-4 flex-wrap">
        {displayConfig ? (
          <div className="flex items-center gap-3 pr-4 border-r border-[var(--kds-divider)]">
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold text-[var(--kds-text)] capitalize">
                  {displayConfig.label}
                </h1>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--kds-muted)]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      error ? "bg-[var(--kds-warn)]" : "bg-[var(--kds-ready)]"
                    }`}
                  />
                  {error ? "Reconnecting" : "Live"}
                </span>
                {clockText && (
                  <span className="text-[11px] font-mono text-[var(--kds-muted)] tabular-nums">
                    · {clockText}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--kds-muted)]">
                {displayConfig.branchName}
                {isStationLocked && displayConfig.stationName ? ` · ${displayConfig.stationName}` : ""}
              </p>
            </div>
          </div>
        ) : (
          <div className="pr-4 border-r border-[var(--kds-divider)]">
            <h1 className="text-sm font-bold text-[var(--kds-text)]">Kitchen Display</h1>
          </div>
        )}

        {/* Active / Served Segmented Control */}
        <div className="inline-flex items-center rounded-[4px] bg-[var(--kds-track)] p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab("ACTIVE")}
            className={`h-7 px-3 rounded-[3px] text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
              activeTab === "ACTIVE"
                ? "bg-[var(--kds-primary)] text-[#FFFCF7]"
                : "text-[var(--kds-muted)] hover:text-[var(--kds-text)]"
            }`}
          >
            Active ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("SERVED")}
            className={`h-7 px-3 rounded-[3px] text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
              activeTab === "SERVED"
                ? "bg-[var(--kds-primary)] text-[#FFFCF7]"
                : "text-[var(--kds-muted)] hover:text-[var(--kds-text)]"
            }`}
          >
            Served ({servedCount})
          </button>
        </div>
      </div>

      {/* Right: Filters + Utility Controls */}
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

        <div className="h-5 w-px bg-[var(--kds-divider)] mx-1 hidden sm:block" />

        {onOpenDisplayLinks && (
          <button
            type="button"
            onClick={onOpenDisplayLinks}
            className="h-8 px-3 rounded-[4px] border border-[var(--kds-border)] bg-[var(--kds-surface)] hover:bg-[var(--kds-bg)] text-xs font-semibold text-[var(--kds-text)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Monitor className="h-3.5 w-3.5 text-[var(--kds-primary)]" />
            Display Links
          </button>
        )}

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === "light" ? "Switch to dark espresso KDS" : "Switch to warm ivory KDS"}
          title={theme === "light" ? "Dark Espresso KDS" : "Warm Ivory KDS"}
          className={iconBtnClass}
        >
          {theme === "light" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => setSoundEnabled(!soundEnabled)}
          aria-label={soundEnabled ? "Mute new order sound" : "Enable new order sound"}
          title={soundEnabled ? "Sound on" : "Muted"}
          className={iconBtnClass}
        >
          {soundEnabled ? (
            <Volume2 className="h-3.5 w-3.5 text-[var(--kds-text)]" />
          ) : (
            <VolumeX className="h-3.5 w-3.5 text-[var(--kds-danger)]" />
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
