import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  getSessionContext,
  authErrorResponse,
  safeErrorMessage,
  requireRoles,
  ROLE_GROUPS,
  assertBranchAccess,
} from "@/lib/api-helper";
import { generateKdsToken } from "@/lib/kds-display-auth";
import { z } from "zod";

const updateKdsLinkSchema = z.object({
  label: z.string().trim().min(1).max(80).optional(),
  stationId: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
  canUpdateStatus: z.boolean().optional(),
  canCancelLine: z.boolean().optional(),
  canCancelOrder: z.boolean().optional(),
  expiresInHours: z.number().int().positive().max(8760).nullable().optional(),
  rotate: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionContext();
    if (!session) return authErrorResponse();
    const denied = requireRoles(session, ROLE_GROUPS.ADMIN_MANAGER);
    if (denied) return denied;

    const { id } = await params;
    const existing = await db.kdsDisplayLink.findFirst({
      where: { id, businessId: session.businessId },
    });
    if (!existing) {
      return NextResponse.json({ error: "KDS display link not found" }, { status: 404 });
    }

    const branchDenied = assertBranchAccess(session, existing.branchId);
    if (branchDenied) return branchDenied;

    const body = await req.json();
    const parsed = updateKdsLinkSchema.parse(body);

    let nextStationId: string | null | undefined = undefined;
    if (parsed.stationId !== undefined) {
      nextStationId = parsed.stationId && parsed.stationId !== "ALL" ? parsed.stationId : null;
      if (nextStationId) {
        const station = await db.kitchenStation.findFirst({
          where: { id: nextStationId, businessId: session.businessId, branchId: existing.branchId, isActive: true },
          select: { id: true },
        });
        if (!station) {
          return NextResponse.json({ error: "Selected kitchen station not found in this branch" }, { status: 404 });
        }
      }
    }

    const data: Record<string, any> = {};
    if (parsed.label !== undefined) data.label = parsed.label;
    if (nextStationId !== undefined) data.stationId = nextStationId;
    if (parsed.canUpdateStatus !== undefined) data.canUpdateStatus = parsed.canUpdateStatus;
    if (parsed.canCancelLine !== undefined) data.canCancelLine = parsed.canCancelLine;
    if (parsed.canCancelOrder !== undefined) data.canCancelOrder = parsed.canCancelOrder;

    if (parsed.isActive !== undefined) {
      data.isActive = parsed.isActive;
      data.revokedAt = parsed.isActive ? null : new Date();
    }

    if (parsed.expiresInHours !== undefined) {
      data.expiresAt = parsed.expiresInHours
        ? new Date(Date.now() + parsed.expiresInHours * 3600 * 1000)
        : null;
    }

    if (parsed.rotate) {
      data.token = generateKdsToken();
      data.rotationCount = existing.rotationCount + 1;
      data.isActive = true;
      data.revokedAt = null;
      if (parsed.expiresInHours === undefined && existing.expiresAt && existing.expiresAt.getTime() <= Date.now()) {
        data.expiresAt = null;
      }
    }

    const link = await db.kdsDisplayLink.update({
      where: { id: existing.id },
      data,
      include: {
        station: { select: { id: true, name: true, code: true } },
        branch: { select: { id: true, name: true } },
      },
    });

    return NextResponse.json({ link });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    return NextResponse.json(
      { error: safeErrorMessage(error, "Failed to update KDS display link") },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionContext();
    if (!session) return authErrorResponse();
    const denied = requireRoles(session, ROLE_GROUPS.ADMIN_MANAGER);
    if (denied) return denied;

    const { id } = await params;
    const existing = await db.kdsDisplayLink.findFirst({
      where: { id, businessId: session.businessId },
    });
    if (!existing) {
      return NextResponse.json({ error: "KDS display link not found" }, { status: 404 });
    }

    const branchDenied = assertBranchAccess(session, existing.branchId);
    if (branchDenied) return branchDenied;

    await db.kdsDisplayLink.delete({ where: { id: existing.id } });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json(
      { error: safeErrorMessage(error, "Failed to delete KDS display link") },
      { status: 500 }
    );
  }
}
