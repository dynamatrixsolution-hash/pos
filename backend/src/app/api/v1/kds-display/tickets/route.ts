import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { safeErrorMessage } from "@/lib/api-helper";
import { resolveKdsDisplayLink } from "@/lib/kds-display-auth";
import {
  getKitchenStations,
  getLiveKDSTickets,
  getRecentServedTickets,
} from "@/lib/services/kitchen-routing-service";

export async function GET(req: Request) {
  try {
    const resolved = await resolveKdsDisplayLink(req);
    if (resolved.error) return resolved.error;
    const { ctx } = resolved;

    const { searchParams } = new URL(req.url);
    const includeMeta = searchParams.get("includeMeta") === "1";
    const requestedStationId = searchParams.get("stationId") || undefined;
    // Station-locked links strictly ignore any client-supplied stationId override
    const effectiveStationId = ctx.stationId ?? (requestedStationId && requestedStationId !== "ALL" ? requestedStationId : undefined);

    const [tickets, served] = await Promise.all([
      getLiveKDSTickets(ctx.businessId, ctx.branchId, effectiveStationId),
      getRecentServedTickets(ctx.businessId, ctx.branchId, effectiveStationId),
    ]);

    if (!includeMeta) {
      return NextResponse.json({ tickets, served });
    }

    const [allStations, floors] = await Promise.all([
      getKitchenStations(ctx.businessId, ctx.branchId),
      db.floor.findMany({
        where: { businessId: ctx.businessId, branchId: ctx.branchId, isActive: true },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
    ]);

    const stations = ctx.stationId
      ? allStations.filter((s) => s.id === ctx.stationId)
      : allStations;

    return NextResponse.json({
      tickets,
      served,
      stations: stations.map((s) => ({ id: s.id, name: s.name, code: s.code })),
      floors,
      display: {
        label: ctx.label,
        businessName: ctx.businessName,
        branchName: ctx.branchName,
        stationId: ctx.stationId,
        stationName: ctx.stationName,
        canUpdateStatus: ctx.canUpdateStatus,
        canCancelLine: ctx.canCancelLine,
        canCancelOrder: ctx.canCancelOrder,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: safeErrorMessage(error, "Failed to fetch kitchen tickets") },
      { status: 500 }
    );
  }
}
