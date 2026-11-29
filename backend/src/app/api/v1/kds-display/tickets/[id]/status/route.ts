import { NextResponse } from "next/server";
import { safeErrorMessage } from "@/lib/api-helper";
import { assertTicketInDisplayScope, resolveKdsDisplayLink } from "@/lib/kds-display-auth";
import { advanceTicketStatus, KitchenRoutingError } from "@/lib/services/kitchen-routing-service";
import { notifyTicketStatusChange } from "@/lib/services/kds-notifications";
import { RecipeServiceError } from "@/lib/services/recipe-consumption-service";
import { StockLedgerError } from "@/lib/services/stock-ledger-service";
import { z } from "zod";

const updateTicketStatusSchema = z.object({
  status: z.enum(["QUEUED", "PREPARING", "READY", "SERVED", "CANCELLED"]),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const resolved = await resolveKdsDisplayLink(req);
    if (resolved.error) return resolved.error;
    const { ctx } = resolved;

    const { id: ticketId } = await params;
    const body = await req.json();
    const parsed = updateTicketStatusSchema.parse(body);

    if (parsed.status === "CANCELLED" ? !ctx.canCancelLine : !ctx.canUpdateStatus) {
      return NextResponse.json(
        { error: "Forbidden: this kitchen display is not permitted to perform this action" },
        { status: 403 }
      );
    }

    const scopeDenied = await assertTicketInDisplayScope(ctx, ticketId);
    if (scopeDenied) return scopeDenied;

    const ticket = await advanceTicketStatus({
      businessId: ctx.businessId,
      ticketId,
      newStatus: parsed.status,
      actorId: ctx.createdById ?? undefined,
    });

    notifyTicketStatusChange(ctx.businessId, ticketId, parsed.status);

    return NextResponse.json({ success: true, ticket });
  } catch (error: any) {
    if (
      error instanceof KitchenRoutingError ||
      error instanceof RecipeServiceError ||
      error instanceof StockLedgerError
    ) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode || 400 });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    return NextResponse.json(
      { error: safeErrorMessage(error, "Failed to update ticket status") },
      { status: 500 }
    );
  }
}
