"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { reportsRepository } from "../repositories/reports.repository";
import { formatNPR, parseMoney } from "@/lib/currency";
import {
  ShieldAlert,
  Search,
  Lock,
  Activity,
  UtensilsCrossed,
  BedDouble,
} from "lucide-react";
import { Notify } from "@/lib/notify";
import {
  ReportHeader,
  ReportFilterBar,
  ReportSkeleton,
  getDateRangeForPreset,
} from "../components/ReportFilterBar";
import { ExportColumn } from "@/lib/export-service";

type OtherTab = "control_audit" | "activity" | "menu_hours" | "hotel_summary";

export function OtherReportContainer() {
  const [activeTab, setActiveTab] = useState<OtherTab>("control_audit");
  const [startDate, setStartDate] = useState(() => getDateRangeForPreset("month").startDate);
  const [endDate, setEndDate] = useState(() => getDateRangeForPreset("month").endDate);
  const [branches, setBranches] = useState<any[]>([]);
  const [selectedBranch, setSelectedBranch] = useState("ALL");

  // Activity Log state
  const [logs, setLogs] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("ALL");

  // Analytics state
  const [controlData, setControlData] = useState<{ summary: any; events: any[] }>({ summary: null, events: [] });
  const [menuData, setMenuData] = useState<any>(null);
  const [hotelData, setHotelData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadBranches = useCallback(async () => {
    try {
      const bList = await reportsRepository.fetchBranches();
      setBranches(bList);
    } catch {
      // ignore
    }
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      if (activeTab === "activity") {
        const res = await reportsRepository.fetchAuditLogs({ limit: 150, search: search || undefined });
        setLogs(Array.isArray(res) ? res : res?.logs || []);
      } else if (activeTab === "control_audit") {
        const res = await reportsRepository.fetchAnalytics("control_audit", startDate, endDate, selectedBranch);
        setControlData({ summary: res?.summary || null, events: res?.events || [] });
      } else if (activeTab === "menu_hours") {
        const res = await reportsRepository.fetchAnalytics("menu_hours", startDate, endDate, selectedBranch);
        setMenuData(res);
      } else {
        const res = await reportsRepository.fetchAnalytics("hotel_summary", startDate, endDate, selectedBranch);
        setHotelData(res);
      }
    } catch (err: any) {
      console.error("Failed to load audit/analytics report:", err);
      Notify.error(err?.message || "Failed to load report");
    } finally {
      setLoading(false);
    }
  }, [activeTab, startDate, endDate, selectedBranch, search]);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredLogs = useMemo(() => {
    if (actionFilter === "ALL") return logs;
    return logs.filter((l) => String(l.action || l.eventType || "").toUpperCase().includes(actionFilter));
  }, [logs, actionFilter]);

  const exportConfig = useMemo(() => {
    if (activeTab === "control_audit") {
      const columns: ExportColumn[] = [
        { header: "Timestamp", key: "timestamp", format: (v) => new Date(v).toLocaleString() },
        { header: "Category", key: "category" },
        { header: "Reference", key: "reference" },
        { header: "Staff", key: "actor" },
        { header: "Amount (NPR)", key: "amount", format: (v) => Number(v || 0).toFixed(2) },
        { header: "Details", key: "details" },
      ];
      return {
        filename: `Control_Audit_${startDate}_${endDate}`,
        title: "Security & Control Audit Report",
        dateRange: `${startDate} to ${endDate}`,
        columns,
        data: controlData.events,
      };
    }

    if (activeTab === "menu_hours") {
      const columns: ExportColumn[] = [
        { header: "Menu Item", key: "itemName" },
        { header: "Qty Sold", key: "quantity" },
        { header: "Revenue (NPR)", key: "revenue", format: (v) => Number(v || 0).toFixed(2) },
      ];
      return {
        filename: `Menu_Sales_${startDate}_${endDate}`,
        title: "Restaurant Menu Sales Report",
        dateRange: `${startDate} to ${endDate}`,
        columns,
        data: menuData?.menuItems || [],
      };
    }

    if (activeTab === "hotel_summary") {
      const columns: ExportColumn[] = [
        { header: "Stay #", key: "stayNumber" },
        { header: "Guest", key: "guestName" },
        { header: "Room", key: "roomNumber" },
        { header: "Room Type", key: "roomType" },
        { header: "Status", key: "status" },
        { header: "Total (NPR)", key: "totalAmount", format: (v) => Number(v || 0).toFixed(2) },
        { header: "Paid (NPR)", key: "paidAmount", format: (v) => Number(v || 0).toFixed(2) },
      ];
      return {
        filename: `Hotel_Summary_${startDate}_${endDate}`,
        title: "Hotel Operations & Night Audit Summary",
        dateRange: `${startDate} to ${endDate}`,
        columns,
        data: hotelData?.recentStays || [],
      };
    }

    const columns: ExportColumn[] = [
      { header: "Timestamp", key: "createdAt", format: (v, r) => new Date(v || r.timestamp).toLocaleString() },
      { header: "User", key: "user", format: (_, r) => r.user?.name || r.userName || "System" },
      { header: "Action", key: "action", format: (v, r) => v || r.eventType || "—" },
      { header: "Module", key: "module", format: (v, r) => v || r.entityType || "Core" },
      { header: "Details", key: "details", format: (v) => (typeof v === "object" && v !== null ? JSON.stringify(v) : v || "—") },
    ];
    return {
      filename: "User_Login_And_Activity_Log",
      title: "User Login & Activity Log",
      columns,
      data: filteredLogs,
    };
  }, [activeTab, startDate, endDate, controlData.events, menuData, hotelData, filteredLogs]);

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-7xl mx-auto">
      <ReportHeader
        icon={<ShieldAlert className="h-5 w-5" />}
        title="Audit & Hospitality Analytics"
        subtitle="Control audit (voids, cancellations, reprints, cash variances), user login logs, menu performance & hotel summary"
        loading={loading}
        onRefresh={loadData}
        exportConfig={exportConfig}
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#D8CEC1] pb-2 print:hidden">
        {(
          [
            ["control_audit", "Security & Control Audit", ShieldAlert],
            ["activity", "User Login & Activity Log", Activity],
            ["menu_hours", "Menu & Peak Hours", UtensilsCrossed],
            ["hotel_summary", "Hotel Summary & Night Audit", BedDouble],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              activeTab === key
                ? "bg-[#6B2837] text-white"
                : "text-[#71675E] hover:text-[#292320] hover:bg-[#EEE7DD]"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Filters */}
      {activeTab === "activity" ? (
        <div className="flex flex-wrap items-center gap-2.5 bg-[#FFFCF7] p-3 border border-[#D8CEC1] rounded-lg print:hidden">
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
          >
            <option value="ALL">All Actions</option>
            <option value="LOGIN">Logins</option>
            <option value="LOGOUT">Logouts</option>
            <option value="PRINT">Invoice Reprints</option>
            <option value="CREATE">Created Records</option>
            <option value="UPDATE">Updated Records</option>
            <option value="DELETE">Deleted / Voided</option>
          </select>

          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="h-3.5 w-3.5 text-[#71675E] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter logs by action, user, or details..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
            />
          </div>

          <span className="text-xs font-semibold text-[#71675E] tabular-nums ml-auto">
            {filteredLogs.length} events
          </span>
        </div>
      ) : (
        <ReportFilterBar
          startDate={startDate}
          endDate={endDate}
          onDateChange={(s, e) => {
            setStartDate(s);
            setEndDate(e);
          }}
          branches={branches}
          selectedBranch={selectedBranch}
          onBranchChange={setSelectedBranch}
        />
      )}

      {/* Content */}
      {loading ? (
        <ReportSkeleton rows={6} kpis={4} />
      ) : activeTab === "control_audit" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Cancelled Bills</div>
              <div className="text-xl font-bold text-[#B33432] tabular-nums">
                {controlData.summary?.cancelledBillsCount || 0}
              </div>
              <p className="text-[11px] text-[#71675E] tabular-nums">
                Value: {formatNPR(controlData.summary?.cancelledBillsValue || 0)}
              </p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Voided KOT Lines</div>
              <div className="text-xl font-bold text-[#946000] tabular-nums">
                {controlData.summary?.voidedLinesCount || 0}
              </div>
              <p className="text-[11px] text-[#71675E] tabular-nums">
                Value: {formatNPR(controlData.summary?.voidedLinesValue || 0)}
              </p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Bill Reprints</div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">
                {controlData.summary?.reprintsCount || 0}
              </div>
              <p className="text-[11px] text-[#71675E]">Invoices printed more than once</p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Cash Drawer Variances</div>
              <div className="text-xl font-bold text-[#6B2837] tabular-nums">
                {controlData.summary?.cashVariancesCount || 0}
              </div>
              <p className="text-[11px] text-[#71675E] tabular-nums">
                Net: {formatNPR(controlData.summary?.netCashVariance || 0)}
              </p>
            </div>
          </div>

          <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-x-auto">
            {controlData.events.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#71675E]">
                No high-risk control events detected in this period.
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                    <th className="py-2.5 px-3 font-semibold">Timestamp</th>
                    <th className="py-2.5 px-3 font-semibold">Category</th>
                    <th className="py-2.5 px-3 font-semibold">Reference</th>
                    <th className="py-2.5 px-3 font-semibold">Staff</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                    <th className="py-2.5 px-3 font-semibold">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEE7DD]">
                  {controlData.events.map((ev: any) => (
                    <tr key={ev.id} className="hover:bg-[#F7F3EC]/60">
                      <td className="py-2.5 px-3 tabular-nums text-[#71675E]">
                        {new Date(ev.timestamp).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-semibold bg-[#FBEFEE] text-[#B33432] border border-[#E8C5C4]">
                          {ev.category.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-[#292320]">{ev.reference}</td>
                      <td className="py-2.5 px-3 text-[#292320]">{ev.actor}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#292320]">
                        {formatNPR(ev.amount)}
                      </td>
                      <td className="py-2.5 px-3 text-[#71675E]">{ev.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : activeTab === "activity" ? (
        filteredLogs.length === 0 ? (
          <div className="p-10 text-center bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg">
            <Lock className="h-8 w-8 text-[#71675E] mx-auto mb-2 opacity-50" />
            <h3 className="text-sm font-semibold text-[#292320]">No activity logs found</h3>
          </div>
        ) : (
          <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                  <th className="py-2.5 px-3 font-semibold">Timestamp</th>
                  <th className="py-2.5 px-3 font-semibold">User</th>
                  <th className="py-2.5 px-3 font-semibold">Action</th>
                  <th className="py-2.5 px-3 font-semibold">Module</th>
                  <th className="py-2.5 px-3 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEE7DD]">
                {filteredLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-[#F7F3EC]/60">
                    <td className="py-2.5 px-3 tabular-nums text-[#71675E]">
                      {new Date(l.createdAt || l.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-[#292320]">{l.user?.name || l.userName || "System"}</td>
                    <td className="py-2.5 px-3">
                      <span className="font-mono text-[11px] font-semibold text-[#6B2837]">{l.action || l.eventType}</span>
                    </td>
                    <td className="py-2.5 px-3 text-[#71675E]">{l.module || l.entityType || "Core"}</td>
                    <td className="py-2.5 px-3 text-[#71675E] max-w-md truncate">
                      {typeof l.details === "object" && l.details !== null ? JSON.stringify(l.details) : l.details || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : activeTab === "menu_hours" ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Restaurant Orders</div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">{menuData?.summary?.totalOrders || 0}</div>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Dining Revenue</div>
              <div className="text-xl font-bold text-[#28634B] tabular-nums">
                {formatNPR(menuData?.summary?.totalRevenue || 0)}
              </div>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Avg Order Value</div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">
                {formatNPR(menuData?.summary?.averageOrderValue || 0)}
              </div>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Peak Hour</div>
              <div className="text-xl font-bold text-[#6B2837] tabular-nums">{menuData?.summary?.peakHourLabel || "—"}</div>
              <p className="text-[11px] text-[#71675E] tabular-nums">
                {formatNPR(menuData?.summary?.peakHourRevenue || 0)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Order Channels */}
            <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-hidden">
              <div className="p-4 border-b border-[#EEE7DD]">
                <h3 className="text-sm font-bold text-[#292320]">Order Channel Breakdown</h3>
              </div>
              {(menuData?.channels || []).length === 0 ? (
                <div className="p-6 text-center text-xs text-[#71675E]">No restaurant orders in this period.</div>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                      <th className="py-2.5 px-3 font-semibold">Channel</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Orders</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEE7DD]">
                    {(menuData?.channels || []).map((c: any) => (
                      <tr key={c.channel} className="hover:bg-[#F7F3EC]/60">
                        <td className="py-2.5 px-3 font-semibold text-[#292320]">{c.channel.replace(/_/g, " ")}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[#71675E]">{c.orders}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#28634B]">
                          {formatNPR(c.revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Peak Hours */}
            <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-hidden">
              <div className="p-4 border-b border-[#EEE7DD]">
                <h3 className="text-sm font-bold text-[#292320]">Hourly Sales Distribution</h3>
              </div>
              {(menuData?.hourly || []).length === 0 ? (
                <div className="p-6 text-center text-xs text-[#71675E]">No hourly activity in this period.</div>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                      <th className="py-2.5 px-3 font-semibold">Hour</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Orders</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEE7DD]">
                    {(menuData?.hourly || []).map((h: any) => (
                      <tr key={h.hour} className="hover:bg-[#F7F3EC]/60">
                        <td className="py-2.5 px-3 font-mono font-semibold text-[#292320]">{h.label}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[#71675E]">{h.orders}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#292320]">
                          {formatNPR(h.revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Top Menu Items */}
          <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-hidden">
            <div className="p-4 border-b border-[#EEE7DD]">
              <h3 className="text-sm font-bold text-[#292320]">Top Selling Menu Items</h3>
            </div>
            {(menuData?.menuItems || []).length === 0 ? (
              <div className="p-8 text-center text-xs text-[#71675E]">No menu items sold in this period.</div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                    <th className="py-2.5 px-3 font-semibold">Dish / Menu Item</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Qty Sold</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Total Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEE7DD]">
                  {(menuData?.menuItems || []).slice(0, 30).map((d: any, idx: number) => (
                    <tr key={`${d.itemName}-${idx}`} className="hover:bg-[#F7F3EC]/60">
                      <td className="py-2.5 px-3 font-semibold text-[#292320]">{d.itemName}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[#71675E]">{d.quantity}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#28634B]">
                        {formatNPR(d.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Occupancy Rate</div>
              <div className="text-xl font-bold text-[#6B2837] tabular-nums">
                {hotelData?.summary?.occupancyPct || 0}%
              </div>
              <p className="text-[11px] text-[#71675E]">
                {hotelData?.summary?.occupiedRooms || 0} / {hotelData?.summary?.totalRooms || 0} rooms occupied
              </p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Room Revenue</div>
              <div className="text-xl font-bold text-[#28634B] tabular-nums">
                {formatNPR(hotelData?.summary?.roomRevenue || 0)}
              </div>
              <p className="text-[11px] text-[#71675E]">
                {hotelData?.summary?.roomNightsSold || 0} room nights posted
              </p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">ADR / RevPAR</div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">
                {formatNPR(hotelData?.summary?.adr || 0)}
              </div>
              <p className="text-[11px] text-[#71675E] tabular-nums">
                RevPAR: {formatNPR(hotelData?.summary?.revpar || 0)}
              </p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Open Guest Folios</div>
              <div className="text-xl font-bold text-[#B33432] tabular-nums">
                {formatNPR(hotelData?.summary?.openFoliosBalance || 0)}
              </div>
              <p className="text-[11px] text-[#71675E]">
                {hotelData?.summary?.openFoliosCount || 0} unsettled folios
              </p>
            </div>
          </div>

          <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-hidden">
            <div className="p-4 border-b border-[#EEE7DD]">
              <h3 className="text-sm font-bold text-[#292320]">Stays & Room Activity</h3>
            </div>
            {(hotelData?.recentStays || []).length === 0 ? (
              <div className="p-8 text-center text-xs text-[#71675E]">No hotel stays recorded in this period.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                      <th className="py-2.5 px-3 font-semibold">Stay #</th>
                      <th className="py-2.5 px-3 font-semibold">Guest</th>
                      <th className="py-2.5 px-3 font-semibold">Room</th>
                      <th className="py-2.5 px-3 font-semibold">Check-In</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Paid</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEE7DD]">
                    {(hotelData?.recentStays || []).map((st: any) => (
                      <tr key={st.id} className="hover:bg-[#F7F3EC]/60">
                        <td className="py-2.5 px-3 font-mono font-semibold text-[#292320]">{st.stayNumber}</td>
                        <td className="py-2.5 px-3 font-semibold text-[#292320]">{st.guestName}</td>
                        <td className="py-2.5 px-3 text-[#71675E]">
                          {st.roomNumber} ({st.roomType})
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-[#71675E]">
                          {new Date(st.checkInTime).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#292320]">
                          {formatNPR(parseMoney(st.totalAmount || 0))}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[#28634B]">
                          {formatNPR(parseMoney(st.paidAmount || 0))}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-semibold bg-[#EBF4F0] text-[#28634B] border border-[#C3DED0]">
                            {st.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
