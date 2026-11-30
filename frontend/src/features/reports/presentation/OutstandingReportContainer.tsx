"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { reportsRepository } from "../repositories/reports.repository";
import { formatNPR, parseMoney } from "@/lib/currency";
import {
  Users,
  Building2,
  Search,
  BookOpen,
  ArrowRight,
  Clock,
  AlertCircle,
} from "lucide-react";
import { Notify } from "@/lib/notify";
import { ReportHeader, ReportSkeleton } from "../components/ReportFilterBar";
import { ExportColumn } from "@/lib/export-service";

type OutstandingTab = "customers" | "suppliers" | "aging" | "overdue" | "statement";

export function OutstandingReportContainer() {
  const [activeTab, setActiveTab] = useState<OutstandingTab>("customers");
  const [customers, setCustomers] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [selectedBranch, setSelectedBranch] = useState("ALL");
  const [showAllParties, setShowAllParties] = useState(false);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  // Aging & Overdue state
  const [agingType, setAgingType] = useState<"receivables" | "payables" | "all">("all");
  const [creditDays, setCreditDays] = useState(15);
  const [agingData, setAgingData] = useState<any>(null);
  const [agingLoading, setAgingLoading] = useState(false);

  // Party Statement state
  const [partyType, setPartyType] = useState<"customer" | "supplier">("customer");
  const [selectedPartyId, setSelectedPartyId] = useState("");
  const [statementLoading, setStatementLoading] = useState(false);
  const [statementParty, setStatementParty] = useState<any>(null);
  const [statementLedger, setStatementLedger] = useState<any[]>([]);
  const [stmtStartDate, setStmtStartDate] = useState("");
  const [stmtEndDate, setStmtEndDate] = useState("");

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [res, bList] = await Promise.all([
        reportsRepository.fetchOutstanding(),
        reportsRepository.fetchBranches().catch(() => []),
      ]);
      setCustomers(res.customers || []);
      setSuppliers(res.suppliers || []);
      setBranches(bList || []);
    } catch (err: any) {
      console.error("Failed to load outstanding balances:", err);
      Notify.error(err?.message || "Failed to load outstanding data");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAging = useCallback(async () => {
    try {
      setAgingLoading(true);
      const res = await reportsRepository.fetchAgingReport(agingType, creditDays, selectedBranch);
      setAgingData(res);
    } catch (err: any) {
      console.error("Failed to load aging report:", err);
      Notify.error(err?.message || "Failed to load aging report");
    } finally {
      setAgingLoading(false);
    }
  }, [agingType, creditDays, selectedBranch]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (activeTab === "aging" || activeTab === "overdue") {
      loadAging();
    }
  }, [activeTab, loadAging]);

  const loadStatement = useCallback(async (type: "customer" | "supplier", id: string) => {
    if (!id) {
      setStatementParty(null);
      setStatementLedger([]);
      return;
    }
    try {
      setStatementLoading(true);
      const res: any = await reportsRepository.fetchPartyLedger(type, id);
      setStatementParty(type === "customer" ? res.customer : res.supplier);
      setStatementLedger(res.ledger || []);
    } catch (err: any) {
      console.error("Failed to load party statement:", err);
      Notify.error(err?.message || "Failed to load party statement");
    } finally {
      setStatementLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "statement" && selectedPartyId) {
      loadStatement(partyType, selectedPartyId);
    }
  }, [activeTab, partyType, selectedPartyId, loadStatement]);

  const openPartyStatement = (type: "customer" | "supplier", id: string) => {
    setPartyType(type);
    setSelectedPartyId(id);
    setActiveTab("statement");
  };

  const outstandingCustomers = useMemo(
    () => customers.filter((c) => parseMoney(c.currentBalance ?? c.balance ?? 0) > 0),
    [customers]
  );

  const outstandingSuppliers = useMemo(
    () => suppliers.filter((s) => parseMoney(s.currentBalance ?? s.balance ?? 0) > 0),
    [suppliers]
  );

  const displayedCustomers = useMemo(() => {
    const base = showAllParties ? customers : outstandingCustomers;
    return base.filter(
      (c) =>
        !search ||
        c.name?.toLowerCase().includes(search.toLowerCase()) ||
        (c.phone && c.phone.includes(search))
    );
  }, [customers, outstandingCustomers, showAllParties, search]);

  const displayedSuppliers = useMemo(() => {
    const base = showAllParties ? suppliers : outstandingSuppliers;
    return base.filter(
      (s) =>
        !search ||
        s.name?.toLowerCase().includes(search.toLowerCase()) ||
        (s.phone && s.phone.includes(search))
    );
  }, [suppliers, outstandingSuppliers, showAllParties, search]);

  const totalReceivables = useMemo(
    () => outstandingCustomers.reduce((acc, c) => acc + parseMoney(c.currentBalance ?? c.balance ?? 0), 0),
    [outstandingCustomers]
  );

  const totalPayables = useMemo(
    () => outstandingSuppliers.reduce((acc, s) => acc + parseMoney(s.currentBalance ?? s.balance ?? 0), 0),
    [outstandingSuppliers]
  );

  const filteredAgingRows = useMemo(() => {
    const rows: any[] = agingData?.agingSummary || [];
    if (!search) return rows;
    const q = search.toLowerCase();
    return rows.filter(
      (r) => r.partyName?.toLowerCase().includes(q) || (r.phone && r.phone.includes(q))
    );
  }, [agingData, search]);

  const filteredOverdue = useMemo(() => {
    const rows: any[] = agingData?.overdueInvoices || [];
    if (!search) return rows;
    const q = search.toLowerCase();
    return rows.filter(
      (r) =>
        r.partyName?.toLowerCase().includes(q) ||
        r.invoiceNumber?.toLowerCase().includes(q) ||
        (r.phone && r.phone.includes(q))
    );
  }, [agingData, search]);

  const filteredLedger = useMemo(() => {
    return statementLedger.filter((entry) => {
      const dt = new Date(entry.createdAt);
      if (stmtStartDate && dt < new Date(`${stmtStartDate}T00:00:00`)) return false;
      if (stmtEndDate && dt > new Date(`${stmtEndDate}T23:59:59`)) return false;
      return true;
    });
  }, [statementLedger, stmtStartDate, stmtEndDate]);

  const stmtTotals = useMemo(() => {
    const debit = filteredLedger.reduce((s, e) => s + parseMoney(e.debit || 0), 0);
    const credit = filteredLedger.reduce((s, e) => s + parseMoney(e.credit || 0), 0);
    const closing =
      filteredLedger.length > 0
        ? parseMoney(filteredLedger[filteredLedger.length - 1].balance || 0)
        : parseMoney(statementParty?.balance || 0);
    return { debit, credit, closing };
  }, [filteredLedger, statementParty]);

  const exportConfig = useMemo(() => {
    if (activeTab === "aging") {
      const columns: ExportColumn[] = [
        { header: "Party", key: "partyName" },
        { header: "Type", key: "partyType" },
        { header: "Invoices", key: "invoiceCount" },
        { header: "0-30 Days", key: "b0_30", format: (v) => Number(v || 0).toFixed(2) },
        { header: "31-60 Days", key: "b31_60", format: (v) => Number(v || 0).toFixed(2) },
        { header: "61-90 Days", key: "b61_90", format: (v) => Number(v || 0).toFixed(2) },
        { header: "90+ Days", key: "b90_plus", format: (v) => Number(v || 0).toFixed(2) },
        { header: "Total Balance", key: "totalBalance", format: (v) => Number(v || 0).toFixed(2) },
      ];
      return {
        filename: `Aging_Summary_${agingType}`,
        title: "AR / AP Aging Summary",
        subtitle: `Scope: ${agingType.toUpperCase()}`,
        columns,
        data: filteredAgingRows,
      };
    }

    if (activeTab === "overdue") {
      const columns: ExportColumn[] = [
        { header: "Invoice #", key: "invoiceNumber" },
        { header: "Type", key: "type" },
        { header: "Party", key: "partyName" },
        { header: "Invoice Date", key: "invoiceDate", format: (v) => new Date(v).toLocaleDateString() },
        { header: "Due Date", key: "dueDate", format: (v) => new Date(v).toLocaleDateString() },
        { header: "Days Overdue", key: "daysOverdue" },
        { header: "Balance Due (NPR)", key: "balanceDue", format: (v) => Number(v || 0).toFixed(2) },
      ];
      return {
        filename: `Overdue_Invoices_${creditDays}d`,
        title: "Overdue Invoices Report",
        subtitle: `Credit Term: ${creditDays} days`,
        columns,
        data: filteredOverdue,
      };
    }

    if (activeTab === "statement") {
      const columns: ExportColumn[] = [
        { header: "Date", key: "createdAt", format: (v) => new Date(v).toLocaleDateString() },
        { header: "Type", key: "type" },
        { header: "Reference", key: "reference", format: (v) => v || "—" },
        { header: "Description", key: "description", format: (v) => v || "—" },
        { header: "Debit (NPR)", key: "debit", format: (v) => parseMoney(v || 0).toFixed(2) },
        { header: "Credit (NPR)", key: "credit", format: (v) => parseMoney(v || 0).toFixed(2) },
        { header: "Running Balance", key: "balance", format: (v) => parseMoney(v || 0).toFixed(2) },
      ];
      return {
        filename: `Party_Statement_${(statementParty?.name || "party").replace(/\s+/g, "_")}`,
        title: `Party Statement — ${statementParty?.name || "Select Party"}`,
        subtitle: `${partyType.toUpperCase()} · Closing Balance: ${formatNPR(stmtTotals.closing)}`,
        dateRange: stmtStartDate || stmtEndDate ? `${stmtStartDate || "Start"} to ${stmtEndDate || "Today"}` : "All Time",
        columns,
        data: filteredLedger,
      };
    }

    const isCust = activeTab === "customers";
    const list = isCust ? displayedCustomers : displayedSuppliers;
    const columns: ExportColumn[] = [
      { header: "Party Name", key: "name" },
      { header: "Phone", key: "phone", format: (v) => v || "—" },
      { header: "Email", key: "email", format: (v) => v || "—" },
      { header: "Balance (NPR)", key: "balance", format: (_, r) => parseMoney(r.currentBalance ?? r.balance ?? 0).toFixed(2) },
    ];
    return {
      filename: isCust ? "Receivable_Summary" : "Payable_Summary",
      title: isCust ? "Customer Receivable Summary" : "Supplier Payable Summary",
      subtitle: `${list.length} accounts · Total ${formatNPR(isCust ? totalReceivables : totalPayables)}`,
      columns,
      data: list,
    };
  }, [
    activeTab,
    agingType,
    creditDays,
    filteredAgingRows,
    filteredOverdue,
    displayedCustomers,
    displayedSuppliers,
    totalReceivables,
    totalPayables,
    statementParty,
    partyType,
    filteredLedger,
    stmtTotals.closing,
    stmtStartDate,
    stmtEndDate,
  ]);

  const partyOptions = partyType === "customer" ? customers : suppliers;
  const buckets = agingData?.bucketTotals || { b0_30: 0, b31_60: 0, b61_90: 0, b90_plus: 0, totalOutstanding: 0 };

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-7xl mx-auto">
      <ReportHeader
        icon={<Users className="h-5 w-5" />}
        title="Outstanding, Aging & Party Statements"
        subtitle="Receivables, payables, 0–30 / 31–60 / 61–90 / 90+ aging buckets, overdue invoices & party statements"
        loading={loading || agingLoading || statementLoading}
        onRefresh={() => {
          if (activeTab === "aging" || activeTab === "overdue") loadAging();
          else if (activeTab === "statement" && selectedPartyId) loadStatement(partyType, selectedPartyId);
          else loadData();
        }}
        exportConfig={exportConfig}
      />

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold text-[#71675E]">
            <span>Customer Receivables (Udhari)</span>
            <Users className="h-4 w-4 text-[#B33432]" />
          </div>
          <div className="text-xl font-bold text-[#B33432] tabular-nums">{formatNPR(totalReceivables)}</div>
          <p className="text-[11px] text-[#71675E]">{outstandingCustomers.length} accounts with balance due</p>
        </div>

        <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold text-[#71675E]">
            <span>Supplier Payables (Liabilities)</span>
            <Building2 className="h-4 w-4 text-[#946000]" />
          </div>
          <div className="text-xl font-bold text-[#946000] tabular-nums">{formatNPR(totalPayables)}</div>
          <p className="text-[11px] text-[#71675E]">{outstandingSuppliers.length} vendors owed</p>
        </div>

        <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
          <div className="text-xs font-semibold text-[#71675E]">Net Credit Position</div>
          <div
            className={`text-xl font-bold tabular-nums ${
              totalReceivables - totalPayables >= 0 ? "text-[#28634B]" : "text-[#B33432]"
            }`}
          >
            {formatNPR(totalReceivables - totalPayables)}
          </div>
          <p className="text-[11px] text-[#71675E]">Receivables minus payables</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#D8CEC1] pb-2 print:hidden">
        {(
          [
            ["customers", `Receivable Summary (${outstandingCustomers.length})`, Users],
            ["suppliers", `Payable Summary (${outstandingSuppliers.length})`, Building2],
            ["aging", "Aging Summary", Clock],
            ["overdue", "Overdue Invoices", AlertCircle],
            ["statement", "Party Statement", BookOpen],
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

      {(activeTab === "customers" || activeTab === "suppliers") && (
        <>
          <div className="flex flex-wrap items-center gap-3 print:hidden">
            <div className="relative flex-1 max-w-sm">
              <Search className="h-3.5 w-3.5 text-[#71675E] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${activeTab}...`}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FFFCF7] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#292320] cursor-pointer">
              <input
                type="checkbox"
                checked={showAllParties}
                onChange={(e) => setShowAllParties(e.target.checked)}
                className="accent-[#6B2837]"
              />
              Show zero-balance parties (Full Party Report)
            </label>
          </div>

          {loading ? (
            <ReportSkeleton rows={6} kpis={0} />
          ) : (
            <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-x-auto">
              {(activeTab === "customers" ? displayedCustomers : displayedSuppliers).length === 0 ? (
                <div className="p-10 text-center text-xs text-[#71675E]">No {activeTab} match your filter.</div>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                      <th className="py-2.5 px-3 font-semibold">Party Name</th>
                      <th className="py-2.5 px-3 font-semibold">Contact / Phone</th>
                      <th className="py-2.5 px-3 font-semibold">Email / Info</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Outstanding Balance</th>
                      <th className="py-2.5 px-3 font-semibold text-right print:hidden">Ledger</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEE7DD]">
                    {(activeTab === "customers" ? displayedCustomers : displayedSuppliers).map((item) => {
                      const bal = parseMoney(item.currentBalance ?? item.balance ?? 0);
                      return (
                        <tr key={item.id} className="hover:bg-[#F7F3EC]/60 transition-colors">
                          <td className="py-2.5 px-3 font-semibold text-[#292320]">{item.name}</td>
                          <td className="py-2.5 px-3 tabular-nums text-[#71675E]">{item.phone || "—"}</td>
                          <td className="py-2.5 px-3 text-[#71675E]">{item.email || item.contactName || "—"}</td>
                          <td className={`py-2.5 px-3 tabular-nums text-right font-bold ${bal > 0 ? "text-[#B33432]" : "text-[#28634B]"}`}>
                            {formatNPR(bal)}
                          </td>
                          <td className="py-2.5 px-3 text-right print:hidden">
                            <button
                              type="button"
                              onClick={() => openPartyStatement(activeTab === "customers" ? "customer" : "supplier", item.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#6B2837] bg-[#F7F3EC] border border-[#D8CEC1] rounded-md hover:bg-[#EEE7DD] cursor-pointer"
                            >
                              Statement
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </>
      )}

      {(activeTab === "aging" || activeTab === "overdue") && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5 bg-[#FFFCF7] p-3 border border-[#D8CEC1] rounded-lg print:hidden">
            <select
              value={agingType}
              onChange={(e) => setAgingType(e.target.value as any)}
              className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
            >
              <option value="all">Receivables & Payables</option>
              <option value="receivables">Customer Receivables Only</option>
              <option value="payables">Supplier Payables Only</option>
            </select>

            <select
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
            >
              <option value="ALL">All Outlets / Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>

            {activeTab === "overdue" && (
              <select
                value={creditDays}
                onChange={(e) => setCreditDays(Number(e.target.value))}
                className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
              >
                <option value={0}>Due Immediately (0 days)</option>
                <option value={7}>Credit Term: 7 Days</option>
                <option value={15}>Credit Term: 15 Days</option>
                <option value={30}>Credit Term: 30 Days</option>
                <option value={60}>Credit Term: 60 Days</option>
              </select>
            )}

            <div className="relative flex-1 min-w-[200px]">
              <Search className="h-3.5 w-3.5 text-[#71675E] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search party or invoice #..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
              />
            </div>
          </div>

          {agingLoading ? (
            <ReportSkeleton rows={6} kpis={4} />
          ) : activeTab === "aging" ? (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
                  <div className="text-[11px] font-semibold text-[#71675E]">0 – 30 Days</div>
                  <div className="text-lg font-bold text-[#28634B] tabular-nums">{formatNPR(buckets.b0_30)}</div>
                </div>
                <div className="p-3.5 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
                  <div className="text-[11px] font-semibold text-[#71675E]">31 – 60 Days</div>
                  <div className="text-lg font-bold text-[#946000] tabular-nums">{formatNPR(buckets.b31_60)}</div>
                </div>
                <div className="p-3.5 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
                  <div className="text-[11px] font-semibold text-[#71675E]">61 – 90 Days</div>
                  <div className="text-lg font-bold text-[#B33432] tabular-nums">{formatNPR(buckets.b61_90)}</div>
                </div>
                <div className="p-3.5 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
                  <div className="text-[11px] font-semibold text-[#71675E]">90+ Days (Critical)</div>
                  <div className="text-lg font-bold text-[#6B2837] tabular-nums">{formatNPR(buckets.b90_plus)}</div>
                </div>
              </div>

              <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-x-auto">
                {filteredAgingRows.length === 0 ? (
                  <div className="p-10 text-center text-xs text-[#71675E]">No unpaid or partial invoices found.</div>
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                        <th className="py-2.5 px-3 font-semibold">Party</th>
                        <th className="py-2.5 px-3 font-semibold">Type</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Open Bills</th>
                        <th className="py-2.5 px-3 font-semibold text-right">0–30d</th>
                        <th className="py-2.5 px-3 font-semibold text-right">31–60d</th>
                        <th className="py-2.5 px-3 font-semibold text-right">61–90d</th>
                        <th className="py-2.5 px-3 font-semibold text-right">90+d</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Total Due</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEE7DD]">
                      {filteredAgingRows.map((row: any, idx: number) => (
                        <tr key={`${row.partyType}-${row.partyId}-${idx}`} className="hover:bg-[#F7F3EC]/60">
                          <td className="py-2.5 px-3 font-semibold text-[#292320]">{row.partyName}</td>
                          <td className="py-2.5 px-3">
                            <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-semibold bg-[#F7F3EC] text-[#292320] border border-[#D8CEC1]">
                              {row.partyType}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[#71675E]">{row.invoiceCount}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[#292320]">{formatNPR(row.b0_30)}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[#946000]">{formatNPR(row.b31_60)}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[#B33432]">{formatNPR(row.b61_90)}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#6B2837]">{formatNPR(row.b90_plus)}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#292320]">{formatNPR(row.totalBalance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          ) : (
            <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-x-auto">
              {filteredOverdue.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#71675E]">
                  No invoices overdue beyond {creditDays} days.
                </div>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                      <th className="py-2.5 px-3 font-semibold">Invoice #</th>
                      <th className="py-2.5 px-3 font-semibold">Type</th>
                      <th className="py-2.5 px-3 font-semibold">Party</th>
                      <th className="py-2.5 px-3 font-semibold">Invoice Date</th>
                      <th className="py-2.5 px-3 font-semibold">Due Date</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Overdue</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Balance Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEE7DD]">
                    {filteredOverdue.map((inv: any) => (
                      <tr key={`${inv.type}-${inv.id}`} className="hover:bg-[#F7F3EC]/60">
                        <td className="py-2.5 px-3 font-mono font-semibold text-[#292320]">{inv.invoiceNumber}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              inv.type === "RECEIVABLE"
                                ? "bg-[#FBEFEE] text-[#B33432] border-[#E8C5C4]"
                                : "bg-[#FEF6E6] text-[#946000] border-[#E8D5A8]"
                            }`}
                          >
                            {inv.type}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#292320]">{inv.partyName}</td>
                        <td className="py-2.5 px-3 tabular-nums text-[#71675E]">
                          {new Date(inv.invoiceDate).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-[#71675E]">
                          {new Date(inv.dueDate).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#B33432]">
                          {inv.daysOverdue}d
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#292320]">
                          {formatNPR(inv.balanceDue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === "statement" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 bg-[#FFFCF7] p-3 border border-[#D8CEC1] rounded-lg print:hidden">
            <select
              value={partyType}
              onChange={(e) => {
                setPartyType(e.target.value as "customer" | "supplier");
                setSelectedPartyId("");
                setStatementParty(null);
                setStatementLedger([]);
              }}
              className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
            >
              <option value="customer">Customer Ledger</option>
              <option value="supplier">Supplier Ledger</option>
            </select>

            <select
              value={selectedPartyId}
              onChange={(e) => setSelectedPartyId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837] min-w-[220px]"
            >
              <option value="">Select {partyType === "customer" ? "a Customer" : "a Supplier"}...</option>
              {partyOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatNPR(parseMoney(p.currentBalance ?? p.balance ?? 0))})
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#71675E]">From</span>
              <input
                type="date"
                value={stmtStartDate}
                onChange={(e) => setStmtStartDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none tabular-nums"
              />
              <span className="text-[11px] font-semibold text-[#71675E]">To</span>
              <input
                type="date"
                value={stmtEndDate}
                onChange={(e) => setStmtEndDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none tabular-nums"
              />
            </div>
          </div>

          {!selectedPartyId ? (
            <div className="p-10 text-center bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg">
              <BookOpen className="h-8 w-8 text-[#71675E] mx-auto mb-2 opacity-50" />
              <h3 className="text-sm font-semibold text-[#292320]">Select a party to view their statement</h3>
              <p className="text-xs text-[#71675E] mt-1">
                Choose any customer or supplier above to inspect debits, credits, and running balance.
              </p>
            </div>
          ) : statementLoading ? (
            <ReportSkeleton rows={6} kpis={3} />
          ) : (
            <div className="space-y-4">
              {statementParty && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
                    <div className="text-xs font-semibold text-[#71675E]">Total Debit</div>
                    <div className="text-lg font-bold text-[#292320] tabular-nums">{formatNPR(stmtTotals.debit)}</div>
                  </div>
                  <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
                    <div className="text-xs font-semibold text-[#71675E]">Total Credit</div>
                    <div className="text-lg font-bold text-[#28634B] tabular-nums">{formatNPR(stmtTotals.credit)}</div>
                  </div>
                  <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
                    <div className="text-xs font-semibold text-[#71675E]">Closing Balance ({statementParty.name})</div>
                    <div className="text-lg font-bold text-[#6B2837] tabular-nums">{formatNPR(stmtTotals.closing)}</div>
                  </div>
                </div>
              )}

              <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-x-auto">
                {filteredLedger.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#71675E]">
                    No ledger transactions found for this party in the selected period.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                        <th className="py-2.5 px-3 font-semibold">Date</th>
                        <th className="py-2.5 px-3 font-semibold">Type</th>
                        <th className="py-2.5 px-3 font-semibold">Reference</th>
                        <th className="py-2.5 px-3 font-semibold">Description</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Debit</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Credit</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEE7DD]">
                      {filteredLedger.map((entry: any) => (
                        <tr key={entry.id} className="hover:bg-[#F7F3EC]/60 transition-colors">
                          <td className="py-2.5 px-3 tabular-nums text-[#71675E]">
                            {new Date(entry.createdAt).toLocaleDateString()}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-semibold bg-[#F7F3EC] text-[#292320] border border-[#D8CEC1]">
                              {entry.type}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[#292320]">{entry.reference || "—"}</td>
                          <td className="py-2.5 px-3 text-[#71675E]">{entry.description || "—"}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[#B33432] font-medium">
                            {parseMoney(entry.debit || 0) > 0 ? formatNPR(parseMoney(entry.debit)) : "—"}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[#28634B] font-medium">
                            {parseMoney(entry.credit || 0) > 0 ? formatNPR(parseMoney(entry.credit)) : "—"}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#292320]">
                            {formatNPR(parseMoney(entry.balance || 0))}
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
      )}
    </div>
  );
}
