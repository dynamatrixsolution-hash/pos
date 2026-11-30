import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { safeErrorMessage } from "@/lib/api-helper";
import { signMobileTokens, verifyMobileToken } from "@/lib/mobile-jwt";

const refreshSchema = z.object({
  refreshToken: z.string().min(10, "Refresh token is required"),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { refreshToken } = refreshSchema.parse(body);

    const payload = verifyMobileToken(refreshToken, "refresh");
    if (!payload) {
      return NextResponse.json({ error: "Invalid or expired refresh token" }, { status: 401 });
    }

    const user = await db.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        businessId: true,
        isActive: true,
        deletedAt: true,
        role: true,
        business: { select: { status: true, deletedAt: true, settings: true } },
      },
    });

    if (!user || !user.isActive || user.deletedAt || user.business?.deletedAt || user.businessId !== payload.businessId) {
      return NextResponse.json({ error: "Session is no longer valid" }, { status: 401 });
    }

    const revokedAtRaw = (user.business?.settings as any)?.sessionsRevokedAt;
    if (user.role !== "SUPER_ADMIN" && revokedAtRaw) {
      const revokedAtMs = new Date(revokedAtRaw).getTime();
      if (Number.isFinite(revokedAtMs) && payload.iat * 1000 < revokedAtMs) {
        return NextResponse.json({ error: "Session was revoked by administrator" }, { status: 401 });
      }
    }

    const tokens = signMobileTokens(user.id, user.businessId);
    return NextResponse.json(tokens);
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    return NextResponse.json({ error: safeErrorMessage(error, "Token refresh failed") }, { status: 500 });
  }
}
