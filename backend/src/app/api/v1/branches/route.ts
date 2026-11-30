import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionContext, authErrorResponse, requireRoles, ROLE_GROUPS, getBusinessLimits } from "@/lib/api-helper";
import { z } from "zod";

const branchSchema = z.object({
  name: z.string().min(2, "Branch name must be at least 2 characters"),
  phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
});

export async function GET(request: Request) {
  const context = await getSessionContext();
  if (!context) return authErrorResponse();

  try {
    const OWNER_ROLES = ["SUPER_ADMIN", "OWNER"];
    const isOwner = OWNER_ROLES.includes(context.role);

    const { searchParams } = new URL(request.url);
    const all = searchParams.get("all") === "true";

    const where: any = {
      businessId: context.businessId,
      deletedAt: null,
    };

    // Non-owners can only see their assigned branch unless requesting all
    if (!isOwner && !all && context.branchId) {
      where.id = context.branchId;
    }

    const branches = await db.branch.findMany({
      where,
      orderBy: { name: "asc" },
    });

    return NextResponse.json(branches);
  } catch (error: any) {
    console.error("GET branches error:", error);
    return NextResponse.json({ error: "Failed to fetch branches" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const context = await getSessionContext();
  if (!context) return authErrorResponse();

  // Only business owners can create branches
  const denied = requireRoles(context, ROLE_GROUPS.OWNER_ONLY);
  if (denied) return denied;

  try {
    const body = await request.json();
    const result = branchSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.format() },
        { status: 400 }
      );
    }

    const { name, phone, address } = result.data;

    // Check branch and warehouse limits in subscription
    const limits = await getBusinessLimits(context.businessId);
    if (!limits) {
      return NextResponse.json({ error: "Active subscription not found" }, { status: 400 });
    }

    const branchCount = await db.branch.count({
      where: { businessId: context.businessId, deletedAt: null },
    });

    if (branchCount >= limits.branches) {
      return NextResponse.json(
        { error: `Branch limit reached. Your subscription allows a maximum of ${limits.branches} branches. Please upgrade your plan.` },
        { status: 403 }
      );
    }

    const warehouseCount = await db.branch.count({
      where: { businessId: context.businessId, isMain: false, deletedAt: null },
    });

    if (warehouseCount >= limits.warehouses) {
      return NextResponse.json(
        { error: `Warehouse limit reached. Your subscription allows a maximum of ${limits.warehouses} warehouses. Please upgrade your plan.` },
        { status: 403 }
      );
    }

    const branch = await db.branch.create({
      data: {
        name,
        phone: phone || null,
        address: address || null,
        businessId: context.businessId,
      },
    });

    // Write audit log
    await db.auditLog.create({
      data: {
        businessId: context.businessId,
        userId: context.userId,
        action: "CREATE",
        module: "BRANCH",
        details: `Created new branch "${name}".`,
      },
    });

    return NextResponse.json(branch, { status: 201 });
  } catch (error: any) {
    console.error("POST branch error:", error);
    return NextResponse.json({ error: "Failed to create branch" }, { status: 500 });
  }
}
