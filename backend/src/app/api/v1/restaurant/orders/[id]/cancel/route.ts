import { NextResponse } from "next/server";
import { getSessionContext, authErrorResponse, safeErrorMessage, requireRoles, ROLE_GROUPS } from "@/lib/api-helper";
import { db } from "@/lib/db";
import { dispatchNotification } from "@/lib/notifications";
import {
  cancelRestaurantOrder,
  RestaurantOrderError,
} from "@/lib/services/restaurant-order-service";
import { z } from "zod";

const cancelOrderSchema = z.object({
  reason: z.string().optional().default("Order cancelled by staff"),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionContext();
    if (!session) return authErrorResponse();
    const denied = requireRoles(session, ROLE_GROUPS.RESTAURANT_BILLING);
    if (denied) return denied;

    const { id: orderId } = await params;
    const body = await req.json().catch(() => ({}));
    const parsed = cancelOrderSchema.parse(body);

    const cancelledOrder = await cancelRestaurantOrder({
      businessId: session.businessId,
      orderId,
      reason: parsed.reason,
      actorId: session.userId,
    });

    // Notify Waiter, Front Desk, Cashier + active QR Guest when an entire order is cancelled
    void (async () => {
      try {
        const orderMeta = await db.restaurantOrder.findUnique({
          where: { id: cancelledOrder.id },
          select: {
            tableSessionId: true,
            table: { select: { tableNumber: true } },
          },
        });
        const locLabel = orderMeta?.table?.tableNumber
          ? `Table ${orderMeta.table.tableNumber}`
          : `Order #${cancelledOrder.orderNumber}`;
        const reasonSuffix = parsed.reason ? `: ${parsed.reason}` : "";

        const tasks: Promise<unknown>[] = [
          dispatchNotification({
            businessId: session.businessId,
            targetRoles: ["WAITER", "CASHIER", "FRONT_DESK", "MANAGER"],
            category: "ORDER",
            priority: "URGENT",
            title: `Order Cancelled: ${locLabel}`,
            message: `Entire order #${cancelledOrder.orderNumber} (${locLabel}) was cancelled${reasonSuffix}.`,
            actionUrl: "/dashboard/restaurant/pos?view=tables",
            dedupeKey: `order-cancelled-staff:${cancelledOrder.id}`,
          }),
        ];

        const tableSessionId = orderMeta?.tableSessionId || cancelledOrder.tableSessionId;
        if (tableSessionId) {
          const gs = await db.guestSession.findFirst({
            where: { tableSessionId, status: "ACTIVE" },
            orderBy: { lastActiveAt: "desc" },
            select: { id: true },
          });
          if (gs) {
            tasks.push(
              dispatchNotification({
                businessId: session.businessId,
                guestSessionId: gs.id,
                category: "ORDER",
                priority: "HIGH",
                title: `Order #${cancelledOrder.orderNumber} Cancelled`,
                message: parsed.reason
                  ? `Your order for ${locLabel} was cancelled: ${parsed.reason}`
                  : `Your order #${cancelledOrder.orderNumber} for ${locLabel} has been cancelled.`,
                actionUrl: "/guest",
                dedupeKey: `order-cancelled-guest:${cancelledOrder.id}`,
              })
            );
          }
        }

        await Promise.all(tasks);
      } catch (err) {
        console.error("[Notifications] Order cancel notification error:", err);
      }
    })();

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

