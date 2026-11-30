 /**
 * Role-Based Access Control (RBAC) Configuration
 * Defines permissions and restrictions for each role
 */

export type Role =
  | "SUPER_ADMIN"
  | "OWNER"
  | "MANAGER"
  | "FRONT_DESK"
  | "CASHIER"
  | "WAITER"
  | "KITCHEN"
  | "HOUSEKEEPING"
  | "ACCOUNTANT"
  | "STOREKEEPER"
  | "SALESPERSON"
  | "DELIVERY";

export interface Permission {
  resource: string;
  actions: string[];
}

export interface RolePermissions {
  [key: string]: Permission[];
}

// Define what each role can access and do
export const rolePermissions: RolePermissions = {
  WAITER: [
    { resource: "restaurant", actions: ["create", "view", "update"] }, // Table orders, rounds & session service
    { resource: "pos", actions: ["create", "view"] },
    { resource: "products", actions: ["view"] },
    { resource: "customers", actions: ["view", "create"] },
  ],
  KITCHEN: [
    { resource: "restaurant", actions: ["view", "update"] }, // Kitchen Display (KDS) & bump bars
    { resource: "products", actions: ["view"] },
  ],
  FRONT_DESK: [
    { resource: "hotel", actions: ["create", "view", "update"] }, // Room reservations, checkin, checkout, folios
    { resource: "customers", actions: ["create", "view", "update"] },
    { resource: "payments", actions: ["create", "view"] },
    { resource: "pilot", actions: ["view"] },
  ],
  HOUSEKEEPING: [
    { resource: "hotel", actions: ["view", "update"] }, // Room cleaning, inspection, maintenance status
  ],
  ACCOUNTANT: [
    { resource: "reports", actions: ["view"] }, // Financial, tax, CBMS reports
    { resource: "expenses", actions: ["create", "view", "update"] },
    { resource: "payments", actions: ["view", "create"] },
    { resource: "sales", actions: ["view"] },
    { resource: "purchases", actions: ["view"] },
    { resource: "shifts", actions: ["view"] },
  ],
  CASHIER: [
    { resource: "pos", actions: ["create", "view"] }, // POS Billing & settlement
    { resource: "restaurant", actions: ["create", "view", "update"] }, // Restaurant POS & Tables
    { resource: "hotel", actions: ["create", "view", "update"] }, // Hotel Folio settlement & Service Desk
    { resource: "inventory", actions: ["view"] }, // View-only stock lookup
    { resource: "products", actions: ["view"] }, // View menu & products
    { resource: "customers", actions: ["view", "create"] }, // View and register customers
    { resource: "sales", actions: ["view"] }, // View sales history
    { resource: "shifts", actions: ["create", "view", "update"] }, // Cash Register & Shifts
  ],
  MANAGER: [
    // All services but limited to assigned warehouse
    { resource: "dashboard", actions: ["view"] },
    { resource: "pos", actions: ["create", "view"] },
    { resource: "restaurant", actions: ["create", "view", "update", "delete"] },
    { resource: "hotel", actions: ["create", "view", "update", "delete"] },
    { resource: "products", actions: ["view", "update"] },
    { resource: "categories", actions: ["view"] },
    { resource: "purchases", actions: ["create", "view", "update"] },
    { resource: "inventory", actions: ["view", "create", "update"] },
    { resource: "customers", actions: ["view", "create", "update"] },
    { resource: "suppliers", actions: ["view", "create", "update"] },
    { resource: "payments", actions: ["view", "create", "update"] },
    { resource: "reports", actions: ["view"] },
    { resource: "expenses", actions: ["view", "create", "update"] },
    { resource: "sales", actions: ["view"] },
    { resource: "branches", actions: ["view"] }, // View only
    { resource: "users", actions: ["view"] }, // View only users in their branch
    { resource: "shifts", actions: ["create", "view", "update", "delete"] },
  ],
  OWNER: [
    // All services
    { resource: "dashboard", actions: ["view"] },
    { resource: "pos", actions: ["create", "view"] },
    { resource: "restaurant", actions: ["create", "view", "update", "delete"] },
    { resource: "hotel", actions: ["create", "view", "update", "delete"] },
    { resource: "products", actions: ["create", "view", "update", "delete"] },
    { resource: "categories", actions: ["create", "view", "update", "delete"] },
    { resource: "purchases", actions: ["create", "view", "update", "delete"] },
    { resource: "inventory", actions: ["create", "view", "update", "delete"] },
    { resource: "customers", actions: ["create", "view", "update", "delete"] },
    { resource: "suppliers", actions: ["create", "view", "update", "delete"] },
    { resource: "payments", actions: ["create", "view", "update", "delete"] },
    { resource: "reports", actions: ["view"] },
    { resource: "expenses", actions: ["create", "view", "update", "delete"] },
    { resource: "sales", actions: ["view"] },
    { resource: "branches", actions: ["create", "view", "update", "delete"] }, // Full branch management
    { resource: "users", actions: ["create", "view", "update", "delete"] },
    { resource: "settings", actions: ["view", "update"] },
    { resource: "shifts", actions: ["create", "view", "update", "delete"] },
  ],
  SUPER_ADMIN: [
    // View-only for strategic data
    { resource: "branches", actions: ["view"] }, // View all branches
    { resource: "users", actions: ["view"] }, // View users (employees)
    { resource: "reports", actions: ["view"] }, // View statistics/reports
    { resource: "dashboard", actions: ["view"] }, // Super admin dashboard
    { resource: "shifts", actions: ["view"] },
  ],
};

// Define accessible resource patterns for each role
// Note: "/dashboard" is matched EXACTLY in canAccessRoute() so it never acts as a wildcard prefix.
export const accessibleResources: Record<string, string[]> = {
  WAITER: [
    "/dashboard/restaurant",
    "/dashboard/restaurant/tables",
    "/dashboard/restaurant/pos",
    "/dashboard/restaurant/kds",
    "/dashboard/restaurant/menu",
    "/dashboard/products",
    "/dashboard/customers",
    "/dashboard/profile",
  ],
  KITCHEN: [
    "/dashboard/restaurant/kds",
    "/dashboard/restaurant/menu",
    "/dashboard/products",
    "/dashboard/profile",
  ],
  FRONT_DESK: [
    "/dashboard/hotel",
    "/dashboard/hotel/rooms",
    "/dashboard/hotel/stays",
    "/dashboard/hotel/reservations",
    "/dashboard/hotel/folios",
    "/dashboard/hotel/housekeeping",
    "/dashboard/hotel/qr-portal",
    "/dashboard/hotel/pilot-ops",
    "/dashboard/shifts",
    "/dashboard/customers",
    "/dashboard/profile",
  ],
  HOUSEKEEPING: [
    "/dashboard/hotel/housekeeping",
    "/dashboard/hotel/rooms",
    "/dashboard/profile",
  ],
  ACCOUNTANT: [
    "/dashboard/reports",
    "/dashboard/expenses",
    "/dashboard/sales",
    "/dashboard/purchases",
    "/dashboard/payments",
    "/dashboard/shifts",
    "/dashboard/inventory",
    "/dashboard/profile",
  ],
  STOREKEEPER: [
    "/dashboard/inventory",
    "/dashboard/products",
    "/dashboard/categories",
    "/dashboard/purchases",
    "/dashboard/suppliers",
    "/dashboard/profile",
  ],
  SALESPERSON: [
    "/dashboard/sales",
    "/dashboard/pos",
    "/dashboard/restaurant/pos",
    "/dashboard/customers",
    "/dashboard/products",
    "/dashboard/profile",
  ],
  DELIVERY: [
    "/dashboard/sales",
    "/dashboard/restaurant/tables",
    "/dashboard/customers",
    "/dashboard/profile",
  ],
  CASHIER: [
    "/dashboard/shifts",
    "/dashboard/pos",
    "/dashboard/restaurant",
    "/dashboard/hotel",
    "/dashboard/hotel/pilot-ops",
    "/dashboard/inventory",
    "/dashboard/customers",
    "/dashboard/products",
    "/dashboard/sales",
    "/dashboard/profile",
  ],
  MANAGER: [
    "/dashboard",
    "/dashboard/shifts",
    "/dashboard/pos",
    "/dashboard/restaurant",
    "/dashboard/hotel",
    "/dashboard/hotel/pilot-ops",
    "/dashboard/products",
    "/dashboard/categories",
    "/dashboard/purchases",
    "/dashboard/inventory",
    "/dashboard/customers",
    "/dashboard/suppliers",
    "/dashboard/payments",
    "/dashboard/reports",
    "/dashboard/expenses",
    "/dashboard/sales",
    "/dashboard/users",
    "/dashboard/settings",
    "/dashboard/notifications",
    "/dashboard/profile",
  ],
  OWNER: [
    "/dashboard",
    "/dashboard/shifts",
    "/dashboard/pos",
    "/dashboard/restaurant",
    "/dashboard/hotel",
    "/dashboard/hotel/pilot-ops",
    "/dashboard/products",
    "/dashboard/categories",
    "/dashboard/purchases",
    "/dashboard/inventory",
    "/dashboard/customers",
    "/dashboard/suppliers",
    "/dashboard/payments",
    "/dashboard/reports",
    "/dashboard/expenses",
    "/dashboard/sales",
    "/dashboard/branches",
    "/dashboard/users",
    "/dashboard/settings",
    "/dashboard/subscriptions",
    "/dashboard/notifications",
    "/dashboard/profile",
    "/dashboard/support",
  ],
  SUPER_ADMIN: [
    "/dashboard/super-admin",
    "/dashboard/profile",
  ],
};

/**
 * Single source of truth for each role's landing route after sign-in or on /dashboard fallback.
 */
export function getDefaultDashboardRoute(role: Role | string): string {
  const effectiveRole = (role === "ADMIN" ? "OWNER" : (role || "CASHIER").toUpperCase());
  switch (effectiveRole) {
    case "SUPER_ADMIN":
      return "/dashboard/super-admin";
    case "OWNER":
    case "MANAGER":
      return "/dashboard";
    case "CASHIER":
      return "/dashboard/restaurant/pos?view=menu";
    case "WAITER":
      return "/dashboard/restaurant/tables";
    case "KITCHEN":
      return "/dashboard/restaurant/kds";
    case "FRONT_DESK":
      return "/dashboard/hotel/rooms";
    case "HOUSEKEEPING":
      return "/dashboard/hotel/housekeeping";
    case "ACCOUNTANT":
      return "/dashboard/reports";
    case "STOREKEEPER":
      return "/dashboard/inventory";
    case "SALESPERSON":
    case "DELIVERY":
      return "/dashboard/sales";
    default:
      return "/dashboard/restaurant/pos?view=menu";
  }
}

/**
 * Check if a role has permission to perform an action on a resource
 */
export function hasPermission(role: Role | string, resource: string, action: string): boolean {
  const effectiveRole = (role === "ADMIN" ? "OWNER" : role) as Role;
  const permissions = rolePermissions[effectiveRole];
  if (!permissions) return false;

  const resourcePermission = permissions.find((p) => p.resource === resource);
  return resourcePermission ? resourcePermission.actions.includes(action) : false;
}

/**
 * Canonical module keys configured in /dashboard/users/roles and stored in business.settings.roleModules.
 */
export const MODULE_ROUTES: Record<string, string[]> = {
  dashboard: ["/dashboard"],
  restaurant: ["/dashboard/restaurant/tables", "/dashboard/restaurant/qr", "/dashboard/restaurant/menu"],
  pos: ["/dashboard/pos", "/dashboard/restaurant/pos", "/dashboard/sales"],
  kds: ["/dashboard/restaurant/kds"],
  shifts: ["/dashboard/shifts"],
  hotel: [
    "/dashboard/hotel",
    "/dashboard/hotel/rooms",
    "/dashboard/hotel/reservations",
    "/dashboard/hotel/stays",
    "/dashboard/hotel/folios",
    "/dashboard/hotel/qr-portal",
    "/dashboard/hotel/pilot-ops",
  ],
  housekeeping: ["/dashboard/hotel/housekeeping", "/dashboard/hotel/rooms"],
  products: ["/dashboard/products", "/dashboard/categories"],
  customers: ["/dashboard/customers"],
  inventory: ["/dashboard/inventory"],
  purchases: ["/dashboard/purchases", "/dashboard/suppliers"],
  payments: ["/dashboard/payments"],
  expenses: ["/dashboard/expenses"],
  reports: ["/dashboard/reports"],
  settings: ["/dashboard/settings", "/dashboard/notifications"],
};

export const DEFAULT_ROLE_MODULES: Record<string, string[]> = {
  OWNER: Object.keys(MODULE_ROUTES),
  MANAGER: [
    "dashboard",
    "restaurant",
    "pos",
    "kds",
    "shifts",
    "hotel",
    "housekeeping",
    "products",
    "customers",
    "inventory",
    "purchases",
    "payments",
    "expenses",
    "reports",
    "settings",
  ],
  FRONT_DESK: ["hotel", "housekeeping", "shifts", "customers"],
  CASHIER: ["restaurant", "pos", "kds", "shifts", "hotel", "products", "customers", "inventory"],
  WAITER: ["restaurant", "pos", "kds", "products", "customers"],
  KITCHEN: ["kds", "products"],
  HOUSEKEEPING: ["housekeeping"],
  ACCOUNTANT: ["shifts", "payments", "expenses", "reports", "purchases", "inventory"],
};

function matchesRouteList(routes: string[], path: string, exactOnlyRoutes: Set<string>): boolean {
  return routes.some((route) =>
    exactOnlyRoutes.has(route)
      ? path === route
      : path === route || path.startsWith(route + "/")
  );
}

/**
 * Check if a role can access a route (static baseline used by edge proxy).
 */
export function canAccessRoute(role: Role | string, path: string): boolean {
  if (path === "/dashboard/unauthorized" || path.startsWith("/dashboard/unauthorized/")) return true;
  const effectiveRole = (role === "ADMIN" ? "OWNER" : (role || "").toUpperCase()) as Role;
  const accessible = accessibleResources[effectiveRole];
  if (!accessible) return false;

  // "/dashboard" is always exact; for MANAGER "/dashboard/users" is exact (blocks /roles, /devices, /branches, /activity)
  const exactOnly = new Set<string>(["/dashboard"]);
  if (effectiveRole === "MANAGER") {
    exactOnly.add("/dashboard/users");
  }
  return matchesRouteList(accessible, path, exactOnly);
}

/**
 * Check if a role can access a route taking owner-configured business.settings.roleModules into account.
 * Used by DashboardShellClient / server layout guard so custom module toggles actually enforce page access.
 */
export function canAccessRouteWithModules(
  role: Role | string,
  path: string,
  roleModules?: Record<string, string[]> | null
): boolean {
  if (
    path === "/dashboard/unauthorized" ||
    path.startsWith("/dashboard/unauthorized/") ||
    path === "/dashboard/profile" ||
    path.startsWith("/dashboard/profile/")
  ) {
    return true;
  }

  const effectiveRole = (role === "ADMIN" ? "OWNER" : (role || "").toUpperCase()) as Role;
  if (effectiveRole === "OWNER" || effectiveRole === "SUPER_ADMIN") {
    return canAccessRoute(effectiveRole, path);
  }

  // Owner-only routes are never grantable via roleModules
  if (
    path.startsWith("/dashboard/super-admin") ||
    path.startsWith("/dashboard/subscriptions") ||
    path.startsWith("/dashboard/support") ||
    path.startsWith("/dashboard/branches") ||
    path.startsWith("/dashboard/users/")
  ) {
    return false;
  }

  // MANAGER read-only branch staff view on exact /dashboard/users
  if (effectiveRole === "MANAGER" && path === "/dashboard/users") {
    return true;
  }

  const customModules = roleModules && Array.isArray(roleModules[effectiveRole])
    ? roleModules[effectiveRole]
    : null;

  if (!customModules) {
    return canAccessRoute(effectiveRole, path);
  }

  const allowedRoutes: string[] = [];
  for (const modKey of customModules) {
    const routes = MODULE_ROUTES[modKey];
    if (routes) allowedRoutes.push(...routes);
  }
  if (customModules.includes("restaurant") || customModules.includes("pos")) {
    allowedRoutes.push("/dashboard/restaurant");
  }

  const exactOnly = new Set<string>(["/dashboard", "/dashboard/restaurant", "/dashboard/hotel"]);
  return matchesRouteList(allowedRoutes, path, exactOnly);
}

/**
 * Get allowed routes for a role
 */
export function getAllowedRoutes(role: Role): string[] {
  return accessibleResources[role] || [];
}

/**
 * Check if user can perform action on resource
 */
export function authorize(role: Role, resource: string, action: string): { authorized: boolean; reason?: string } {
  if (!hasPermission(role, resource, action)) {
    return {
      authorized: false,
      reason: `Role ${role} does not have permission to ${action} ${resource}`,
    };
  }
  return { authorized: true };
}
