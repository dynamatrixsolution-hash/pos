"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { reportsRepository } from "../repositories/reports.repository";
import { formatNPR, parseMoney } from "@/lib/currency";
import {
  Package,
  AlertTriangle,
  History,
  Search,
  Layers,
} from "lucide-react";
import { Notify } from "@/lib/notify";
import { ReportHeader, ReportSkeleton, getDateRangeForPreset } from "../components/ReportFilterBar";
import { ExportColumn } from "@/lib/export-service";

type InventoryTab = "valuation" | "alerts" | "ledger" | "issues";

function safeLabel(val: any, fallback = "—"): string {
  if (val === null || val === undefined) return fallback;
  if (typeof val === "string" || typeof val === "number") return String(val);
  if (typeof val === "object" && "name" in val) return String(val.name || fallback);
  return fallback;
}

export function InventoryReportContainer() {
  const [activeTab, setActiveTab] = useState<InventoryTab>("valuation");
  const [branches, setBranches] = useState<any[]>([]);
  const [selectedBranch, setSelectedBranch] = useState("ALL");
  const [search, setSearch] = useState("");
  const [stockStatusFilter, setStockStatusFilter] = useState("ALL");
  const [movementType, setMovementType] = useState("ALL");
  const [movementDays, setMovementDays] = useState(30);
  const [issueKind, setIssueKind] = useState("ALL");
  const [issueStart, setIssueStart] = useState(() => getDateRangeForPreset("month").startDate);
  const [issueEnd, setIssueEnd] = useState(() => getDateRangeForPreset("month").endDate);

  const [valuationData, setValuationData] = useState<any>(null);
  const [currentStockItems, setCurrentStockItems] = useState<any[]>([]);
  const [damageExpiryItems, setDamageExpiryItems] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [issueData, setIssueData] = useState<{ summary: any; items: any[] }>({ summary: null, items: [] });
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
      if (activeTab === "valuation") {
        const res = await reportsRepository.fetchInventoryValuation(selectedBranch, "value");
        setValuationData(res);
      } else if (activeTab === "alerts") {
        const [stockRes, dmgRes] = await Promise.all([
          reportsRepository.fetchCurrentStock(selectedBranch).catch(() => ({ items: [], products: [] })),
          reportsRepository.fetchDamageExpiry(selectedBranch).catch(() => ({ items: [] })),
        ]);
        const rawStock = stockRes?.items || stockRes?.products || stockRes?.stock || [];
        setCurrentStockItems(Array.isArray(rawStock) ? rawStock : []);
        setDamageExpiryItems(Array.isArray(dmgRes?.items) ? dmgRes.items : []);
      } else if (activeTab === "issues") {
        const res = await reportsRepository.fetchIssueHistory(issueStart, issueEnd, selectedBranch, issueKind);
        setIssueData({ summary: res?.summary || null, items: Array.isArray(res?.items) ? res.items : [] });
      } else {
        const res = await reportsRepository.fetchMovementHistory(
          selectedBranch,
          movementType === "ALL" ? undefined : movementType,
          movementDays
        );
        setMovements(Array.isArray(res?.movements) ? res.movements : []);
      }
    } catch (err: any) {
      console.error("Failed to load inventory report:", err);
      Notify.error(err?.message || "Failed to load inventory report");
    } finally {
      setLoading(false);
    }
  }, [activeTab, selectedBranch, movementType, movementDays, issueStart, issueEnd, issueKind]);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Valuation products
  const products: any[] = useMemo(() => {
    const list: any[] = valuationData?.products || valuationData?.productValues || [];
    return list.filter((p) => {
      const q = Number(p.quantity || 0);
      if (stockStatusFilter === "IN_STOCK" && q <= 0) return false;
      if (stockStatusFilter === "OUT_OF_STOCK" && q > 0) return false;
      if (stockStatusFilter === "LOW_STOCK" && (q <= 0 || q > 5)) return false;
      if (!search) return true;
      const s = search.toLowerCase();
      return (
        safeLabel(p.name, "").toLowerCase().includes(s) ||
        safeLabel(p.sku, "").toLowerCase().includes(s) ||
        safeLabel(p.category, "").toLowerCase().includes(s)
      );
    });
  }, [valuationData, stockStatusFilter, search]);

  const totalCostVal = parseMoney(
    valuationData?.summary?.totalCostValue ??
      products.reduce((s, p) => s + parseMoney(p.costValue || 0), 0)
  );
  const totalSellVal = parseMoney(
    valuationData?.summary?.totalSellingValue ??
      products.reduce((s, p) => s + parseMoney(p.sellingValue || 0), 0)
  );
  const totalMarginVal = totalSellVal - totalCostVal;

  // Low stock items
  const lowStockAlerts = useMemo(() => {
    return currentStockItems.filter((item) => {
      const status = String(item.status || "").toUpperCase();
      const qty = Number(item.quantity ?? item.totalStock ?? 0);
      const alertQty = Number(item.alertQuantity ?? item.minStockLevel ?? 5);
      const isAlert = status === "LOW_STOCK" || status === "OUT_OF_STOCK" || qty <= alertQty;
      if (!isAlert) return false;
      if (!search) return true;
      return safeLabel(item.name || item.productName, "").toLowerCase().includes(search.toLowerCase());
    });
  }, [currentStockItems, search]);

  // Filtered movements
  const filteredMovements = useMemo(() => {
    if (!search) return movements;
    const s = search.toLowerCase();
    return movements.filter(
      (m) =>
        safeLabel(m.reference, "").toLowerCase().includes(s) ||
        safeLabel(m.details, "").toLowerCase().includes(s) ||
        safeLabel(m.user, "").toLowerCase().includes(s) ||
        safeLabel(m.type, "").toLowerCase().includes(s)
    );
  }, [movements, search]);

  const exportConfig = useMemo(() => {
    if (activeTab === "valuation") {
      const columns: ExportColumn[] = [
        { header: "Product", key: "name", format: (v) => safeLabel(v) },
        { header: "SKU", key: "sku", format: (v) => safeLabel(v) },
        { header: "Category", key: "category", format: (v) => safeLabel(v, "General") },
        { header: "Quantity", key: "quantity", format: (v, r) => `${Number(v || 0)} ${safeLabel(r.unit, "units")}` },
        { header: "Unit Cost (NPR)", key: "costPrice", format: (v) => parseMoney(v || 0).toFixed(2) },
        { header: "Selling Price (NPR)", key: "sellingPrice", format: (v) => parseMoney(v || 0).toFixed(2) },
        { header: "Cost Valuation (NPR)", key: "costValue", format: (v) => parseMoney(v || 0).toFixed(2) },
        { header: "Selling Value (NPR)", key: "sellingValue", format: (v) => parseMoney(v || 0).toFixed(2) },
      ];
      return {
        filename: "Inventory_Valuation_Report",
        title: "Stock Summary & Valuation Report",
        subtitle: `${products.length} SKUs · Cost Value: ${formatNPR(totalCostVal)}`,
        columns,
        data: products,
      };
    }

    if (activeTab === "alerts") {
      const combined = [
        ...lowStockAlerts.map((i) => ({
          alertType: Number(i.quantity ?? i.totalStock ?? 0) <= 0 ? "OUT OF STOCK" : "LOW STOCK",
          product: safeLabel(i.name || i.productName),
          sku: safeLabel(i.sku),
          quantity: Number(i.quantity ?? i.totalStock ?? 0),
          details: `Reorder threshold: ${Number(i.alertQuantity ?? i.minStockLevel ?? 5)}`,
        })),
        ...damageExpiryItems.map((d) => ({
          alertType: safeLabel(d.type, "EXPIRY"),
          product: safeLabel(d.productName),
          sku: safeLabel(d.sku),
          quantity: Number(d.quantity || 0),
          details: safeLabel(d.details),
        })),
      ];
      const columns: ExportColumn[] = [
        { header: "Alert Type", key: "alertType" },
        { header: "Product", key: "product" },
        { header: "SKU", key: "sku" },
        { header: "Quantity", key: "quantity" },
        { header: "Details", key: "details" },
      ];
      return {
        filename: "Low_Stock_And_Expiry_Alerts",
        title: "Low Stock & Expiry Alerts Report",
        columns,
        data: combined,
      };
    }

    if (activeTab === "issues") {
      const columns: ExportColumn[] = [
        { header: "Date", key: "date", format: (v) => (v ? new Date(v).toLocaleString() : "—") },
        { header: "Kind", key: "kind" },
        { header: "Reference", key: "reference" },
        { header: "Item", key: "itemName" },
        { header: "Qty", key: "quantity", format: (v, r) => `${Number(v || 0)} ${r.unit || ""}` },
        { header: "Est. Cost (NPR)", key: "estimatedCost", format: (v) => Number(v || 0).toFixed(2) },
        { header: "Branch", key: "branch" },
        { header: "Reason", key: "reason" },
      ];
      return {
        filename: `Issue_Wastage_History_${issueStart}_${issueEnd}`,
        title: "Issue, Consumption & Wastage History",
        dateRange: `${issueStart} to ${issueEnd}`,
        columns,
        data: issueData.items,
      };
    }

    const columns: ExportColumn[] = [
      { header: "Date", key: "date", format: (v) => (v ? new Date(v).toLocaleString() : "—") },
      { header: "Type", key: "type" },
      { header: "Reference", key: "reference", format: (v) => safeLabel(v) },
      { header: "Branch", key: "branch", format: (v) => safeLabel(v, "Main") },
      { header: "User", key: "user", format: (v) => safeLabel(v, "System") },
      { header: "Qty", key: "totalQuantity", format: (v) => (v !== undefined ? String(v) : "—") },
      { header: "Details", key: "details", format: (v, r) => safeLabel(v || r.customer || r.supplier) },
    ];
    return {
      filename: `Item_Ledger_${movementDays}d`,
      title: "Item Stock Movement Ledger",
      columns,
      data: filteredMovements,
    };
  }, [activeTab, products, totalCostVal, lowStockAlerts, damageExpiryItems, filteredMovements, movementDays, issueData.items, issueStart, issueEnd]);

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-7xl mx-auto">
      <ReportHeader
        icon={<Package className="h-5 w-5" />}
        title="Inventory Reports"
        subtitle="Stock summary & valuation, low-stock & expiry alerts, and chronological item movement ledger"
        loading={loading}
        onRefresh={loadData}
        exportConfig={exportConfig}
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#D8CEC1] pb-2 print:hidden">
        {(
          [
            ["valuation", "Stock Summary & Valuation", Package],
            ["alerts", "Low Stock & Expiry Alerts", AlertTriangle],
            ["ledger", "Item Ledger (Movements)", History],
            ["issues", "Issue, Transfer & Wastage", Layers],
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
      <div className="flex flex-wrap items-center gap-2.5 bg-[#FFFCF7] p-3 border border-[#D8CEC1] rounded-lg print:hidden">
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

        {activeTab === "valuation" && (
          <select
            value={stockStatusFilter}
            onChange={(e) => setStockStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
          >
            <option value="ALL">All Stock Status</option>
            <option value="IN_STOCK">In Stock Only</option>
            <option value="LOW_STOCK">Low Stock (1-5)</option>
            <option value="OUT_OF_STOCK">Out of Stock (0)</option>
          </select>
        )}

        {activeTab === "ledger" && (
          <>
            <select
              value={movementType}
              onChange={(e) => setMovementType(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
            >
              <option value="ALL">All Movement Types</option>
              <option value="SALE">Sales Out</option>
              <option value="PURCHASE">Purchases In</option>
              <option value="ADJUSTMENT">Stock Adjustments</option>
              <option value="TRANSFER">Branch Transfers</option>
            </select>
            <select
              value={movementDays}
              onChange={(e) => setMovementDays(Number(e.target.value))}
              className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
            >
              <option value={7}>Last 7 Days</option>
              <option value={30}>Last 30 Days</option>
              <option value={90}>Last 90 Days</option>
            </select>
          </>
        )}

        {activeTab === "issues" && (
          <>
            <select
              value={issueKind}
              onChange={(e) => setIssueKind(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
            >
              <option value="ALL">All Issues & Transfers</option>
              <option value="CONSUMPTION">Recipe Consumption</option>
              <option value="WASTE">Kitchen Wastage</option>
              <option value="TRANSFER">Branch Transfers</option>
            </select>
            <input
              type="date"
              value={issueStart}
              onChange={(e) => setIssueStart(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none tabular-nums"
            />
            <span className="text-[11px] text-[#71675E]">to</span>
            <input
              type="date"
              value={issueEnd}
              onChange={(e) => setIssueEnd(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none tabular-nums"
            />
          </>
        )}

        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-3.5 w-3.5 text-[#71675E] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product name, SKU, category, reference..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
          />
        </div>
      </div>

      {loading ? (
        <ReportSkeleton rows={6} kpis={3} />
      ) : activeTab === "valuation" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Cost Valuation</div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">{formatNPR(totalCostVal)}</div>
              <p className="text-[11px] text-[#71675E]">Stock value at purchase cost</p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Retail / Selling Value</div>
              <div className="text-xl font-bold text-[#28634B] tabular-nums">{formatNPR(totalSellVal)}</div>
              <p className="text-[11px] text-[#71675E]">Potential revenue on hand</p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Potential Margin</div>
              <div className="text-xl font-bold text-[#6B2837] tabular-nums">{formatNPR(totalMarginVal)}</div>
              <p className="text-[11px] text-[#71675E] tabular-nums">
                {totalCostVal > 0 ? `${((totalMarginVal / totalCostVal) * 100).toFixed(1)}% markup` : "0.0%"}
              </p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Catalog SKUs</div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">{products.length}</div>
              <p className="text-[11px] text-[#71675E]">Active tracked items</p>
            </div>
          </div>

          <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-x-auto">
            {products.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#71675E]">No products match your filter.</div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                    <th className="py-2.5 px-3 font-semibold">Product Name</th>
                    <th className="py-2.5 px-3 font-semibold">SKU</th>
                    <th className="py-2.5 px-3 font-semibold">Category</th>
                    <th className="py-2.5 px-3 font-semibold text-right">In Stock</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Cost</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Selling Price</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Cost Valuation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEE7DD]">
                  {products.map((p: any) => {
                    const qty = Number(p.quantity || 0);
                    return (
                      <tr key={p.id} className="hover:bg-[#F7F3EC]/60">
                        <td className="py-2.5 px-3 font-semibold text-[#292320]">{safeLabel(p.name)}</td>
                        <td className="py-2.5 px-3 font-mono text-[#71675E]">{safeLabel(p.sku)}</td>
                        <td className="py-2.5 px-3 text-[#71675E]">{safeLabel(p.category, "General")}</td>
                        <td className="py-2.5 px-3 tabular-nums text-right">
                          <span className={`font-bold ${qty <= 5 ? "text-[#B33432]" : "text-[#292320]"}`}>
                            {qty} {safeLabel(p.unit, "units")}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-right text-[#71675E]">
                          {formatNPR(parseMoney(p.costPrice || 0))}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-right text-[#292320]">
                          {formatNPR(parseMoney(p.sellingPrice || 0))}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-right font-bold text-[#28634B]">
                          {formatNPR(parseMoney(p.costValue || 0))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : activeTab === "alerts" ? (
        <div className="space-y-5">
          {/* Low Stock Section */}
          <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-hidden">
            <div className="p-4 border-b border-[#EEE7DD] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#292320]">Low & Out of Stock Products ({lowStockAlerts.length})</h3>
            </div>
            {lowStockAlerts.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#71675E]">All products are above reorder levels.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                      <th className="py-2.5 px-3 font-semibold">Product</th>
                      <th className="py-2.5 px-3 font-semibold">SKU</th>
                      <th className="py-2.5 px-3 font-semibold">Category</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Current Qty</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Alert Threshold</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEE7DD]">
                    {lowStockAlerts.map((item: any, idx: number) => {
                      const qty = Number(item.quantity ?? item.totalStock ?? 0);
                      return (
                        <tr key={item.id || idx} className="hover:bg-[#F7F3EC]/60">
                          <td className="py-2.5 px-3 font-semibold text-[#292320]">
                            {safeLabel(item.name || item.productName)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[#71675E]">{safeLabel(item.sku)}</td>
                          <td className="py-2.5 px-3 text-[#71675E]">{safeLabel(item.category, "General")}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#B33432]">{qty}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[#71675E]">
                            {Number(item.alertQuantity ?? item.minStockLevel ?? 5)}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold border ${
                                qty <= 0
                                  ? "bg-[#FBEFEE] text-[#B33432] border-[#E8C5C4]"
                                  : "bg-[#FEF6E6] text-[#946000] border-[#E8D5A8]"
                              }`}
                            >
                              {qty <= 0 ? "OUT OF STOCK" : "LOW STOCK"}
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

          {/* Expiry & Damage Section */}
          <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-hidden">
            <div className="p-4 border-b border-[#EEE7DD]">
              <h3 className="text-sm font-bold text-[#292320]">
                Expired, Expiring Soon & Damage Write-Offs ({damageExpiryItems.length})
              </h3>
            </div>
            {damageExpiryItems.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#71675E]">
                No expired batches or damage write-offs reported.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                      <th className="py-2.5 px-3 font-semibold">Type</th>
                      <th className="py-2.5 px-3 font-semibold">Product</th>
                      <th className="py-2.5 px-3 font-semibold">Batch / Branch</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Qty</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Value At Risk</th>
                      <th className="py-2.5 px-3 font-semibold">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEE7DD]">
                    {damageExpiryItems.map((d: any, idx: number) => (
                      <tr key={d.id || idx} className="hover:bg-[#F7F3EC]/60">
                        <td className="py-2.5 px-3">
                          <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-semibold bg-[#FBEFEE] text-[#B33432] border border-[#E8C5C4]">
                            {safeLabel(d.type)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#292320]">{safeLabel(d.productName)}</td>
                        <td className="py-2.5 px-3 text-[#71675E]">
                          {safeLabel(d.batchNumber)} · {safeLabel(d.branch, "Main")}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#292320]">
                          {Number(d.quantity || 0)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#B33432]">
                          {formatNPR(parseMoney(d.value || 0))}
                        </td>
                        <td className="py-2.5 px-3 text-[#71675E]">{safeLabel(d.details)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : activeTab === "issues" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Recipe Consumptions</div>
              <div className="text-xl font-bold text-[#292320] tabular-nums">
                {issueData.summary?.consumptionCount || 0}
              </div>
              <p className="text-[11px] text-[#71675E]">Kitchen ingredient deductions</p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Wastage Entries</div>
              <div className="text-xl font-bold text-[#B33432] tabular-nums">
                {issueData.summary?.wasteCount || 0}
              </div>
              <p className="text-[11px] text-[#71675E]">Kitchen spoilage & dish waste</p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Branch Transfers</div>
              <div className="text-xl font-bold text-[#946000] tabular-nums">
                {issueData.summary?.transferCount || 0}
              </div>
              <p className="text-[11px] text-[#71675E]">Inter-branch stock issues</p>
            </div>
            <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
              <div className="text-xs font-semibold text-[#71675E]">Estimated Cost Value</div>
              <div className="text-xl font-bold text-[#6B2837] tabular-nums">
                {formatNPR(issueData.summary?.totalEstimatedCost || 0)}
              </div>
              <p className="text-[11px] text-[#71675E]">Across {issueData.items.length} entries</p>
            </div>
          </div>

          <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-x-auto">
            {issueData.items.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#71675E]">
                No recipe consumptions, transfers, or wastage entries found for this period.
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                    <th className="py-2.5 px-3 font-semibold">Date & Time</th>
                    <th className="py-2.5 px-3 font-semibold">Kind</th>
                    <th className="py-2.5 px-3 font-semibold">Item</th>
                    <th className="py-2.5 px-3 font-semibold">Reference / Branch</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Qty</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Est. Cost</th>
                    <th className="py-2.5 px-3 font-semibold">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEE7DD]">
                  {issueData.items
                    .filter(
                      (i) =>
                        !search ||
                        i.itemName.toLowerCase().includes(search.toLowerCase()) ||
                        i.reference.toLowerCase().includes(search.toLowerCase()) ||
                        i.reason.toLowerCase().includes(search.toLowerCase())
                    )
                    .map((item: any) => (
                      <tr key={item.id} className="hover:bg-[#F7F3EC]/60">
                        <td className="py-2.5 px-3 tabular-nums text-[#71675E]">
                          {new Date(item.date).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              item.kind === "WASTE"
                                ? "bg-[#FBEFEE] text-[#B33432] border-[#E8C5C4]"
                                : item.kind === "TRANSFER"
                                ? "bg-[#FEF6E6] text-[#946000] border-[#E8D5A8]"
                                : "bg-[#EBF4F0] text-[#28634B] border-[#C3DED0]"
                            }`}
                          >
                            {item.kind}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#292320]">{item.itemName}</td>
                        <td className="py-2.5 px-3 text-[#71675E]">
                          {item.reference} · {item.branch}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#292320]">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#6B2837]">
                          {formatNPR(item.estimatedCost)}
                        </td>
                        <td className="py-2.5 px-3 text-[#71675E] max-w-xs truncate">{item.reason}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-x-auto">
          {filteredMovements.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#71675E]">
              No stock movements recorded in the last {movementDays} days.
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                  <th className="py-2.5 px-3 font-semibold">Date & Time</th>
                  <th className="py-2.5 px-3 font-semibold">Type</th>
                  <th className="py-2.5 px-3 font-semibold">Reference</th>
                  <th className="py-2.5 px-3 font-semibold">Branch / User</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Qty</th>
                  <th className="py-2.5 px-3 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEE7DD]">
                {filteredMovements.map((m: any, idx: number) => (
                  <tr key={m.id || idx} className="hover:bg-[#F7F3EC]/60">
                    <td className="py-2.5 px-3 tabular-nums text-[#71675E]">
                      {m.date ? new Date(m.date).toLocaleString() : "—"}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold border ${
                          m.type === "PURCHASE"
                            ? "bg-[#EBF4F0] text-[#28634B] border-[#C3DED0]"
                            : m.type === "SALE"
                            ? "bg-[#FBEFEE] text-[#B33432] border-[#E8C5C4]"
                            : "bg-[#F7F3EC] text-[#292320] border-[#D8CEC1]"
                        }`}
                      >
                        {safeLabel(m.type)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[#292320]">{safeLabel(m.reference)}</td>
                    <td className="py-2.5 px-3 text-[#71675E]">
                      {safeLabel(m.branch, "Main")} · {safeLabel(m.user, "System")}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#292320]">
                      {m.totalQuantity !== undefined ? m.totalQuantity : "—"}
                    </td>
                    <td className="py-2.5 px-3 text-[#71675E] max-w-md truncate">
                      {safeLabel(m.details || m.customer || m.supplier)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
