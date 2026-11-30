"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { reportsRepository } from "../repositories/reports.repository";
import { formatNPR, parseMoney } from "@/lib/currency";
import {
  PieChart,
  ShieldCheck,
  Landmark,
} from "lucide-react";
import { Notify } from "@/lib/notify";
import {
  ReportHeader,
  ReportFilterBar,
  ReportSkeleton,
  getDateRangeForPreset,
} from "../components/ReportFilterBar";
import { ExportColumn } from "@/lib/export-service";

type AccountingTab = "pnl" | "tax" | "cash_bank";
type ComplianceType = "SALES_BOOK" | "MASTER_SALES" | "CANCELLED" | "REPRINTS" | "CREDIT_NOTES" | "DEBIT_NOTES";

export function AccountingReportContainer() {
  const [activeTab, setActiveTab] = useState<AccountingTab>("pnl");
  const [startDate, setStartDate] = useState(() => getDateRangeForPreset("month").startDate);
  const [endDate, setEndDate] = useState(() => getDateRangeForPreset("month").endDate);
  const [branches, setBranches] = useState<any[]>([]);
  const [selectedBranch, setSelectedBranch] = useState("ALL");

  // P&L + Cash/Bank data
  const [data, setData] = useState<{ report: any; customers: any[]; suppliers: any[] } | null>(null);
  // Tax/IRD Compliance data
  const [complianceType, setComplianceType] = useState<ComplianceType>("SALES_BOOK");
  const [complianceRows, setComplianceRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadBranches = useCallback(async () => {
    try {
      const bList = await reportsRepository.fetchBranches();
      setBranches(bList);
    } catch (err) {
      console.error("Failed to load branches:", err);
    }
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      if (activeTab === "tax") {
        const params: Record<string, string> = {
          reportType: complianceType,
          startDate,
          endDate,
        };
        if (selectedBranch !== "ALL") params.branchId = selectedBranch;
        const res = await reportsRepository.fetchComplianceReport(params);
        setComplianceRows(Array.isArray(res) ? res : res?.items || res?.records || []);
      } else {
        const res = await reportsRepository.fetchAccountingData(
          startDate,
          endDate,
          selectedBranch !== "ALL" ? selectedBranch : undefined
        );
        setData(res);
      }
    } catch (err: any) {
      console.error("Failed to load accounting data:", err);
      Notify.error(err?.message || "Failed to load accounting data");
    } finally {
      setLoading(false);
    }
  }, [activeTab, startDate, endDate, selectedBranch, complianceType]);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // P&L calculations from authoritative /api/v1/reports aggregation
  const report = data?.report;
  const totalSales = parseMoney(report?.sales?.total || 0);
  const restaurantSales = parseMoney(report?.restaurant?.sales || 0);
  const retailSales = Math.max(0, totalSales - restaurantSales);
  const salesTax = parseMoney(report?.sales?.tax || 0);
  const salesDiscount = parseMoney(report?.sales?.discount || 0);
  const cogs = parseMoney(report?.margins?.costOfGoodsSold || 0);
  const grossProfit = parseMoney(report?.margins?.grossProfit ?? totalSales - cogs);
  const otherIncome = parseMoney(report?.income?.total || 0);
  const totalExpenses = parseMoney(report?.expenses?.total || 0);
  const expensesByCategory: any[] = report?.expenses?.byCategory || [];
  const netIncome = parseMoney(report?.margins?.netProfit ?? grossProfit + otherIncome - totalExpenses);
  const grossMarginPct = totalSales > 0 ? ((grossProfit / totalSales) * 100).toFixed(1) : "0.0";
  const netMarginPct = totalSales > 0 ? ((netIncome / totalSales) * 100).toFixed(1) : "0.0";

  const totalReceivables = useMemo(
    () => (data?.customers || []).reduce((acc: number, c: any) => acc + Math.max(0, parseMoney(c.currentBalance ?? c.balance ?? 0)), 0),
    [data?.customers]
  );
  const totalPayables = useMemo(
    () => (data?.suppliers || []).reduce((acc: number, s: any) => acc + Math.max(0, parseMoney(s.currentBalance ?? s.balance ?? 0)), 0),
    [data?.suppliers]
  );

  // Cash & Bank Book Lite grouped by payment method
  const cashBankSummary = useMemo(() => {
    const raw: any[] = report?.cashAndBankBook || [];
    const map = new Map<string, { method: string; book: "Cash Book" | "Bank / Digital Book"; inflow: number; outflow: number; count: number }>();
    raw.forEach((item) => {
      const m = item.method || "CASH";
      const existing = map.get(m) || {
        method: m,
        book: m === "CASH" ? "Cash Book" : "Bank / Digital Book",
        inflow: 0,
        outflow: 0,
        count: 0,
      };
      if (item.type === "SENT") existing.outflow += parseMoney(item.amount || 0);
      else existing.inflow += parseMoney(item.amount || 0);
      existing.count += Number(item.count || 0);
      map.set(m, existing);
    });
    return Array.from(map.values()).map((r) => ({ ...r, net: r.inflow - r.outflow }));
  }, [report?.cashAndBankBook]);

  // Tax summary totals
  const taxTotals = useMemo(() => {
    const taxable = complianceRows.reduce((s, r) => s + parseMoney(r.taxableSales ?? r.subtotal ?? 0), 0);
    const vat = complianceRows.reduce((s, r) => s + parseMoney(r.vatTax ?? r.vat ?? r.tax ?? 0), 0);
    const gross = complianceRows.reduce((s, r) => s + parseMoney(r.totalSales ?? r.total ?? 0), 0);
    return { taxable, vat, gross };
  }, [complianceRows]);

  const exportConfig = useMemo(() => {
    if (activeTab === "pnl") {
      const rows = [
        { line: "Total Sales Revenue", amount: totalSales.toFixed(2) },
        { line: "  - Restaurant F&B Sales", amount: restaurantSales.toFixed(2) },
        { line: "  - Retail / POS Sales", amount: retailSales.toFixed(2) },
        { line: "Less: Cost of Goods Sold (COGS)", amount: (-cogs).toFixed(2) },
        { line: `Gross Profit (${grossMarginPct}%)`, amount: grossProfit.toFixed(2) },
        { line: "Add: Other Income", amount: otherIncome.toFixed(2) },
        { line: "Less: Operating Expenses", amount: (-totalExpenses).toFixed(2) },
        { line: `Net Operating Profit (${netMarginPct}%)`, amount: netIncome.toFixed(2) },
        { line: "Accounts Receivable", amount: totalReceivables.toFixed(2) },
        { line: "Accounts Payable", amount: totalPayables.toFixed(2) },
      ];
      const columns: ExportColumn[] = [
        { header: "Account / Line Item", key: "line" },
        { header: "Amount (NPR)", key: "amount" },
      ];
      return {
        filename: `Profit_And_Loss_${startDate}_${endDate}`,
        title: "Profit & Loss Statement",
        dateRange: `${startDate} to ${endDate}`,
        columns,
        data: rows,
      };
    }

    if (activeTab === "cash_bank") {
      const columns: ExportColumn[] = [
        { header: "Book", key: "book" },
        { header: "Payment Method", key: "method" },
        { header: "Transactions", key: "count" },
        { header: "Inflow (NPR)", key: "inflow", format: (v) => Number(v).toFixed(2) },
        { header: "Outflow (NPR)", key: "outflow", format: (v) => Number(v).toFixed(2) },
        { header: "Net Balance (NPR)", key: "net", format: (v) => Number(v).toFixed(2) },
      ];
      return {
        filename: `Cash_Bank_Book_${startDate}_${endDate}`,
        title: "Cash & Bank Book Summary",
        dateRange: `${startDate} to ${endDate}`,
        columns,
        data: cashBankSummary,
      };
    }

    const columns: ExportColumn[] = [
      { header: "Bill / Ref #", key: "billNo", format: (_, r) => r.billNo || r.invoiceNumber || r.noteNumber || "—" },
      { header: "Date", key: "date", format: (v, r) => v || r.cancelledAt || "—" },
      { header: "Party", key: "buyerName", format: (_, r) => r.buyerName || r.customerName || r.cancelledBy || "—" },
      { header: "Taxable (NPR)", key: "taxableSales", format: (_, r) => parseMoney(r.taxableSales ?? r.subtotal ?? 0).toFixed(2) },
      { header: "VAT 13% (NPR)", key: "vatTax", format: (_, r) => parseMoney(r.vatTax ?? r.vat ?? r.tax ?? 0).toFixed(2) },
      { header: "Total (NPR)", key: "totalSales", format: (_, r) => parseMoney(r.totalSales ?? r.total ?? 0).toFixed(2) },
      { header: "Status", key: "isActive", format: (_, r) => r.isActive || r.syncStatus || "RECORDED" },
    ];
    return {
      filename: `IRD_${complianceType}_${startDate}_${endDate}`,
      title: `Sales Tax / IRD Register — ${complianceType.replace(/_/g, " ")}`,
      dateRange: `${startDate} to ${endDate}`,
      columns,
      data: complianceRows,
    };
  }, [
    activeTab,
    startDate,
    endDate,
    totalSales,
    restaurantSales,
    retailSales,
    cogs,
    grossProfit,
    grossMarginPct,
    otherIncome,
    totalExpenses,
    netIncome,
    netMarginPct,
    totalReceivables,
    totalPayables,
    cashBankSummary,
    complianceType,
    complianceRows,
  ]);

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-7xl mx-auto">
      <ReportHeader
        icon={<PieChart className="h-5 w-5" />}
        title="Accounting & Tax Reports"
        subtitle="Profit & loss statement, revenue & COGS breakdown, Nepal IRD VAT registers, and cash/bank books"
        loading={loading}
        onRefresh={loadData}
        exportConfig={exportConfig}
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#D8CEC1] pb-2 print:hidden">
        {(
          [
            ["pnl", "Profit & Loss", PieChart],
            ["tax", "Sales Tax / IRD Summary", ShieldCheck],
            ["cash_bank", "Cash & Bank Books", Landmark],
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
        extraFilters={
          activeTab === "tax" ? (
            <select
              value={complianceType}
              onChange={(e) => setComplianceType(e.target.value as ComplianceType)}
              className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
            >
              <option value="SALES_BOOK">Sales Book Register (Annex-6)</option>
              <option value="MASTER_SALES">Master Sales Register (Annex-5)</option>
              <option value="CREDIT_NOTES">Credit Notes Book</option>
              <option value="DEBIT_NOTES">Debit Notes Book</option>
              <option value="CANCELLED">Cancelled / Voided Invoices</option>
              <option value="REPRINTS">Invoice Reprints Log</option>
            </select>
          ) : undefined
        }
      />

      {loading ? (
        <ReportSkeleton rows={6} kpis={3} />
      ) : activeTab === "pnl" ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Income Statement */}
          <div className="lg:col-span-2 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#EEE7DD] pb-3">
              <h3 className="text-sm font-bold text-[#292320]">Income Statement (Profit & Loss)</h3>
              <span className="text-[11px] text-[#71675E] tabular-nums">
                {report?.sales?.count || 0} invoices · Tax {formatNPR(salesTax)} · Disc {formatNPR(salesDiscount)}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-[#EEE7DD]">
                <span className="font-semibold text-[#292320]">Total Sales Revenue</span>
                <span className="font-bold text-[#28634B] tabular-nums">{formatNPR(totalSales)}</span>
              </div>

              <div className="flex items-center justify-between py-1 pl-4 text-[#71675E]">
                <span>Restaurant & Dining F&B</span>
                <span className="tabular-nums">{formatNPR(restaurantSales)}</span>
              </div>
              <div className="flex items-center justify-between py-1 pl-4 border-b border-[#EEE7DD] text-[#71675E]">
                <span>Retail & Counter POS</span>
                <span className="tabular-nums">{formatNPR(retailSales)}</span>
              </div>

              <div className="flex items-center justify-between py-1.5 border-b border-[#EEE7DD]">
                <span className="text-[#71675E]">Less: Cost of Goods Sold (Retail + Recipe COGS)</span>
                <span className="text-[#B33432] tabular-nums font-medium">({formatNPR(cogs)})</span>
              </div>

              <div className="flex items-center justify-between py-2 bg-[#F7F3EC] px-3 rounded-md font-bold">
                <span className="text-[#292320]">Gross Profit (Margin: {grossMarginPct}%)</span>
                <span className="text-[#292320] tabular-nums">{formatNPR(grossProfit)}</span>
              </div>

              {otherIncome > 0 && (
                <div className="flex items-center justify-between py-1.5 border-b border-[#EEE7DD]">
                  <span className="text-[#28634B]">Add: Other Operating Income</span>
                  <span className="text-[#28634B] tabular-nums font-medium">+{formatNPR(otherIncome)}</span>
                </div>
              )}

              <div className="flex items-center justify-between py-1.5 border-b border-[#EEE7DD]">
                <span className="text-[#71675E]">Less: Operating & Overhead Expenses</span>
                <span className="text-[#B33432] tabular-nums font-medium">({formatNPR(totalExpenses)})</span>
              </div>

              {expensesByCategory.length > 0 && (
                <div className="pl-4 space-y-1 pb-1">
                  {expensesByCategory.map((cat: any, idx: number) => (
                    <div key={idx} className="flex items-center justify-between text-[11px] text-[#71675E]">
                      <span>{cat.categoryName}</span>
                      <span className="tabular-nums">({formatNPR(parseMoney(cat.amount || 0))})</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between py-3 bg-[#6B2837] text-white px-3 rounded-md font-bold text-sm">
                <span>Net Operating Profit (Margin: {netMarginPct}%)</span>
                <span className="tabular-nums">{formatNPR(netIncome)}</span>
              </div>
            </div>
          </div>

          {/* Working Capital Snapshot */}
          <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#292320] border-b border-[#EEE7DD] pb-3">
              Working Capital Snapshot
            </h3>
            <div className="space-y-3 text-xs">
              <div className="p-3.5 bg-[#F7F3EC] border border-[#D8CEC1] rounded-lg space-y-1">
                <span className="text-[#71675E]">Accounts Receivable (Asset)</span>
                <div className="text-lg font-bold text-[#292320] tabular-nums">{formatNPR(totalReceivables)}</div>
                <p className="text-[11px] text-[#71675E]">Owed by credit customers</p>
              </div>
              <div className="p-3.5 bg-[#F7F3EC] border border-[#D8CEC1] rounded-lg space-y-1">
                <span className="text-[#71675E]">Accounts Payable (Liability)</span>
                <div className="text-lg font-bold text-[#B33432] tabular-nums">{formatNPR(totalPayables)}</div>
                <p className="text-[11px] text-[#71675E]">Owed to vendors & suppliers</p>
              </div>
              <div className="p-3.5 bg-[#EBF4F0] border border-[#C3DED0] rounded-lg space-y-1">
                <span className="text-[#28634B] font-semibold">Net Credit Position</span>
                <div className="text-lg font-bold text-[#28634B] tabular-nums">
                  {formatNPR(totalReceivables - totalPayables)}
                </div>
                <p className="text-[11px] text-[#28634B]">Receivables minus payables</p>
              </div>
            </div>
          </div>
        </div>
      ) : activeTab === "tax" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Taxable Turnover</div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">{formatNPR(taxTotals.taxable)}</div>
              <p className="text-[11px] text-[#71675E]">Base amount subject to 13% VAT</p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">13% VAT Collected</div>
              <div className="text-xl font-bold text-[#6B2837] tabular-nums">{formatNPR(taxTotals.vat)}</div>
              <p className="text-[11px] text-[#71675E]">Tax payable to IRD</p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Gross Register Total</div>
              <div className="text-xl font-bold text-[#28634B] tabular-nums">{formatNPR(taxTotals.gross)}</div>
              <p className="text-[11px] text-[#71675E]">{complianceRows.length} register rows</p>
            </div>
          </div>

          <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-x-auto">
            {complianceRows.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#71675E]">
                No IRD register records found for this period.
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                    <th className="py-2.5 px-3 font-semibold">Bill / Ref #</th>
                    <th className="py-2.5 px-3 font-semibold">Date</th>
                    <th className="py-2.5 px-3 font-semibold">Buyer / Staff</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Taxable</th>
                    <th className="py-2.5 px-3 font-semibold text-right">VAT 13%</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Total</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEE7DD]">
                  {complianceRows.map((r: any, i: number) => (
                    <tr key={r.billNo || r.invoiceNumber || r.noteNumber || i} className="hover:bg-[#F7F3EC]/60">
                      <td className="py-2.5 px-3 font-mono font-semibold text-[#292320]">
                        {r.billNo || r.invoiceNumber || r.noteNumber || "—"}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums text-[#71675E]">{r.date || r.cancelledAt || "—"}</td>
                      <td className="py-2.5 px-3 text-[#292320]">{r.buyerName || r.customerName || r.cancelledBy || r.lastPrintedBy || "—"}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[#292320]">
                        {formatNPR(parseMoney(r.taxableSales ?? r.subtotal ?? 0))}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-medium text-[#6B2837]">
                        {formatNPR(parseMoney(r.vatTax ?? r.vat ?? r.tax ?? 0))}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#28634B]">
                        {formatNPR(parseMoney(r.totalSales ?? r.total ?? 0))}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-semibold bg-[#EBF4F0] text-[#28634B] border border-[#C3DED0]">
                          {r.isActive || r.syncStatus || (r.printCount ? `${r.printCount} prints` : "OK")}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Total Inflows (Received)</div>
              <div className="text-xl font-bold text-[#28634B] tabular-nums">
                {formatNPR(cashBankSummary.reduce((s, r) => s + r.inflow, 0))}
              </div>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Total Outflows (Sent)</div>
              <div className="text-xl font-bold text-[#B33432] tabular-nums">
                {formatNPR(cashBankSummary.reduce((s, r) => s + r.outflow, 0))}
              </div>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Net Cash & Bank Flow</div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">
                {formatNPR(cashBankSummary.reduce((s, r) => s + r.net, 0))}
              </div>
            </div>
          </div>

          <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-x-auto">
            {cashBankSummary.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#71675E]">
                No cash or bank payment flows recorded for this period.
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                    <th className="py-2.5 px-3 font-semibold">Book</th>
                    <th className="py-2.5 px-3 font-semibold">Payment Channel</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Transactions</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Inflow</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Outflow</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Net Flow</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEE7DD]">
                  {cashBankSummary.map((row) => (
                    <tr key={row.method} className="hover:bg-[#F7F3EC]/60">
                      <td className="py-2.5 px-3 font-semibold text-[#292320]">{row.book}</td>
                      <td className="py-2.5 px-3 font-mono text-[#71675E]">{row.method.replace(/_/g, " ")}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[#71675E]">{row.count}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#28634B]">
                        {formatNPR(row.inflow)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#B33432]">
                        {formatNPR(row.outflow)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#292320]">
                        {formatNPR(row.net)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
