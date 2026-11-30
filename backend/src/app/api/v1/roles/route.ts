import { NextResponse } from "next/server";
import { getSessionContext, authErrorResponse } from "@/lib/api-helper";
import { db } from "@/lib/db";
import { z } from "zod";

const SYSTEM_ROLES = [
  {
    id: "role-owner",
    name: "OWNER",
    description: "Full administrative access across all branches, financials, staff, roles, billing, support, and settings.",
    permissions: ["*"],
    isSystem: true,
  },
  {
    id: "role-manager",
    name: "MANAGER",
    description: "Branch operations oversight: restaurant, hotel, inventory, purchases, shifts, reports, and operational settings.",
    permissions: [
      "dashboard:view", "restaurant:all", "pos:all", "kds:all",
      "shifts:all", "hotel:all", "housekeeping:all", "products:manage",
      "categories:manage", "inventory:manage", "purchases:manage",
      "suppliers:manage", "customers:manage", "payments:manage",
      "expenses:manage", "reports:view", "sales:view", "users:view", "settings:update",
    ],
    isSystem: true,
  },
  {
    id: "role-front-desk",
    name: "FRONT_DESK",
    description: "Hotel reception: rooms, reservations, guest check-in/out, folios, QR portal, housekeeping coordination, and own shift.",
    permissions: [
      "hotel:all", "housekeeping:ops", "shifts:own",
      "customers:manage", "payments:create", "pilot:view",
    ],
    isSystem: true,
  },
  {
    id: "role-cashier",
    name: "CASHIER",
    description: "POS billing, order settlement, receipt printing, cash register shifts, sales history, and optional folio collection.",
    permissions: [
      "restaurant:ops", "pos:settle", "kds:view", "shifts:own",
      "hotel:folios", "products:view", "customers:create", "inventory:view", "sales:view",
    ],
    isSystem: true,
  },
  {
    id: "role-waiter",
    name: "WAITER",
    description: "Floor service: table status, taking customer orders, firing KOT rounds, checking KDS, and customer lookup.",
    permissions: [
      "restaurant:orders", "pos:order", "kds:view", "products:view", "customers:create",
    ],
    isSystem: true,
  },
  {
    id: "role-kitchen",
    name: "KITCHEN",
    description: "Back-of-house Kitchen Display System (KDS) prep queue, ticket bumping, and menu lookup.",
    permissions: [
      "kds:ops", "products:view",
    ],
    isSystem: true,
  },
  {
    id: "role-housekeeping",
    name: "HOUSEKEEPING",
    description: "Room cleaning queue, room turnover inspection status, and maintenance issue reporting.",
    permissions: [
      "housekeeping:ops", "hotel:rooms:view",
    ],
    isSystem: true,
  },
  {
    id: "role-accountant",
    name: "ACCOUNTANT",
    description: "Financial books, daily/tax/VAT/CBMS reports, expenses, payments, shifts audit, and sales/purchase review.",
    permissions: [
      "reports:view", "expenses:manage", "payments:manage",
      "shifts:view", "sales:view", "purchases:view", "inventory:view",
    ],
    isSystem: true,
  },
];

const roleSchema = z.object({
  name: z.string().min(2, "Role name must be at least 2 characters"),
  description: z.string().optional(),
  permissions: z.array(z.string()).default([]),
});

export async function GET(req: Request) {
  try {
    const session = await getSessionContext();
    if (!session) return authErrorResponse();

    const business = await db.business.findUnique({
      where: { id: session.businessId },
      select: { settings: true },
    });

    const settings = (business?.settings as any) || {};
    const customRoles = Array.isArray(settings.customRoles) ? settings.customRoles : [];

    const allRoles = [...SYSTEM_ROLES, ...customRoles];

    return NextResponse.json({
      roles: allRoles,
      roleModules: settings.roleModules || null,
    });
  } catch (error: any) {
    console.error("GET /roles error:", error);
    return NextResponse.json({ error: "Failed to fetch roles" }, { status: 500 });
  }
}

const updateRoleModulesSchema = z.object({
  role: z.enum([
    "MANAGER",
    "FRONT_DESK",
    "CASHIER",
    "WAITER",
    "KITCHEN",
    "HOUSEKEEPING",
    "ACCOUNTANT",
    "STOREKEEPER",
    "SALESPERSON",
    "DELIVERY",
  ]),
  modules: z.array(z.string().min(1).max(40)).max(30),
});

export async function PUT(req: Request) {
  try {
    const session = await getSessionContext();
    if (!session) return authErrorResponse();

    if (!["SUPER_ADMIN", "OWNER"].includes(session.role.toUpperCase())) {
      return NextResponse.json(
        { error: "Only the business owner can modify worker role permissions" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = updateRoleModulesSchema.parse(body);

    const business = await db.business.findUnique({
      where: { id: session.businessId },
      select: { settings: true },
    });

    const settings = (business?.settings as Record<string, any>) || {};
    const currentRoleModules: Record<string, string[]> =
      settings.roleModules && typeof settings.roleModules === "object"
        ? { ...settings.roleModules }
        : {};

    currentRoleModules[parsed.role] = Array.from(new Set(parsed.modules));

    await db.business.update({
      where: { id: session.businessId },
      data: {
        settings: {
          ...settings,
          roleModules: currentRoleModules,
        },
      },
    });

    await db.auditLog.create({
      data: {
        businessId: session.businessId,
        userId: session.userId,
        action: "UPDATE",
        module: "ROLE",
        details: `Updated module permissions for role ${parsed.role}: ${currentRoleModules[parsed.role].join(", ") || "none"}`,
      },
    });

    return NextResponse.json({
      success: true,
      roleModules: currentRoleModules,
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message || "Validation failed" },
        { status: 400 }
      );
    }
    console.error("PUT /roles error:", error);
    return NextResponse.json({ error: "Failed to update role permissions" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getSessionContext();
    if (!session) return authErrorResponse();

    const OWNER_ROLES = ["SUPER_ADMIN", "OWNER"];
    if (!OWNER_ROLES.includes(session.role)) {
      return NextResponse.json({ error: "Only owners can create custom roles" }, { status: 403 });
    }

    const body = await req.json();
    const parsed = roleSchema.parse(body);

    const business = await db.business.findUnique({
      where: { id: session.businessId },
    });

    if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 });

    const settings = (business.settings as any) || {};
    const customRoles = Array.isArray(settings.customRoles) ? [...settings.customRoles] : [];

    const normalizedName = parsed.name.trim().toUpperCase();
    if (
      SYSTEM_ROLES.some((r) => r.name === normalizedName) ||
      customRoles.some((r: any) => r.name === normalizedName)
    ) {
      return NextResponse.json({ error: "A role with this name already exists" }, { status: 400 });
    }

    const newRole = {
      id: `custom-role-${Date.now()}`,
      name: normalizedName,
      description: parsed.description || "",
      permissions: parsed.permissions,
      isSystem: false,
      createdAt: new Date().toISOString(),
    };

    customRoles.push(newRole);

    await db.business.update({
      where: { id: session.businessId },
      data: {
        settings: {
          ...settings,
          customRoles,
        },
      },
    });

    return NextResponse.json({ success: true, role: newRole }, { status: 201 });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    console.error("POST /roles error:", error);
    return NextResponse.json({ error: "Failed to create role" }, { status: 500 });
  }
}

