import { checkBranch } from "@/lib/commerce-transaction";
import { CommerceError } from "@/lib/commerce-policy";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionContext, authErrorResponse } from "@/lib/api-helper";

export async function GET(request: Request) {
  const context = await getSessionContext();
  if (!context) return authErrorResponse();

  const { searchParams } = new URL(request.url);
  const branchId = searchParams.get("branchId") || undefined;
  const startDateStr = searchParams.get("startDate");
  const endDateStr = searchParams.get("endDate");

  try {
    const authorizedBranch = await checkBranch(context, branchId);
    let startDate = new Date();
    startDate.setDate(1);
    startDate.setHours(0, 0, 0, 0);

    let endDate = new Date();
    endDate.setHours(23, 59, 59, 999);

    if (startDateStr) {
      const parsedStart = new Date(startDateStr);
      if (!isNaN(parsedStart.getTime())) {
        startDate = parsedStart;
        startDate.setHours(0, 0, 0, 0);
      }
    }

    if (endDateStr) {
      const parsedEnd = new Date(endDateStr);
      if (!isNaN(parsedEnd.getTime())) {
        endDate = parsedEnd;
        endDate.setHours(23, 59, 59, 999);
      }
    }

    const whereClauseCommon: any = {
      businessId: context.businessId,
      createdAt: { gte: startDate, lte: endDate },
    };

    whereClauseCommon.branchId = authorizedBranch;

    // 1. Sales Aggregates
    const salesAggregate = await db.sale.aggregate({
      where: {
        ...whereClauseCommon,
        status: "COMPLETED", isActive: true,
      },
      _sum: {
        total: true,
        discount: true,
        tax: true,
      },
      _count: {
        id: true,
      },
    });

    const totalSales = salesAggregate._sum.total ? Number(salesAggregate._sum.total) : 0;
    const totalSalesCount = salesAggregate._count.id || 0;
    const totalSalesTax = salesAggregate._sum.tax ? Number(salesAggregate._sum.tax) : 0;
    const totalSalesDiscount = salesAggregate._sum.discount ? Number(salesAggregate._sum.discount) : 0;

    // Sales by Payment Method
    const salesPayments = await db.payment.groupBy({
      by: ["method"],
      where: {
        businessId: context.businessId,
        createdAt: { gte: startDate, lte: endDate },
        saleId: { not: null },
        method: { not: "CREDIT" },
        ...(authorizedBranch ? { sale: { branchId: authorizedBranch } } : {}),
      },
      _sum: {
        amount: true,
      },
      _count: {
        id: true,
      },
    });

    const salesByPaymentMethod = salesPayments.map((p) => ({
      method: p.method,
      amount: Number(p._sum.amount || 0),
      count: p._count.id || 0,
    }));

    // Cash & Bank flow by method and direction (for Cash/Bank Book Lite)
    const allPaymentsByMethod = await db.payment.groupBy({
      by: ["method", "type"],
      where: {
        businessId: context.businessId,
        createdAt: { gte: startDate, lte: endDate },
        method: { not: "CREDIT" },
        ...(authorizedBranch ? { branchId: authorizedBranch } : {}),
      },
      _sum: {
        amount: true,
      },
      _count: {
        id: true,
      },
    });

    const cashAndBankBook = allPaymentsByMethod.map((p) => ({
      method: p.method,
      type: p.type,
      amount: Number(p._sum.amount || 0),
      count: p._count.id || 0,
    }));

    // 2. Purchases Aggregates
    const purchasesAggregate = await db.purchase.aggregate({
      where: {
        ...whereClauseCommon,
        status: "RECEIVED",
      },
      _sum: {
        total: true,
      },
      _count: {
        id: true,
      },
    });

    const totalPurchases = purchasesAggregate._sum.total ? Number(purchasesAggregate._sum.total) : 0;
    const totalPurchasesCount = purchasesAggregate._count.id || 0;

    // 3. Expenses Aggregates
    const expensesAggregate = await db.expense.aggregate({
      where: whereClauseCommon,
      _sum: {
        amount: true,
      },
      _count: {
        id: true,
      },
    });

    const totalExpenses = expensesAggregate._sum.amount ? Number(expensesAggregate._sum.amount) : 0;
    const totalExpensesCount = expensesAggregate._count.id || 0;

    // 3b. Income Aggregates
    const incomeAggregate = await db.income.aggregate({
      where: whereClauseCommon,
      _sum: {
        amount: true,
      },
      _count: {
        id: true,
      },
    });

    const totalIncome = incomeAggregate._sum.amount ? Number(incomeAggregate._sum.amount) : 0;
    const totalIncomeCount = incomeAggregate._count.id || 0;

    // Expenses by Category
    const expensesByCategoryGroup = await db.expense.groupBy({
      by: ["categoryId"],
      where: whereClauseCommon,
      _sum: {
        amount: true,
      },
    });

    const expenseCategories = await db.expenseCategory.findMany({
      where: {
        businessId: context.businessId,
      },
      select: {
        id: true,
        name: true,
      },
    });

    const expensesByCategory = expensesByCategoryGroup.map((ecg) => {
      const cat = expenseCategories.find((c) => c.id === ecg.categoryId);
      return {
        categoryId: ecg.categoryId,
        categoryName: cat?.name || "Other/General",
        amount: Number(ecg._sum.amount || 0),
      };
    });

    // 4. Profit & Cost of Goods Sold (COGS)
    const saleItems = await db.saleItem.findMany({
      where: {
        sale: {
          ...whereClauseCommon,
          status: "COMPLETED", isActive: true,
        },
      },
      select: {
        quantity: true,
        costPrice: true,
        total: true,
      },
    });

    // Deduplicate settled restaurant orders that already have a mirrored Sale row ([ORDER_ID:...])
    const salesWithOrderTags = await db.sale.findMany({
      where: {
        ...whereClauseCommon,
        status: "COMPLETED",
        isActive: true,
        notes: { contains: "[ORDER_ID:" },
      },
      select: { notes: true, total: true },
    });
    const mirroredOrderIds = new Set<string>();
    let mirroredRestaurantSalesTotal = 0;
    for (const s of salesWithOrderTags) {
      mirroredRestaurantSalesTotal += Number(s.total || 0);
      const match = s.notes?.match(/\[ORDER_ID:([^\]]+)\]/);
      if (match && match[1]) {
        mirroredOrderIds.add(match[1]);
      }
    }

    const settledRestaurantOrders = await db.restaurantOrder.findMany({
      where: {
        businessId: context.businessId,
        createdAt: { gte: startDate, lte: endDate },
        settlementStatus: "PAID",
        ...(authorizedBranch ? { branchId: authorizedBranch } : {}),
      },
    });
    const unmirroredRestaurantOrders = settledRestaurantOrders.filter((o) => !mirroredOrderIds.has(o.id));
    const unmirroredRestaurantSalesTotal = unmirroredRestaurantOrders.reduce((sum, o) => sum + Number(o.totalAmount), 0);
    const restaurantSalesTotal = mirroredRestaurantSalesTotal + unmirroredRestaurantSalesTotal;
    const combinedTotalSales = totalSales + unmirroredRestaurantSalesTotal;
    const combinedTotalSalesCount = totalSalesCount + unmirroredRestaurantOrders.length;

    // Kitchen recipe consumption COGS
    const kitchenConsumptions = await db.consumptionPosting.findMany({
      where: {
        businessId: context.businessId,
        postedAt: { gte: startDate, lte: endDate },
        ...(authorizedBranch ? { branchId: authorizedBranch } : {}),
      },
      include: { product: true },
    });
    const kitchenCogs = kitchenConsumptions.reduce(
      (sum, c) => sum + Number(c.quantity) * Number(c.product?.costPrice || 0),
      0
    );

    const retailCogs = saleItems.reduce((sum, item) => sum + item.quantity * Number(item.costPrice), 0);
    const costOfGoodsSold = retailCogs + kitchenCogs;
    const grossProfit = combinedTotalSales - costOfGoodsSold;
    const netProfit = grossProfit + totalIncome - totalExpenses;

    // 5. Product-wise sales summary
    const topSalesItems = await db.saleItem.groupBy({
      by: ["productId"],
      _sum: {
        quantity: true,
        total: true,
      },
      where: {
        sale: {
          ...whereClauseCommon,
          status: "COMPLETED", isActive: true,
        },
      },
      orderBy: {
        _sum: {
          quantity: "desc",
        },
      },
      take: 10,
    });

    const topProductIds = topSalesItems.map((item) => item.productId);
    const topProductsMetadata = await db.product.findMany({
      where: { id: { in: topProductIds } },
      select: { id: true, name: true, sku: true },
    });

    const topProducts = topSalesItems.map((item) => {
      const meta = topProductsMetadata.find((p) => p.id === item.productId);
      return {
        id: item.productId,
        name: meta?.name || "Unknown Item",
        sku: meta?.sku || "",
        quantitySold: item._sum.quantity || 0,
        revenue: Number(item._sum.total || 0),
      };
    });

    return NextResponse.json({
      startDate,
      endDate,
      sales: {
        total: combinedTotalSales,
        count: combinedTotalSalesCount,
        tax: totalSalesTax,
        discount: totalSalesDiscount,
        byPaymentMethod: salesByPaymentMethod,
      },
      restaurant: {
        sales: restaurantSalesTotal,
        cogs: kitchenCogs,
      },
      purchases: {
        total: totalPurchases,
        count: totalPurchasesCount,
      },
      expenses: {
        total: totalExpenses,
        count: totalExpensesCount,
        byCategory: expensesByCategory,
      },
      income: {
        total: totalIncome,
        count: totalIncomeCount,
      },
      margins: {
        costOfGoodsSold,
        grossProfit,
        netProfit,
      },
      cashAndBankBook,
      topProducts,
    });
  } catch (error: any) {
    console.error("GET reports error:", error);
    return NextResponse.json({ error: "Failed to generate reports" }, { status: error instanceof CommerceError ? error.status : 500 });
  }
}
