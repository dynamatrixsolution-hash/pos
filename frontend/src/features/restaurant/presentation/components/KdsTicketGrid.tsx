"use client";

import React, { useMemo } from "react";
import {
  Clock,
  UtensilsCrossed,
  RotateCcw,
  X,
} from "lucide-react";
import {
  useRestaurantKdsStore,
  KitchenTicketItem,
  TicketLineItem,
} from "../../state/restaurant-kds.store";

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

  return {
    display,
    isDelayed: totalMins >= 15,
    isWarning: totalMins >= 8 && totalMins < 15,
  };
}

/** Strips internal system routing tags like [DINE-IN] so chefs only see real notes & parcel tags. */
function parseLineNote(raw?: string | null): { isParcel: boolean; cleanNote: string } {
  if (!raw) return { isParcel: false, cleanNote: "" };
  const isParcel = /\b(TAKEAWAY|PARCEL)\b/i.test(raw);
  const cleanNote = raw
    .replace(/\[(DINE-IN|TAKEAWAY|DELIVERY|PARCEL)\]/gi, "")
    .trim();
  return { isParcel, cleanNote };
}

const LINE_STATUS_META = {
  QUEUED: { label: "New", dot: "bg-[#71675E]", text: "text-[#71675E]" },
  PREPARING: { label: "Cooking", dot: "bg-[#946000]", text: "text-[#946000]" },
  READY: { label: "Ready", dot: "bg-[#28634B]", text: "text-[#28634B]" },
  SERVED: { label: "Served", dot: "bg-[#71675E]", text: "text-[#71675E]" },
  CANCELLED: { label: "Cancelled", dot: "bg-[#B33432]", text: "text-[#B33432]" },
} as const;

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

  const canUpdateStatus = displayConfig ? displayConfig.canUpdateStatus : true;
  const canCancelLine = displayConfig ? displayConfig.canCancelLine : true;
  const canCancelOrder = displayConfig ? displayConfig.canCancelOrder : true;

  const currentList = activeTab === "ACTIVE" ? tickets : servedTickets;

  const filteredTickets = useMemo(() => {
    return currentList.filter((t) => {
      if (selectedStationId !== "ALL" && t.stationId !== selectedStationId) return false;
      if (selectedFloorId !== "ALL" && t.order?.table?.floor?.id !== selectedFloorId) return false;
      if (selectedOrderType !== "ALL" && t.order?.orderType !== selectedOrderType) return false;
      return true;
    });
  }, [currentList, selectedStationId, selectedFloorId, selectedOrderType]);

  const groupedRounds = useMemo(() => {
    if (selectedStationId !== "ALL") {
      return filteredTickets.map((t) => ({
        key: t.id,
        isConsolidated: false,
        primaryTicket: t,
        tickets: [t],
        allLines: (t.lines || []).map((l) => ({
          ...l,
          stationName: t.station?.name || "Kitchen",
          ticketId: t.id,
        })),
        status: t.status,
        createdAt: t.createdAt,
      }));
    }

    const groupsMap = new Map<
      string,
      {
        key: string;
        isConsolidated: boolean;
        primaryTicket: KitchenTicketItem;
        tickets: KitchenTicketItem[];
        allLines: Array<TicketLineItem & { stationName: string; ticketId: string }>;
        status: "QUEUED" | "PREPARING" | "READY" | "SERVED" | "CANCELLED";
        createdAt: string;
      }
    >();

    for (const ticket of filteredTickets) {
      const orderId = ticket.order?.id || ticket.order?.orderNumber || ticket.id;
      const roundNum = ticket.round?.roundNumber || 1;
      const groupKey = `${orderId}_R${roundNum}`;

      const linesWithStation = (ticket.lines || []).map((l) => ({
        ...l,
        stationName: ticket.station?.name || "Kitchen",
        ticketId: ticket.id,
      }));

      const existing = groupsMap.get(groupKey);
      if (!existing) {
        groupsMap.set(groupKey, {
          key: groupKey,
          isConsolidated: false,
          primaryTicket: ticket,
          tickets: [ticket],
          allLines: [...linesWithStation],
          status: ticket.status,
          createdAt: ticket.createdAt,
        });
      } else {
        existing.isConsolidated = true;
        existing.tickets.push(ticket);
        existing.allLines.push(...linesWithStation);
        if (new Date(ticket.createdAt).getTime() < new Date(existing.createdAt).getTime()) {
          existing.createdAt = ticket.createdAt;
        }
      }
    }

    for (const group of groupsMap.values()) {
      if (group.tickets.length > 1) {
        const statuses = group.tickets.map((t) => t.status);
        if (statuses.every((s) => s === "SERVED")) group.status = "SERVED";
        else if (statuses.every((s) => s === "READY" || s === "SERVED")) group.status = "READY";
        else if (statuses.some((s) => s === "PREPARING" || s === "READY")) group.status = "PREPARING";
        else group.status = "QUEUED";
      }
    }

    return Array.from(groupsMap.values());
  }, [filteredTickets, selectedStationId]);

  if (groupedRounds.length === 0) {
    return (
      <div className="py-16 px-5 text-center rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] space-y-2">
        <UtensilsCrossed className="h-6 w-6 text-[#71675E]/50 mx-auto" />
        <h3 className="text-sm font-semibold text-[#292320]">
          {activeTab === "ACTIVE" ? "No Active Kitchen Orders" : "No Served Orders"}
        </h3>
        <p className="text-xs text-[#71675E]">
          {activeTab === "ACTIVE"
            ? "New dine-in, takeaway, and delivery orders will appear here automatically."
            : "Completed order rounds will appear here."}
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
      {groupedRounds.map((group) => {
        const ticket = group.primaryTicket;
        const timeInfo = formatElapsedTime(group.createdAt, now);
        const isQueued = group.status === "QUEUED";
        const isPreparing = group.status === "PREPARING";
        const isReady = group.status === "READY";
        const isServed = group.status === "SERVED";

        const isDelayed = activeTab === "ACTIVE" && !isServed && timeInfo.isDelayed;
        const isWarning = activeTab === "ACTIVE" && !isServed && timeInfo.isWarning;

        const orderType = ticket.order?.orderType;
        const tableName = ticket.order?.table?.tableNumber;
        const destinationLabel =
          orderType === "DINE_IN"
            ? tableName
              ? `Table ${tableName}`
              : "Counter Dine-In"
            : orderType === "BAR_WALK_IN"
            ? "Counter Dine-In"
            : orderType === "TAKEAWAY"
            ? "Takeaway"
            : "Delivery";

        const shortTicketDisplay = (() => {
          const ref = ticket.order?.orderNumber || ticket.ticketNumber || ticket.id;
          const parts = ref.split("-");
          return `#${parts[parts.length - 1] || ref.slice(0, 6)}`;
        })();

        const advanceGroupStatus = (newStatus: "PREPARING" | "READY" | "SERVED") => {
          for (const t of group.tickets) {
            void updateTicketStatus(t.id, newStatus);
          }
        };

        const topAccent = isDelayed
          ? "border-t-2 border-t-[#B33432]"
          : isReady
          ? "border-t-2 border-t-[#28634B]"
          : isPreparing
          ? "border-t-2 border-t-[#946000]"
          : "";

        const activeItemCount = group.allLines.filter((l) => l.status !== "CANCELLED").length;

        return (
          <article
            key={group.key}
            className={`rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] flex flex-col justify-between ${topAccent}`}
          >
            {/* Ticket Header */}
            <div className="px-5 py-4 border-b border-[#EAE2D6] flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-sm font-bold text-[#292320] truncate">
                    {destinationLabel}
                  </h3>
                  <span className="text-[11px] font-mono text-[#71675E] tabular-nums shrink-0">
                    {shortTicketDisplay}
                  </span>
                  <span className="text-[10px] font-semibold text-[#71675E] border border-[#D8CEC1] px-1.5 py-0.5 rounded-sm shrink-0">
                    R{ticket.round?.roundNumber || 1}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-[#71675E]">
                  <span className="truncate">
                    {group.isConsolidated && group.tickets.length > 1
                      ? `${group.tickets.length} Stations`
                      : ticket.station?.name || "Main Kitchen"}
                  </span>
                  <span>&middot;</span>
                  <span className="tabular-nums shrink-0">
                    {activeItemCount} {activeItemCount === 1 ? "item" : "items"}
                  </span>
                </div>
              </div>

              {isServed ? (
                <span className="text-xs font-semibold text-[#28634B] shrink-0">
                  Served
                </span>
              ) : (
                <span
                  className={`inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums shrink-0 ${
                    isDelayed
                      ? "text-[#B33432]"
                      : isWarning
                      ? "text-[#946000]"
                      : "text-[#292320]"
                  }`}
                  title={`Ordered at ${new Date(group.createdAt).toLocaleTimeString()}`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  {timeInfo.display}
                </span>
              )}
            </div>

            {/* Dish Lines */}
            <div className="divide-y divide-[#EAE2D6] flex-1">
              {group.allLines.map((line) => {
                const status = (line.status || "QUEUED") as keyof typeof LINE_STATUS_META;
                const statusMeta = LINE_STATUS_META[status] || LINE_STATUS_META.QUEUED;
                const isLineQueued = status === "QUEUED";
                const isLinePreparing = status === "PREPARING";
                const isLineReady = status === "READY";
                const isLineServed = status === "SERVED";
                const isLineCancelled = status === "CANCELLED";
                const isLineBusy = Boolean(updatingLineIds[line.id]);
                const { isParcel, cleanNote } = parseLineNote(line.notes);

                return (
                  <div
                    key={`${line.ticketId}_${line.id}`}
                    className={`px-5 py-3.5 flex items-start justify-between gap-3 ${
                      isLineCancelled ? "opacity-45" : ""
                    }`}
                  >
                    {/* Left: Qty + Item Name + Subtle Meta */}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className="font-mono font-bold text-[#292320] text-xs tabular-nums shrink-0">
                          {line.quantity}&times;
                        </span>
                        <span
                          className={`text-xs font-semibold leading-snug ${
                            isLineCancelled || isLineServed
                              ? "line-through text-[#71675E]"
                              : "text-[#292320]"
                          }`}
                        >
                          {line.itemName}
                        </span>
                      </div>

                      <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 text-[11px]">
                        <span className={`inline-flex items-center gap-1.5 font-medium ${statusMeta.text}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
                          {statusMeta.label}
                        </span>

                        {isParcel && orderType === "DINE_IN" && (
                          <span className="text-[#292320] font-medium">Parcel</span>
                        )}

                        {group.isConsolidated && group.tickets.length > 1 && (
                          <span className="text-[#71675E]">{line.stationName}</span>
                        )}

                        {line.modifiersSnapshot?.map((mod: any, mIdx: number) => (
                          <span key={mIdx} className="text-[#71675E]">
                            + {mod.optionName || mod.name}
                          </span>
                        ))}
                      </div>

                      {cleanNote && (
                        <p className="text-[11px] text-[#71675E] italic leading-snug">
                          Note: {cleanNote}
                        </p>
                      )}
                    </div>

                    {/* Right: Clean Single-Tap Controls */}
                    {!isLineCancelled && !isServed && (canUpdateStatus || canCancelLine) && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {canUpdateStatus && isLineQueued && (
                          <button
                            type="button"
                            disabled={isLineBusy}
                            onClick={() => void updateLineStatus(line.ticketId, line.id, "PREPARING")}
                            className="h-8 px-2.5 rounded-sm bg-[#6B2837] hover:bg-[#541E2A] disabled:opacity-50 text-[#FFFCF7] text-xs font-medium cursor-pointer transition-colors"
                          >
                            {isLineBusy ? "..." : "Start"}
                          </button>
                        )}
                        {canUpdateStatus && isLinePreparing && (
                          <button
                            type="button"
                            disabled={isLineBusy}
                            onClick={() => void updateLineStatus(line.ticketId, line.id, "READY")}
                            className="h-8 px-2.5 rounded-sm border border-[#292320] bg-[#292320] hover:bg-[#3F3733] disabled:opacity-50 text-[#FFFCF7] text-xs font-medium cursor-pointer transition-colors"
                          >
                            {isLineBusy ? "..." : "Ready"}
                          </button>
                        )}
                        {canUpdateStatus && isLineReady && (
                          <button
                            type="button"
                            disabled={isLineBusy}
                            onClick={() => void updateLineStatus(line.ticketId, line.id, "SERVED")}
                            className="h-8 px-2.5 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F2ECE2] disabled:opacity-50 text-[#292320] text-xs font-medium cursor-pointer transition-colors"
                          >
                            {isLineBusy ? "..." : "Serve"}
                          </button>
                        )}
                        {canUpdateStatus && isLineServed && (
                          <button
                            type="button"
                            disabled={isLineBusy}
                            onClick={() => void updateLineStatus(line.ticketId, line.id, "READY")}
                            className="h-8 px-2.5 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F2ECE2] disabled:opacity-50 text-[#71675E] text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                            title="Move item back to Ready"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Undo</span>
                          </button>
                        )}

                        {canCancelLine && !isLineServed && (
                          <button
                            type="button"
                            disabled={isLineBusy}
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
                            title={`Cancel ${line.itemName}`}
                            className="h-8 w-8 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:border-[#B33432] hover:text-[#B33432] disabled:opacity-50 text-[#71675E] flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Bottom Bulk Footer */}
            {(canUpdateStatus || (canCancelOrder && activeTab === "ACTIVE" && ticket.order?.id)) && (
              <div className="px-5 py-3.5 border-t border-[#EAE2D6] bg-[#FAF6F0] flex items-center justify-between gap-2.5 shrink-0">
                {canCancelOrder && activeTab === "ACTIVE" && ticket.order?.id && (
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
                    className="h-9 px-3 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:border-[#B33432] hover:text-[#B33432] text-[#71675E] text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                    title="Cancel entire order from kitchen"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Cancel</span>
                  </button>
                )}

                {canUpdateStatus && isQueued && (
                  <button
                    type="button"
                    onClick={() => advanceGroupStatus("PREPARING")}
                    className="flex-1 h-9 px-4 rounded-sm bg-[#6B2837] hover:bg-[#541E2A] text-[#FFFCF7] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Start All
                  </button>
                )}

                {canUpdateStatus && isPreparing && (
                  <button
                    type="button"
                    onClick={() => advanceGroupStatus("READY")}
                    className="flex-1 h-9 px-4 rounded-sm bg-[#292320] hover:bg-[#3F3733] text-[#FFFCF7] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Mark All Ready
                  </button>
                )}

                {canUpdateStatus && isReady && (
                  <button
                    type="button"
                    onClick={() => advanceGroupStatus("SERVED")}
                    className="flex-1 h-9 px-4 rounded-sm border border-[#292320] bg-[#FFFCF7] hover:bg-[#292320] hover:text-[#FFFCF7] text-[#292320] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Serve All
                  </button>
                )}

                {canUpdateStatus && isServed && (
                  <button
                    type="button"
                    onClick={() => advanceGroupStatus("READY")}
                    className="flex-1 h-9 px-4 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F2ECE2] text-[#292320] text-xs font-medium transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Recall to Ready</span>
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
