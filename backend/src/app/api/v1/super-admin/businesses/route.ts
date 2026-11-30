import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionContext, authErrorResponse, roleErrorResponse } from "@/lib/api-helper";
import { pepperPassword } from "@/lib/security";
import { resolvePackageType, resolveEnabledModules } from "@/lib/module-gatekeeper";
import bcrypt from "bcryptjs";
import { z } from "zod";

const businessCreationSchema = z.object({
  businessName: z.string().min(2, "Business name must be at least 2 characters"),
  slug: z.string().min(3, "Slug must be at least 3 characters").regex(/^[a-z0-9-]+$/, "Slug can only contain lowercase letters, numbers, and hyphens"),
  currency: z.string().default("NPR"),
  businessType: z.string().default("RESTAURANT"),
  packageType: z.enum(["RESTAURANT", "HOTEL", "BOTH"]).optional(),
  logo: z.string().optional().nullable(),
  taxNumber: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  ownerName: z.string().min(2, "Owner name must be at least 2 characters"),
  email: z.string().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  phone: z.string().optional().nullable(),
  plan: z.string().default("FREE_TRIAL"),
  billingCycle: z.string().default("MONTHLY"),
  durationMonths: z.number().min(1).max(60).default(12),
  selectedModules: z.record(z.string(), z.any()).optional(),
  customLimits: z.record(z.string(), z.any()).optional(),
});

export async function GET(request: Request) {
  const context = await getSessionContext();
  if (!context) return authErrorResponse();
  if (context.role !== "SUPER_ADMIN") return roleErrorResponse();

  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search")?.trim();
    const status = searchParams.get("status")?.trim().toUpperCase();
    const plan = searchParams.get("plan")?.trim().toUpperCase();
    const pageRaw = parseInt(searchParams.get("page") || "", 10);
    const limitRaw = parseInt(searchParams.get("limit") || "", 10);

    const where: any = {
      deletedAt: null,
      slug: { not: "platform-admin" },
    };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { slug: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
      ];
    }

    if (status && status !== "ALL") {
      if (status === "TRIAL" || status === "EXPIRED") {
        where.subscription = { ...(where.subscription || {}), status };
      } else {
        where.status = status;
      }
    }

    if (plan && plan !== "ALL") {
      where.subscription = { ...(where.subscription || {}), plan };
    }

    const take = Number.isInteger(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : undefined;
    const skip = take && Number.isInteger(pageRaw) && pageRaw > 0 ? (pageRaw - 1) * take : undefined;

    const [rawBusinesses, totalCount] = await Promise.all([
      db.business.findMany({
        where,
        include: {
          subscription: {
            select: {
              plan: true,
              status: true,
              billingCycle: true,
              packageType: true,
              endDate: true,
              userLimit: true,
              branchLimit: true,
            },
          },
          users: {
            where: { role: "OWNER", deletedAt: null },
            select: { name: true, email: true, phone: true, isActive: true },
          },
          _count: {
            select: {
              branches: { where: { deletedAt: null } },
              users: { where: { deletedAt: null } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        ...(take ? { take, skip } : {}),
      }),
      db.business.count({ where }),
    ]);

    const businesses = rawBusinesses.map((b) => ({
      ...b,
      panVat: (b.taxConfig as any)?.taxNumber || null,
      planName: b.subscription?.plan || "STARTER",
      branchesCount: b._count.branches,
      usersCount: b._count.users,
    }));

    return NextResponse.json({ businesses, totalCount });
  } catch (error: any) {
    console.error("GET businesses error:", error);
    return NextResponse.json({ error: "Failed to fetch businesses" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const context = await getSessionContext();
  if (!context) return authErrorResponse();
  if (context.role !== "SUPER_ADMIN") return roleErrorResponse();

  try {
    const body = await request.json();
    const result = businessCreationSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.format() },
        { status: 400 }
      );
    }

    const {
      businessName,
      slug,
      currency,
      businessType,
      packageType,
      logo,
      taxNumber,
      address,
      ownerName,
      email,
      password,
      phone,
      plan,
      billingCycle,
      durationMonths,
      selectedModules,
      customLimits,
    } = result.data;

    // Check if email is already taken
    const existingUser = await db.user.findUnique({ where: { email } });
    if (existingUser) {
      return NextResponse.json({ error: "Email is already registered" }, { status: 400 });
    }

    // Check if slug is already taken
    const existingBusiness = await db.business.findUnique({ where: { slug } });
    if (existingBusiness) {
      return NextResponse.json({ error: "Business slug (URL identifier) is already taken" }, { status: 400 });
    }

    const passwordHash = await bcrypt.hash(pepperPassword(password), 10);
    const resolvedPackageType = resolvePackageType(packageType || businessType);
    const resolvedEnabledModules = resolveEnabledModules(resolvedPackageType);

    const transaction = await db.$transaction(async (tx) => {
      // 1. Create Business
      const newBusiness = await tx.business.create({
        data: {
          name: businessName,
          slug,
          currency,
          email,
          phone,
          address,
          logo: logo || null,
          taxConfig: { taxName: taxNumber ? "PAN/VAT" : "VAT", rate: 10, taxNumber },
          settings: {
            businessType: resolvedPackageType,
            logo: logo || null,
            currencySymbol: currency === "NPR" ? "Rs. " : currency === "INR" ? "₹" : "$",
            enableVat: true,
            vatPercentage: 10,
            pricingType: "EXCLUSIVE",
            customFeatures: selectedModules || {},
            customLimits: customLimits || {},
          } as any,
        },
      });

      // 2. Resolve limits
      const limitsObj = (customLimits || {}) as any;
      const userLimit = limitsObj.users || (plan === "ENTERPRISE" ? 10 : plan === "PREMIUM" || plan === "PROFESSIONAL" ? 5 : 1);
      const branchLimit = limitsObj.branches || (plan === "ENTERPRISE" ? 5 : plan === "PREMIUM" || plan === "PROFESSIONAL" ? 2 : 1);

      const subEndDate = new Date();
      subEndDate.setMonth(subEndDate.getMonth() + durationMonths);

      await tx.subscription.create({
        data: {
          businessId: newBusiness.id,
          plan: plan.toUpperCase(),
          status: "ACTIVE",
          billingCycle: billingCycle.toUpperCase(),
          packageType: resolvedPackageType,
          enabledModules: resolvedEnabledModules,
          startDate: new Date(),
          endDate: subEndDate,
          userLimit,
          branchLimit,
        },
      });

      // 3. Create Main Branch
      const newBranch = await tx.branch.create({
        data: {
          businessId: newBusiness.id,
          name: "Main Branch",
          address: address || undefined,
          phone: phone || undefined,
          isMain: true,
        },
      });

      // 4. Create Owner User
      const newOwner = await tx.user.create({
        data: {
          businessId: newBusiness.id,
          branchId: newBranch.id,
          name: ownerName,
          email,
          passwordHash,
          role: "OWNER",
          phone,
        },
      });

      return { business: newBusiness, owner: newOwner };
    });

    // Write audit log entry
    try {
      await db.auditLog.create({
        data: {
          businessId: context.businessId,
          userId: context.userId,
          role: context.role,
          action: "CREATE_BUSINESS",
          module: "SUPER_ADMIN",
          details: `Provisioned business ${businessName} (slug: ${slug}) for owner ${ownerName} (${email})`,
        },
      });
    } catch (auditError) {
      console.error("Failed to write superadmin audit log:", auditError);
    }

    return NextResponse.json({
      message: "Business provisioned successfully",
      businessId: transaction.business.id,
      slug: transaction.business.slug,
    }, { status: 201 });

  } catch (error: any) {
    console.error("POST business creation error:", error);
    return NextResponse.json({ error: "Failed to provision business" }, { status: 500 });
  }
}
