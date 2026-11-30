"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  RefreshCw,
  Printer,
  Download,
  Search,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  FileType,
} from "lucide-react";
import { ExportColumn, ExportFormat, ExportService } from "@/lib/export-service";
import { Notify } from "@/lib/notify";

export type DatePresetKey = "today" | "yesterday" | "7d" | "month" | "last_month";

export function getDateRangeForPreset(preset: DatePresetKey): { startDate: string; endDate: string } {
  const now = new Date();
  const fmt = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  if (preset === "today") {
    const t = fmt(now);
    return { startDate: t, endDate: t };
  }
  if (preset === "yesterday") {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    const s = fmt(y);
    return { startDate: s, endDate: s };
  }
  if (preset === "7d") {
    const s = new Date(now);
    s.setDate(s.getDate() - 6);
    return { startDate: fmt(s), endDate: fmt(now) };
  }
  if (preset === "month") {
    const s = new Date(now.getFullYear(), now.getMonth(), 1);
    return { startDate: fmt(s), endDate: fmt(now) };
  }
  // last_month
  const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const e = new Date(now.getFullYear(), now.getMonth(), 0);
  return { startDate: fmt(s), endDate: fmt(e) };
}

interface ExportConfig {
  filename: string;
  title: string;
  subtitle?: string;
  dateRange?: string;
  columns: ExportColumn[];
  data: any[];
}

interface ReportHeaderProps {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  loading?: boolean;
  onRefresh?: () => void;
  showPrint?: boolean;
  exportConfig?: ExportConfig;
  extraActions?: React.ReactNode;
}

export function ReportHeader({
  icon,
  title,
  subtitle,
  loading = false,
  onRefresh,
  showPrint = true,
  exportConfig,
  extraActions,
}: ReportHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    if (menuOpen) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [menuOpen]);

  const runExport = async (format: ExportFormat) => {
    setMenuOpen(false);
    if (!exportConfig || !exportConfig.data || exportConfig.data.length === 0) {
      Notify.warning("No data available to export");
      return;
    }
    try {
      await ExportService.export(format, exportConfig);
    } catch (err: any) {
      Notify.error(err?.message || "Export failed");
    }
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#D8CEC1] pb-4 print:border-none">
      <div>
        <div className="flex items-center gap-2">
          <span className="text-[#6B2837]">{icon}</span>
          <h1 className="text-xl font-bold text-[#292320] tracking-tight">{title}</h1>
        </div>
        <p className="text-xs text-[#71675E] mt-0.5">{subtitle}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 print:hidden">
        {extraActions}

        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#292320] bg-[#FFFCF7] border border-[#D8CEC1] rounded-md hover:bg-[#EEE7DD] transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        )}

        {showPrint && (
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#292320] bg-[#FFFCF7] border border-[#D8CEC1] rounded-md hover:bg-[#EEE7DD] transition-colors cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
        )}

        {exportConfig && (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#6B2837] rounded-md hover:bg-[#521E2A] transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Export
              <ChevronDown className="h-3 w-3 opacity-80" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-1.5 w-44 bg-[#FFFCF7] border border-[#D8CEC1] rounded-md py-1 z-30">
                <button
                  type="button"
                  onClick={() => runExport("excel")}
                  className="w-full px-3 py-2 text-left text-xs text-[#292320] hover:bg-[#F7F3EC] flex items-center gap-2 cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#28634B]" />
                  Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => runExport("csv")}
                  className="w-full px-3 py-2 text-left text-xs text-[#292320] hover:bg-[#F7F3EC] flex items-center gap-2 cursor-pointer"
                >
                  <FileType className="h-3.5 w-3.5 text-[#71675E]" />
                  CSV (.csv)
                </button>
                <button
                  type="button"
                  onClick={() => runExport("pdf")}
                  className="w-full px-3 py-2 text-left text-xs text-[#292320] hover:bg-[#F7F3EC] flex items-center gap-2 cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5 text-[#6B2837]" />
                  PDF Report (.pdf)
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface ReportFilterBarProps {
  startDate?: string;
  endDate?: string;
  onDateChange?: (start: string, end: string) => void;
  showPresets?: boolean;
  branches?: any[];
  selectedBranch?: string;
  onBranchChange?: (branchId: string) => void;
  search?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  rightContent?: React.ReactNode;
  extraFilters?: React.ReactNode;
}

export function ReportFilterBar({
  startDate,
  endDate,
  onDateChange,
  showPresets = true,
  branches,
  selectedBranch,
  onBranchChange,
  search,
  onSearchChange,
  searchPlaceholder = "Search...",
  rightContent,
  extraFilters,
}: ReportFilterBarProps) {
  const presets: { key: DatePresetKey; label: string }[] = [
    { key: "today", label: "Today" },
    { key: "yesterday", label: "Yesterday" },
    { key: "7d", label: "7 Days" },
    { key: "month", label: "This Month" },
    { key: "last_month", label: "Last Month" },
  ];

  return (
    <div className="bg-[#FFFCF7] p-3 border border-[#D8CEC1] rounded-lg space-y-2.5 print:hidden">
      {showPresets && onDateChange && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-[#71675E] mr-1">Quick Range:</span>
          {presets.map((p) => {
            const range = getDateRangeForPreset(p.key);
            const active = startDate === range.startDate && endDate === range.endDate;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => onDateChange(range.startDate, range.endDate)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                  active
                    ? "bg-[#6B2837] text-white border-[#6B2837]"
                    : "bg-[#F7F3EC] text-[#292320] border-[#D8CEC1] hover:bg-[#EEE7DD]"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        {onDateChange && startDate !== undefined && endDate !== undefined && (
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#71675E]">From</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => onDateChange(e.target.value, endDate)}
              className="px-2.5 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837] tabular-nums"
            />
            <span className="text-[11px] font-semibold text-[#71675E]">To</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => onDateChange(startDate, e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837] tabular-nums"
            />
          </div>
        )}

        {branches && onBranchChange && (
          <select
            value={selectedBranch || "ALL"}
            onChange={(e) => onBranchChange(e.target.value)}
            className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
          >
            <option value="ALL">All Outlets / Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}

        {extraFilters}

        {onSearchChange && (
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-3.5 w-3.5 text-[#71675E] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search || ""}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
            />
          </div>
        )}

        {rightContent && <div className="ml-auto">{rightContent}</div>}
      </div>
    </div>
  );
}

export function ReportSkeleton({ rows = 6, kpis = 4 }: { rows?: number; kpis?: number }) {
  const kpiGridClass =
    kpis === 2
      ? "grid-cols-1 sm:grid-cols-2"
      : kpis === 3
      ? "grid-cols-1 sm:grid-cols-3"
      : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4";

  return (
    <div className="space-y-4">
      {kpis > 0 && (
        <div className={`grid ${kpiGridClass} gap-4`}>
          {Array.from({ length: kpis }).map((_, i) => (
            <div key={i} className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-2.5">
              <div className="h-3 w-28 rounded bg-[#EEE7DD] animate-pulse" />
              <div className="h-6 w-36 rounded bg-[#EEE7DD] animate-pulse" />
              <div className="h-2.5 w-24 rounded bg-[#EEE7DD] animate-pulse" />
            </div>
          ))}
        </div>
      )}
      <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg p-4 space-y-3">
        <div className="h-4 w-48 rounded bg-[#EEE7DD] animate-pulse" />
        <div className="space-y-2">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="h-8 w-full rounded bg-[#EEE7DD] animate-pulse" />
          ))}
        </div>
      </div>
    </div>
  );
}
