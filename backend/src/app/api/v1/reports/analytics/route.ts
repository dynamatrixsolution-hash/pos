import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionContext, authErrorResponse } from "@/lib/api-helper";
import { checkBranch } from "@/lib/commerce-transaction";
import { CommerceError } from "@/lib/commerce-policy";

export async function GET(request: Request) {
  const context = await getSessionContext();
  if (!context) return authErrorResponse();

  const { searchParams } = new URL(request.url);
  const section = (searchParams.get("section") || "control_audit").toLowerCase(); // control_audit | menu_hours | hotel_summary
  const branchId = searchParams.get("branchId") || undefined;
  const startDateStr = searchParams.get("startDate");
  const endDateStr = searchParams.get("endDate");

  try {
    const authorizedBranch = await checkBranch(context, branchId);

    const startDate = startDateStr ? new Date(startDateStr) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    startDate.setHours(0, 0, 0, 0);
    const endDate = endDateStr ? new Date(endDateStr) : new Date();
    endDate.setHours(23, 59, 59, 999);

    const branchFilter = authorizedBranch ? { branchId: authorizedBranch } : {};

    // ====================================================
    // 1. Security & Control Audit (Voids, Cancellations, Reprints, Variances)
    // ====================================================
    if (section === "control_audit") {
      const [cancelledSales, reprintedSales, voidedLines, varianceShifts] = await Promise.all([
        db.sale.findMany({
          where: {
            businessId: context.businessId,
            ...branchFilter,
            isActive: false,
            createdAt: { gte: startDate, lte: endDate },
          },
          include: { cancelledBy: { select: { name: true } }, user: { select: { name: true } } },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
        db.sale.findMany({
          where: {
            businessId: context.businessId,
            ...branchFilter,
            printCount: { gt: 1 },
            createdAt: { gte: startDate, lte: endDate },
          },
          include: { lastPrintedBy: { select: { name: true } } },
          orderBy: { lastPrintedAt: "desc" },
          take: 100,
        }),
        db.orderLine.findMany({
          where: {
            businessId: context.businessId,
            ...(authorizedBranch ? { order: { branchId: authorizedBranch } } : {}),
            createdAt: { gte: startDate, lte: endDate },
            OR: [{ fulfillmentStatus: "CANCELLED" }, { voidReason: { not: null } }],
          },
          include: { order: { select: { orderNumber: true, createdBy: { select: { name: true } } } } },
          orderBy: { updatedAt: "desc" },
          take: 100,
        }),
        db.cashierShift.findMany({
          where: {
            businessId: context.businessId,
            ...branchFilter,
            status: { in: ["CLOSED", "FORCE_CLOSED"] },
            startTime: { gte: startDate, lte: endDate },
            AND: [{ cashDifference: { not: null } }, { NOT: { cashDifference: 0 } }],
          },
          include: { cashier: { select: { name: true } }, register: { select: { name: true } } },
          orderBy: { endTime: "desc" },
          take: 100,
        }),
      ]);

      const events: Array<{
        id: string;
        timestamp: string;
        category: "CANCELLED_BILL" | "VOIDED_KOT" | "BILL_REPRINT" | "CASH_VARIANCE";
        reference: string;
        actor: string;
        amount: number;
        details: string;
      }> = [];

      for (const s of cancelledSales) {
        events.push({
          id: `cancel-${s.id}`,
          timestamp: (s.cancelledAt || s.updatedAt).toISOString(),
          category: "CANCELLED_BILL",
          reference: s.invoiceNumber,
          actor: s.cancelledBy?.name || s.user?.name || "Staff",
          amount: Number(s.total || 0),
          details: s.cancellationReason || "Invoice cancelled",
        });
      }

      for (const s of reprintedSales) {
        events.push({
          id: `reprint-${s.id}`,
          timestamp: (s.lastPrintedAt || s.updatedAt).toISOString(),
          category: "BILL_REPRINT",
          reference: s.invoiceNumber,
          actor: s.lastPrintedBy?.name || "Cashier",
          amount: Number(s.total || 0),
          details: `Printed ${s.printCount} times`,
        });
      }

      for (const line of voidedLines) {
        events.push({
          id: `void-${line.id}`,
          timestamp: line.updatedAt.toISOString(),
          category: "VOIDED_KOT",
          reference: line.order?.orderNumber || "ORD",
          actor: line.order?.createdBy?.name || "Staff",
          amount: Number(line.total || 0),
          details: `${line.quantity}x ${line.itemName} — ${line.voidReason || line.rejectionReason || "Cancelled"}`,
        });
      }

      for (const sh of varianceShifts) {
        const diff = Number(sh.cashDifference || 0);
        events.push({
          id: `var-${sh.id}`,
          timestamp: (sh.endTime || sh.updatedAt).toISOString(),
          category: "CASH_VARIANCE",
          reference: sh.shiftNumber,
          actor: sh.cashier?.name || "Cashier",
          amount: diff,
          details: `${diff < 0 ? "Shortage" : "Excess"} on ${sh.register?.name || "Register"}${sh.varianceReason ? ` — ${sh.varianceReason}` : ""}`,
        });
      }

      events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      return NextResponse.json({
        summary: {
          cancelledBillsCount: cancelledSales.length,
          cancelledBillsValue: Number(cancelledSales.reduce((s, x) => s + Number(x.total || 0), 0).toFixed(2)),
          voidedLinesCount: voidedLines.length,
          voidedLinesValue: Number(voidedLines.reduce((s, x) => s + Number(x.total || 0), 0).toFixed(2)),
          reprintsCount: reprintedSales.length,
          cashVariancesCount: varianceShifts.length,
          netCashVariance: Number(varianceShifts.reduce((s, x) => s + Number(x.cashDifference || 0), 0).toFixed(2)),
        },
        events,
      });
    }

    // ====================================================
    // 2. Restaurant Menu Engineering, Order Channels & Peak Hours
    // ====================================================
    if (section === "menu_hours") {
      const orders = await db.restaurantOrder.findMany({
        where: {
          businessId: context.businessId,
          ...branchFilter,
          createdAt: { gte: startDate, lte: endDate },
          fulfillmentStatus: { not: "CANCELLED" },
        },
        include: {
          orderLines: {
            where: { fulfillmentStatus: { not: "CANCELLED" } },
          },
        },
      });

      const channelMap = new Map<string, { channel: string; orders: number; revenue: number }>();
      const hourMap = new Map<number, { hour: number; label: string; orders: number; revenue: number }>();
      const dishMap = new Map<string, { itemName: string; quantity: number; revenue: number }>();

      for (let h = 0; h < 24; h++) {
        hourMap.set(h, {
          hour: h,
          label: `${String(h).padStart(2, "0")}:00`,
          orders: 0,
          revenue: 0,
        });
      }

      let totalOrders = 0;
      let totalRevenue = 0;

      for (const o of orders) {
        const rev = Number(o.totalAmount || 0);
        totalOrders += 1;
        totalRevenue += rev;

        const ch = o.orderType || "DINE_IN";
        const cEntry = channelMap.get(ch) || { channel: ch, orders: 0, revenue: 0 };
        cEntry.orders += 1;
        cEntry.revenue = Number((cEntry.revenue + rev).toFixed(2));
        channelMap.set(ch, cEntry);

        const hr = o.createdAt.getHours();
        const hEntry = hourMap.get(hr)!;
        hEntry.orders += 1;
        hEntry.revenue = Number((hEntry.revenue + rev).toFixed(2));

        for (const line of o.orderLines) {
          const dKey = line.itemName || "Item";
          const dEntry = dishMap.get(dKey) || { itemName: dKey, quantity: 0, revenue: 0 };
          dEntry.quantity += Number(line.quantity || 1);
          dEntry.revenue = Number((dEntry.revenue + Number(line.total || 0)).toFixed(2));
          dishMap.set(dKey, dEntry);
        }
      }

      const channels = Array.from(channelMap.values()).sort((a, b) => b.revenue - a.revenue);
      const hourly = Array.from(hourMap.values()).filter((h) => h.orders > 0);
      const menuItems = Array.from(dishMap.values()).sort((a, b) => b.revenue - a.revenue);
      const peakHour = hourly.length > 0 ? [...hourly].sort((a, b) => b.revenue - a.revenue)[0] : null;

      return NextResponse.json({
        summary: {
          totalOrders,
          totalRevenue: Number(totalRevenue.toFixed(2)),
          averageOrderValue: totalOrders > 0 ? Number((totalRevenue / totalOrders).toFixed(2)) : 0,
          peakHourLabel: peakHour ? peakHour.label : "—",
          peakHourRevenue: peakHour ? peakHour.revenue : 0,
        },
        channels,
        hourly,
        menuItems,
      });
    }

    // ====================================================
    // 3. Hotel Operations & Night Audit Summary
    // ====================================================
    const [rooms, stays, nightCharges, openFolios, reservations] = await Promise.all([
      db.room.findMany({
        where: { businessId: context.businessId, ...branchFilter, isActive: true },
        select: { id: true, status: true },
      }),
      db.stay.findMany({
        where: {
          businessId: context.businessId,
          ...branchFilter,
          createdAt: { gte: startDate, lte: endDate },
        },
        include: { room: { select: { roomNumber: true, roomType: { select: { name: true } } } } },
        orderBy: { checkInTime: "desc" },
        take: 100,
      }),
      db.roomNightCharge.findMany({
        where: {
          businessId: context.businessId,
          ...branchFilter,
          status: "POSTED",
          chargeDate: { gte: startDate, lte: endDate },
        },
        select: { totalAmount: true, baseRate: true, taxAmount: true },
      }),
      db.guestFolio.findMany({
        where: {
          businessId: context.businessId,
          ...branchFilter,
          status: { in: ["OPEN", "SETTLING"] },
        },
        select: { id: true, folioNumber: true, guestName: true, balance: true, chargesTotal: true, paymentsTotal: true },
      }),
      db.reservation.groupBy({
        by: ["status"],
        where: {
          businessId: context.businessId,
          ...branchFilter,
          createdAt: { gte: startDate, lte: endDate },
        },
        _count: { id: true },
      }),
    ]);

    const totalRooms = rooms.length;
    const occupiedRooms = rooms.filter((r) => r.status.startsWith("OCCUPIED")).length;
    const occupancyPct = totalRooms > 0 ? Number(((occupiedRooms / totalRooms) * 100).toFixed(1)) : 0;
    const roomNightsSold = nightCharges.length;
    const roomRevenue = Number(nightCharges.reduce((s, c) => s + Number(c.totalAmount || 0), 0).toFixed(2));
    const adr = roomNightsSold > 0 ? Number((roomRevenue / roomNightsSold).toFixed(2)) : 0;
    const daysInPeriod = Math.max(1, Math.ceil((endDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000)));
    const availableRoomNights = totalRooms * daysInPeriod;
    const revpar = availableRoomNights > 0 ? Number((roomRevenue / availableRoomNights).toFixed(2)) : 0;
    const openFoliosBalance = Number(openFolios.reduce((s, f) => s + Number(f.balance || 0), 0).toFixed(2));

    return NextResponse.json({
      summary: {
        totalRooms,
        occupiedRooms,
        occupancyPct,
        roomNightsSold,
        roomRevenue,
        adr,
        revpar,
        openFoliosCount: openFolios.length,
        openFoliosBalance,
        staysCount: stays.length,
      },
      reservationsByStatus: reservations.map((r) => ({ status: r.status, count: r._count.id })),
      openFolios: openFolios.map((f) => ({
        id: f.id,
        folioNumber: f.folioNumber,
        guestName: f.guestName,
        chargesTotal: Number(f.chargesTotal || 0),
        paymentsTotal: Number(f.paymentsTotal || 0),
        balance: Number(f.balance || 0),
      })),
      recentStays: stays.map((st) => ({
        id: st.id,
        stayNumber: st.stayNumber,
        guestName: st.guestName,
        roomNumber: st.room?.roomNumber || "—",
        roomType: st.room?.roomType?.name || "Room",
        checkInTime: st.checkInTime,
        expectedCheckOut: st.expectedCheckOut,
        status: st.status,
        ratePerNight: Number(st.ratePerNight || 0),
        totalAmount: Number(st.totalAmount || 0),
        paidAmount: Number(st.paidAmount || 0),
      })),
    });
  } catch (error: any) {
    console.error("GET analytics report error:", error);
    return NextResponse.json(
      { error: "Failed to fetch analytics report" },
      { status: error instanceof CommerceError ? error.status : 500 }
    );
  }
}
