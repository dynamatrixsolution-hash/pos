"use client";

import React, { useMemo } from "react";
import { RotateCcw, X } from "lucide-react";
import {
  useRestaurantKdsStore,
  KitchenTicketItem,
  TicketLineItem,
} from "../../state/restaurant-kds.store";

type KdsStatus = KitchenTicketItem["status"];
type GroupLine = TicketLineItem & { stationName: string; ticketId: string };
interface TicketGroup {
  key: string;
  isConsolidated: boolean;
  primaryTicket: KitchenTicketItem;
  tickets: KitchenTicketItem[];
  allLines: GroupLine[];
  status: KdsStatus;
  createdAt: string;
}

function formatElapsedTime(isoDate: string, now: number) {
  if (!isoDate) return { display: "0s", isDelayed: false, isWarning: false };
  const totalSecs = Math.max(0, Math.floor((now - new Date(isoDate).getTime()) / 1000));
  const totalMins = Math.floor(totalSecs / 60);
  const totalHours = Math.floor(totalMins / 60);
  const totalDays = Math.floor(totalHours / 24);

  let display: string;
  if (totalDays > 0) {
    const remH = totalHours % 24;
    display = remH > 0 ? `${totalDays}d ${remH}h` : `${totalDays}d`;
  } else if (totalHours > 0) {
    const remM = totalMins % 60;
    display = remM > 0 ? `${totalHours}h ${remM}m` : `${totalHours}h`;
  } else if (totalMins > 0) {
    display = `${totalMins}m ${(totalSecs % 60).toString().padStart(2, "0")}s`;
  } else {
    display = `${totalSecs}s`;
  }

  return { display, isDelayed: totalMins >= 15, isWarning: totalMins >= 8 && totalMins < 15 };
}

/** Strips internal routing tags like [DINE-IN] so chefs only see real notes & parcel tags. */
function parseLineNote(raw?: string | null): { isParcel: boolean; cleanNote: string } {
  if (!raw) return { isParcel: false, cleanNote: "" };
  return {
    isParcel: /\b(TAKEAWAY|PARCEL)\b/i.test(raw),
    cleanNote: raw.replace(/\[(DINE-IN|TAKEAWAY|DELIVERY|PARCEL)\]/gi, "").trim(),
  };
}

function getDestinationLabel(ticket: KitchenTicketItem): string {
  const orderType = ticket.order?.orderType;
  const tableName = ticket.order?.table?.tableNumber;
  if (orderType === "DINE_IN") return tableName ? `Table ${tableName}` : "Counter";
  if (orderType === "BAR_WALK_IN") return "Counter";
  if (orderType === "TAKEAWAY") return "Takeaway";
  return "Delivery";
}

function getShortRef(ticket: KitchenTicketItem): string {
  const ref = ticket.order?.orderNumber || ticket.ticketNumber || ticket.id;
  const parts = ref.split("-");
  return `#${parts[parts.length - 1] || ref.slice(0, 6)}`;
}

/** Consolidated status for a round split across several stations. */
function resolveGroupStatus(tickets: KitchenTicketItem[]): KdsStatus {
  const statuses = tickets.map((t) => t.status);
  if (statuses.every((s) => s === "SERVED")) return "SERVED";
  if (statuses.every((s) => s === "READY" || s === "SERVED")) return "READY";
  if (statuses.some((s) => s === "PREPARING" || s === "READY")) return "PREPARING";
  return "QUEUED";
}

const LINE_STATUS: Record<KdsStatus, { label: string; dot: string }> = {
  QUEUED: { label: "New", dot: "bg-[#D8CEC1]" },
  PREPARING: { label: "Cooking", dot: "bg-[#946000]" },
  READY: { label: "Ready", dot: "bg-[#28634B]" },
  SERVED: { label: "Served", dot: "bg-[#D8CEC1]" },
  CANCELLED: { label: "Cancelled", dot: "bg-[#B33432]" },
};

/** Next single-tap step for a dish line. */
const LINE_NEXT: Partial<Record<KdsStatus, { status: "PREPARING" | "READY" | "SERVED"; label: string }>> = {
  QUEUED: { status: "PREPARING", label: "Start" },
  PREPARING: { status: "READY", label: "Ready" },
  READY: { status: "SERVED", label: "Serve" },
};

/** Next bulk step for the whole ticket. */
const GROUP_NEXT: Partial<Record<KdsStatus, { status: "PREPARING" | "READY" | "SERVED"; label: string }>> = {
  QUEUED: { status: "PREPARING", label: "Start all" },
  PREPARING: { status: "READY", label: "Mark all ready" },
  READY: { status: "SERVED", label: "Serve all" },
};

export const KdsTicketGrid: React.FC = () => {
  const [now, setNow] = React.useState(() => Date.now());

  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const tickets = useRestaurantKdsStore((s) => s.tickets);
  const servedTickets = useRestaurantKdsStore((s) => s.servedTickets);
  const activeTab = useRestaurantKdsStore((s) => s.activeTab);
  const selectedStationId = useRestaurantKdsStore((s) => s.selectedStationId);
  const selectedFloorId = useRestaurantKdsStore((s) => s.selectedFloorId);
  const selectedOrderType = useRestaurantKdsStore((s) => s.selectedOrderType);
  const updateTicketStatus = useRestaurantKdsStore((s) => s.updateTicketStatus);
  const updateLineStatus = useRestaurantKdsStore((s) => s.updateLineStatus);
  const updatingLineIds = useRestaurantKdsStore((s) => s.updatingLineIds);
  const setCancellingTarget = useRestaurantKdsStore((s) => s.setCancellingTarget);
  const displayConfig = useRestaurantKdsStore((s) => s.displayConfig);

  const canUpdateStatus = displayConfig?.canUpdateStatus ?? true;
  const canCancelLine = displayConfig?.canCancelLine ?? true;
  const canCancelOrder = displayConfig?.canCancelOrder ?? true;

  const currentList = activeTab === "ACTIVE" ? tickets : servedTickets;

  const groupedRounds = useMemo<TicketGroup[]>(() => {
    const filtered = currentList.filter(
      (t) =>
        (selectedStationId === "ALL" || t.stationId === selectedStationId) &&
        (selectedFloorId === "ALL" || t.order?.table?.floor?.id === selectedFloorId) &&
        (selectedOrderType === "ALL" || t.order?.orderType === selectedOrderType)
    );

    const groups = new Map<string, TicketGroup>();
    for (const ticket of filtered) {
      // A single station view shows one card per ticket; "All stations" merges a round across stations.
      const key =
        selectedStationId !== "ALL"
          ? ticket.id
          : `${ticket.order?.id || ticket.order?.orderNumber || ticket.id}_R${ticket.round?.roundNumber || 1}`;
      const lines = (ticket.lines || []).map((l) => ({
        ...l,
        stationName: ticket.station?.name || "Kitchen",
        ticketId: ticket.id,
      }));

      const existing = groups.get(key);
      if (!existing) {
        groups.set(key, {
          key,
          isConsolidated: false,
          primaryTicket: ticket,
          tickets: [ticket],
          allLines: lines,
          status: ticket.status,
          createdAt: ticket.createdAt,
        });
      } else {
        existing.isConsolidated = true;
        existing.tickets.push(ticket);
        existing.allLines.push(...lines);
        if (new Date(ticket.createdAt).getTime() < new Date(existing.createdAt).getTime()) {
          existing.createdAt = ticket.createdAt;
        }
        existing.status = resolveGroupStatus(existing.tickets);
      }
    }
    return Array.from(groups.values());
  }, [currentList, selectedStationId, selectedFloorId, selectedOrderType]);

  if (groupedRounds.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center py-24 text-center">
        <p className="text-sm font-medium text-[#292320]">
          {activeTab === "ACTIVE" ? "No active orders" : "No served orders yet"}
        </p>
        <p className="mt-1 text-xs text-[#71675E]">
          {activeTab === "ACTIVE"
            ? "New orders will appear here automatically."
            : "Completed rounds will be listed here."}
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5 items-start">
      {groupedRounds.map((group) => {
        const ticket = group.primaryTicket;
        const timeInfo = formatElapsedTime(group.createdAt, now);
        const isServed = group.status === "SERVED";
        const isLive = activeTab === "ACTIVE" && !isServed;
        const destinationLabel = getDestinationLabel(ticket);
        const activeLines = group.allLines.filter((l) => l.status !== "CANCELLED").length;
        const stationLabel =
          group.isConsolidated ? `${group.tickets.length} stations` : ticket.station?.name || "Kitchen";
        const groupNext = GROUP_NEXT[group.status];
        const showCancelOrder = canCancelOrder && activeTab === "ACTIVE" && Boolean(ticket.order?.id);
        const showFooter = (canUpdateStatus && (groupNext || isServed)) || showCancelOrder;

        const timerClass = !isLive
          ? "text-[#71675E]"
          : timeInfo.isDelayed
          ? "text-[#B33432] font-semibold"
          : timeInfo.isWarning
          ? "text-[#946000] font-semibold"
          : "text-[#71675E]";

        const advanceGroup = (status: "PREPARING" | "READY" | "SERVED") => {
          for (const t of group.tickets) void updateTicketStatus(t.id, status);
        };

        return (
          <article
            key={group.key}
            className="flex flex-col rounded-md border border-[#E5DCCF] bg-[#FFFCF7]"
          >
            <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[#292320] truncate">{destinationLabel}</h3>
                <p className="mt-0.5 text-xs text-[#71675E] tabular-nums truncate">
                  {getShortRef(ticket)} · Round {ticket.round?.roundNumber || 1} · {stationLabel} ·{" "}
                  {activeLines} {activeLines === 1 ? "item" : "items"}
                </p>
              </div>
              <span
                className={`text-sm tabular-nums shrink-0 ${timerClass}`}
                title={`Ordered at ${new Date(group.createdAt).toLocaleTimeString()}`}
              >
                {isServed ? "Served" : timeInfo.display}
              </span>
            </div>

            <ul className="mx-5 border-t border-[#EFE8DE] divide-y divide-[#EFE8DE]">
              {group.allLines.map((line) => {
                const status = (line.status || "QUEUED") as KdsStatus;
                const meta = LINE_STATUS[status] || LINE_STATUS.QUEUED;
                const isCancelled = status === "CANCELLED";
                const isLineServed = status === "SERVED";
                const isBusy = Boolean(updatingLineIds[line.id]);
                const next = LINE_NEXT[status];
                const { isParcel, cleanNote } = parseLineNote(line.notes);
                const details = [
                  ...(line.modifiersSnapshot || []).map((m: any) => m.optionName || m.name).filter(Boolean),
                  isParcel && ticket.order?.orderType === "DINE_IN" ? "Parcel" : null,
                  group.isConsolidated ? line.stationName : null,
                ].filter(Boolean);
                const showActions = !isCancelled && !isServed;

                return (
                  <li
                    key={`${line.ticketId}_${line.id}`}
                    className={`flex items-start gap-3 py-3 ${isCancelled ? "opacity-50" : ""}`}
                  >
                    <span className="w-7 shrink-0 text-sm font-semibold text-[#292320] tabular-nums">
                      {line.quantity}×
                    </span>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-medium leading-snug ${
                          isCancelled || isLineServed ? "line-through text-[#71675E]" : "text-[#292320]"
                        }`}
                      >
                        {line.itemName}
                      </p>
                      {details.length > 0 && (
                        <p className="mt-0.5 text-xs text-[#71675E]">{details.join(" · ")}</p>
                      )}
                      {cleanNote && (
                        <p className="mt-1 text-xs font-medium text-[#946000]">{cleanNote}</p>
                      )}
                      <p className="mt-1 inline-flex items-center gap-1.5 text-[11px] text-[#71675E]">
                        <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                        {meta.label}
                      </p>
                    </div>

                    {showActions && (
                      <div className="flex items-center gap-1 shrink-0">
                        {canUpdateStatus && next && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void updateLineStatus(line.ticketId, line.id, next.status)}
                            className="h-8 min-w-16 px-3 rounded-md bg-[#EEE7DD] hover:bg-[#E3D9CB] disabled:opacity-50 text-xs font-medium text-[#292320] transition-colors cursor-pointer"
                          >
                            {isBusy ? "…" : next.label}
                          </button>
                        )}
                        {canUpdateStatus && isLineServed && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void updateLineStatus(line.ticketId, line.id, "READY")}
                            title="Move back to ready"
                            aria-label={`Undo serve for ${line.itemName}`}
                            className="h-8 w-8 rounded-md inline-flex items-center justify-center text-[#71675E] hover:bg-[#EEE7DD] hover:text-[#292320] disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canCancelLine && !isLineServed && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setCancellingTarget({
                                kind: "LINE",
                                ticketId: line.ticketId,
                                lineId: line.id,
                                itemName: line.itemName,
                                quantity: line.quantity,
                                tableNumber: destinationLabel,
                              })
                            }
                            aria-label={`Cancel ${line.itemName}`}
                            title="Cancel item"
                            className="h-8 w-8 rounded-md inline-flex items-center justify-center text-[#71675E] hover:bg-[#FAEAEC] hover:text-[#B33432] disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            {showFooter && (
              <div className="mt-auto flex items-center gap-2 px-5 pt-3 pb-4 border-t border-[#EFE8DE]">
                {canUpdateStatus && groupNext && (
                  <button
                    type="button"
                    onClick={() => advanceGroup(groupNext.status)}
                    className="flex-1 h-9 rounded-md bg-[#6B2837] hover:bg-[#541E2A] text-xs font-semibold text-[#FFFCF7] transition-colors cursor-pointer"
                  >
                    {groupNext.label}
                  </button>
                )}
                {canUpdateStatus && isServed && (
                  <button
                    type="button"
                    onClick={() => advanceGroup("READY")}
                    className="flex-1 h-9 rounded-md bg-[#EEE7DD] hover:bg-[#E3D9CB] text-xs font-medium text-[#292320] transition-colors cursor-pointer"
                  >
                    Recall to ready
                  </button>
                )}
                {showCancelOrder && (
                  <button
                    type="button"
                    onClick={() =>
                      setCancellingTarget({
                        kind: "ORDER",
                        ticketId: ticket.id,
                        orderId: ticket.order.id!,
                        tableNumber: destinationLabel,
                      })
                    }
                    className="h-9 px-3 rounded-md text-xs font-medium text-[#71675E] hover:bg-[#FAEAEC] hover:text-[#B33432] transition-colors cursor-pointer"
                  >
                    Cancel order
                  </button>
                )}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
};
