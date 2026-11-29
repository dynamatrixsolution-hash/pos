import crypto from "crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";

const LAST_SEEN_THROTTLE_MS = 30_000;

export interface KdsDisplayContext {
  linkId: string;
  businessId: string;
  businessName: string;
  branchId: string;
  branchName: string;
  stationId: string | null;
  stationName: string | null;
  stationCode: string | null;
  label: string;
  canUpdateStatus: boolean;
  canCancelLine: boolean;
  canCancelOrder: boolean;
  createdById: string | null;
}

export function generateKdsToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

function extractToken(req: Request): string | null {
  const headerToken = req.headers.get("x-kds-token")?.trim();
  if (headerToken) return headerToken;
  try {
    const url = new URL(req.url);
    return url.searchParams.get("token")?.trim() || null;
  } catch {
    return null;
  }
}

export async function resolveKdsDisplayLink(
  req: Request
): Promise<{ ctx: KdsDisplayContext; error: null } | { ctx: null; error: NextResponse }> {
  const token = extractToken(req);
  if (!token || token.length < 16) {
    return {
      ctx: null,
      error: NextResponse.json({ error: "Missing or invalid kitchen display link" }, { status: 401 }),
    };
  }

  const link = await db.kdsDisplayLink.findUnique({
    where: { token },
    select: {
      id: true,
      businessId: true,
      branchId: true,
      stationId: true,
      label: true,
      isActive: true,
      canUpdateStatus: true,
      canCancelLine: true,
      canCancelOrder: true,
      expiresAt: true,
      revokedAt: true,
      lastSeenAt: true,
      createdById: true,
      business: { select: { name: true } },
      branch: { select: { name: true } },
      station: { select: { id: true, name: true, code: true, isActive: true } },
    },
  });

  if (!link) {
    return {
      ctx: null,
      error: NextResponse.json({ error: "Kitchen display link not found or rotated" }, { status: 401 }),
    };
  }

  if (link.revokedAt || !link.isActive) {
    return {
      ctx: null,
      error: NextResponse.json({ error: "Kitchen display link has been disabled by admin" }, { status: 403 }),
    };
  }

  if (link.expiresAt && link.expiresAt.getTime() <= Date.now()) {
    return {
      ctx: null,
      error: NextResponse.json({ error: "Kitchen display link has expired" }, { status: 403 }),
    };
  }

  // Throttle lastSeenAt writes so 3s polling does not hammer DB
  const now = Date.now();
  if (!link.lastSeenAt || now - link.lastSeenAt.getTime() >= LAST_SEEN_THROTTLE_MS) {
    void db.kdsDisplayLink
      .update({
        where: { id: link.id },
        data: { lastSeenAt: new Date(now) },
      })
      .catch(() => {});
  }

  return {
    ctx: {
      linkId: link.id,
      businessId: link.businessId,
      businessName: link.business.name,
      branchId: link.branchId,
      branchName: link.branch.name,
      stationId: link.stationId,
      stationName: link.station?.name ?? null,
      stationCode: link.station?.code ?? null,
      label: link.label,
      canUpdateStatus: link.canUpdateStatus,
      canCancelLine: link.canCancelLine,
      canCancelOrder: link.canCancelOrder,
      createdById: link.createdById,
    },
    error: null,
  };
}

/**
 * Ensures a kitchen ticket belongs to the display link's business, branch, and (if locked) station.
 */
export async function assertTicketInDisplayScope(
  ctx: KdsDisplayContext,
  ticketId: string
): Promise<NextResponse | null> {
  const ticket = await db.kitchenTicket.findFirst({
    where: {
      id: ticketId,
      businessId: ctx.businessId,
      branchId: ctx.branchId,
    },
    select: { id: true, stationId: true },
  });

  if (!ticket) {
    return NextResponse.json({ error: "Kitchen ticket not found in this display scope" }, { status: 404 });
  }

  if (ctx.stationId && ticket.stationId !== ctx.stationId) {
    return NextResponse.json(
      { error: "Forbidden: this kitchen display is locked to another station" },
      { status: 403 }
    );
  }

  return null;
}
