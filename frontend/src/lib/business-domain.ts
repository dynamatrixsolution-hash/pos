export type BusinessDomain = "RESTAURANT" | "HOTEL" | "BOTH";

export const BUSINESS_TYPE_OPTIONS: ReadonlyArray<{
  id: BusinessDomain;
  label: string;
  desc: string;
}> = [
  {
    id: "RESTAURANT",
    label: "Restaurant & café",
    desc: "Tables, POS billing, kitchen display (KDS), menu & QR ordering",
  },
  {
    id: "HOTEL",
    label: "Hotel & stay",
    desc: "Room rack, reservations, check-in/out, folios & housekeeping",
  },
  {
    id: "BOTH",
    label: "Hotel + restaurant",
    desc: "Full hospitality suite with rooms, dining, KDS & room service",
  },
];

export function normalizeBusinessDomain(raw?: string | null): BusinessDomain {
  const upper = String(raw || "").trim().toUpperCase();
  if (upper === "BOTH" || (upper.includes("HOTEL") && (upper.includes("REST") || upper.includes("CAFE")))) {
    return "BOTH";
  }
  if (upper === "HOTEL" || upper.includes("HOTEL") || upper.includes("STAY") || upper.includes("RESORT")) {
    return "HOTEL";
  }
  return "RESTAURANT";
}

export function defaultModulesForDomain(domain: BusinessDomain): Record<string, boolean> {
  return {
    posBilling: domain !== "HOTEL",
    inventory: true,
    hotelRooms: domain === "HOTEL" || domain === "BOTH",
    kdsKitchen: domain === "RESTAURANT" || domain === "BOTH",
    doubleEntryAccounting: false,
    guestQrPortal: domain === "BOTH",
    reports: true,
    multiBranch: false,
  };
}

export interface TenantDomainFlags {
  domain: BusinessDomain;
  hasHotel: boolean;
  hasRestaurant: boolean;
  isHotelOnly: boolean;
  isRestaurantOnly: boolean;
}

const HOTEL_KEYS = new Set(["ROOMS", "RESERVATIONS", "HOUSEKEEPING", "FOLIOS", "HOTEL_ROOMS", "HOTEL_FOLIOS"]);
const RESTAURANT_KEYS = new Set(["POS", "TABLES", "MENU", "KDS", "ROOM_SERVICE", "RESTAURANT_POS", "KITCHEN_KDS"]);

export function resolveTenantDomain(input: {
  packageType?: string | null;
  businessType?: string | null;
  enabledModules?: string[] | null;
}): TenantDomainFlags {
  const domain = normalizeBusinessDomain(input.packageType || input.businessType || "RESTAURANT");
  const mods = Array.isArray(input.enabledModules) ? input.enabledModules : [];

  let hasHotel = domain === "HOTEL" || domain === "BOTH";
  let hasRestaurant = domain === "RESTAURANT" || domain === "BOTH";

  if (mods.length > 0) {
    hasHotel = mods.some((m) => HOTEL_KEYS.has(m));
    hasRestaurant = mods.some((m) => RESTAURANT_KEYS.has(m));
  }

  return {
    domain,
    hasHotel,
    hasRestaurant,
    isHotelOnly: hasHotel && !hasRestaurant,
    isRestaurantOnly: hasRestaurant && !hasHotel,
  };
}
