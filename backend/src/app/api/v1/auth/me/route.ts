import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionContext, authErrorResponse } from "@/lib/api-helper";

export async function GET() {
  const session = await getSessionContext();
  if (!session) return authErrorResponse();

  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      businessId: true,
      branchId: true,
      business: { select: { name: true } },
      branch: { select: { name: true } },
    },
  });

  if (!user) return authErrorResponse();

  return NextResponse.json({
    authenticated: true,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: session.role,
      businessId: user.businessId,
      businessName: user.business?.name ?? "RestroInn",
      branchId: session.branchId,
      branchName: user.branch?.name ?? null,
    },
  });
}
