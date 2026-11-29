"use client";

import React, { useMemo } from "react";
import { Clock, RotateCcw, UtensilsCrossed, X } from "lucide-react";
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

function resolveGroupStatus(tickets: KitchenTicketItem[]): KdsStatus {
  const statuses = tickets.map((t) => t.status);
  if (statuses.every((s) => s === "SERVED")) return "SERVED";
  if (statuses.every((s) => s === "READY" || s === "SERVED")) return "READY";
  if (statuses.some((s) => s === "PREPARING" || s === "READY")) return "PREPARING";
  return "QUEUED";
}

const LINE_STATUS: Record<KdsStatus, { label: string; dot: string; text: string }> = {
  QUEUED: { label: "New", dot: "bg-[var(--kds-primary)]", text: "text-[var(--kds-muted)]" },
  PREPARING: { label: "Cooking", dot: "bg-[var(--kds-warn)]", text: "text-[var(--kds-warn)]" },
  READY: { label: "Ready", dot: "bg-[var(--kds-ready)]", text: "text-[var(--kds-ready)]" },
  SERVED: { label: "Served", dot: "bg-[var(--kds-muted)]", text: "text-[var(--kds-muted)]" },
  CANCELLED: { label: "Cancelled", dot: "bg-[var(--kds-danger)]", text: "text-[var(--kds-danger)]" },
};

const LINE_NEXT: Partial<Record<KdsStatus, { status: "PREPARING" | "READY" | "SERVED"; label: string }>> = {
  QUEUED: { status: "PREPARING", label: "Start" },
  PREPARING: { status: "READY", label: "Ready" },
  READY: { status: "SERVED", label: "Serve" },
};

const GROUP_NEXT: Partial<Record<KdsStatus, { status: "PREPARING" | "READY" | "SERVED"; label: string }>> = {
  QUEUED: { status: "PREPARING", label: "Start All" },
  PREPARING: { status: "READY", label: "Mark All Ready" },
  READY: { status: "SERVED", label: "Serve All" },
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
      <div className="flex flex-1 flex-col items-center justify-center py-20 text-center">
        <div className="h-11 w-11 rounded-[6px] border border-[var(--kds-border)] bg-[var(--kds-surface)] flex items-center justify-center text-[var(--kds-muted)] mb-3">
          <UtensilsCrossed className="h-5 w-5" />
        </div>
        <p className="text-sm font-semibold text-[var(--kds-text)]">
          {activeTab === "ACTIVE" ? "No Active Orders" : "No Served Orders"}
        </p>
        <p className="mt-1 text-xs text-[var(--kds-muted)]">
          {activeTab === "ACTIVE"
            ? "Incoming dine-in, takeaway, and delivery tickets will appear here."
            : "Completed order rounds will appear here."}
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
        const stationLabel = group.isConsolidated
          ? `${group.tickets.length} Stations`
          : ticket.station?.name || "Kitchen";
        const groupNext = GROUP_NEXT[group.status];
        const showCancelOrder = canCancelOrder && activeTab === "ACTIVE" && Boolean(ticket.order?.id);
        const showFooter = (canUpdateStatus && (groupNext || isServed)) || showCancelOrder;

        const topBarClass = !isLive
          ? "border-t-2 border-t-[var(--kds-border)]"
          : timeInfo.isDelayed
          ? "border-t-2 border-t-[var(--kds-danger)]"
          : group.status === "READY"
          ? "border-t-2 border-t-[var(--kds-ready)]"
          : group.status === "PREPARING"
          ? "border-t-2 border-t-[var(--kds-warn)]"
          : "border-t-2 border-t-[var(--kds-primary)]";

        const timerClass = !isLive
          ? "text-[var(--kds-muted)]"
          : timeInfo.isDelayed
          ? "text-[var(--kds-danger)]"
          : timeInfo.isWarning
          ? "text-[var(--kds-warn)]"
          : "text-[var(--kds-text)]";

        const advanceGroup = (status: "PREPARING" | "READY" | "SERVED") => {
          for (const t of group.tickets) void updateTicketStatus(t.id, status);
        };

        return (
          <article
            key={group.key}
            className={`flex flex-col rounded-[6px] border border-[var(--kds-border)] bg-[var(--kds-surface)] overflow-hidden ${topBarClass}`}
          >
            {/* Card Header */}
            <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-[var(--kds-divider)]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-[var(--kds-text)] truncate">
                    {destinationLabel}
                  </h3>
                  <span className="text-xs font-mono text-[var(--kds-muted)] tabular-nums shrink-0">
                    {getShortRef(ticket)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[var(--kds-muted)] tabular-nums truncate">
                  Round {ticket.round?.roundNumber || 1} · {stationLabel} · {activeLines}{" "}
                  {activeLines === 1 ? "item" : "items"}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 text-xs font-mono font-semibold tabular-nums shrink-0 ${timerClass}`}
                title={`Ordered at ${new Date(group.createdAt).toLocaleTimeString()}`}
              >
                {!isServed && <Clock className="h-3.5 w-3.5" />}
                {isServed ? "Served" : timeInfo.display}
              </span>
            </div>

            {/* Dish Lines */}
            <ul className="px-5 divide-y divide-[var(--kds-divider)]">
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
                    className={`flex items-start gap-3 py-3.5 ${isCancelled ? "opacity-45" : ""}`}
                  >
                    <span className="w-7 shrink-0 text-sm font-bold text-[var(--kds-text)] tabular-nums">
                      {line.quantity}×
                    </span>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-semibold leading-snug ${
                          isCancelled || isLineServed
                            ? "line-through text-[var(--kds-muted)]"
                            : "text-[var(--kds-text)]"
                        }`}
                      >
                        {line.itemName}
                      </p>
                      {details.length > 0 && (
                        <p className="mt-0.5 text-xs text-[var(--kds-muted)]">{details.join(" · ")}</p>
                      )}
                      {cleanNote && (
                        <p className="mt-1 text-xs font-medium text-[var(--kds-warn)]">{cleanNote}</p>
                      )}
                      <p className={`mt-1 inline-flex items-center gap-1.5 text-[11px] font-medium ${meta.text}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                        {meta.label}
                      </p>
                    </div>

                    {showActions && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {canUpdateStatus && next && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void updateLineStatus(line.ticketId, line.id, next.status)}
                            className={`h-8 px-3 rounded-[4px] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                              next.status === "PREPARING"
                                ? "bg-[var(--kds-primary)] hover:bg-[var(--kds-primary-hover)] text-[#FFFCF7]"
                                : "border border-[var(--kds-border)] bg-[var(--kds-surface)] hover:bg-[var(--kds-track)] text-[var(--kds-text)]"
                            }`}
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
                            className="h-8 w-8 rounded-[4px] border border-[var(--kds-border)] bg-[var(--kds-surface)] hover:bg-[var(--kds-track)] inline-flex items-center justify-center text-[var(--kds-muted)] hover:text-[var(--kds-text)] disabled:opacity-50 transition-colors cursor-pointer"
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
                            className="h-8 w-8 rounded-[4px] inline-flex items-center justify-center text-[var(--kds-muted)] hover:text-[var(--kds-danger)] hover:bg-[var(--kds-danger-bg)] disabled:opacity-50 transition-colors cursor-pointer"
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

            {/* Card Footer */}
            {showFooter && (
              <div className="mt-auto flex items-center gap-2 px-5 py-3.5 bg-[var(--kds-surface-muted)] border-t border-[var(--kds-divider)]">
                {canUpdateStatus && groupNext && (
                  <button
                    type="button"
                    onClick={() => advanceGroup(groupNext.status)}
                    className={`flex-1 h-9 rounded-[4px] text-xs font-semibold transition-colors cursor-pointer ${
                      groupNext.status === "PREPARING"
                        ? "bg-[var(--kds-primary)] hover:bg-[var(--kds-primary-hover)] text-[#FFFCF7]"
                        : groupNext.status === "READY"
                        ? "bg-[var(--kds-ink-btn)] hover:bg-[var(--kds-ink-btn-hover)] text-[var(--kds-ink-btn-text)]"
                        : "border border-[var(--kds-ink-btn)] bg-[var(--kds-surface)] hover:bg-[var(--kds-ink-btn)] hover:text-[var(--kds-ink-btn-text)] text-[var(--kds-text)]"
                    }`}
                  >
                    {groupNext.label}
                  </button>
                )}
                {canUpdateStatus && isServed && (
                  <button
                    type="button"
                    onClick={() => advanceGroup("READY")}
                    className="flex-1 h-9 rounded-[4px] border border-[var(--kds-border)] bg-[var(--kds-surface)] hover:bg-[var(--kds-track)] text-xs font-semibold text-[var(--kds-text)] transition-colors cursor-pointer"
                  >
                    Recall to Ready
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
                    className="h-9 px-3 rounded-[4px] text-xs font-medium text-[var(--kds-muted)] hover:text-[var(--kds-danger)] hover:bg-[var(--kds-danger-bg)] transition-colors cursor-pointer"
                  >
                    Cancel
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
