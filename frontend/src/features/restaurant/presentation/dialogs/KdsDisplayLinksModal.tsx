"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Copy,
  Check,
  ExternalLink,
  QrCode,
  RefreshCw,
  Trash2,
  X,
  Plus,
  Power,
} from "lucide-react";
import { apiClient } from "@/core/api/api-client";
import { DeterministicQrMatrixSvg } from "@/components/qr-matrix-svg";
import { toast } from "@/components/toast";
import { useRestaurantKdsStore } from "../../state/restaurant-kds.store";

interface KdsLinkRecord {
  id: string;
  label: string;
  token: string;
  stationId: string | null;
  station: { id: string; name: string; code: string } | null;
  isActive: boolean;
  canUpdateStatus: boolean;
  canCancelLine: boolean;
  canCancelOrder: boolean;
  expiresAt: string | null;
  revokedAt: string | null;
  lastSeenAt: string | null;
  rotationCount: number;
  createdAt: string;
}

function formatRelativeSeen(iso: string | null): string {
  if (!iso) return "Never opened";
  const secs = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (secs < 15) return "Online now";
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export const KdsDisplayLinksModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const stations = useRestaurantKdsStore((s) => s.stations);

  const [links, setLinks] = useState<KdsLinkRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [qrLinkId, setQrLinkId] = useState<string | null>(null);

  // Create form state
  const [label, setLabel] = useState("");
  const [stationId, setStationId] = useState("ALL");
  const [expiryHours, setExpiryHours] = useState<string>("NEVER");
  const [canUpdateStatus, setCanUpdateStatus] = useState(true);
  const [canCancelLine, setCanCancelLine] = useState(true);
  const [canCancelOrder, setCanCancelOrder] = useState(false);

  const loadLinks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.restaurant.getKdsDisplayLinks();
      setLinks(res.links || []);
    } catch (err: any) {
      toast.error(err?.message || "Failed to load display links");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadLinks();
    }
  }, [open, loadLinks]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const buildUrl = (token: string) =>
    typeof window !== "undefined" ? `${window.location.origin}/kds/${token}` : `/kds/${token}`;

  const handleCopy = async (link: KdsLinkRecord) => {
    try {
      await navigator.clipboard.writeText(buildUrl(link.token));
      setCopiedId(link.id);
      toast.success("Kitchen display link copied");
      setTimeout(() => setCopiedId((prev) => (prev === link.id ? null : prev)), 2000);
    } catch {
      toast.error("Could not copy link to clipboard");
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = label.trim();
    if (!trimmed) {
      toast.error("Enter a display name (e.g. Hot Kitchen TV)");
      return;
    }
    setCreating(true);
    try {
      const res = await apiClient.restaurant.createKdsDisplayLink({
        label: trimmed,
        stationId: stationId === "ALL" ? null : stationId,
        canUpdateStatus,
        canCancelLine,
        canCancelOrder,
        expiresInHours: expiryHours === "NEVER" ? null : Number(expiryHours),
      });
      if (res.link) {
        setLinks((prev) => [res.link, ...prev]);
        setLabel("");
        setStationId("ALL");
        setExpiryHours("NEVER");
        setCanUpdateStatus(true);
        setCanCancelLine(true);
        setCanCancelOrder(false);
        toast.success("Kitchen display link generated");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to generate link");
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (link: KdsLinkRecord) => {
    setBusyId(link.id);
    try {
      const res = await apiClient.restaurant.updateKdsDisplayLink(link.id, {
        isActive: !link.isActive,
      });
      setLinks((prev) => prev.map((l) => (l.id === link.id ? res.link : l)));
      toast.success(res.link.isActive ? "Display link enabled" : "Display link disabled");
    } catch (err: any) {
      toast.error(err?.message || "Failed to update link");
    } finally {
      setBusyId(null);
    }
  };

  const handleRotate = async (link: KdsLinkRecord) => {
    setBusyId(link.id);
    try {
      const res = await apiClient.restaurant.updateKdsDisplayLink(link.id, { rotate: true });
      setLinks((prev) => prev.map((l) => (l.id === link.id ? res.link : l)));
      toast.success("Link rotated. Previous URL is now invalid.");
    } catch (err: any) {
      toast.error(err?.message || "Failed to rotate link");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (link: KdsLinkRecord) => {
    setBusyId(link.id);
    try {
      await apiClient.restaurant.deleteKdsDisplayLink(link.id);
      setLinks((prev) => prev.filter((l) => l.id !== link.id));
      if (qrLinkId === link.id) setQrLinkId(null);
      toast.success("Display link deleted");
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete link");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#292320]/40 p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Kitchen Display Links"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] text-[#292320] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#EAE2D6] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#292320]">Kitchen Display Links</h2>
            <p className="text-xs text-[#71675E] mt-0.5">
              Generate standalone links for kitchen tablets and screens without staff login.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="h-8 w-8 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F2ECE2] text-[#71675E] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {/* Create Form */}
          <form
            onSubmit={handleCreate}
            className="rounded-sm border border-[#D8CEC1] bg-[#FAF6F0] p-5 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#71675E] mb-1.5">
                  Display Name
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Hot Kitchen TV"
                  maxLength={80}
                  className="w-full h-9 px-3 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] text-xs text-[#292320] focus:border-[#6B2837] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#71675E] mb-1.5">
                  Station Scope
                </label>
                <select
                  value={stationId}
                  onChange={(e) => setStationId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] text-xs text-[#292320] focus:border-[#6B2837] focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All Stations (Expo)</option>
                  {stations.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#71675E] mb-1.5">
                  Link Expiry
                </label>
                <select
                  value={expiryHours}
                  onChange={(e) => setExpiryHours(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] text-xs text-[#292320] focus:border-[#6B2837] focus:outline-none cursor-pointer"
                >
                  <option value="NEVER">Never expires</option>
                  <option value="12">12 hours (shift)</option>
                  <option value="24">24 hours</option>
                  <option value="168">7 days</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#292320]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={canUpdateStatus}
                    onChange={(e) => setCanUpdateStatus(e.target.checked)}
                    className="accent-[#6B2837]"
                  />
                  <span>Update dish status</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={canCancelLine}
                    onChange={(e) => setCanCancelLine(e.target.checked)}
                    className="accent-[#6B2837]"
                  />
                  <span>Cancel dish</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={canCancelOrder}
                    onChange={(e) => setCanCancelOrder(e.target.checked)}
                    className="accent-[#6B2837]"
                  />
                  <span>Cancel whole order</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={creating}
                className="h-9 px-4 rounded-sm bg-[#6B2837] hover:bg-[#541E2A] disabled:opacity-50 text-[#FFFCF7] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{creating ? "Generating..." : "Generate Link"}</span>
              </button>
            </div>
          </form>

          {/* Existing Links */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#71675E] uppercase tracking-wider">
                Saved Displays ({links.length})
              </h3>
              <button
                type="button"
                onClick={() => void loadLinks()}
                className="text-xs text-[#71675E] hover:text-[#292320] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </button>
            </div>

            {loading && links.length === 0 ? (
              <div className="space-y-3">
                <div className="h-18 rounded-sm animate-pulse bg-[#EEE7DD]" />
                <div className="h-18 rounded-sm animate-pulse bg-[#EEE7DD]" />
              </div>
            ) : links.length === 0 ? (
              <div className="rounded-sm border border-[#D8CEC1] bg-[#FAF6F0] p-6 text-center text-xs text-[#71675E]">
                No kitchen display links yet. Generate one above to open KDS on a kitchen screen.
              </div>
            ) : (
              <div className="divide-y divide-[#EAE2D6] rounded-sm border border-[#D8CEC1] bg-[#FFFCF7]">
                {links.map((link) => {
                  const isExpired = Boolean(link.expiresAt && new Date(link.expiresAt).getTime() <= Date.now());
                  const isLive = link.isActive && !link.revokedAt && !isExpired;
                  const isBusy = busyId === link.id;
                  const showQr = qrLinkId === link.id;
                  const url = buildUrl(link.token);

                  return (
                    <div key={link.id} className="p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="text-xs font-semibold text-[#292320]">{link.label}</span>
                            <span className="text-[11px] text-[#71675E]">
                              {link.station ? link.station.name : "All Stations"}
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#71675E]">
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  isLive ? "bg-[#28634B]" : "bg-[#B33432]"
                                }`}
                              />
                              {isExpired ? "Expired" : link.isActive ? "Active" : "Disabled"}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#71675E] tabular-nums">
                            <span>Seen: {formatRelativeSeen(link.lastSeenAt)}</span>
                            <span>&middot;</span>
                            <span>
                              {link.expiresAt
                                ? `Expires ${new Date(link.expiresAt).toLocaleString()}`
                                : "No expiry"}
                            </span>
                            <span>&middot;</span>
                            <span>
                              {[
                                link.canUpdateStatus && "Bump",
                                link.canCancelLine && "Cancel dish",
                                link.canCancelOrder && "Cancel order",
                              ]
                                .filter(Boolean)
                                .join(", ") || "View only"}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => void handleCopy(link)}
                            className="h-8 px-2.5 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F2ECE2] text-[#292320] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {copiedId === link.id ? (
                              <Check className="h-3.5 w-3.5 text-[#28634B]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 text-[#71675E]" />
                            )}
                            <span>{copiedId === link.id ? "Copied" : "Copy"}</span>
                          </button>

                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-8 px-2.5 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F2ECE2] text-[#292320] text-xs font-medium inline-flex items-center gap-1.5"
                          >
                            <ExternalLink className="h-3.5 w-3.5 text-[#71675E]" />
                            <span>Open</span>
                          </a>

                          <button
                            type="button"
                            onClick={() => setQrLinkId(showQr ? null : link.id)}
                            title="Show QR code for kitchen tablet"
                            className={`h-8 w-8 rounded-sm border flex items-center justify-center cursor-pointer ${
                              showQr
                                ? "border-[#292320] bg-[#292320] text-[#FFFCF7]"
                                : "border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F2ECE2] text-[#71675E]"
                            }`}
                          >
                            <QrCode className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleActive(link)}
                            title={link.isActive ? "Disable link" : "Enable link"}
                            className="h-8 w-8 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F2ECE2] disabled:opacity-50 text-[#71675E] hover:text-[#292320] flex items-center justify-center cursor-pointer"
                          >
                            <Power className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRotate(link)}
                            title="Rotate link token (invalidates old URL)"
                            className="h-8 w-8 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#F2ECE2] disabled:opacity-50 text-[#71675E] hover:text-[#292320] flex items-center justify-center cursor-pointer"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(link)}
                            title="Delete display link"
                            className="h-8 w-8 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] hover:border-[#B33432] hover:text-[#B33432] disabled:opacity-50 text-[#71675E] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {showQr && (
                        <div className="pt-3 border-t border-[#EAE2D6] flex flex-col sm:flex-row items-center gap-4">
                          <div className="p-2 rounded-sm border border-[#D8CEC1] bg-[#FFFCF7] shrink-0">
                            <DeterministicQrMatrixSvg value={url} size={132} />
                          </div>
                          <div className="space-y-1 min-w-0">
                            <p className="text-xs font-semibold text-[#292320]">
                              Scan on Kitchen Tablet or Display
                            </p>
                            <p className="text-[11px] text-[#71675E] break-all font-mono">{url}</p>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
