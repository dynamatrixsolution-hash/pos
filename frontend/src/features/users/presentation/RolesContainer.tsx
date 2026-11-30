"use client";

import React, { useEffect, useState } from "react";
import { Shield, Check, RotateCcw } from "lucide-react";
import { useSession } from "next-auth/react";
import { toast } from "@/components/toast";

type EditableRole =
  | "OWNER"
  | "MANAGER"
  | "FRONT_DESK"
  | "CASHIER"
  | "WAITER"
  | "KITCHEN"
  | "HOUSEKEEPING"
  | "ACCOUNTANT";

const ROLE_META: Record<EditableRole, { title: string; desc: string }> = {
  OWNER: {
    title: "Business Owner",
    desc: "Full administrative access across branches, billing, staff, support, and settings.",
  },
  MANAGER: {
    title: "Operations Manager",
    desc: "Manage restaurant, hotel, inventory, purchases, shifts, and operational reports.",
  },
  FRONT_DESK: {
    title: "Hotel Front Desk",
    desc: "Manage room rack, reservations, guest check-in/out, folios, and service requests.",
  },
  CASHIER: {
    title: "Billing Cashier",
    desc: "POS billing, order settlement, cash register shifts, and receipts.",
  },
  WAITER: {
    title: "Restaurant Waiter",
    desc: "Table service, taking customer orders, sending KOT rounds, and checking KDS.",
  },
  KITCHEN: {
    title: "Kitchen Staff (Chef)",
    desc: "Live Kitchen Display System (KDS), ticket prep status, and menu items.",
  },
  HOUSEKEEPING: {
    title: "Housekeeping",
    desc: "Room cleaning queue, room status turnover, and maintenance reporting.",
  },
  ACCOUNTANT: {
    title: "Accountant",
    desc: "Financial reports, expenses, payments, shifts, and tax compliance.",
  },
};

const MODULES = [
  { key: "dashboard", label: "Dashboard Overview" },
  { key: "restaurant", label: "Restaurant & Tables" },
  { key: "pos", label: "POS Order & Billing" },
  { key: "kds", label: "Kitchen Display (KDS)" },
  { key: "shifts", label: "Cash Registers & Shifts" },
  { key: "hotel", label: "Hotel Rooms & Folios" },
  { key: "housekeeping", label: "Housekeeping & Maintenance" },
  { key: "products", label: "Menu & Products" },
  { key: "customers", label: "Guests & Customers" },
  { key: "inventory", label: "Inventory & Stock" },
  { key: "purchases", label: "Purchases & Suppliers" },
  { key: "payments", label: "Payments" },
  { key: "expenses", label: "Expenses" },
  { key: "reports", label: "Reports & Analytics" },
  { key: "settings", label: "Business Settings" },
];

const DEFAULT_ROLE_MODULES: Record<EditableRole, string[]> = {
  OWNER: MODULES.map((m) => m.key),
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
  ACCOUNTANT: ["shifts", "payments", "expenses", "reports"],
};

export function RolesContainer() {
  const { data: session } = useSession();
  const userRole = String((session?.user as any)?.role || "").toUpperCase();
  const isOwner = ["OWNER", "SUPER_ADMIN", "ADMIN"].includes(userRole);

  const [selectedRole, setSelectedRole] = useState<EditableRole>("WAITER");
  const [roleModules, setRoleModules] = useState<Record<string, string[]>>(DEFAULT_ROLE_MODULES);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/v1/roles", { credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          if (data?.roleModules && typeof data.roleModules === "object") {
            setRoleModules((prev) => ({ ...prev, ...data.roleModules }));
          }
        }
      } catch {
        // Fallback to defaults
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const activeModules = roleModules[selectedRole] || DEFAULT_ROLE_MODULES[selectedRole] || [];
  const canEditSelected = isOwner && selectedRole !== "OWNER";

  const toggleModule = (moduleKey: string) => {
    if (!canEditSelected) return;
    setRoleModules((prev) => {
      const current = prev[selectedRole] || DEFAULT_ROLE_MODULES[selectedRole] || [];
      const next = current.includes(moduleKey)
        ? current.filter((m) => m !== moduleKey)
        : [...current, moduleKey];
      return { ...prev, [selectedRole]: next };
    });
  };

  const handleSave = async () => {
    if (!canEditSelected) return;
    setSaving(true);
    try {
      const res = await fetch("/api/v1/roles", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          role: selectedRole,
          modules: activeModules,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to save permissions");
      toast.success(`Saved permissions for ${ROLE_META[selectedRole].title}`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to save permissions");
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    if (!canEditSelected) return;
    setRoleModules((prev) => ({
      ...prev,
      [selectedRole]: [...DEFAULT_ROLE_MODULES[selectedRole]],
    }));
  };

  return (
    <div className="p-5 space-y-5 bg-[#F7F3EC] min-h-[calc(100vh-3.5rem)] text-[#292320]">
      {/* Header */}
      <div className="rounded-[6px] border border-[#D8CEC1] bg-[#FFFCF7] p-5">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-[#6B2837]" />
          <h1 className="text-lg font-bold text-[#292320]">Roles &amp; Access Control</h1>
        </div>
        <p className="text-xs text-[#71675E] mt-0.5">
          Choose which workspace modules each staff role can access. Only the Business Owner can contact Support.
        </p>
      </div>

      {/* Role Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {(Object.keys(ROLE_META) as EditableRole[]).map((role) => {
          const isSelected = selectedRole === role;
          const meta = ROLE_META[role];
          const count = (roleModules[role] || DEFAULT_ROLE_MODULES[role]).length;
          return (
            <button
              key={role}
              type="button"
              onClick={() => setSelectedRole(role)}
              className={`text-left p-4 rounded-[6px] border transition-colors cursor-pointer space-y-1.5 ${
                isSelected
                  ? "bg-[#FAF2F4] border-[#6B2837]"
                  : "bg-[#FFFCF7] border-[#D8CEC1] hover:bg-[#FAF6F0]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#292320]">{meta.title}</span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-[4px] border border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E] tabular-nums">
                  {count}
                </span>
              </div>
              <p className="text-[11px] text-[#71675E] leading-relaxed line-clamp-2">{meta.desc}</p>
            </button>
          );
        })}
      </div>

      {/* Module Permissions Matrix */}
      <div className="rounded-[6px] border border-[#D8CEC1] bg-[#FFFCF7] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EEE7DD]">
          <div>
            <h2 className="text-sm font-bold text-[#292320]">
              Module Access for {ROLE_META[selectedRole].title}
            </h2>
            <p className="text-xs text-[#71675E]">
              {selectedRole === "OWNER"
                ? "Business Owner always retains full access to all modules."
                : "Toggle modules on or off, then save to update sidebar access for this role."}
            </p>
          </div>

          {canEditSelected && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetDefaults}
                className="h-8 px-3 rounded-[4px] border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#EEE7DD] text-xs font-medium text-[#292320] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#71675E]" />
                Reset Defaults
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="h-8 px-4 rounded-[4px] bg-[#6B2837] hover:bg-[#541E2A] disabled:opacity-50 text-[#FFFCF7] text-xs font-semibold cursor-pointer"
              >
                {saving ? "Saving..." : "Save Permissions"}
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-11 animate-pulse rounded-[4px] bg-[#EEE7DD]" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {MODULES.map((mod) => {
              const enabled = selectedRole === "OWNER" || activeModules.includes(mod.key);
              return (
                <button
                  key={mod.key}
                  type="button"
                  disabled={!canEditSelected}
                  onClick={() => toggleModule(mod.key)}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-[4px] border text-left transition-colors ${
                    canEditSelected ? "cursor-pointer" : "cursor-default"
                  } ${
                    enabled
                      ? "border-[#6B2837]/40 bg-[#FAF2F4] text-[#292320]"
                      : "border-[#D8CEC1] bg-[#F7F3EC] text-[#71675E]"
                  }`}
                >
                  <span className="text-xs font-medium">{mod.label}</span>
                  <span
                    className={`h-4 w-4 rounded-[3px] flex items-center justify-center border ${
                      enabled
                        ? "bg-[#6B2837] border-[#6B2837] text-[#FFFCF7]"
                        : "bg-[#FFFCF7] border-[#D8CEC1]"
                    }`}
                  >
                    {enabled && <Check className="h-3 w-3" />}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
