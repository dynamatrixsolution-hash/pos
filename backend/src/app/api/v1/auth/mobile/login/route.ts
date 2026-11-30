import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { safeErrorMessage, VALID_SYSTEM_ROLES } from "@/lib/api-helper";
import { normalizeRole } from "@/lib/rbac";
import { signMobileTokens } from "@/lib/mobile-jwt";
import { verifyPasswordSecurely } from "@/lib/security";
import { resolvePackageType, resolveEnabledModules } from "@/lib/module-gatekeeper";

const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required"),
  password: z.string().min(1, "Password is required"),
});
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = loginSchema.parse(body);
    const user = await db.user.findUnique({
      where: { email: parsed.email.toLowerCase() },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        role: true,
        isActive: true,
        deletedAt: true,
        businessId: true,
        branchId: true,
        business: {
          select: {
            name: true,
            status: true,
            deletedAt: true,
            settings: true,
            subscription: { select: { status: true, packageType: true, enabledModules: true } },
          },
        },
        branch: { select: { id: true, name: true } },
      },
    });

    if (!user || !user.passwordHash || !user.isActive || user.deletedAt || user.business?.deletedAt) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    const validPassword = await verifyPasswordSecurely(parsed.password, user.passwordHash);
    if (!validPassword) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    const normalizedRole = normalizeRole(user.role);
    if (!VALID_SYSTEM_ROLES.includes(normalizedRole)) {
      return NextResponse.json({ error: "Account role is not authorized" }, { status: 403 });
    }

    if (normalizedRole !== "SUPER_ADMIN") {
      const bizStatus = user.business?.status?.toUpperCase();
      const subStatus = user.business?.subscription?.status?.toUpperCase();
      if (
        (bizStatus && ["SUSPENDED", "CLOSED", "TERMINATED"].includes(bizStatus)) ||
        (subStatus && ["SUSPENDED", "CANCELLED"].includes(subStatus))
      ) {
        return NextResponse.json({ error: "Business account is currently inactive" }, { status: 403 });
      }
    }

    let resolvedBranchId = user.branchId;
    let resolvedBranchName = user.branch?.name ?? null;
    if (!resolvedBranchId) {
      const defaultBranch = await db.branch.findFirst({
        where: { businessId: user.businessId, isActive: true, deletedAt: null },
        orderBy: [{ isMain: "desc" }, { createdAt: "asc" }],
        select: { id: true, name: true },
      });
      resolvedBranchId = defaultBranch?.id ?? null;
      resolvedBranchName = defaultBranch?.name ?? null;
    }

    const tokens = signMobileTokens(user.id, user.businessId);
    const bizSettings = (user.business?.settings as any) || {};
    const packageType = resolvePackageType(
      user.business?.subscription?.packageType || bizSettings.businessType
    );
    const enabledModules = resolveEnabledModules(
      packageType,
      user.business?.subscription?.enabledModules
    );

    return NextResponse.json({
      ...tokens,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: normalizedRole,
        businessId: user.businessId,
        businessName: user.business?.name ?? "RestroInn",
        branchId: resolvedBranchId,
        branchName: resolvedBranchName,
        packageType,
        enabledModules,
      },
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    return NextResponse.json({ error: safeErrorMessage(error, "Login failed") }, { status: 500 });
  }
}
