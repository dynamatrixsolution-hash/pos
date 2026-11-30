"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { reportsRepository } from "../repositories/reports.repository";
import { formatNPR, parseMoney } from "@/lib/currency";
import {
  Calendar,
  TrendingUp,
  CreditCard,
  ShoppingBag,
  DollarSign,
  Clock,
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
} from "lucide-react";
import { Notify } from "@/lib/notify";
import {
  ReportHeader,
  ReportFilterBar,
  ReportSkeleton,
  getDateRangeForPreset,
} from "../components/ReportFilterBar";
import { ExportColumn } from "@/lib/export-service";

type DailyTab = "daybook" | "shifts" | "cash_movements";

export function DailyReportContainer() {
  const [activeTab, setActiveTab] = useState<DailyTab>("daybook");
  const [dateStr, setDateStr] = useState(() => new Date().toISOString().slice(0, 10));
  const [rangeStart, setRangeStart] = useState(() => getDateRangeForPreset("7d").startDate);
  const [rangeEnd, setRangeEnd] = useState(() => getDateRangeForPreset("7d").endDate);
  const [branches, setBranches] = useState<any[]>([]);
  const [selectedBranch, setSelectedBranch] = useState("ALL");
  const [movementType, setMovementType] = useState("ALL");

  const [reportData, setReportData] = useState<any>(null);
  const [dayBookData, setDayBookData] = useState<any>(null);
  const [shiftData, setShiftData] = useState<{ summary: any; shifts: any[]; variances: any[] }>({
    summary: null,
    shifts: [],
    variances: [],
  });
  const [cashData, setCashData] = useState<{ movements: any[]; summary: any }>({
    movements: [],
    summary: null,
  });
  const [loading, setLoading] = useState(true);

  const loadBranches = useCallback(async () => {
    try {
      const data = await reportsRepository.fetchBranches();
      setBranches(data);
    } catch (err) {
      console.error("Failed to load branches:", err);
    }
  }, []);

  const loadActiveTab = useCallback(async () => {
    try {
      setLoading(true);
      if (activeTab === "daybook") {
        const [summary, entries] = await Promise.all([
          reportsRepository.fetchDailyReport(dateStr, selectedBranch),
          reportsRepository.fetchDayBookEntries(dateStr, selectedBranch),
        ]);
        setReportData(summary);
        setDayBookData(entries);
      } else if (activeTab === "shifts") {
        const res = await reportsRepository.fetchShiftReports(rangeStart, rangeEnd, selectedBranch);
        setShiftData(res);
      } else {
        const res = await reportsRepository.fetchCashMovements(rangeStart, rangeEnd, selectedBranch, movementType);
        setCashData({ movements: res?.movements || [], summary: res?.summary || null });
      }
    } catch (err: any) {
      console.error("Failed to load daily report:", err);
      Notify.error(err?.message || "Failed to load daily report");
    } finally {
      setLoading(false);
    }
  }, [activeTab, dateStr, rangeStart, rangeEnd, selectedBranch, movementType]);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  useEffect(() => {
    loadActiveTab();
  }, [loadActiveTab]);

  // Build chronological Day Book entries
  const dayBookEntries = useMemo(() => {
    if (!dayBookData) return [];
    const list: Array<{
      id: string;
      time: string;
      rawDate: number;
      type: string;
      ref: string;
      particulars: string;
      inflow: number;
      outflow: number;
    }> = [];

    (dayBookData.sales || []).forEach((s: any) => {
      const dt = new Date(s.createdAt);
      list.push({
        id: `sale-${s.id}`,
        time: dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        rawDate: dt.getTime(),
        type: "SALE",
        ref: s.invoiceNumber || s.id.slice(0, 8),
        particulars: s.customer?.name || "Walk-in Customer",
        inflow: parseMoney(s.total ?? s.totalAmount ?? 0),
        outflow: 0,
      });
    });

    (dayBookData.incomes || []).forEach((inc: any) => {
      const dt = new Date(inc.createdAt);
      list.push({
        id: `inc-${inc.id}`,
        time: dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        rawDate: dt.getTime(),
        type: "INCOME",
        ref: inc.reference || "INC",
        particulars: `${inc.category?.name || "Other Income"}${inc.description ? ` - ${inc.description}` : ""}`,
        inflow: parseMoney(inc.amount || 0),
        outflow: 0,
      });
    });

    (dayBookData.purchases || []).forEach((p: any) => {
      const dt = new Date(p.createdAt);
      list.push({
        id: `pur-${p.id}`,
        time: dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        rawDate: dt.getTime(),
        type: "PURCHASE",
        ref: p.purchaseNumber || p.invoiceNumber || p.id.slice(0, 8),
        particulars: p.supplier?.name || "Supplier Purchase",
        inflow: 0,
        outflow: parseMoney(p.total ?? p.totalAmount ?? 0),
      });
    });

    (dayBookData.expenses || []).forEach((e: any) => {
      const dt = new Date(e.createdAt);
      list.push({
        id: `exp-${e.id}`,
        time: dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        rawDate: dt.getTime(),
        type: "EXPENSE",
        ref: e.reference || "EXP",
        particulars: `${e.category?.name || "Expense"}${e.description ? ` - ${e.description}` : ""}`,
        inflow: 0,
        outflow: parseMoney(e.amount || 0),
      });
    });

    (dayBookData.cashMovements || []).forEach((m: any) => {
      if (m.status === "VOIDED") return;
      const dt = new Date(m.createdAt);
      const isIn = m.type === "CASH_IN";
      list.push({
        id: `cm-${m.id}`,
        time: dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        rawDate: dt.getTime(),
        type: isIn ? "CASH IN" : "CASH OUT",
        ref: m.movementNumber || m.id.slice(0, 8),
        particulars: m.reason || m.description || (isIn ? "Drawer Cash In" : "Drawer Cash Out"),
        inflow: isIn ? parseMoney(m.amount || 0) : 0,
        outflow: !isIn ? parseMoney(m.amount || 0) : 0,
      });
    });

    return list.sort((a, b) => b.rawDate - a.rawDate);
  }, [dayBookData]);

  const salesTotal = parseMoney(reportData?.sales?.total || 0);
  const salesCount = Number(reportData?.sales?.count || 0);
  const salesTax = parseMoney(reportData?.sales?.tax || 0);
  const salesDiscount = parseMoney(reportData?.sales?.discount || 0);
  const purchaseTotal = parseMoney(reportData?.purchases?.total || 0);
  const expenseTotal = parseMoney(reportData?.expenses?.total || 0);
  const incomeTotal = parseMoney(reportData?.income?.total || 0);
  const grossProfit = parseMoney(reportData?.margins?.grossProfit || 0);
  const paymentMethods: any[] = reportData?.sales?.byPaymentMethod || [];

  // Build export configuration for the active tab
  const exportConfig = useMemo(() => {
    if (activeTab === "daybook") {
      const columns: ExportColumn[] = [
        { header: "Time", key: "time" },
        { header: "Type", key: "type" },
        { header: "Reference", key: "ref" },
        { header: "Particulars", key: "particulars" },
        { header: "Inflow (NPR)", key: "inflow", format: (v) => (v > 0 ? Number(v).toFixed(2) : "") },
        { header: "Outflow (NPR)", key: "outflow", format: (v) => (v > 0 ? Number(v).toFixed(2) : "") },
      ];
      return {
        filename: `Day_Book_${dateStr}`,
        title: "Daily Day Book",
        subtitle: `Sales: ${formatNPR(salesTotal)} | Purchases: ${formatNPR(purchaseTotal)} | Expenses: ${formatNPR(expenseTotal)}`,
        dateRange: dateStr,
        columns,
        data: dayBookEntries,
      };
    }

    if (activeTab === "shifts") {
      const columns: ExportColumn[] = [
        { header: "Shift #", key: "shiftNumber" },
        { header: "Register", key: "register", format: (_, r) => r.register?.name || "Main" },
        { header: "Cashier", key: "cashier", format: (_, r) => r.cashier?.name || "Staff" },
        { header: "Status", key: "status" },
        { header: "Opening Float", key: "openingBalance", format: (v) => parseMoney(v || 0).toFixed(2) },
        { header: "Cash Sales", key: "cashSales", format: (v) => parseMoney(v || 0).toFixed(2) },
        { header: "Non-Cash Sales", key: "nonCashSales", format: (v) => parseMoney(v || 0).toFixed(2) },
        { header: "Expected Cash", key: "expectedCash", format: (v) => parseMoney(v || 0).toFixed(2) },
        { header: "Actual Cash", key: "actualCash", format: (v) => (v !== null && v !== undefined ? parseMoney(v).toFixed(2) : "—") },
        { header: "Variance", key: "cashDifference", format: (v) => parseMoney(v || 0).toFixed(2) },
      ];
      return {
        filename: `Shift_Report_${rangeStart}_${rangeEnd}`,
        title: "Shift & Cash Variance Report",
        dateRange: `${rangeStart} to ${rangeEnd}`,
        columns,
        data: shiftData.shifts,
      };
    }

    const columns: ExportColumn[] = [
      { header: "Movement #", key: "movementNumber" },
      { header: "Date & Time", key: "createdAt", format: (v) => new Date(v).toLocaleString() },
      { header: "Type", key: "type" },
      { header: "Shift", key: "shift", format: (_, r) => r.shift?.shiftNumber || "—" },
      { header: "Reason", key: "reason", format: (v, r) => v || r.description || "—" },
      { header: "Entered By", key: "user", format: (_, r) => r.user?.name || "Staff" },
      { header: "Status", key: "status" },
      { header: "Amount (NPR)", key: "amount", format: (v) => parseMoney(v || 0).toFixed(2) },
    ];
    return {
      filename: `Cash_In_Out_${rangeStart}_${rangeEnd}`,
      title: "Cash In / Out Report",
      dateRange: `${rangeStart} to ${rangeEnd}`,
      columns,
      data: cashData.movements,
    };
  }, [activeTab, dateStr, rangeStart, rangeEnd, dayBookEntries, shiftData.shifts, cashData.movements, salesTotal, purchaseTotal, expenseTotal]);

  const shiftSummary = shiftData.summary;

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-7xl mx-auto">
      <ReportHeader
        icon={<Calendar className="h-5 w-5" />}
        title="Daily Reports"
        subtitle="Day book ledger, cashier shift reconciliation, cash variances, and drawer cash in/out"
        loading={loading}
        onRefresh={loadActiveTab}
        exportConfig={exportConfig}
      />

      {/* Inner Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#D8CEC1] pb-2 print:hidden">
        {(
          [
            ["daybook", "Day Book", BookOpen],
            ["shifts", "Shift & Variance Report", Clock],
            ["cash_movements", "Cash In / Out Report", ArrowDownLeft],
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
      {activeTab === "daybook" ? (
        <div className="flex flex-wrap items-center gap-2.5 bg-[#FFFCF7] p-3 border border-[#D8CEC1] rounded-lg print:hidden">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#71675E]">Business Date:</span>
            <input
              type="date"
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837] tabular-nums"
            />
          </div>
          <button
            type="button"
            onClick={() => setDateStr(new Date().toISOString().slice(0, 10))}
            className="px-2.5 py-1.5 text-[11px] font-medium bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] hover:bg-[#EEE7DD] cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => {
              const d = new Date();
              d.setDate(d.getDate() - 1);
              setDateStr(d.toISOString().slice(0, 10));
            }}
            className="px-2.5 py-1.5 text-[11px] font-medium bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] hover:bg-[#EEE7DD] cursor-pointer"
          >
            Yesterday
          </button>
          <select
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
          >
            <option value="ALL">All Outlets / Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <ReportFilterBar
          startDate={rangeStart}
          endDate={rangeEnd}
          onDateChange={(s, e) => {
            setRangeStart(s);
            setRangeEnd(e);
          }}
          branches={branches}
          selectedBranch={selectedBranch}
          onBranchChange={setSelectedBranch}
          extraFilters={
            activeTab === "cash_movements" ? (
              <select
                value={movementType}
                onChange={(e) => setMovementType(e.target.value)}
                className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
              >
                <option value="ALL">All Movements</option>
                <option value="CASH_IN">Cash In Only</option>
                <option value="CASH_OUT">Cash Out Only</option>
              </select>
            ) : undefined
          }
        />
      )}

      {/* Body */}
      {loading ? (
        <ReportSkeleton rows={6} kpis={4} />
      ) : activeTab === "daybook" ? (
        <div className="space-y-5">
          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-[#71675E]">
                <span>Gross Daily Sales</span>
                <TrendingUp className="h-4 w-4 text-[#28634B]" />
              </div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">{formatNPR(salesTotal)}</div>
              <p className="text-[11px] text-[#71675E] tabular-nums">
                {salesCount} invoices · Tax {formatNPR(salesTax)} · Disc {formatNPR(salesDiscount)}
              </p>
            </div>

            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-[#71675E]">
                <span>Stock Restock Purchases</span>
                <ShoppingBag className="h-4 w-4 text-[#946000]" />
              </div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">{formatNPR(purchaseTotal)}</div>
              <p className="text-[11px] text-[#71675E]">
                {reportData?.purchases?.count || 0} supplier bills received
              </p>
            </div>

            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-[#71675E]">
                <span>Operational Expenses</span>
                <DollarSign className="h-4 w-4 text-[#B33432]" />
              </div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">{formatNPR(expenseTotal)}</div>
              <p className="text-[11px] text-[#71675E]">
                {reportData?.expenses?.count || 0} vouchers · Other Income {formatNPR(incomeTotal)}
              </p>
            </div>

            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-[#71675E]">
                <span>Daily Gross Profit (COGS)</span>
                <TrendingUp className={`h-4 w-4 ${grossProfit >= 0 ? "text-[#28634B]" : "text-[#B33432]"}`} />
              </div>
              <div className={`text-xl font-bold tabular-nums ${grossProfit >= 0 ? "text-[#28634B]" : "text-[#B33432]"}`}>
                {formatNPR(grossProfit)}
              </div>
              <p className="text-[11px] text-[#71675E] tabular-nums">
                COGS: {formatNPR(parseMoney(reportData?.margins?.costOfGoodsSold || 0))}
              </p>
            </div>
          </div>

          {/* Tender Breakdown */}
          <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#EEE7DD] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#292320]">Tender & Settlement Breakdown</h3>
                <p className="text-xs text-[#71675E]">
                  Reconcile cash drawer collections against digital QR & card settlements
                </p>
              </div>
              <CreditCard className="h-4 w-4 text-[#6B2837]" />
            </div>

            {paymentMethods.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#71675E] bg-[#F7F3EC] rounded-lg">
                No payment tender records logged for {dateStr}.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                {paymentMethods.map((pm: any, idx: number) => {
                  const txCount = Number(pm.count ?? pm._count?.id ?? 0);
                  return (
                    <div key={idx} className="p-3.5 bg-[#F7F3EC] border border-[#D8CEC1] rounded-lg space-y-1">
                      <span className="text-[11px] font-semibold text-[#71675E] uppercase tracking-wider">
                        {(pm.method || pm.paymentMethod || "CASH").replace(/_/g, " ")}
                      </span>
                      <div className="text-lg font-bold text-[#292320] tabular-nums">
                        {formatNPR(parseMoney(pm.amount || pm._sum?.amount || 0))}
                      </div>
                      <p className="text-[11px] text-[#71675E] tabular-nums">
                        {txCount} {txCount === 1 ? "transaction" : "transactions"}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Chronological Day Book Ledger */}
          <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-hidden">
            <div className="p-4 border-b border-[#EEE7DD] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#292320]">Day Book Entries ({dayBookEntries.length})</h3>
                <p className="text-xs text-[#71675E]">Chronological log of all sales, purchases, expenses, income & cash movements</p>
              </div>
            </div>

            {dayBookEntries.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#71675E]">
                No ledger transactions recorded on {dateStr}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                      <th className="py-2.5 px-3 font-semibold">Time</th>
                      <th className="py-2.5 px-3 font-semibold">Type</th>
                      <th className="py-2.5 px-3 font-semibold">Ref #</th>
                      <th className="py-2.5 px-3 font-semibold">Particulars</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Inflow</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Outflow</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEE7DD]">
                    {dayBookEntries.map((row) => (
                      <tr key={row.id} className="hover:bg-[#F7F3EC]/60 transition-colors">
                        <td className="py-2.5 px-3 tabular-nums text-[#71675E]">{row.time}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              row.inflow > 0
                                ? "bg-[#EBF4F0] text-[#28634B] border-[#C3DED0]"
                                : "bg-[#FBEFEE] text-[#B33432] border-[#E8C5C4]"
                            }`}
                          >
                            {row.type}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#292320]">{row.ref}</td>
                        <td className="py-2.5 px-3 text-[#292320] font-medium">{row.particulars}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#28634B]">
                          {row.inflow > 0 ? formatNPR(row.inflow) : "—"}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#B33432]">
                          {row.outflow > 0 ? formatNPR(row.outflow) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : activeTab === "shifts" ? (
        <div className="space-y-5">
          {/* Shift Summary KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Total Shifts</div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">
                {shiftSummary?.totalShifts ?? shiftData.shifts.length}
              </div>
              <p className="text-[11px] text-[#71675E]">
                {shiftSummary?.openShifts || 0} open · {shiftSummary?.closedShifts || 0} closed
              </p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Total Shift Sales</div>
              <div className="text-xl font-bold text-[#28634B] tabular-nums">
                {formatNPR(shiftSummary?.totalSales || 0)}
              </div>
              <p className="text-[11px] text-[#71675E] tabular-nums">
                Cash {formatNPR(shiftSummary?.totalCashSales || 0)} · Digital {formatNPR(shiftSummary?.totalNonCashSales || 0)}
              </p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Expected vs Declared Cash</div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">
                {formatNPR(shiftSummary?.totalActualCash || 0)}
              </div>
              <p className="text-[11px] text-[#71675E] tabular-nums">
                Expected: {formatNPR(shiftSummary?.totalExpectedCash || 0)}
              </p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Net Cash Variance</div>
              <div
                className={`text-xl font-bold tabular-nums ${
                  (shiftSummary?.netVariance || 0) < 0
                    ? "text-[#B33432]"
                    : (shiftSummary?.netVariance || 0) > 0
                    ? "text-[#946000]"
                    : "text-[#28634B]"
                }`}
              >
                {formatNPR(shiftSummary?.netVariance || 0)}
              </div>
              <p className="text-[11px] text-[#71675E] tabular-nums">
                {shiftSummary?.shortageShiftsCount || 0} shortages · {shiftSummary?.excessShiftsCount || 0} excesses
              </p>
            </div>
          </div>

          {/* Shifts Table */}
          <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-x-auto">
            {shiftData.shifts.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#71675E]">
                No cashier shifts found for the selected period.
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                    <th className="py-2.5 px-3 font-semibold">Shift #</th>
                    <th className="py-2.5 px-3 font-semibold">Register / Cashier</th>
                    <th className="py-2.5 px-3 font-semibold">Opened</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Opening Float</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Total Sales</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Expected Cash</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Actual Cash</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Variance</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEE7DD]">
                  {shiftData.shifts.map((s: any) => {
                    const variance = parseMoney(s.cashDifference || 0);
                    return (
                      <tr key={s.id} className="hover:bg-[#F7F3EC]/60 transition-colors">
                        <td className="py-2.5 px-3 font-mono font-semibold text-[#292320]">{s.shiftNumber}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-[#292320]">{s.cashier?.name || "Cashier"}</div>
                          <div className="text-[11px] text-[#71675E]">{s.register?.name || "Main Register"}</div>
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-[#71675E]">
                          {s.startTime ? new Date(s.startTime).toLocaleString() : "—"}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[#71675E]">
                          {formatNPR(parseMoney(s.openingBalance || 0))}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#292320]">
                          {formatNPR(parseMoney(s.totalSales || 0))}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[#292320]">
                          {formatNPR(parseMoney(s.expectedCash || 0))}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#292320]">
                          {s.actualCash !== null && s.actualCash !== undefined ? formatNPR(parseMoney(s.actualCash)) : "—"}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right tabular-nums font-bold ${
                            variance < 0 ? "text-[#B33432]" : variance > 0 ? "text-[#946000]" : "text-[#28634B]"
                          }`}
                        >
                          {variance > 0 ? "+" : ""}
                          {formatNPR(variance)}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              s.status === "OPEN"
                                ? "bg-[#FEF6E6] text-[#946000] border-[#E8D5A8]"
                                : "bg-[#EBF4F0] text-[#28634B] border-[#C3DED0]"
                            }`}
                          >
                            {s.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Cash In / Out KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-[#71675E]">
                <span>Total Cash In</span>
                <ArrowDownLeft className="h-4 w-4 text-[#28634B]" />
              </div>
              <div className="text-xl font-bold text-[#28634B] tabular-nums">
                {formatNPR(cashData.summary?.totalCashIn || 0)}
              </div>
              <p className="text-[11px] text-[#71675E]">Drawer additions & float top-ups</p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-[#71675E]">
                <span>Total Cash Out</span>
                <ArrowUpRight className="h-4 w-4 text-[#B33432]" />
              </div>
              <div className="text-xl font-bold text-[#B33432] tabular-nums">
                {formatNPR(cashData.summary?.totalCashOut || 0)}
              </div>
              <p className="text-[11px] text-[#71675E]">Safe drops & petty cash payouts</p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Net Drawer Movement</div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">
                {formatNPR(cashData.summary?.netCashMovement || 0)}
              </div>
              <p className="text-[11px] text-[#71675E]">Cash In minus Cash Out</p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Total Entries</div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">
                {cashData.summary?.count || cashData.movements.length}
              </div>
              <p className="text-[11px] text-[#71675E]">Logged across registers</p>
            </div>
          </div>

          {/* Movements Table */}
          <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-x-auto">
            {cashData.movements.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#71675E]">
                No cash in/out movements recorded for this period.
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                    <th className="py-2.5 px-3 font-semibold">Ref #</th>
                    <th className="py-2.5 px-3 font-semibold">Date & Time</th>
                    <th className="py-2.5 px-3 font-semibold">Type</th>
                    <th className="py-2.5 px-3 font-semibold">Shift / Register</th>
                    <th className="py-2.5 px-3 font-semibold">Reason</th>
                    <th className="py-2.5 px-3 font-semibold">Entered By</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEE7DD]">
                  {cashData.movements.map((m: any) => {
                    const isIn = m.type === "CASH_IN";
                    return (
                      <tr key={m.id} className="hover:bg-[#F7F3EC]/60 transition-colors">
                        <td className="py-2.5 px-3 font-mono font-semibold text-[#292320]">
                          {m.movementNumber || m.id.slice(0, 8)}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-[#71675E]">
                          {new Date(m.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              isIn
                                ? "bg-[#EBF4F0] text-[#28634B] border-[#C3DED0]"
                                : "bg-[#FBEFEE] text-[#B33432] border-[#E8C5C4]"
                            }`}
                          >
                            {isIn ? "CASH IN" : "CASH OUT"}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-[#71675E]">
                          {m.shift?.shiftNumber || "—"} {m.shift?.register?.name ? `(${m.shift.register.name})` : ""}
                        </td>
                        <td className="py-2.5 px-3 text-[#292320]">{m.reason || m.description || "—"}</td>
                        <td className="py-2.5 px-3 text-[#71675E]">{m.user?.name || "Staff"}</td>
                        <td
                          className={`py-2.5 px-3 text-right tabular-nums font-bold ${
                            isIn ? "text-[#28634B]" : "text-[#B33432]"
                          }`}
                        >
                          {isIn ? "+" : "-"}
                          {formatNPR(parseMoney(m.amount || 0))}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-semibold bg-[#F7F3EC] text-[#292320] border border-[#D8CEC1]">
                            {m.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
