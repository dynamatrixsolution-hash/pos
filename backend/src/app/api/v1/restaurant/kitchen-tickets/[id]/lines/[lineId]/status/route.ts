import { NextResponse } from "next/server";
import { getSessionContext, authErrorResponse, safeErrorMessage, requireRoles, ROLE_GROUPS } from "@/lib/api-helper";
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
    const session = await getSessionContext();
    if (!session) return authErrorResponse();
    const denied = requireRoles(session, ROLE_GROUPS.KITCHEN_OPERATIONS);
    if (denied) return denied;

    const { id: ticketId, lineId } = await params;
    const body = await req.json();
    const parsed = updateLineStatusSchema.parse(body);

    const statusUpper = parsed.status.toUpperCase();
    const normalizedStatus = statusUpper === "REJECTED" ? "CANCELLED" : statusUpper;
    const allowedStatuses = ["QUEUED", "PREPARING", "READY", "SERVED", "CANCELLED"] as const;
    if (!allowedStatuses.includes(normalizedStatus as any)) {
      return NextResponse.json({ error: `Invalid line status: ${parsed.status}` }, { status: 400 });
    }

    const updatedLine = await advanceTicketLineStatus({
      businessId: session.businessId,
      ticketId,
      ticketLineId: lineId,
      newStatus: normalizedStatus as (typeof allowedStatuses)[number],
      actorId: session.userId,
      wasteReason: parsed.reason,
    });

    notifyTicketLineStatusChange(session.businessId, updatedLine, normalizedStatus, parsed.reason);

    return NextResponse.json({
      success: true,
      line: updatedLine,
    });
  } catch (error: any) {
    if (error instanceof KitchenRoutingError || error instanceof RestaurantOrderError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    console.error("PATCH /kitchen-tickets/[id]/lines/[lineId]/status error:", error);
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to update ticket line status") }, { status: 500 });
  }
}
