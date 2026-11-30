import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "./auth.config";
import { canAccessRoute, getDefaultDashboardRoute, MODULE_ROUTES } from "./lib/rbac";

const { auth } = NextAuth(authConfig);

const CONFIGURABLE_PREFIXES = Array.from(new Set(Object.values(MODULE_ROUTES).flat()));

function isConfigurableModuleRoute(pathname: string): boolean {
  return CONFIGURABLE_PREFIXES.some((route) =>
    route === "/dashboard"
      ? pathname === "/dashboard"
      : pathname === route || pathname.startsWith(route + "/")
  );
}

export default auth(function proxy(req: any): any {
  const pathname = req.nextUrl.pathname;
  const user = req.auth?.user as any;

  if (!user) {
    const loginUrl = new URL("/auth/login", req.nextUrl.origin);
    loginUrl.searchParams.set("callbackUrl", pathname + req.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  const role = String(user.role || "CASHIER").toUpperCase();
  const effectiveRole = role === "ADMIN" ? "OWNER" : role;

  // Always allow the unauthorized & profile pages to prevent redirect loops
  if (
    pathname === "/dashboard/unauthorized" ||
    pathname.startsWith("/dashboard/unauthorized/") ||
    pathname === "/dashboard/profile" ||
    pathname.startsWith("/dashboard/profile/")
  ) {
    return NextResponse.next();
  }

  // Transparently land non-owner/manager roles on their workspace home when hitting /dashboard directly
  if (pathname === "/dashboard" && !canAccessRoute(effectiveRole, "/dashboard")) {
    const homeUrl = new URL(getDefaultDashboardRoute(effectiveRole), req.nextUrl.origin);
    return NextResponse.redirect(homeUrl);
  }

  // SUPER_ADMIN is strictly locked to /dashboard/super-admin
  if (effectiveRole === "SUPER_ADMIN") {
    if (!canAccessRoute(effectiveRole, pathname)) {
      return NextResponse.redirect(new URL("/dashboard/unauthorized", req.nextUrl.origin));
    }
    return NextResponse.next();
  }

  // Non-configurable admin/owner routes are strictly enforced at the edge
  if (!isConfigurableModuleRoute(pathname)) {
    if (!canAccessRoute(effectiveRole, pathname)) {
      return NextResponse.redirect(new URL("/dashboard/unauthorized", req.nextUrl.origin));
    }
    return NextResponse.next();
  }

  // Configurable operational module routes pass through to DashboardShellClient,
  // which enforces live owner-configured business.settings.roleModules via canAccessRouteWithModules().
  return NextResponse.next();
});

export const config = {
  matcher: ["/dashboard/:path*"],
};
