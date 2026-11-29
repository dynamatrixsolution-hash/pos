import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  getSessionContext,
  authErrorResponse,
  safeErrorMessage,
  requireRoles,
  ROLE_GROUPS,
  resolveAuthorizedBranchId,
} from "@/lib/api-helper";
import { generateKdsToken } from "@/lib/kds-display-auth";
import { z } from "zod";

const createKdsLinkSchema = z.object({
  label: z.string().trim().min(1, "Display name is required").max(80),
  stationId: z.string().nullable().optional(),
  branchId: z.string().optional(),
  canUpdateStatus: z.boolean().optional().default(true),
  canCancelLine: z.boolean().optional().default(true),
  canCancelOrder: z.boolean().optional().default(false),
  expiresInHours: z.number().int().positive().max(8760).nullable().optional(),
});

export async function GET(req: Request) {
  try {
    const session = await getSessionContext();
    if (!session) return authErrorResponse();
    const denied = requireRoles(session, ROLE_GROUPS.ADMIN_MANAGER);
    if (denied) return denied;

    const { searchParams } = new URL(req.url);
    const branchId = resolveAuthorizedBranchId(session, searchParams.get("branchId"));
    if (!branchId) {
      return NextResponse.json({ error: "Branch ID required" }, { status: 400 });
    }

    const links = await db.kdsDisplayLink.findMany({
      where: {
        businessId: session.businessId,
        branchId,
      },
      include: {
        station: { select: { id: true, name: true, code: true } },
        branch: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ links });
  } catch (error: any) {
    return NextResponse.json(
      { error: safeErrorMessage(error, "Failed to fetch KDS display links") },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const session = await getSessionContext();
    if (!session) return authErrorResponse();
    const denied = requireRoles(session, ROLE_GROUPS.ADMIN_MANAGER);
    if (denied) return denied;

    const body = await req.json();
    const parsed = createKdsLinkSchema.parse(body);

    const branchId = resolveAuthorizedBranchId(session, parsed.branchId);
    if (!branchId) {
      return NextResponse.json({ error: "Branch ID required" }, { status: 400 });
    }

    const stationId = parsed.stationId && parsed.stationId !== "ALL" ? parsed.stationId : null;
    if (stationId) {
      const station = await db.kitchenStation.findFirst({
        where: { id: stationId, businessId: session.businessId, branchId, isActive: true },
        select: { id: true },
      });
      if (!station) {
        return NextResponse.json({ error: "Selected kitchen station not found in this branch" }, { status: 404 });
      }
    }

    const expiresAt = parsed.expiresInHours
      ? new Date(Date.now() + parsed.expiresInHours * 3600 * 1000)
      : null;

    const link = await db.kdsDisplayLink.create({
      data: {
        businessId: session.businessId,
        branchId,
        stationId,
        label: parsed.label,
        token: generateKdsToken(),
        canUpdateStatus: parsed.canUpdateStatus,
        canCancelLine: parsed.canCancelLine,
        canCancelOrder: parsed.canCancelOrder,
        expiresAt,
        createdById: session.userId,
      },
      include: {
        station: { select: { id: true, name: true, code: true } },
        branch: { select: { id: true, name: true } },
      },
    });

    return NextResponse.json({ link }, { status: 201 });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    return NextResponse.json(
      { error: safeErrorMessage(error, "Failed to create KDS display link") },
      { status: 500 }
    );
  }
}
