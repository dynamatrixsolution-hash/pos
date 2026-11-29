import { NextResponse } from "next/server";
import { safeErrorMessage } from "@/lib/api-helper";
import { assertTicketInDisplayScope, resolveKdsDisplayLink } from "@/lib/kds-display-auth";
import { advanceTicketLineStatus, KitchenRoutingError } from "@/lib/services/kitchen-routing-service";
import { notifyTicketLineStatusChange } from "@/lib/services/kds-notifications";
import { RestaurantOrderError } from "@/lib/services/restaurant-order-service";
import { z } from "zod";

const updateLineStatusSchema = z.object({
  status: z.string(),
  reason: z.string().optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; lineId: string }> }
) {
  try {
    const resolved = await resolveKdsDisplayLink(req);
    if (resolved.error) return resolved.error;
    const { ctx } = resolved;

    const { id: ticketId, lineId } = await params;
    const body = await req.json();
    const parsed = updateLineStatusSchema.parse(body);

    const statusUpper = parsed.status.toUpperCase();
    const normalizedStatus = statusUpper === "REJECTED" ? "CANCELLED" : statusUpper;
    const allowedStatuses = ["QUEUED", "PREPARING", "READY", "SERVED", "CANCELLED"] as const;
    if (!allowedStatuses.includes(normalizedStatus as any)) {
      return NextResponse.json({ error: `Invalid line status: ${parsed.status}` }, { status: 400 });
    }

    if (normalizedStatus === "CANCELLED" ? !ctx.canCancelLine : !ctx.canUpdateStatus) {
      return NextResponse.json(
        { error: "Forbidden: this kitchen display is not permitted to perform this action" },
        { status: 403 }
      );
    }

    const scopeDenied = await assertTicketInDisplayScope(ctx, ticketId);
    if (scopeDenied) return scopeDenied;

    const updatedLine = await advanceTicketLineStatus({
      businessId: ctx.businessId,
      ticketId,
      ticketLineId: lineId,
      newStatus: normalizedStatus as (typeof allowedStatuses)[number],
      actorId: ctx.createdById ?? undefined,
      wasteReason: parsed.reason,
    });

    notifyTicketLineStatusChange(ctx.businessId, updatedLine, normalizedStatus, parsed.reason);

    return NextResponse.json({ success: true, line: updatedLine });
  } catch (error: any) {
    if (error instanceof KitchenRoutingError || error instanceof RestaurantOrderError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    return NextResponse.json(
      { error: safeErrorMessage(error, "Failed to update ticket line status") },
      { status: 500 }
    );
  }
}
