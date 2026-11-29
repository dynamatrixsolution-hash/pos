import { db } from "@/lib/db";
import { dispatchNotification } from "@/lib/notifications";

export function notifyTicketStatusChange(
  businessId: string,
  ticketId: string,
  status: string
): void {
  if (!["PREPARING", "READY", "SERVED", "CANCELLED"].includes(status)) return;

  void (async () => {
    try {
      const fullTicket = await db.kitchenTicket.findUnique({
        where: { id: ticketId },
        select: {
          id: true,
          ticketNumber: true,
          lines: { select: { quantity: true } },
          order: {
            select: {
              orderNumber: true,
              tableSessionId: true,
              table: { select: { tableNumber: true } },
            },
          },
        },
      });
      if (!fullTicket) return;

      const locLabel = fullTicket.order?.table?.tableNumber
        ? `Table ${fullTicket.order.table.tableNumber}`
        : "your table";

      const guestSession = fullTicket.order?.tableSessionId
        ? await db.guestSession.findFirst({
            where: { tableSessionId: fullTicket.order.tableSessionId, status: "ACTIVE" },
            orderBy: { lastActiveAt: "desc" },
            select: { id: true },
          })
        : null;

      if (status === "PREPARING" && guestSession) {
        const totalQty = fullTicket.lines.reduce((s, l) => s + l.quantity, 0);
        const estMinutes = Math.min(35, Math.max(10, 8 + totalQty * 3));
        await dispatchNotification({
          businessId,
          guestSessionId: guestSession.id,
          category: "KITCHEN",
          title: "Your Food is Being Prepared",
          message: `Our kitchen has started cooking Order #${fullTicket.order?.orderNumber || fullTicket.ticketNumber}. Estimated preparation time: ~${estMinutes} mins.`,
          metadata: { etaMinutes: estMinutes, ticketId: fullTicket.id },
          dedupeKey: `kds-prep:${fullTicket.id}`,
        });
      }

      if (status === "READY") {
        await Promise.all([
          ...(guestSession
            ? [
                dispatchNotification({
                  businessId,
                  guestSessionId: guestSession.id,
                  category: "KITCHEN",
                  priority: "HIGH",
                  title: "Your Food is Ready!",
                  message: `Your order is freshly cooked and on its way to ${locLabel}.`,
                  dedupeKey: `kds-ready-guest:${fullTicket.id}`,
                }),
              ]
            : []),
          dispatchNotification({
            businessId,
            targetRoles: ["WAITER", "CASHIER"],
            category: "KITCHEN",
            priority: "HIGH",
            title: `Pickup Ready: ${locLabel}`,
            message: `KOT #${fullTicket.ticketNumber} is ready at the kitchen pass for ${locLabel}.`,
            actionUrl: "/dashboard/restaurant/pos?view=tables",
            dedupeKey: `kds-ready-staff:${fullTicket.id}`,
          }),
        ]);
      }

      if (status === "SERVED" && guestSession) {
        await dispatchNotification({
          businessId,
          guestSessionId: guestSession.id,
          category: "KITCHEN",
          title: "Order Served — Enjoy Your Meal!",
          message: `Order #${fullTicket.order?.orderNumber || fullTicket.ticketNumber} has been served to ${locLabel}. Tap Services anytime to call a waiter or request your bill.`,
          dedupeKey: `kds-served-guest:${fullTicket.id}`,
        });
      }

      if (status === "CANCELLED") {
        await Promise.all([
          ...(guestSession
            ? [
                dispatchNotification({
                  businessId,
                  guestSessionId: guestSession.id,
                  category: "KITCHEN",
                  priority: "HIGH",
                  title: "Order Update — Item Cancelled",
                  message: `KOT #${fullTicket.ticketNumber} for ${locLabel} was cancelled by the kitchen. Please check with our staff if you have questions.`,
                  dedupeKey: `kds-cancelled-guest:${fullTicket.id}`,
                }),
              ]
            : []),
          dispatchNotification({
            businessId,
            targetRoles: ["WAITER", "CASHIER", "MANAGER"],
            category: "KITCHEN",
            priority: "HIGH",
            title: `KOT Cancelled: ${locLabel}`,
            message: `KOT #${fullTicket.ticketNumber} for ${locLabel} was cancelled by the kitchen.`,
            actionUrl: "/dashboard/restaurant/pos?view=tables",
            dedupeKey: `kds-cancelled-staff:${fullTicket.id}`,
          }),
        ]);
      }
    } catch (err) {
      console.error("[Notifications] KDS status notification error:", err);
    }
  })();
}

export function notifyTicketLineStatusChange(
  businessId: string,
  updatedLine: {
    id: string;
    orderId: string;
    quantity: number;
    itemName: string;
    ticketStatus?: string;
  },
  normalizedStatus: string,
  reason?: string
): void {
  if (!["PREPARING", "READY", "SERVED", "CANCELLED"].includes(normalizedStatus)) return;

  void (async () => {
    try {
      const order = await db.restaurantOrder.findUnique({
        where: { id: updatedLine.orderId },
        select: {
          orderNumber: true,
          tableSessionId: true,
          table: { select: { tableNumber: true } },
        },
      });
      if (!order) return;

      const locLabel = order.table?.tableNumber
        ? `Table ${order.table.tableNumber}`
        : `Order #${order.orderNumber}`;
      const guestSession = order.tableSessionId
        ? await db.guestSession.findFirst({
            where: { tableSessionId: order.tableSessionId, status: "ACTIVE" },
            orderBy: { lastActiveAt: "desc" },
            select: { id: true },
          })
        : null;

      const itemLabel = `${updatedLine.quantity}x ${updatedLine.itemName}`;
      const reasonSuffix = reason ? `: ${reason}` : "";
      const tasks: Promise<unknown>[] = [];

      if (guestSession) {
        const titleMap: Record<string, string> = {
          PREPARING: `Preparing: ${updatedLine.itemName}`,
          READY: `Ready to Serve: ${updatedLine.itemName}`,
          SERVED: `Served: ${updatedLine.itemName}`,
          CANCELLED: `Item Cancelled by Kitchen: ${updatedLine.itemName}`,
        };
        const msgMap: Record<string, string> = {
          PREPARING: `Kitchen is now cooking ${itemLabel} for ${locLabel}.`,
          READY: `${itemLabel} is freshly ready and on its way to ${locLabel}.`,
          SERVED: `${itemLabel} has been served to ${locLabel}. Enjoy!`,
          CANCELLED: `${itemLabel} was cancelled by the kitchen${reasonSuffix}. Our staff will assist you shortly.`,
        };
        tasks.push(
          dispatchNotification({
            businessId,
            guestSessionId: guestSession.id,
            category: "KITCHEN",
            priority: normalizedStatus === "READY" || normalizedStatus === "CANCELLED" ? "HIGH" : "NORMAL",
            title: titleMap[normalizedStatus],
            message: msgMap[normalizedStatus],
            dedupeKey: `kds-line-guest:${updatedLine.id}:${normalizedStatus}`,
          })
        );
      }

      if (normalizedStatus === "READY") {
        tasks.push(
          dispatchNotification({
            businessId,
            targetRoles: ["WAITER", "CASHIER"],
            category: "KITCHEN",
            priority: "HIGH",
            title: `Dish Ready: ${locLabel}`,
            message: `${itemLabel} is ready for pickup at kitchen pass (${locLabel}).`,
            actionUrl: "/dashboard/restaurant/pos?view=tables",
            dedupeKey: `kds-line-staff:${updatedLine.id}:READY`,
          })
        );
      } else if (normalizedStatus === "CANCELLED") {
        const entireOrderCancelled = updatedLine.ticketStatus === "CANCELLED";
        tasks.push(
          dispatchNotification({
            businessId,
            targetRoles: ["WAITER", "CASHIER", "FRONT_DESK", "MANAGER"],
            category: "KITCHEN",
            priority: "URGENT",
            title: entireOrderCancelled
              ? `Order Cancelled by Kitchen: ${locLabel}`
              : `Kitchen Cancelled: ${itemLabel} (${locLabel})`,
            message: entireOrderCancelled
              ? `All items for ${locLabel} (#${order.orderNumber}) were cancelled by kitchen${reasonSuffix}. Please inform the guest.`
              : `Kitchen cancelled ${itemLabel} for ${locLabel}${reasonSuffix}. Please inform the guest.`,
            actionUrl: "/dashboard/restaurant/pos?view=tables",
            dedupeKey: `kds-line-staff:${updatedLine.id}:CANCELLED`,
          })
        );
      }

      await Promise.all(tasks);
    } catch (err) {
      console.error("[Notifications] KDS line status notification error:", err);
    }
  })();
}

export function notifyOrderCancelled(
  businessId: string,
  cancelledOrder: { id: string; orderNumber: string; tableSessionId?: string | null },
  reason?: string
): void {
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
      const reasonSuffix = reason ? `: ${reason}` : "";

      const tasks: Promise<unknown>[] = [
        dispatchNotification({
          businessId,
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
              businessId,
              guestSessionId: gs.id,
              category: "ORDER",
              priority: "HIGH",
              title: `Order #${cancelledOrder.orderNumber} Cancelled`,
              message: reason
                ? `Your order for ${locLabel} was cancelled: ${reason}`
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
}
