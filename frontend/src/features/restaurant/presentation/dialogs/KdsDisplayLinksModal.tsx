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

  const inputClass =
    "w-full h-9 px-3 rounded-[4px] border border-[var(--kds-border)] bg-[var(--kds-surface)] text-sm text-[var(--kds-text)] focus:border-[var(--kds-primary)] focus:outline-none";
  const iconButtonClass =
    "h-8 w-8 rounded-[4px] inline-flex items-center justify-center text-[var(--kds-muted)] hover:bg-[var(--kds-track)] hover:text-[var(--kds-text)] disabled:opacity-50 transition-colors cursor-pointer";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kds-links-title"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-[6px] border border-[var(--kds-border)] bg-[var(--kds-surface)] text-[var(--kds-text)] overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 pt-5">
          <div>
            <h2 id="kds-links-title" className="text-base font-semibold">Kitchen Display Links</h2>
            <p className="mt-0.5 text-xs text-[var(--kds-muted)]">
              Open the kitchen screen on any tablet or TV without a staff login.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className={`${iconButtonClass} -mr-1.5`}>
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 pb-5">
          <form onSubmit={handleCreate} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className="block text-xs font-medium text-[var(--kds-muted)] mb-1.5">Name</span>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Hot kitchen TV"
                  maxLength={80}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-[var(--kds-muted)] mb-1.5">Station</span>
                <select value={stationId} onChange={(e) => setStationId(e.target.value)} className={`${inputClass} cursor-pointer`}>
                  <option value="ALL">All stations</option>
                  {stations.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-[var(--kds-muted)] mb-1.5">Expires</span>
                <select value={expiryHours} onChange={(e) => setExpiryHours(e.target.value)} className={`${inputClass} cursor-pointer`}>
                  <option value="NEVER">Never</option>
                  <option value="12">After 12 hours</option>
                  <option value="24">After 24 hours</option>
                  <option value="168">After 7 days</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--kds-text)]">
                {[
                  { checked: canUpdateStatus, set: setCanUpdateStatus, label: "Update dish status" },
                  { checked: canCancelLine, set: setCanCancelLine, label: "Cancel dishes" },
                  { checked: canCancelOrder, set: setCanCancelOrder, label: "Cancel whole order" },
                ].map((opt) => (
                  <label key={opt.label} className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={opt.checked}
                      onChange={(e) => opt.set(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[var(--kds-primary)]"
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
              <button
                type="submit"
                disabled={creating}
                className="h-9 px-4 rounded-[4px] bg-[var(--kds-primary)] hover:bg-[var(--kds-primary-hover)] disabled:opacity-50 text-xs font-semibold text-[#FFFCF7] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                {creating ? "Creating…" : "Create Link"}
              </button>
            </div>
          </form>

          <div className="mt-6 flex items-center justify-between border-b border-[var(--kds-divider)] pb-2">
            <h3 className="text-xs font-medium text-[var(--kds-muted)]">
              Saved links <span className="tabular-nums">{links.length}</span>
            </h3>
            <button
              type="button"
              onClick={() => void loadLinks()}
              aria-label="Refresh links"
              className={iconButtonClass}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>

          {loading && links.length === 0 ? (
            <div className="space-y-2 pt-3">
              <div className="h-14 rounded-[4px] animate-pulse bg-[var(--kds-track)]" />
              <div className="h-14 rounded-[4px] animate-pulse bg-[var(--kds-track)]" />
            </div>
          ) : links.length === 0 ? (
            <p className="py-10 text-center text-xs text-[var(--kds-muted)]">
              No links yet. Create one above for each kitchen screen.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--kds-divider)]">
              {links.map((link) => {
                const isExpired = Boolean(link.expiresAt && new Date(link.expiresAt).getTime() <= Date.now());
                const isLive = link.isActive && !link.revokedAt && !isExpired;
                const isBusy = busyId === link.id;
                const showQr = qrLinkId === link.id;
                const url = buildUrl(link.token);
                const statusLabel = isExpired ? "Expired" : link.isActive ? "Active" : "Disabled";
                const permissions =
                  [
                    link.canUpdateStatus && "Status",
                    link.canCancelLine && "Cancel dish",
                    link.canCancelOrder && "Cancel order",
                  ]
                    .filter(Boolean)
                    .join(", ") || "View only";

                return (
                  <li key={link.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                              isLive ? "bg-[var(--kds-ready)]" : "bg-[var(--kds-border)]"
                            }`}
                            title={statusLabel}
                          />
                          <span className="text-sm font-medium text-[var(--kds-text)] truncate">{link.label}</span>
                          {!isLive && <span className="text-[11px] text-[var(--kds-muted)]">{statusLabel}</span>}
                        </div>
                        <p className="mt-0.5 pl-3.5 text-xs text-[var(--kds-muted)] tabular-nums">
                          {link.station?.name || "All stations"} · {permissions} · {formatRelativeSeen(link.lastSeenAt)}
                          {link.expiresAt && !isExpired
                            ? ` · Expires ${new Date(link.expiresAt).toLocaleDateString()}`
                            : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => void handleCopy(link)}
                          className="h-8 px-2.5 rounded-[4px] inline-flex items-center gap-1.5 text-xs font-medium text-[var(--kds-text)] hover:bg-[var(--kds-track)] transition-colors cursor-pointer"
                        >
                          {copiedId === link.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5 text-[var(--kds-muted)]" />}
                          {copiedId === link.id ? "Copied" : "Copy"}
                        </button>
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Open display"
                          title="Open"
                          className={iconButtonClass}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => setQrLinkId(showQr ? null : link.id)}
                          aria-pressed={showQr}
                          aria-label="Show QR code"
                          title="QR code"
                          className={`${iconButtonClass} ${showQr ? "bg-[var(--kds-track)] text-[var(--kds-text)]" : ""}`}
                        >
                          <QrCode className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleActive(link)}
                          aria-label={link.isActive ? "Disable link" : "Enable link"}
                          title={link.isActive ? "Disable" : "Enable"}
                          className={iconButtonClass}
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRotate(link)}
                          aria-label="Replace link"
                          title="Replace link (old URL stops working)"
                          className={iconButtonClass}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(link)}
                          aria-label="Delete link"
                          title="Delete"
                          className="h-8 w-8 rounded-[4px] inline-flex items-center justify-center text-[var(--kds-muted)] hover:bg-[var(--kds-danger-bg)] hover:text-[var(--kds-danger)] disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {showQr && (
                      <div className="mt-3 flex items-center gap-4 pl-3.5">
                        <DeterministicQrMatrixSvg value={url} size={120} background="#FFFFFF" />
                        <p className="min-w-0 text-[11px] text-[var(--kds-muted)] break-all font-mono">{url}</p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
