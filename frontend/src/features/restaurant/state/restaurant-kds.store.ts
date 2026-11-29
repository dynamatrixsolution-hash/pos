import { create } from "zustand";
import { apiClient, ApiError } from "@/core/api/api-client";
import { restaurantPosRepository } from "../repositories/restaurant-pos.repository";
import { toast } from "@/components/toast";
import { playNotificationChime } from "@/lib/notification-alert";

export interface TicketLineItem {
  id: string;
  itemName: string;
  quantity: number;
  status: "QUEUED" | "PREPARING" | "READY" | "SERVED" | "CANCELLED";
  notes?: string | null;
  modifiersSnapshot?: any[];
  dietaryAlerts?: string[];
  orderLine?: {
    id?: string;
    menuItem?: {
      id: string;
      prepTimeMinutes?: number | null;
    } | null;
  } | null;
}

export interface KitchenTicketItem {
  id: string;
  ticketNumber: string;
  stationId: string;
  station: { name: string; code: string };
  order: {
    id?: string;
    orderNumber: string;
    table?: {
      tableNumber: string;
      floor?: { id: string; name: string } | null;
    } | null;
    orderType: string;
    notes?: string | null;
  };
  round: { roundNumber: number };
  status: "QUEUED" | "PREPARING" | "READY" | "SERVED" | "CANCELLED";
  notes?: string | null;
  createdAt: string;
  lines: TicketLineItem[];
}

export interface KdsDisplayConfig {
  label: string;
  businessName: string;
  branchName: string;
  stationId: string | null;
  stationName: string | null;
  canUpdateStatus: boolean;
  canCancelLine: boolean;
  canCancelOrder: boolean;
}

export type KdsCancelTarget =
  | {
      kind: "ORDER";
      ticketId: string;
      orderId: string;
      tableNumber: string;
    }
  | {
      kind: "LINE";
      ticketId: string;
      lineId: string;
      itemName: string;
      quantity: number;
      tableNumber: string;
    };

interface RestaurantKdsState {
  tickets: KitchenTicketItem[];
  servedTickets: KitchenTicketItem[];
  stations: Array<{ id: string; name: string; code: string }>;
  floors: Array<{ id: string; name: string }>;
  isLoading: boolean;
  hasLoadedOnce: boolean;
  error: string | null;
  lastSyncedAt: number | null;

  // Standalone display mode
  displayToken: string | null;
  displayConfig: KdsDisplayConfig | null;
  displayErrorStatus: number | null;

  // Filters
  selectedStationId: string;
  selectedFloorId: string;
  selectedOrderType: string;
  soundEnabled: boolean;
  theme: "light" | "dark";
  activeTab: "ACTIVE" | "SERVED";

  // In-flight per-line updates
  updatingLineIds: Record<string, boolean>;

  // Modal (supports cancelling either a single dish or the whole order)
  cancellingTarget: KdsCancelTarget | null;

  // Setters
  setDisplayToken: (token: string | null) => void;
  setSelectedStationId: (id: string) => void;
  setSelectedFloorId: (id: string) => void;
  setSelectedOrderType: (type: string) => void;
  setSoundEnabled: (enabled: boolean) => void;
  initTheme: () => void;
  toggleTheme: () => void;
  setActiveTab: (tab: "ACTIVE" | "SERVED") => void;
  setCancellingTarget: (target: KdsCancelTarget | null) => void;

  // Actions
  loadKitchenData: (includeMeta?: boolean) => Promise<void>;
  updateTicketStatus: (ticketId: string, status: "PREPARING" | "READY" | "SERVED") => Promise<boolean>;
  updateLineStatus: (
    ticketId: string,
    lineId: string,
    status: "QUEUED" | "PREPARING" | "READY" | "SERVED" | "CANCELLED",
    reason?: string
  ) => Promise<boolean>;
  submitCancelTarget: (reason: string) => Promise<boolean>;
}

export const useRestaurantKdsStore = create<RestaurantKdsState>((set, get) => ({
  tickets: [],
  servedTickets: [],
  stations: [],
  floors: [],
  isLoading: false,
  hasLoadedOnce: false,
  error: null,
  lastSyncedAt: null,

  displayToken: null,
  displayConfig: null,
  displayErrorStatus: null,

  selectedStationId: "ALL",
  selectedFloorId: "ALL",
  selectedOrderType: "ALL",
  soundEnabled: true,
  theme: "light",
  activeTab: "ACTIVE",
  updatingLineIds: {},

  cancellingTarget: null,

  setDisplayToken: (displayToken) =>
    set({
      displayToken,
      displayConfig: null,
      displayErrorStatus: null,
      tickets: [],
      servedTickets: [],
      stations: [],
      floors: [],
      selectedStationId: "ALL",
      selectedFloorId: "ALL",
      selectedOrderType: "ALL",
      hasLoadedOnce: false,
      error: null,
      lastSyncedAt: null,
      cancellingTarget: null,
    }),

  setSelectedStationId: (selectedStationId) => {
    const lockedStation = get().displayConfig?.stationId;
    if (lockedStation) return;
    set({ selectedStationId });
    void get().loadKitchenData(false);
  },
  setSelectedFloorId: (selectedFloorId) => set({ selectedFloorId }),
  setSelectedOrderType: (selectedOrderType) => set({ selectedOrderType }),
  setSoundEnabled: (soundEnabled) => set({ soundEnabled }),
  initTheme: () => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem("restroinn_kds_theme");
    if (saved === "dark" || saved === "light") {
      set({ theme: saved });
    }
  },
  toggleTheme: () => {
    const next = get().theme === "light" ? "dark" : "light";
    set({ theme: next });
    if (typeof window !== "undefined") {
      window.localStorage.setItem("restroinn_kds_theme", next);
    }
  },
  setActiveTab: (activeTab) => set({ activeTab }),
  setCancellingTarget: (cancellingTarget) => set({ cancellingTarget }),

  loadKitchenData: async (includeMeta = false) => {
    const state = get();
    // Stop polling once a standalone display link is revoked/expired
    if (state.displayToken && (state.displayErrorStatus === 401 || state.displayErrorStatus === 403)) {
      return;
    }

    const prevTicketIds = new Set(state.tickets.map((t) => t.id));
    const wasLoaded = state.hasLoadedOnce;

    if (includeMeta && !wasLoaded) {
      set({ isLoading: true });
    }

    try {
      const stationId = state.selectedStationId !== "ALL" ? state.selectedStationId : undefined;
      let nextTickets: KitchenTicketItem[] = [];
      let nextServed: KitchenTicketItem[] = [];

      if (state.displayToken) {
        const needMeta = includeMeta || !state.displayConfig;
        const data = await apiClient.restaurant.getKdsDisplayTickets(state.displayToken, {
          includeMeta: needMeta,
          stationId,
        });
        nextTickets = data.tickets || [];
        nextServed = data.served || [];

        const nextConfig: KdsDisplayConfig | null = data.display ?? state.displayConfig;
        set({
          tickets: nextTickets,
          servedTickets: nextServed,
          ...(needMeta
            ? {
                stations: data.stations || [],
                floors: data.floors || [],
                displayConfig: nextConfig,
                selectedStationId: nextConfig?.stationId || state.selectedStationId,
              }
            : {}),
          isLoading: false,
          hasLoadedOnce: true,
          error: null,
          displayErrorStatus: null,
          lastSyncedAt: Date.now(),
        });
      } else if (includeMeta || state.stations.length === 0) {
        const data = await restaurantPosRepository.fetchKitchenData(stationId);
        nextTickets = data.tickets || [];
        nextServed = data.served || [];
        set({
          tickets: nextTickets,
          servedTickets: nextServed,
          stations: data.stations || [],
          floors: data.floors || [],
          isLoading: false,
          hasLoadedOnce: true,
          error: null,
          lastSyncedAt: Date.now(),
        });
      } else {
        const data = await restaurantPosRepository.fetchKitchenTickets(stationId);
        nextTickets = data.tickets || [];
        nextServed = data.served || [];
        set({
          tickets: nextTickets,
          servedTickets: nextServed,
          isLoading: false,
          hasLoadedOnce: true,
          error: null,
          lastSyncedAt: Date.now(),
        });
      }

      if (wasLoaded && get().soundEnabled && nextTickets.some((t) => !prevTicketIds.has(t.id))) {
        playNotificationChime();
      }
    } catch (err: any) {
      const statusCode = err instanceof ApiError ? err.statusCode : null;
      set({
        isLoading: false,
        hasLoadedOnce: true,
        error: err?.message || "Failed to poll kitchen tickets",
        ...(get().displayToken && (statusCode === 401 || statusCode === 403)
          ? { displayErrorStatus: statusCode }
          : {}),
      });
    }
  },

  updateTicketStatus: async (ticketId, status) => {
    const token = get().displayToken;
    try {
      if (token) {
        await apiClient.restaurant.updateKdsDisplayTicketStatus(token, ticketId, status);
      } else {
        await restaurantPosRepository.updateKitchenTicketStatus(ticketId, status);
      }
      await get().loadKitchenData(false);
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Failed to update ticket status");
      return false;
    }
  },

  updateLineStatus: async (ticketId, lineId, status, reason) => {
    const token = get().displayToken;
    set((s) => ({ updatingLineIds: { ...s.updatingLineIds, [lineId]: true } }));
    try {
      if (token) {
        await apiClient.restaurant.updateKdsDisplayLineStatus(token, ticketId, lineId, {
          status,
          reason,
        });
      } else {
        await restaurantPosRepository.updateKitchenTicketLineStatus(ticketId, lineId, status, reason);
      }
      await get().loadKitchenData(false);
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Failed to update dish status");
      return false;
    } finally {
      set((s) => {
        const next = { ...s.updatingLineIds };
        delete next[lineId];
        return { updatingLineIds: next };
      });
    }
  },

  submitCancelTarget: async (reason) => {
    const target = get().cancellingTarget;
    if (!target) return false;
    const token = get().displayToken;
    try {
      if (target.kind === "LINE") {
        if (token) {
          await apiClient.restaurant.updateKdsDisplayLineStatus(token, target.ticketId, target.lineId, {
            status: "CANCELLED",
            reason,
          });
        } else {
          await restaurantPosRepository.updateKitchenTicketLineStatus(
            target.ticketId,
            target.lineId,
            "CANCELLED",
            reason
          );
        }
        await get().loadKitchenData(false);
        set({ cancellingTarget: null });
        toast.success(`${target.itemName} cancelled. Waiter & guest notified.`);
      } else {
        if (token) {
          await apiClient.restaurant.cancelKdsDisplayOrder(token, target.orderId, reason);
        } else {
          await restaurantPosRepository.cancelOrder(target.orderId, reason);
        }
        await get().loadKitchenData(false);
        set({ cancellingTarget: null });
        toast.success("Order cancelled. Waiter & guest notified.");
      }
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Failed to cancel");
      return false;
    }
  },
}));
