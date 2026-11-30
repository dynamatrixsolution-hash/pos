"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { reportsRepository, TransactionTabKey } from "../repositories/reports.repository";
import { formatNPR, parseMoney } from "@/lib/currency";
import {
  FileText,
  TrendingUp,
  ShoppingBag,
  CreditCard,
  DollarSign,
  ArrowDownCircle,
} from "lucide-react";
import { Notify } from "@/lib/notify";
import {
  ReportHeader,
  ReportFilterBar,
  ReportSkeleton,
  getDateRangeForPreset,
} from "../components/ReportFilterBar";
import { ExportColumn } from "@/lib/export-service";

function safeCategoryName(cat: any): string {
  if (!cat) return "General";
  if (typeof cat === "string") return cat;
  return cat.name || "General";
}

function getRecordRef(tab: TransactionTabKey, r: any): string {
  if (tab === "sales") return r.invoiceNumber || r.billNumber || r.id?.slice(0, 8) || "—";
  if (tab === "purchase") return r.purchaseNumber || r.invoiceNumber || r.billNumber || r.id?.slice(0, 8) || "—";
  if (tab === "payment") {
    return (
      r.receiptNumber ||
      r.reference ||
      r.sale?.invoiceNumber ||
      r.purchase?.purchaseNumber ||
      `PAY-${String(r.id || "").slice(0, 6).toUpperCase()}`
    );
  }
  return r.reference || `${tab === "expense" ? "EXP" : "INC"}-${String(r.id || "").slice(0, 6).toUpperCase()}`;
}

function getRecordAmount(tab: TransactionTabKey, r: any): number {
  if (tab === "sales" || tab === "purchase") {
    return parseMoney(r.total ?? r.totalAmount ?? 0);
  }
  return parseMoney(r.amount ?? r.total ?? 0);
}

function getRecordParty(tab: TransactionTabKey, r: any): string {
  if (tab === "sales") return r.customer?.name || "Walk-in Customer";
  if (tab === "purchase") return r.supplier?.name || "Supplier";
  if (tab === "payment") {
    return r.customer?.name || r.supplier?.name || (r.type === "SENT" ? "Supplier Payment" : "Customer Receipt");
  }
  if (tab === "expense" || tab === "income") {
    return r.description || safeCategoryName(r.category);
  }
  return "General";
}

function getRecordClassification(tab: TransactionTabKey, r: any): string {
  if (tab === "sales") {
    const methods = Array.isArray(r.payments) && r.payments.length > 0
      ? r.payments.map((p: any) => p.method).join(", ")
      : r.paymentStatus || "—";
    return methods.replace(/_/g, " ");
  }
  if (tab === "purchase") {
    return (r.paymentStatus || r.status || "—").replace(/_/g, " ");
  }
  if (tab === "payment") {
    const dir = r.type === "SENT" ? "OUT" : "IN";
    const m = (r.method || "CASH").replace(/_/g, " ");
    return `${dir} · ${m}`;
  }
  return safeCategoryName(r.category);
}

export function TransactionsReportContainer() {
  const [activeTab, setActiveTab] = useState<TransactionTabKey>("sales");
  const [startDate, setStartDate] = useState(() => getDateRangeForPreset("month").startDate);
  const [endDate, setEndDate] = useState(() => getDateRangeForPreset("month").endDate);
  const [branches, setBranches] = useState<any[]>([]);
  const [selectedBranch, setSelectedBranch] = useState("ALL");
  const [paymentDirection, setPaymentDirection] = useState<"ALL" | "RECEIVED" | "SENT">("ALL");
  const [paymentMethod, setPaymentMethod] = useState("ALL");
  const [search, setSearch] = useState("");
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadBranches = useCallback(async () => {
    try {
      const data = await reportsRepository.fetchBranches();
      setBranches(data);
    } catch (err) {
      console.error("Failed to load branches:", err);
    }
  }, []);

  const loadTransactions = useCallback(async () => {
    try {
      setLoading(true);
      const params: any = {
        startDate,
        endDate,
        branchId: selectedBranch !== "ALL" ? selectedBranch : undefined,
        search: search || undefined,
        limit: 150,
      };
      if (activeTab === "payment") {
        params.type = paymentDirection;
        if (paymentMethod !== "ALL") params.method = paymentMethod;
      }

      const res = await reportsRepository.fetchTransactions(activeTab, params);

      if (activeTab === "sales") setRecords(res?.sales || []);
      else if (activeTab === "purchase") setRecords(res?.purchases || []);
      else if (activeTab === "expense") setRecords(res?.expenses || []);
      else if (activeTab === "income") setRecords(res?.incomes || []);
      else setRecords(res?.payments || []);
    } catch (err: any) {
      console.error("Failed to load transactions:", err);
      Notify.error(err?.message || "Failed to load transactions");
    } finally {
      setLoading(false);
    }
  }, [activeTab, startDate, endDate, selectedBranch, search, paymentDirection, paymentMethod]);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  const totalAmount = useMemo(
    () => records.reduce((acc, r) => acc + getRecordAmount(activeTab, r), 0),
    [records, activeTab]
  );

  const totalTax = useMemo(
    () => (activeTab === "sales" || activeTab === "purchase" ? records.reduce((acc, r) => acc + parseMoney(r.tax || 0), 0) : 0),
    [records, activeTab]
  );

  const exportConfig = useMemo(() => {
    const columns: ExportColumn[] = [
      { header: "Ref #", key: "id", format: (_, r) => getRecordRef(activeTab, r) },
      { header: "Date", key: "createdAt", format: (v, r) => new Date(v || r.date).toLocaleDateString() },
      { header: "Party / Description", key: "party", format: (_, r) => getRecordParty(activeTab, r) },
      { header: "Method / Category", key: "method", format: (_, r) => getRecordClassification(activeTab, r) },
      { header: "Amount (NPR)", key: "total", format: (_, r) => getRecordAmount(activeTab, r).toFixed(2) },
      { header: "Status", key: "status", format: (v, r) => v || r.paymentStatus || (activeTab === "payment" ? r.type : "COMPLETED") },
    ];
    return {
      filename: `Transactions_${activeTab}_${startDate}_${endDate}`,
      title: `Transaction Report — ${activeTab.toUpperCase()}`,
      subtitle: `${records.length} records · Total ${formatNPR(totalAmount)}`,
      dateRange: `${startDate} to ${endDate}`,
      columns,
      data: records,
    };
  }, [activeTab, startDate, endDate, records, totalAmount]);

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-7xl mx-auto">
      <ReportHeader
        icon={<FileText className="h-5 w-5" />}
        title="Transaction Reports"
        subtitle="Audit sales invoices, supplier purchases, operational expenses, payment vouchers & other income"
        loading={loading}
        onRefresh={loadTransactions}
        exportConfig={exportConfig}
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#D8CEC1] pb-2 print:hidden">
        {(
          [
            ["sales", "Sales Report", TrendingUp],
            ["purchase", "Purchase Report", ShoppingBag],
            ["expense", "Expenses Report", DollarSign],
            ["payment", "Payment Report", CreditCard],
            ["income", "Income Report", ArrowDownCircle],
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
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search invoice #, customer, supplier, reference..."
        extraFilters={
          activeTab === "payment" ? (
            <>
              <select
                value={paymentDirection}
                onChange={(e) => setPaymentDirection(e.target.value as any)}
                className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
              >
                <option value="ALL">All Directions</option>
                <option value="RECEIVED">Received (In)</option>
                <option value="SENT">Sent (Out)</option>
              </select>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
              >
                <option value="ALL">All Methods</option>
                <option value="CASH">Cash</option>
                <option value="FONE_PAY">FonePay / QR</option>
                <option value="CARD">Card / Bank</option>
                <option value="ESEWA">eSewa</option>
                <option value="KHALTI">Khalti</option>
                <option value="NEPAL_PAY">NepalPay</option>
              </select>
            </>
          ) : undefined
        }
        rightContent={
          <div className="flex items-center gap-4 text-xs font-semibold text-[#292320] tabular-nums">
            <span className="text-[#71675E]">{records.length} rows</span>
            {(activeTab === "sales" || activeTab === "purchase") && totalTax > 0 && (
              <span className="text-[#71675E]">VAT: {formatNPR(totalTax)}</span>
            )}
            <span>
              Total: <span className="text-[#6B2837] font-bold">{formatNPR(totalAmount)}</span>
            </span>
          </div>
        }
      />

      {/* Records Table */}
      {loading ? (
        <ReportSkeleton rows={8} kpis={0} />
      ) : records.length === 0 ? (
        <div className="p-10 text-center bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg">
          <FileText className="h-8 w-8 text-[#71675E] mx-auto mb-2 opacity-50" />
          <h3 className="text-sm font-semibold text-[#292320]">No transactions found</h3>
          <p className="text-xs text-[#71675E] mt-1">Try adjusting the date range, branch, or search filter.</p>
        </div>
      ) : (
        <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                <th className="py-2.5 px-3 font-semibold">Ref #</th>
                <th className="py-2.5 px-3 font-semibold">Date</th>
                <th className="py-2.5 px-3 font-semibold">Party / Description</th>
                <th className="py-2.5 px-3 font-semibold">Method / Category</th>
                {(activeTab === "sales" || activeTab === "purchase") && (
                  <th className="py-2.5 px-3 font-semibold text-right">Tax / VAT</th>
                )}
                <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEE7DD]">
              {records.map((r) => {
                const ref = getRecordRef(activeTab, r);
                const date = new Date(r.createdAt || r.date).toLocaleDateString();
                const party = getRecordParty(activeTab, r);
                const method = getRecordClassification(activeTab, r);
                const amt = getRecordAmount(activeTab, r);
                const status = r.status || r.paymentStatus || (activeTab === "payment" ? r.type : "COMPLETED");
                const isNegative = status === "CANCELLED" || status === "RETURNED" || (activeTab === "payment" && r.type === "SENT");

                return (
                  <tr key={r.id} className="hover:bg-[#F7F3EC]/60 transition-colors">
                    <td className="py-2.5 px-3 font-mono font-medium text-[#292320]">{ref}</td>
                    <td className="py-2.5 px-3 tabular-nums text-[#71675E]">{date}</td>
                    <td className="py-2.5 px-3 font-semibold text-[#292320] max-w-xs truncate">{party}</td>
                    <td className="py-2.5 px-3 text-[#71675E]">{method}</td>
                    {(activeTab === "sales" || activeTab === "purchase") && (
                      <td className="py-2.5 px-3 tabular-nums text-right text-[#71675E]">
                        {formatNPR(parseMoney(r.tax || 0))}
                      </td>
                    )}
                    <td className="py-2.5 px-3 tabular-nums text-right font-bold text-[#292320]">
                      {formatNPR(amt)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold border ${
                          isNegative
                            ? "bg-[#FBEFEE] text-[#B33432] border-[#E8C5C4]"
                            : status === "PARTIAL" || status === "UNPAID" || status === "ORDERED"
                            ? "bg-[#FEF6E6] text-[#946000] border-[#E8D5A8]"
                            : "bg-[#EBF4F0] text-[#28634B] border-[#C3DED0]"
                        }`}
                      >
                        {status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
