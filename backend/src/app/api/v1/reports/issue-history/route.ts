import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionContext, authErrorResponse } from "@/lib/api-helper";
import { checkBranch } from "@/lib/commerce-transaction";
import { CommerceError } from "@/lib/commerce-policy";

export async function GET(request: Request) {
  const context = await getSessionContext();
  if (!context) return authErrorResponse();

  const { searchParams } = new URL(request.url);
  const branchId = searchParams.get("branchId") || undefined;
  const kind = (searchParams.get("kind") || "ALL").toUpperCase(); // ALL | CONSUMPTION | WASTE | TRANSFER
  const startDateStr = searchParams.get("startDate");
  const endDateStr = searchParams.get("endDate");

  try {
    const authorizedBranch = await checkBranch(context, branchId);

    const startDate = startDateStr ? new Date(startDateStr) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    startDate.setHours(0, 0, 0, 0);
    const endDate = endDateStr ? new Date(endDateStr) : new Date();
    endDate.setHours(23, 59, 59, 999);

    type IssueItem = {
      id: string;
      date: string;
      kind: "CONSUMPTION" | "WASTE" | "TRANSFER";
      reference: string;
      itemName: string;
      quantity: number;
      unit: string;
      estimatedCost: number;
      branch: string;
      actor: string;
      reason: string;
    };

    const items: IssueItem[] = [];

    // 1. Recipe Consumption & Ingredient Waste postings
    if (kind === "ALL" || kind === "CONSUMPTION" || kind === "WASTE") {
      const postings = await db.consumptionPosting.findMany({
        where: {
          businessId: context.businessId,
          ...(authorizedBranch ? { branchId: authorizedBranch } : {}),
          postedAt: { gte: startDate, lte: endDate },
          ...(kind === "WASTE" ? { isWaste: true } : kind === "CONSUMPTION" ? { isWaste: false } : {}),
        },
        include: {
          product: { select: { name: true, costPrice: true } },
          branch: { select: { name: true } },
          postedBy: { select: { name: true } },
          ticketLine: { select: { itemName: true } },
        },
        orderBy: { postedAt: "desc" },
        take: 200,
      });

      for (const p of postings) {
        const qty = Number(p.quantity || 0);
        const unitCost = Number(p.product?.costPrice || 0);
        items.push({
          id: `cp-${p.id}`,
          date: p.postedAt.toISOString(),
          kind: p.isWaste ? "WASTE" : "CONSUMPTION",
          reference: p.ticketLine?.itemName || "Kitchen Ticket",
          itemName: p.product?.name || "Ingredient",
          quantity: qty,
          unit: p.unit || "units",
          estimatedCost: Number((qty * unitCost).toFixed(2)),
          branch: p.branch?.name || "Main Branch",
          actor: p.postedBy?.name || "Kitchen",
          reason: p.reason || (p.isWaste ? "Kitchen Wastage" : "Recipe Deduction"),
        });
      }
    }

    // 2. Kitchen Ticket Line dish wastage (even if recipe wasn't linked)
    if (kind === "ALL" || kind === "WASTE") {
      const wasteLines = await db.kitchenTicketLine.findMany({
        where: {
          businessId: context.businessId,
          isWaste: true,
          createdAt: { gte: startDate, lte: endDate },
          ...(authorizedBranch ? { ticket: { branchId: authorizedBranch } } : {}),
        },
        include: {
          orderLine: { select: { unitPrice: true } },
          ticket: { select: { ticketNumber: true, branch: { select: { name: true } } } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      });

      for (const wl of wasteLines) {
        const qty = Number(wl.quantity || 1);
        const val = Number(wl.orderLine?.unitPrice || 0) * qty;
        items.push({
          id: `ktw-${wl.id}`,
          date: wl.createdAt.toISOString(),
          kind: "WASTE",
          reference: wl.ticket?.ticketNumber || "KOT",
          itemName: wl.itemName,
          quantity: qty,
          unit: "portion",
          estimatedCost: Number(val.toFixed(2)),
          branch: wl.ticket?.branch?.name || "Main Branch",
          actor: "Kitchen",
          reason: wl.wasteReason || "Marked as Waste on KDS",
        });
      }
    }

    // 3. Inter-branch Stock Transfers
    if (kind === "ALL" || kind === "TRANSFER") {
      const transfers = await db.stockTransfer.findMany({
        where: {
          businessId: context.businessId,
          createdAt: { gte: startDate, lte: endDate },
          ...(authorizedBranch
            ? { OR: [{ sourceBranchId: authorizedBranch }, { targetBranchId: authorizedBranch }] }
            : {}),
        },
        include: {
          sourceBranch: { select: { name: true } },
          targetBranch: { select: { name: true } },
          requestedBy: { select: { name: true } },
          items: { include: { product: { select: { name: true, costPrice: true } } } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      });

      for (const t of transfers) {
        for (const ti of t.items) {
          const qty = Number(ti.quantity || 0);
          const cost = Number(ti.product?.costPrice || 0) * qty;
          items.push({
            id: `tr-${t.id}-${ti.id}`,
            date: t.createdAt.toISOString(),
            kind: "TRANSFER",
            reference: `TRF-${t.id.slice(0, 6).toUpperCase()} (${t.status})`,
            itemName: ti.product?.name || "Product",
            quantity: qty,
            unit: "units",
            estimatedCost: Number(cost.toFixed(2)),
            branch: `${t.sourceBranch?.name || "Source"} -> ${t.targetBranch?.name || "Target"}`,
            actor: t.requestedBy?.name || "Staff",
            reason: t.notes || t.remarks || `Transfer ${t.status}`,
          });
        }
      }
    }

    items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const summary = {
      totalCount: items.length,
      consumptionCount: items.filter((i) => i.kind === "CONSUMPTION").length,
      wasteCount: items.filter((i) => i.kind === "WASTE").length,
      transferCount: items.filter((i) => i.kind === "TRANSFER").length,
      totalEstimatedCost: Number(items.reduce((s, i) => s + i.estimatedCost, 0).toFixed(2)),
    };

    return NextResponse.json({ summary, items });
  } catch (error: any) {
    console.error("GET issue-history report error:", error);
    return NextResponse.json(
      { error: "Failed to fetch issue & wastage history" },
      { status: error instanceof CommerceError ? error.status : 500 }
    );
  }
}
