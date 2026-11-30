"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useSession } from "next-auth/react";
import { Search, UserPlus, KeyRound, Eye, EyeOff, X } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { toast } from "@/components/toast";
import { apiClient } from "@/core/api/api-client";
import { useSettings } from "@/components/settings-provider";

interface UserItem {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  isActive: boolean;
  branch?: { id: string; name: string } | null;
  createdAt: string;
}

interface BranchItem {
  id: string;
  name: string;
}

const ROLE_OPTIONS = [
  { value: "OWNER", label: "Owner — Full business access" },
  { value: "MANAGER", label: "Manager — Operations & F&B" },
  { value: "FRONT_DESK", label: "Front Desk — Hotel reception & stays" },
  { value: "CASHIER", label: "Cashier — POS & settlement" },
  { value: "WAITER", label: "Waiter — Restaurant tables & orders" },
  { value: "KITCHEN", label: "Kitchen — Chef & KDS" },
  { value: "HOUSEKEEPING", label: "Housekeeping — Room turnover" },
  { value: "ACCOUNTANT", label: "Accountant — Ledgers & tax" },
] as const;

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: "Super Admin",
  OWNER: "Owner",
  MANAGER: "Manager",
  FRONT_DESK: "Front Desk",
  CASHIER: "Cashier",
  WAITER: "Waiter",
  KITCHEN: "Kitchen",
  HOUSEKEEPING: "Housekeeping",
  ACCOUNTANT: "Accountant",
  STOREKEEPER: "Storekeeper",
  SALESPERSON: "Salesperson",
  DELIVERY: "Delivery",
};

const userSchema = z.object({
  name: z.string().trim().min(2, "Name is required (min 2 chars)"),
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(6, "Minimum 6 characters").optional().or(z.literal("")),
  phone: z.string().optional().nullable(),
  role: z.enum([
    "OWNER",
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
  branchId: z.string().optional().nullable(),
});

type UserInputs = z.infer<typeof userSchema>;

const inputClass =
  "w-full h-9 px-3 rounded-[4px] border border-[#D8CEC1] bg-[#FFFCF7] text-xs text-[#292320] placeholder:text-[#71675E] focus:border-[#6B2837] focus:outline-none";

export default function UsersClient() {
  const { data: session } = useSession();
  const { hasHotel, hasRestaurant } = useSettings();
  const activeUserRole = String((session?.user as any)?.role || "CASHIER").toUpperCase();
  const isOwnerOrAdmin = ["OWNER", "SUPER_ADMIN", "ADMIN"].includes(activeUserRole);

  const availableRoleOptions = useMemo(
    () =>
      ROLE_OPTIONS.filter((r) => {
        if (!hasHotel && (r.value === "FRONT_DESK" || r.value === "HOUSEKEEPING")) return false;
        if (!hasRestaurant && (r.value === "WAITER" || r.value === "KITCHEN")) return false;
        return true;
      }),
    [hasHotel, hasRestaurant]
  );

  const [users, setUsers] = useState<UserItem[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");

  // Create / Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [submitError, setSubmitError] = useState("");

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<UserItem | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [showResetPw, setShowResetPw] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState("");

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<UserInputs>({
    resolver: zodResolver(userSchema),
    defaultValues: {
      role: hasRestaurant ? "WAITER" : hasHotel ? "FRONT_DESK" : "CASHIER",
      branchId: "",
    },
  });

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, bRes] = await Promise.all([
        apiClient.users.getUsers({ search: search || undefined }),
        apiClient.settings.getBranches().catch(() => []),
      ]);
      setUsers(uRes.users || []);
      // Backend GET /api/v1/branches returns a raw array (or { branches })
      const branchList = Array.isArray(bRes)
        ? bRes
        : Array.isArray((bRes as any)?.branches)
        ? (bRes as any).branches
        : [];
      setBranches(branchList);
    } catch (err) {
      console.error("Fetch users error:", err);
      toast.error("Failed to load employee directory");
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const filteredUsers = useMemo(() => {
    if (roleFilter === "ALL") return users;
    return users.filter((u) => u.role === roleFilter);
  }, [users, roleFilter]);

  const openCreateModal = () => {
    setEditingUser(null);
    setSubmitError("");
    setShowPassword(false);
    reset({
      name: "",
      email: "",
      password: "",
      phone: "",
      role: hasRestaurant ? "WAITER" : hasHotel ? "FRONT_DESK" : "CASHIER",
      branchId: branches.length === 1 ? branches[0].id : "",
    });
    setIsModalOpen(true);
  };

  const handleEditClick = (user: UserItem) => {
    setEditingUser(user);
    setSubmitError("");
    setShowPassword(false);
    setValue("name", user.name);
    setValue("email", user.email);
    setValue("role", user.role as any);
    setValue("phone", user.phone || "");
    setValue("branchId", user.branch?.id || "");
    setValue("password", "");
    setIsModalOpen(true);
  };

  const onSubmit = async (data: UserInputs) => {
    setSubmitError("");

    if (!editingUser && (!data.password || data.password.length < 6)) {
      setSubmitError("Password (minimum 6 characters) is required for a new employee.");
      return;
    }

    const payload = {
      name: data.name.trim(),
      email: data.email.trim().toLowerCase(),
      role: data.role,
      phone: data.phone?.trim() || null,
      branchId: data.branchId ? data.branchId : null,
      ...(data.password ? { password: data.password } : {}),
    };

    try {
      if (editingUser) {
        await apiClient.users.updateUser(editingUser.id, payload);
      } else {
        await apiClient.users.createUser(payload);
      }
      setIsModalOpen(false);
      setEditingUser(null);
      reset();
      await fetchData();
      toast.success(editingUser ? "Employee updated" : "Employee created");
    } catch (err: any) {
      const msg = err?.message || "Failed to save employee";
      setSubmitError(msg);
      toast.error(msg);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (newPassword.length < 6) {
      setResetError("Password must be at least 6 characters.");
      return;
    }
    setResetting(true);
    setResetError("");
    try {
      await apiClient.users.updateUser(resetTarget.id, { password: newPassword });
      toast.success(`Password updated for ${resetTarget.name}`);
      setResetTarget(null);
      setNewPassword("");
    } catch (err: any) {
      const msg = err?.message || "Failed to reset password";
      setResetError(msg);
      toast.error(msg);
    } finally {
      setResetting(false);
    }
  };

  const handleDeleteUser = async (user: UserItem) => {
    if (!window.confirm(`Delete employee ${user.name}? This action cannot be undone.`)) {
      return;
    }
    try {
      await apiClient.users.deleteUser(user.id);
      await fetchData();
      toast.success(`${user.name} removed`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete employee");
    }
  };

  return (
    <div className="space-y-5">
      {/* Header + Toolbar */}
      <div className="rounded-[6px] border border-[#D8CEC1] bg-[#FFFCF7] p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-[#292320]">Users &amp; Roles</h1>
            <p className="text-xs text-[#71675E] mt-0.5">
              Manage staff accounts, system roles, branch access, and passwords.
            </p>
          </div>
          {isOwnerOrAdmin && (
            <button
              type="button"
              onClick={openCreateModal}
              className="h-9 px-4 rounded-[4px] bg-[#6B2837] hover:bg-[#541E2A] text-[#FFFCF7] text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Add Employee
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-[#EEE7DD]">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#71675E]" />
            <input
              type="text"
              placeholder="Search by name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-9 pl-9 pr-3 rounded-[4px] border border-[#D8CEC1] bg-[#F7F3EC] text-xs text-[#292320] placeholder:text-[#71675E] focus:border-[#6B2837] focus:bg-[#FFFCF7] focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="h-9 px-3 rounded-[4px] border border-[#D8CEC1] bg-[#FFFCF7] text-xs font-medium text-[#292320] focus:border-[#6B2837] focus:outline-none cursor-pointer"
          >
            <option value="ALL">All Roles ({users.length})</option>
            {availableRoleOptions.map((r) => (
              <option key={r.value} value={r.value}>
                {ROLE_LABELS[r.value]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Employee Table */}
      <div className="rounded-[6px] border border-[#D8CEC1] bg-[#FFFCF7] overflow-hidden">
        {loading ? (
          <div className="p-5 space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-[4px] bg-[#EEE7DD]" />
            ))}
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="py-14 px-5 text-center space-y-1">
            <p className="text-sm font-semibold text-[#292320]">No employees found</p>
            <p className="text-xs text-[#71675E]">
              Try adjusting your search or add a new staff account.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-[#FAF6F0] border-b border-[#D8CEC1] text-[#71675E] font-semibold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-5">Employee</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Branch</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Joined</th>
                  {isOwnerOrAdmin && <th className="py-3 px-5 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEE7DD]">
                {filteredUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-[#FAF6F0] transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-[#292320]">{user.name}</div>
                      <div className="text-[11px] text-[#71675E] mt-0.5 tabular-nums">
                        {user.email}
                        {user.phone ? ` · ${user.phone}` : ""}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] border border-[#D8CEC1] bg-[#F7F3EC] text-[11px] font-medium text-[#292320]">
                        {ROLE_LABELS[user.role] || user.role}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-[#292320]">
                      {user.branch ? (
                        <span className="font-medium">{user.branch.name}</span>
                      ) : (
                        <span className="text-[#71675E]">All Branches</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#292320]">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            user.isActive ? "bg-[#28634B]" : "bg-[#B33432]"
                          }`}
                        />
                        {user.isActive ? "Active" : "Disabled"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right text-[#71675E] tabular-nums">
                      {new Date(user.createdAt).toLocaleDateString()}
                    </td>
                    {isOwnerOrAdmin && (
                      <td className="py-3.5 px-5 text-right">
                        {user.id !== session?.user?.id && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(user);
                                setNewPassword("");
                                setShowResetPw(false);
                                setResetError("");
                              }}
                              title="Reset password"
                              className="h-7 px-2.5 rounded-[4px] border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#EEE7DD] text-[#292320] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <KeyRound className="h-3 w-3 text-[#71675E]" />
                              Reset Password
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEditClick(user)}
                              className="h-7 px-2.5 rounded-[4px] border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#EEE7DD] text-[#292320] text-[11px] font-medium cursor-pointer transition-colors"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(user)}
                              className="h-7 px-2.5 rounded-[4px] border border-[#D8CEC1] bg-[#FFFCF7] hover:border-[#B33432] hover:text-[#B33432] text-[#71675E] text-[11px] font-medium cursor-pointer transition-colors"
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Employee Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-[#292320]/45"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setIsModalOpen(false);
              setEditingUser(null);
            }
          }}
        >
          <div className="w-full max-w-lg rounded-[6px] border border-[#D8CEC1] bg-[#FFFCF7] p-5 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#292320]">
                  {editingUser ? "Edit Employee" : "Add Employee"}
                </h2>
                <p className="text-xs text-[#71675E] mt-0.5">
                  {editingUser
                    ? "Update role, branch access, contact details, or set a new password."
                    : "Create a staff account for web and mobile app login."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsModalOpen(false);
                  setEditingUser(null);
                }}
                aria-label="Close"
                className="h-8 w-8 rounded-[4px] inline-flex items-center justify-center text-[#71675E] hover:bg-[#EEE7DD] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {submitError && (
              <div className="px-3 py-2 rounded-[4px] border border-[#E9B6B7] bg-[#FAEAEC] text-xs text-[#B33432]">
                {submitError}
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#292320]">Full Name</label>
                  <input type="text" {...register("name")} placeholder="e.g. Rabi Sharma" className={inputClass} />
                  {errors.name && <p className="text-[11px] text-[#B33432]">{errors.name.message}</p>}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#292320]">Email Address</label>
                  <input type="email" {...register("email")} placeholder="staff@restaurant.com" className={inputClass} />
                  {errors.email && <p className="text-[11px] text-[#B33432]">{errors.email.message}</p>}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#292320]">
                    {editingUser ? "New Password (optional)" : "Password"}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      {...register("password")}
                      placeholder={editingUser ? "Leave blank to keep current" : "Min 6 characters"}
                      className={`${inputClass} pr-9`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2 top-2 text-[#71675E] hover:text-[#292320] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {errors.password && <p className="text-[11px] text-[#B33432]">{errors.password.message}</p>}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#292320]">Phone (optional)</label>
                  <input type="text" {...register("phone")} placeholder="98XXXXXXXX" className={inputClass} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3 border-t border-[#EEE7DD]">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#292320]">System Role</label>
                  <select {...register("role")} className={`${inputClass} cursor-pointer`}>
                    {availableRoleOptions.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#292320]">Assigned Branch</label>
                  <select {...register("branchId")} className={`${inputClass} cursor-pointer`}>
                    <option value="">All Branches / Global</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#EEE7DD]">
                <button
                  type="button"
                  onClick={() => {
                    setIsModalOpen(false);
                    setEditingUser(null);
                  }}
                  className="h-9 px-4 rounded-[4px] border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#EEE7DD] text-xs font-medium text-[#292320] cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-9 px-4 rounded-[4px] bg-[#6B2837] hover:bg-[#541E2A] disabled:opacity-50 text-[#FFFCF7] text-xs font-semibold cursor-pointer transition-colors"
                >
                  {isSubmitting
                    ? editingUser
                      ? "Saving..."
                      : "Creating..."
                    : editingUser
                    ? "Save Changes"
                    : "Create Employee"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dedicated Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-[#292320]/45"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !resetting) setResetTarget(null);
          }}
        >
          <form
            onSubmit={handleResetPassword}
            className="w-full max-w-sm rounded-[6px] border border-[#D8CEC1] bg-[#FFFCF7] p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#292320]">Reset Password</h2>
                <p className="text-xs text-[#71675E] mt-0.5">
                  Set a new login password for <strong className="text-[#292320]">{resetTarget.name}</strong> ({resetTarget.email}).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                disabled={resetting}
                aria-label="Close"
                className="h-8 w-8 rounded-[4px] inline-flex items-center justify-center text-[#71675E] hover:bg-[#EEE7DD] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {resetError && (
              <div className="px-3 py-2 rounded-[4px] border border-[#E9B6B7] bg-[#FAEAEC] text-xs text-[#B33432]">
                {resetError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#292320]">New Password</label>
              <div className="relative">
                <input
                  type={showResetPw ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  autoFocus
                  className={`${inputClass} pr-9`}
                />
                <button
                  type="button"
                  onClick={() => setShowResetPw((p) => !p)}
                  aria-label={showResetPw ? "Hide password" : "Show password"}
                  className="absolute right-2 top-2 text-[#71675E] hover:text-[#292320] cursor-pointer"
                >
                  {showResetPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EEE7DD]">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                disabled={resetting}
                className="h-9 px-4 rounded-[4px] border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#EEE7DD] text-xs font-medium text-[#292320] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetting || newPassword.length < 6}
                className="h-9 px-4 rounded-[4px] bg-[#6B2837] hover:bg-[#541E2A] disabled:opacity-50 text-[#FFFCF7] text-xs font-semibold cursor-pointer"
              >
                {resetting ? "Updating..." : "Update Password"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
