/**
 * Reports Feature Repository
 * Interacts exclusively with apiClient singleton
 */

import { apiClient } from "@/core/api/api-client";

export type TransactionTabKey = "sales" | "purchase" | "expense" | "payment" | "income";

export class ReportsRepository {
  async fetchDailyReport(dateStr: string, branchId?: string): Promise<any> {
    const cleanBranch = branchId && branchId !== "ALL" ? branchId : undefined;
    return await apiClient.reports.getReports({
      startDate: dateStr,
      endDate: dateStr,
      branchId: cleanBranch,
    });
  }

  async fetchDateRangeReport(startDate: string, endDate: string, branchId?: string): Promise<any> {
    const cleanBranch = branchId && branchId !== "ALL" ? branchId : undefined;
    return await apiClient.reports.getReports({
      startDate,
      endDate,
      branchId: cleanBranch,
    });
  }

  async fetchDayBookEntries(dateStr: string, branchId?: string) {
    const cleanBranch = branchId && branchId !== "ALL" ? branchId : undefined;
    const [salesRes, purRes, expRes, incRes, cashRes] = await Promise.all([
      apiClient.financials.getSales({ startDate: dateStr, endDate: dateStr, branchId: cleanBranch, limit: 100 }).catch(() => ({ sales: [] })),
      apiClient.financials.getPurchases({ startDate: dateStr, endDate: dateStr, branchId: cleanBranch, limit: 100 }).catch(() => ({ purchases: [] })),
      apiClient.financials.getExpenses({ startDate: dateStr, endDate: dateStr, branchId: cleanBranch, limit: 100 }).catch(() => ({ expenses: [] })),
      apiClient.financials.getIncomes({ startDate: dateStr, endDate: dateStr, branchId: cleanBranch, limit: 100 }).catch(() => ({ incomes: [] })),
      apiClient.reports.getCashMovements({ startDate: dateStr, endDate: dateStr, branchId: cleanBranch }).catch(() => ({ movements: [], summary: null })),
    ]);

    return {
      sales: salesRes?.sales || [],
      purchases: purRes?.purchases || [],
      expenses: expRes?.expenses || [],
      incomes: incRes?.incomes || [],
      cashMovements: cashRes?.movements || [],
      cashSummary: cashRes?.summary || null,
    };
  }

  async fetchShiftReports(startDate: string, endDate: string, branchId?: string) {
    const cleanBranch = branchId && branchId !== "ALL" ? branchId : undefined;
    const [summaryRes, shiftsRes, variancesRes] = await Promise.all([
      apiClient.reports.getShiftSummary({ startDate, endDate, branchId: cleanBranch }).catch(() => ({ summary: null })),
      apiClient.reports.getShifts({ startDate, endDate, branchId: cleanBranch }).catch(() => ({ shifts: [] })),
      apiClient.reports.getShiftVariances({ startDate, endDate, branchId: cleanBranch }).catch(() => ({ variances: [] })),
    ]);

    return {
      summary: summaryRes?.summary || null,
      shifts: shiftsRes?.shifts || (Array.isArray(shiftsRes) ? shiftsRes : []),
      variances: variancesRes?.variances || [],
    };
  }

  async fetchCashMovements(startDate: string, endDate: string, branchId?: string, type?: string) {
    const cleanBranch = branchId && branchId !== "ALL" ? branchId : undefined;
    return await apiClient.reports.getCashMovements({
      startDate,
      endDate,
      branchId: cleanBranch,
      type: type && type !== "ALL" ? type : undefined,
    });
  }

  async fetchTransactions(type: TransactionTabKey, params?: any) {
    if (type === "sales") return await apiClient.financials.getSales(params);
    if (type === "purchase") return await apiClient.financials.getPurchases(params);
    if (type === "expense") return await apiClient.financials.getExpenses(params);
    if (type === "income") return await apiClient.financials.getIncomes(params);
    return await apiClient.financials.getPayments(params);
  }

  async fetchOutstanding(): Promise<{ customers: any[]; suppliers: any[]; reconciliation: any }> {
    const [cRes, sRes, rRes] = await Promise.all([
      apiClient.customer.searchCustomers(),
      apiClient.customer.getSuppliers(),
      apiClient.reports.getReconciliationReport().catch(() => null),
    ]);
    return {
      customers: cRes.customers || [],
      suppliers: sRes.suppliers || [],
      reconciliation: rRes,
    };
  }

  async fetchPartyLedger(partyType: "customer" | "supplier", partyId: string) {
    if (partyType === "customer") {
      return await apiClient.customer.getCustomerLedger(partyId);
    }
    return await apiClient.customer.getSupplierLedger(partyId);
  }

  async fetchAccountingData(startDate: string, endDate: string, branchId?: string) {
    const cleanBranch = branchId && branchId !== "ALL" ? branchId : undefined;
    const [reportRes, cRes, sRes] = await Promise.all([
      apiClient.reports.getReports({ startDate, endDate, branchId: cleanBranch }),
      apiClient.customer.searchCustomers(),
      apiClient.customer.getSuppliers(),
    ]);
    return {
      report: reportRes,
      customers: cRes.customers || [],
      suppliers: sRes.suppliers || [],
    };
  }

  async fetchComplianceReport(params?: Record<string, string>) {
    return await apiClient.reports.getComplianceReport(params);
  }

  async fetchFiscalYear() {
    return await apiClient.reports.getFiscalYear();
  }

  async fetchInventoryValuation(branchId?: string, sortBy?: string) {
    const cleanBranch = branchId && branchId !== "ALL" ? branchId : undefined;
    return await apiClient.inventory.getStockValue({ branchId: cleanBranch, sortBy });
  }

  async fetchCurrentStock(branchId?: string, search?: string, lowStock?: boolean) {
    const cleanBranch = branchId && branchId !== "ALL" ? branchId : undefined;
    return await apiClient.inventory.getCurrentStock({ branchId: cleanBranch, search, lowStock });
  }

  async fetchDamageExpiry(branchId?: string, type?: string) {
    const cleanBranch = branchId && branchId !== "ALL" ? branchId : undefined;
    return await apiClient.inventory.getDamageExpiry({ branchId: cleanBranch, type });
  }

  async fetchMovementHistory(branchId?: string, type?: string, days: number = 90) {
    const cleanBranch = branchId && branchId !== "ALL" ? branchId : undefined;
    return await apiClient.inventory.getMovementHistory({ branchId: cleanBranch, type, days });
  }

  async fetchBranches() {
    const data = await apiClient.settings.getBranches();
    return data.branches || [];
  }

  async fetchAuditLogs(params?: { limit?: number; search?: string }) {
    return await apiClient.settings.getAuditLogs(params);
  }

  async fetchAgingReport(type: "receivables" | "payables" | "all", creditDays: number, branchId?: string) {
    const cleanBranch = branchId && branchId !== "ALL" ? branchId : undefined;
    return await apiClient.reports.getAgingReport({ type, creditDays, branchId: cleanBranch });
  }

  async fetchIssueHistory(startDate: string, endDate: string, branchId?: string, kind?: string) {
    const cleanBranch = branchId && branchId !== "ALL" ? branchId : undefined;
    return await apiClient.reports.getIssueHistory({ startDate, endDate, branchId: cleanBranch, kind });
  }

  async fetchAnalytics(
    section: "control_audit" | "menu_hours" | "hotel_summary",
    startDate: string,
    endDate: string,
    branchId?: string
  ) {
    const cleanBranch = branchId && branchId !== "ALL" ? branchId : undefined;
    return await apiClient.reports.getAnalyticsReport({ section, startDate, endDate, branchId: cleanBranch });
  }
}

export const reportsRepository = new ReportsRepository();
