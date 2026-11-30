import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionContext, authErrorResponse } from "@/lib/api-helper";
import { checkBranch } from "@/lib/commerce-transaction";
import { CommerceError } from "@/lib/commerce-policy";

export async function GET(request: Request) {
  const context = await getSessionContext();
  if (!context) return authErrorResponse();

  const { searchParams } = new URL(request.url);
  const type = (searchParams.get("type") || "receivables").toLowerCase(); // receivables | payables | all
  const creditDays = Math.max(0, parseInt(searchParams.get("creditDays") || "15", 10) || 15);
  const branchId = searchParams.get("branchId") || undefined;

  try {
    const authorizedBranch = await checkBranch(context, branchId);
    const now = new Date();
    const MS_PER_DAY = 24 * 60 * 60 * 1000;

    type PartyAging = {
      partyId: string;
      partyName: string;
      phone: string | null;
      partyType: "CUSTOMER" | "SUPPLIER";
      invoiceCount: number;
      b0_30: number;
      b31_60: number;
      b61_90: number;
      b90_plus: number;
      totalBalance: number;
    };

    type OverdueInvoice = {
      id: string;
      type: "RECEIVABLE" | "PAYABLE";
      invoiceNumber: string;
      partyId: string;
      partyName: string;
      phone: string | null;
      invoiceDate: string;
      dueDate: string;
      ageDays: number;
      daysOverdue: number;
      total: number;
      paidAmount: number;
      balanceDue: number;
      paymentStatus: string;
    };

    const partyMap = new Map<string, PartyAging>();
    const overdueInvoices: OverdueInvoice[] = [];

    const addInvoiceToAging = (params: {
      id: string;
      invType: "RECEIVABLE" | "PAYABLE";
      invoiceNumber: string;
      partyId: string;
      partyName: string;
      phone: string | null;
      createdAt: Date;
      total: number;
      paidAmount: number;
      paymentStatus: string;
    }) => {
      const balanceDue = Math.max(0, Number((params.total - params.paidAmount).toFixed(2)));
      if (balanceDue <= 0.009) return;

      const ageDays = Math.max(0, Math.floor((now.getTime() - params.createdAt.getTime()) / MS_PER_DAY));
      const dueDateObj = new Date(params.createdAt.getTime() + creditDays * MS_PER_DAY);
      const daysOverdue = Math.max(0, ageDays - creditDays);

      const key = `${params.invType}:${params.partyId}`;
      const existing = partyMap.get(key) || {
        partyId: params.partyId,
        partyName: params.partyName,
        phone: params.phone,
        partyType: params.invType === "RECEIVABLE" ? "CUSTOMER" : "SUPPLIER",
        invoiceCount: 0,
        b0_30: 0,
        b31_60: 0,
        b61_90: 0,
        b90_plus: 0,
        totalBalance: 0,
      };

      existing.invoiceCount += 1;
      existing.totalBalance = Number((existing.totalBalance + balanceDue).toFixed(2));
      if (ageDays <= 30) existing.b0_30 = Number((existing.b0_30 + balanceDue).toFixed(2));
      else if (ageDays <= 60) existing.b31_60 = Number((existing.b31_60 + balanceDue).toFixed(2));
      else if (ageDays <= 90) existing.b61_90 = Number((existing.b61_90 + balanceDue).toFixed(2));
      else existing.b90_plus = Number((existing.b90_plus + balanceDue).toFixed(2));

      partyMap.set(key, existing);

      if (ageDays >= creditDays) {
        overdueInvoices.push({
          id: params.id,
          type: params.invType,
          invoiceNumber: params.invoiceNumber,
          partyId: params.partyId,
          partyName: params.partyName,
          phone: params.phone,
          invoiceDate: params.createdAt.toISOString(),
          dueDate: dueDateObj.toISOString(),
          ageDays,
          daysOverdue,
          total: params.total,
          paidAmount: params.paidAmount,
          balanceDue,
          paymentStatus: params.paymentStatus,
        });
      }
    };

    if (type === "receivables" || type === "all") {
      const sales = await db.sale.findMany({
        where: {
          businessId: context.businessId,
          ...(authorizedBranch ? { branchId: authorizedBranch } : {}),
          isActive: true,
          deletedAt: null,
          status: { not: "RETURNED" },
          paymentStatus: { in: ["UNPAID", "PARTIAL"] },
        },
        include: {
          customer: { select: { id: true, name: true, phone: true } },
        },
        orderBy: { createdAt: "asc" },
      });

      for (const s of sales) {
        addInvoiceToAging({
          id: s.id,
          invType: "RECEIVABLE",
          invoiceNumber: s.invoiceNumber,
          partyId: s.customerId || "walkin",
          partyName: s.customer?.name || "Walk-in / Unassigned",
          phone: s.customer?.phone || null,
          createdAt: s.createdAt,
          total: Number(s.total || 0),
          paidAmount: Number(s.paidAmount || 0),
          paymentStatus: s.paymentStatus,
        });
      }
    }

    if (type === "payables" || type === "all") {
      const purchases = await db.purchase.findMany({
        where: {
          businessId: context.businessId,
          ...(authorizedBranch ? { branchId: authorizedBranch } : {}),
          deletedAt: null,
          status: { not: "CANCELLED" },
          paymentStatus: { in: ["UNPAID", "PARTIAL"] },
        },
        include: {
          supplier: { select: { id: true, name: true, phone: true } },
        },
        orderBy: { createdAt: "asc" },
      });

      for (const p of purchases) {
        addInvoiceToAging({
          id: p.id,
          invType: "PAYABLE",
          invoiceNumber: p.purchaseNumber || p.invoiceNumber || p.id.slice(0, 8),
          partyId: p.supplierId,
          partyName: p.supplier?.name || "Supplier",
          phone: p.supplier?.phone || null,
          createdAt: p.createdAt,
          total: Number(p.total || 0),
          paidAmount: Number(p.paidAmount || 0),
          paymentStatus: p.paymentStatus,
        });
      }
    }

    const agingSummary = Array.from(partyMap.values()).sort((a, b) => b.totalBalance - a.totalBalance);
    overdueInvoices.sort((a, b) => b.daysOverdue - a.daysOverdue || b.balanceDue - a.balanceDue);

    const bucketTotals = agingSummary.reduce(
      (acc, r) => ({
        b0_30: Number((acc.b0_30 + r.b0_30).toFixed(2)),
        b31_60: Number((acc.b31_60 + r.b31_60).toFixed(2)),
        b61_90: Number((acc.b61_90 + r.b61_90).toFixed(2)),
        b90_plus: Number((acc.b90_plus + r.b90_plus).toFixed(2)),
        totalOutstanding: Number((acc.totalOutstanding + r.totalBalance).toFixed(2)),
      }),
      { b0_30: 0, b31_60: 0, b61_90: 0, b90_plus: 0, totalOutstanding: 0 }
    );

    return NextResponse.json({
      type,
      creditDays,
      bucketTotals,
      agingSummary,
      overdueInvoices,
    });
  } catch (error: any) {
    console.error("GET aging report error:", error);
    return NextResponse.json(
      { error: "Failed to generate aging report" },
      { status: error instanceof CommerceError ? error.status : 500 }
    );
  }
}
