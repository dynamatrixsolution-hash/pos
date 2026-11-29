import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { safeErrorMessage } from "@/lib/api-helper";
import { resolveKdsDisplayLink } from "@/lib/kds-display-auth";
import { cancelRestaurantOrder, RestaurantOrderError } from "@/lib/services/restaurant-order-service";
import { notifyOrderCancelled } from "@/lib/services/kds-notifications";
import { z } from "zod";

const cancelOrderSchema = z.object({
  reason: z.string().optional().default("Order cancelled by kitchen display"),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const resolved = await resolveKdsDisplayLink(req);
    if (resolved.error) return resolved.error;
    const { ctx } = resolved;

    if (!ctx.canCancelOrder) {
      return NextResponse.json(
        { error: "Forbidden: this kitchen display is not permitted to cancel whole orders" },
        { status: 403 }
      );
    }

    const { id: orderId } = await params;
    const orderInScope = await db.restaurantOrder.findFirst({
      where: {
        id: orderId,
        businessId: ctx.businessId,
        branchId: ctx.branchId,
        ...(ctx.stationId
          ? { kitchenTickets: { some: { stationId: ctx.stationId } } }
          : {}),
      },
      select: { id: true },
    });

    if (!orderInScope) {
      return NextResponse.json(
        { error: "Order not found in this kitchen display scope" },
        { status: 404 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const parsed = cancelOrderSchema.parse(body);

    const cancelledOrder = await cancelRestaurantOrder({
      businessId: ctx.businessId,
      orderId,
      reason: parsed.reason,
      actorId: ctx.createdById ?? undefined,
    });

    notifyOrderCancelled(ctx.businessId, cancelledOrder, parsed.reason);

    return NextResponse.json({
      success: true,
      order: cancelledOrder,
      message: "Order cancelled successfully",
    });
  } catch (error: any) {
    if (error instanceof RestaurantOrderError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    return NextResponse.json(
      { error: safeErrorMessage(error, "Failed to cancel order") },
      { status: 500 }
    );
  }
}
