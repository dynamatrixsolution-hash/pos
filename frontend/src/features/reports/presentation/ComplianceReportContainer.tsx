"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { reportsRepository } from "../repositories/reports.repository";
import { formatNPR, parseMoney } from "@/lib/currency";
import { ShieldCheck } from "lucide-react";
import { Notify } from "@/lib/notify";
import {
  ReportHeader,
  ReportFilterBar,
  ReportSkeleton,
  getDateRangeForPreset,
} from "../components/ReportFilterBar";
import { ExportColumn } from "@/lib/export-service";

export function ComplianceReportContainer() {
  const [reportType, setReportType] = useState("SALES_BOOK");
  const [startDate, setStartDate] = useState(() => getDateRangeForPreset("month").startDate);
  const [endDate, setEndDate] = useState(() => getDateRangeForPreset("month").endDate);
  const [branches, setBranches] = useState<any[]>([]);
  const [selectedBranch, setSelectedBranch] = useState("ALL");
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadBranches = useCallback(async () => {
    try {
      const list = await reportsRepository.fetchBranches();
      setBranches(list);
    } catch {
      // ignore
    }
  }, []);

  const loadCompliance = useCallback(async () => {
    try {
      setLoading(true);
      const queryParams: Record<string, string> = {
        reportType,
        startDate,
        endDate,
      };
      if (selectedBranch !== "ALL") queryParams.branchId = selectedBranch;
      const res = await reportsRepository.fetchComplianceReport(queryParams);
      setRecords(Array.isArray(res) ? res : res?.items || res?.records || []);
    } catch (err: any) {
      console.error("Failed to load IRD compliance report:", err);
      Notify.error(err?.message || "Failed to load compliance audit");
    } finally {
      setLoading(false);
    }
  }, [reportType, startDate, endDate, selectedBranch]);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  useEffect(() => {
    loadCompliance();
  }, [loadCompliance]);

  const totalTaxable = records.reduce((acc, r) => acc + parseMoney(r.taxableSales ?? r.subtotal ?? 0), 0);
  const totalVat = records.reduce((acc, r) => acc + parseMoney(r.vatTax ?? r.vat ?? r.tax ?? 0), 0);
  const grandTotal = records.reduce((acc, r) => acc + parseMoney(r.totalSales ?? r.total ?? 0), 0);

  const exportConfig = useMemo(() => {
    const columns: ExportColumn[] = [
      { header: "Bill / Invoice #", key: "billNo", format: (_, r) => r.billNo || r.invoiceNumber || r.noteNumber || "—" },
      { header: "Date", key: "date", format: (v, r) => v || r.cancelledAt || "—" },
      { header: "Buyer / Party", key: "buyerName", format: (_, r) => r.buyerName || r.customerName || "Walk-in" },
      { header: "Taxable (NPR)", key: "taxableSales", format: (_, r) => parseMoney(r.taxableSales ?? r.subtotal ?? 0).toFixed(2) },
      { header: "VAT 13% (NPR)", key: "vatTax", format: (_, r) => parseMoney(r.vatTax ?? r.vat ?? r.tax ?? 0).toFixed(2) },
      { header: "Total (NPR)", key: "totalSales", format: (_, r) => parseMoney(r.totalSales ?? r.total ?? 0).toFixed(2) },
      { header: "Status", key: "isActive", format: (_, r) => r.isActive || r.syncStatus || "ACTIVE" },
    ];
    return {
      filename: `IRD_${reportType}_${startDate}_${endDate}`,
      title: `IRD Compliance — ${reportType.replace(/_/g, " ")}`,
      dateRange: `${startDate} to ${endDate}`,
      columns,
      data: records,
    };
  }, [reportType, startDate, endDate, records]);

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-7xl mx-auto">
      <ReportHeader
        icon={<ShieldCheck className="h-5 w-5" />}
        title="IRD Compliance & Tax Audit"
        subtitle="Government of Nepal Inland Revenue Department registers, Annex-5 master sales, Annex-6 sales book & credit/debit notes"
        loading={loading}
        onRefresh={loadCompliance}
        exportConfig={exportConfig}
      />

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
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value)}
            className="px-3 py-1.5 text-xs bg-[#F7F3EC] border border-[#D8CEC1] rounded-md text-[#292320] outline-none focus:border-[#6B2837]"
          >
            <option value="SALES_BOOK">Sales Book Register (Annex-6)</option>
            <option value="MASTER_SALES">Master Sales Register (Annex-5)</option>
            <option value="CREDIT_NOTES">Credit Notes Book</option>
            <option value="DEBIT_NOTES">Debit Notes Book</option>
            <option value="CANCELLED">Cancelled Invoices</option>
            <option value="REPRINTS">Invoice Reprints Log</option>
          </select>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
          <div className="text-xs font-semibold text-[#71675E]">Total Taxable Turnover</div>
          <div className="text-xl font-bold text-[#292320] tabular-nums">{formatNPR(totalTaxable)}</div>
          <p className="text-[11px] text-[#71675E]">Net base amount subject to 13% VAT</p>
        </div>

        <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
          <div className="text-xs font-semibold text-[#71675E]">13% Value Added Tax (VAT)</div>
          <div className="text-xl font-bold text-[#6B2837] tabular-nums">{formatNPR(totalVat)}</div>
          <p className="text-[11px] text-[#71675E]">Collected VAT payable to IRD</p>
        </div>

        <div className="p-4 bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg space-y-1">
          <div className="text-xs font-semibold text-[#71675E]">Total Gross Invoiced</div>
          <div className="text-xl font-bold text-[#28634B] tabular-nums">{formatNPR(grandTotal)}</div>
          <p className="text-[11px] text-[#71675E]">{records.length} compliance entries</p>
        </div>
      </div>

      {loading ? (
        <ReportSkeleton rows={6} kpis={0} />
      ) : records.length === 0 ? (
        <div className="p-10 text-center bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg">
          <ShieldCheck className="h-8 w-8 text-[#71675E] mx-auto mb-2 opacity-50" />
          <h3 className="text-sm font-semibold text-[#292320]">No compliance entries</h3>
          <p className="text-xs text-[#71675E] mt-1">Invoices issued in this period will populate here.</p>
        </div>
      ) : (
        <div className="bg-[#FFFCF7] border border-[#D8CEC1] rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]">
                <th className="py-2.5 px-3 font-semibold">Bill / Invoice #</th>
                <th className="py-2.5 px-3 font-semibold">Date</th>
                <th className="py-2.5 px-3 font-semibold">Buyer / Staff</th>
                <th className="py-2.5 px-3 font-semibold text-right">Taxable (NPR)</th>
                <th className="py-2.5 px-3 font-semibold text-right">VAT 13% (NPR)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Total (NPR)</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEE7DD]">
              {records.map((r: any, idx: number) => (
                <tr key={r.billNo || r.invoiceNumber || r.noteNumber || idx} className="hover:bg-[#F7F3EC]/60">
                  <td className="py-2.5 px-3 font-mono font-medium text-[#292320]">
                    {r.billNo || r.invoiceNumber || r.noteNumber || "—"}
                  </td>
                  <td className="py-2.5 px-3 tabular-nums text-[#71675E]">{r.date || r.cancelledAt || "—"}</td>
                  <td className="py-2.5 px-3 text-[#292320]">{r.buyerName || r.customerName || r.cancelledBy || "Walk-in"}</td>
                  <td className="py-2.5 px-3 tabular-nums text-right font-medium text-[#292320]">
                    {formatNPR(parseMoney(r.taxableSales ?? r.subtotal ?? 0))}
                  </td>
                  <td className="py-2.5 px-3 tabular-nums text-right font-medium text-[#6B2837]">
                    {formatNPR(parseMoney(r.vatTax ?? r.vat ?? r.tax ?? 0))}
                  </td>
                  <td className="py-2.5 px-3 tabular-nums text-right font-bold text-[#28634B]">
                    {formatNPR(parseMoney(r.totalSales ?? r.total ?? 0))}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-semibold bg-[#EBF4F0] text-[#28634B] border border-[#C3DED0]">
                      {r.isActive || r.syncStatus || "ACTIVE"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
