"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CreditCard,
  X,
  Banknote,
  QrCode,
  Wallet,
  UserCheck,
  Hotel,
  Printer,
  Search,
  UserPlus,
  AlertCircle,
} from "lucide-react";
import { usePosUiStore } from "../../state/pos-ui.store";
import { usePosCatalogStore } from "../../state/pos-catalog.store";
import { usePosTicketsStore } from "../../state/pos-tickets.store";
import { usePosCartStore } from "../../state/pos-cart.store";
import { restaurantPosRepository } from "../../repositories/restaurant-pos.repository";
import { HotelStayOption } from "../../models/pos.types";
import { toast } from "@/components/toast";
import { useSettings } from "@/components/settings-provider";
import { printThermalReceipt } from "@/lib/thermal-printer";
import { ReceiptData } from "@/components/pos/thermal-receipt";
import { createIdempotencyKey } from "@/core/api/api-client";

type PaymentMethod = "CASH" | "CARD" | "FONE_PAY" | "ESEWA" | "CREDIT" | "ROOM_CHARGE";

interface CustomerOption {
  id: string;
  name: string;
  phone?: string | null;
}

const PAYMENT_METHODS: Array<{ id: PaymentMethod; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "CASH", label: "Cash", icon: Banknote },
  { id: "CARD", label: "Card POS", icon: CreditCard },
  { id: "FONE_PAY", label: "FonePay / QR", icon: QrCode },
  { id: "ESEWA", label: "eSewa", icon: Wallet },
  { id: "CREDIT", label: "Credit (Khata)", icon: UserCheck },
  { id: "ROOM_CHARGE", label: "Room Charge", icon: Hotel },
];

function formatNPR(amount: number | string | undefined): string {
  const val = Number(amount) || 0;
  return `Rs. ${val.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const SettlementModal = React.memo(function SettlementModal() {
  const show = usePosUiStore((s) => s.showSettlementModal);
  const setShow = usePosUiStore((s) => s.setShowSettlementModal);
  const selectedTableId = usePosUiStore((s) => s.selectedTableId);
  const orderType = usePosUiStore((s) => s.orderType);
  const syncUrlView = usePosUiStore((s) => s.syncUrlView);
  const setSelectedTable = usePosUiStore((s) => s.setSelectedTable);

  const tables = usePosCatalogStore((s) => s.tables);
  const refreshTables = usePosCatalogStore((s) => s.refreshTables);

  const activeOrderId = usePosTicketsStore((s) => s.activeOrderId);
  const orderNumber = usePosTicketsStore((s) => s.orderNumber);
  const existingOrderSubtotal = usePosTicketsStore((s) => s.existingOrderSubtotal);
  const fetchActiveOrders = usePosTicketsStore((s) => s.fetchActiveOrders);
  const setActiveOrder = usePosTicketsStore((s) => s.setActiveOrder);

  const draftLines = usePosCartStore((s) => s.draftLines);
  const deliveryCharge = usePosCartStore((s) => s.deliveryCharge);
  const packagingCharge = usePosCartStore((s) => s.packagingCharge);
  const setDeliveryCharge = usePosCartStore((s) => s.setDeliveryCharge);
  const setPackagingCharge = usePosCartStore((s) => s.setPackagingCharge);
  const submitKitchenRound = usePosCartStore((s) => s.submitKitchenRound);
  const clearDraft = usePosCartStore((s) => s.clearDraft);

  const settings = useSettings();

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [discountType, setDiscountType] = useState<"FLAT" | "PERCENT">("FLAT");
  const [discountVal, setDiscountVal] = useState<number>(0);
  const [applyVat, setApplyVat] = useState<boolean>(true);
  const [tenderAmount, setTenderAmount] = useState<string>("");

  // Customer search + inline quick-add state
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerOption | null>(null);
  const [customerSearch, setCustomerSearch] = useState<string>("");
  const [customerResults, setCustomerResults] = useState<CustomerOption[]>([]);
  const [searchingCustomers, setSearchingCustomers] = useState<boolean>(false);
  const [showDropdown, setShowDropdown] = useState<boolean>(false);
  const [showAddCustomer, setShowAddCustomer] = useState<boolean>(false);
  const [newCustName, setNewCustName] = useState<string>("");
  const [newCustPhone, setNewCustPhone] = useState<string>("");
  const [creatingCustomer, setCreatingCustomer] = useState<boolean>(false);

  // Room charge state
  const [stays, setStays] = useState<HotelStayOption[]>([]);
  const [selectedStayId, setSelectedStayId] = useState<string>("");
  const [loadingStays, setLoadingStays] = useState<boolean>(false);

  const [isSettling, setIsSettling] = useState<boolean>(false);
  const [isPrintingBill, setIsPrintingBill] = useState<boolean>(false);
  const settleKeyRef = useRef<string | null>(null);
  const billedLockAppliedRef = useRef<boolean>(false);
  const printedProFormaRef = useRef<boolean>(false);

  const selectedTable = useMemo(
    () => tables.find((t) => t.id === selectedTableId),
    [tables, selectedTableId]
  );

  const activeTableSessionId =
    usePosUiStore((s) => s.selectedSessionId) || selectedTable?.currentSessionId || "";

  const updateSessionBillingLock = async (sessionId: string, status: "BILLED" | "ACTIVE") => {
    if (!sessionId) return;
    try {
      await fetch(`/api/v1/restaurant/sessions/${sessionId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
    } catch {
      // non-fatal background lock sync
    }
  };

  // Reset modal state on open & lock table as BILLED
  useEffect(() => {
    if (!show) return;
    settleKeyRef.current = null;
    printedProFormaRef.current = false;
    billedLockAppliedRef.current = false;
    setPaymentMethod("CASH");
    setDiscountType("FLAT");
    setDiscountVal(0);
    setApplyVat(settings.enableVat ?? true);
    setTenderAmount("");
    setSelectedCustomer(null);
    setCustomerSearch("");
    setCustomerResults([]);
    setShowDropdown(false);
    setShowAddCustomer(false);
    setNewCustName("");
    setNewCustPhone("");
    setSelectedStayId("");

    if (orderType === "DINE_IN" && activeTableSessionId && selectedTable?.status !== "BILLED") {
      billedLockAppliedRef.current = true;
      void updateSessionBillingLock(activeTableSessionId, "BILLED");
    }
  }, [show, settings.enableVat, orderType, activeTableSessionId, selectedTable?.status]);

  // Escape to close
  useEffect(() => {
    if (!show) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSettling) handleClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [show, isSettling]);

  // Reset idempotency key when settlement parameters change
  useEffect(() => {
    settleKeyRef.current = null;
  }, [paymentMethod, selectedStayId, discountType, discountVal, applyVat, tenderAmount, selectedCustomer?.id]);

  // Debounced customer search
  useEffect(() => {
    if (!show || selectedCustomer || showAddCustomer) return;
    const q = customerSearch.trim();
    if (!q) {
      setCustomerResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingCustomers(true);
      try {
        const list = await restaurantPosRepository.searchCustomers(q);
        if (!cancelled) {
          setCustomerResults(
            list.slice(0, 6).map((c: any) => ({
              id: c.id,
              name: c.name,
              phone: c.phone || null,
            }))
          );
          setShowDropdown(true);
        }
      } catch {
        if (!cancelled) setCustomerResults([]);
      } finally {
        if (!cancelled) setSearchingCustomers(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [show, customerSearch, selectedCustomer, showAddCustomer]);

  // Load hotel stays when Room Charge is selected
  useEffect(() => {
    if (!show || paymentMethod !== "ROOM_CHARGE") return;
    let cancelled = false;
    setLoadingStays(true);
    restaurantPosRepository
      .fetchHotelStays()
      .then((list) => {
        if (!cancelled) setStays(list);
      })
      .catch((err: any) => {
        if (!cancelled) {
          setStays([]);
          toast.error(err?.message || "Failed to load active hotel stays");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingStays(false);
      });
    return () => {
      cancelled = true;
    };
  }, [show, paymentMethod]);

  // Totals calculation (strictly from pre-tax subtotals)
  const draftTotal = draftLines.reduce((acc, l) => acc + l.totalPrice, 0);
  const itemsSubtotal = Number(((parseFloat(existingOrderSubtotal) || 0) + draftTotal).toFixed(2));

  const discountAmount = useMemo(() => {
    const raw =
      discountType === "PERCENT"
        ? (itemsSubtotal * Math.min(100, Math.max(0, Number(discountVal) || 0))) / 100
        : Math.max(0, Number(discountVal) || 0);
    return Number(Math.min(itemsSubtotal, raw).toFixed(2));
  }, [itemsSubtotal, discountType, discountVal]);

  const afterDiscount = Math.max(0, Number((itemsSubtotal - discountAmount).toFixed(2)));
  const vatRate = settings.vatPercentage ?? 13;
  const vatAmount = applyVat && vatRate > 0 ? Number(((afterDiscount * vatRate) / 100).toFixed(2)) : 0;
  const activeDeliveryFee = orderType === "DELIVERY" ? Math.max(0, deliveryCharge || 0) : 0;
  const activePackagingFee = Math.max(0, packagingCharge || 0);
  const netPayableTotal = Number(
    (afterDiscount + vatAmount + activeDeliveryFee + activePackagingFee).toFixed(2)
  );

  // Cash tender & validation
  const hasExplicitTender = tenderAmount.trim() !== "";
  const parsedTender = parseFloat(tenderAmount);
  const tenderNum = hasExplicitTender && Number.isFinite(parsedTender) ? parsedTender : netPayableTotal;
  const isCashInsufficient =
    paymentMethod === "CASH" && hasExplicitTender && (!Number.isFinite(parsedTender) || parsedTender < netPayableTotal);
  const changeAmount = Math.max(0, Number((tenderNum - netPayableTotal).toFixed(2)));

  const quickCashOptions = useMemo(() => {
    const exact = Number(netPayableTotal.toFixed(2));
    const ceil100 = Math.ceil(exact / 100) * 100;
    const ceil500 = Math.ceil(exact / 500) * 500;
    const ceil1000 = Math.ceil(exact / 1000) * 1000;
    return Array.from(new Set([exact, ceil100, ceil500, ceil1000].filter((v) => v >= exact))).slice(0, 3);
  }, [netPayableTotal]);

  const missingCreditCustomer = paymentMethod === "CREDIT" && !selectedCustomer;
  const missingStay = paymentMethod === "ROOM_CHARGE" && !selectedStayId;

  if (!show || (itemsSubtotal <= 0 && !isSettling)) return null;

  const handleClose = () => {
    if (billedLockAppliedRef.current && !printedProFormaRef.current && activeTableSessionId) {
      billedLockAppliedRef.current = false;
      void updateSessionBillingLock(activeTableSessionId, "ACTIVE");
    }
    setShow(false);
  };

  const handleCreateCustomer = async () => {
    const cleanName = newCustName.trim();
    if (!cleanName) {
      toast.error("Customer name is required");
      return;
    }
    setCreatingCustomer(true);
    try {
      const res = await restaurantPosRepository.createCustomer({
        name: cleanName,
        phone: newCustPhone.trim() || undefined,
      });
      const created = res?.customer || res;
      if (created?.id) {
        setSelectedCustomer({
          id: created.id,
          name: created.name || cleanName,
          phone: created.phone || newCustPhone.trim() || null,
        });
        setShowAddCustomer(false);
        setCustomerSearch("");
        setNewCustName("");
        setNewCustPhone("");
        toast.success(`${cleanName} added to customers`);
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to add customer");
    } finally {
      setCreatingCustomer(false);
    }
  };

  const handleSettle = async (printReceipt = false) => {
    if (missingCreditCustomer) {
      toast.error("Select or add a customer for Credit (Khata) billing.");
      return;
    }
    if (missingStay) {
      toast.error("Select an active hotel room/stay for Room Charge.");
      return;
    }
    if (isCashInsufficient) {
      toast.error("Cash tendered is less than the net payable total.");
      return;
    }

    setIsSettling(true);
    try {
      if (draftLines.length > 0 || !activeOrderId) {
        const submitted = await submitKitchenRound();
        if (!submitted) {
          setIsSettling(false);
          return;
        }
      }

      const freshTickets = usePosTicketsStore.getState();
      const targetOrderId = freshTickets.activeOrderId;
      const freshRounds = freshTickets.existingRounds;

      if (!targetOrderId) {
        toast.error("No active order found to settle.");
        setIsSettling(false);
        return;
      }

      if (!settleKeyRef.current) {
        settleKeyRef.current = createIdempotencyKey("pos_stl");
      }

      const res = await restaurantPosRepository.settleOrder(
        targetOrderId,
        {
          paymentMethod,
          customerId: selectedCustomer?.id,
          stayId: paymentMethod === "ROOM_CHARGE" ? selectedStayId : undefined,
          cashTendered: paymentMethod === "CASH" ? tenderNum : undefined,
          changeReturned: paymentMethod === "CASH" ? changeAmount : undefined,
          discountType,
          discountValue: discountVal,
          discountTotal: discountAmount,
          applyVat,
          deliveryFee: activeDeliveryFee,
          packagingFee: activePackagingFee,
          customerName: selectedCustomer?.name || undefined,
          customerPhone: selectedCustomer?.phone || undefined,
          clearTable: true,
        },
        settleKeyRef.current
      );
      settleKeyRef.current = null;

      if (printReceipt || settings.autoPrint) {
        const receiptItems = freshRounds.flatMap((r) =>
          r.lines
            .filter((l) => l.acceptanceStatus !== "REJECTED" && l.fulfillmentStatus !== "CANCELLED")
            .map((l) => ({
              id: l.id,
              name: l.itemName,
              quantity: l.quantity,
              price: Number(l.unitPrice) || 0,
            }))
        );

        const receiptData: ReceiptData = {
          invoiceNumber: res.invoiceNumber || freshTickets.orderNumber || targetOrderId,
          createdAt: new Date().toISOString(),
          tableNumber: selectedTable?.tableNumber,
          customerName: selectedCustomer?.name || undefined,
          customerPhone: selectedCustomer?.phone || undefined,
          items: receiptItems,
          subtotal: Number(res.order?.subtotal ?? itemsSubtotal),
          discount: Number(res.order?.discountTotal ?? discountAmount),
          taxableValue: afterDiscount,
          tax: Number(res.order?.taxTotal ?? vatAmount),
          total: Number(res.order?.totalAmount ?? netPayableTotal),
          paidAmount: Number(res.order?.paidAmount ?? netPayableTotal),
          paymentMethod,
        };

        await printThermalReceipt(receiptData, settings, res.sale?.id);
      }

      clearDraft();
      setDeliveryCharge(0);
      setPackagingCharge(0);
      setActiveOrder(null);
      setSelectedTable("");
      setShow(false);
      syncUrlView("SELECT_SPACE");
      await Promise.all([refreshTables(), fetchActiveOrders()]);
      toast.success(res.message || "Order settled successfully");
    } catch (err: any) {
      if (err?.statusCode >= 400 && err?.statusCode < 500) {
        settleKeyRef.current = null;
      }
      toast.error(err?.message || "Failed to settle order");
    } finally {
      setIsSettling(false);
    }
  };

  const handlePrintBillOnly = async () => {
    setIsPrintingBill(true);
    try {
      if (orderType === "DINE_IN" && activeTableSessionId) {
        printedProFormaRef.current = true;
        await updateSessionBillingLock(activeTableSessionId, "BILLED");
        await refreshTables();
      }

      const freshTickets = usePosTicketsStore.getState();
      const submittedItems = freshTickets.existingRounds.flatMap((r) =>
        r.lines
          .filter((l) => l.acceptanceStatus !== "REJECTED" && l.fulfillmentStatus !== "CANCELLED")
          .map((l) => ({
            id: l.id,
            name: l.itemName,
            quantity: l.quantity,
            price: Number(l.unitPrice) || 0,
          }))
      );
      const pendingDraftItems = draftLines.map((l, idx) => ({
        id: `draft-${idx}`,
        name: l.item.name,
        quantity: l.quantity,
        price: l.quantity > 0 ? Number((l.totalPrice / l.quantity).toFixed(2)) : Number(l.item.basePrice) || 0,
      }));

      const receiptData: ReceiptData = {
        invoiceNumber: freshTickets.orderNumber || activeOrderId || "PRO-FORMA",
        createdAt: new Date().toISOString(),
        tableNumber: selectedTable?.tableNumber,
        customerName: selectedCustomer?.name || undefined,
        customerPhone: selectedCustomer?.phone || undefined,
        items: [...submittedItems, ...pendingDraftItems],
        subtotal: itemsSubtotal,
        discount: discountAmount,
        taxableValue: afterDiscount,
        tax: vatAmount,
        total: netPayableTotal,
        paidAmount: 0,
        paymentMethod: "UNPAID (SCAN QR TO PAY)",
      };

      await printThermalReceipt(receiptData, {
        ...settings,
        showQrCode: true,
        receiptTitle: "BILL / SCAN QR TO PAY",
      });
      toast.success("Pro-forma bill printed. Table locked for settlement.");
    } catch (err: any) {
      toast.error(err?.message || "Failed to print bill");
    } finally {
      setIsPrintingBill(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#292320]/40 p-3 select-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settlement-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSettling) handleClose();
      }}
    >
      <div className="w-full max-w-md rounded-lg border border-[#D8CEC1] bg-[#FFFCF7] flex flex-col max-h-[92vh] overflow-hidden">
        {/* Compact Header */}
        <div className="px-4 py-3 border-b border-[#D8CEC1] bg-[#F7F3EC] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h3 id="settlement-modal-title" className="text-sm font-bold text-[#292320] truncate">
              Settle Bill {orderNumber ? `#${orderNumber.split("-").pop()}` : ""}
            </h3>
            <p className="text-[11px] text-[#71675E] truncate">
              {selectedTable
                ? `Table ${selectedTable.tableNumber}`
                : orderType === "DELIVERY"
                ? "Delivery Order"
                : orderType === "TAKEAWAY"
                ? "Takeaway Order"
                : "Counter Dine-In"}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSettling}
            aria-label="Close modal"
            className="h-7 w-7 rounded-md border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#EEE7DD] flex items-center justify-center text-[#71675E] hover:text-[#292320] cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 space-y-3 overflow-y-auto text-xs">
          {/* 1. Customer Search or Quick-Add */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="settle-customer-search" className="text-[11px] font-semibold text-[#71675E]">
                Customer {paymentMethod === "CREDIT" ? "(Required for Khata)" : "(Optional)"}
              </label>
              {!selectedCustomer && !showAddCustomer && (
                <button
                  type="button"
                  onClick={() => {
                    setNewCustName(customerSearch.trim());
                    setShowAddCustomer(true);
                    setShowDropdown(false);
                  }}
                  className="text-[11px] font-semibold text-[#6B2837] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <UserPlus className="h-3 w-3" />
                  <span>New Customer</span>
                </button>
              )}
            </div>

            {selectedCustomer ? (
              <div className="h-8 px-2.5 rounded-md border border-[#C3DED0] bg-[#EAF3EE] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <UserCheck className="h-3.5 w-3.5 text-[#28634B] shrink-0" />
                  <span className="font-semibold text-[#292320] truncate">{selectedCustomer.name}</span>
                  {selectedCustomer.phone && (
                    <span className="text-[11px] text-[#71675E] tabular-nums shrink-0">
                      {selectedCustomer.phone}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCustomer(null)}
                  aria-label="Remove selected customer"
                  className="text-[#71675E] hover:text-[#B33432] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : showAddCustomer ? (
              <div className="p-2 rounded-md border border-[#D8CEC1] bg-[#F7F3EC] space-y-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    placeholder="Full name *"
                    value={newCustName}
                    onChange={(e) => setNewCustName(e.target.value)}
                    className="h-8 px-2.5 rounded-md border border-[#D8CEC1] bg-[#FFFCF7] text-xs text-[#292320] focus:border-[#6B2837] focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Phone (optional)"
                    value={newCustPhone}
                    onChange={(e) => setNewCustPhone(e.target.value)}
                    className="h-8 px-2.5 rounded-md border border-[#D8CEC1] bg-[#FFFCF7] text-xs text-[#292320] focus:border-[#6B2837] focus:outline-none tabular-nums"
                  />
                </div>
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowAddCustomer(false)}
                    disabled={creatingCustomer}
                    className="h-7 px-2.5 rounded-md border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#EEE7DD] text-[11px] font-semibold text-[#71675E] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateCustomer}
                    disabled={creatingCustomer || !newCustName.trim()}
                    className="h-7 px-3 rounded-md bg-[#6B2837] hover:bg-[#541E2A] disabled:opacity-50 text-[#FFFCF7] text-[11px] font-semibold cursor-pointer"
                  >
                    {creatingCustomer ? "Saving..." : "Save & Select"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-[#71675E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="settle-customer-search"
                  type="text"
                  placeholder="Search existing customer by name or phone..."
                  value={customerSearch}
                  onChange={(e) => {
                    setCustomerSearch(e.target.value);
                    setShowDropdown(true);
                  }}
                  onFocus={() => customerSearch.trim() && setShowDropdown(true)}
                  className="h-8 w-full pl-8 pr-3 rounded-md border border-[#D8CEC1] bg-[#F7F3EC] text-xs text-[#292320] focus:border-[#6B2837] focus:bg-[#FFFCF7] focus:outline-none placeholder:text-[#71675E]"
                />
                {showDropdown && customerSearch.trim() && (
                  <div className="absolute left-0 right-0 top-full mt-1 rounded-md border border-[#D8CEC1] bg-[#FFFCF7] z-30 max-h-40 overflow-y-auto divide-y divide-[#D8CEC1]/60">
                    {searchingCustomers ? (
                      <div className="px-3 py-2 text-[11px] text-[#71675E]">Searching...</div>
                    ) : customerResults.length > 0 ? (
                      customerResults.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedCustomer(c);
                            setCustomerSearch("");
                            setShowDropdown(false);
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-[#F7F3EC] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="font-semibold text-[#292320] truncate">{c.name}</span>
                          {c.phone && (
                            <span className="text-[11px] text-[#71675E] tabular-nums shrink-0">{c.phone}</span>
                          )}
                        </button>
                      ))
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setNewCustName(customerSearch.trim());
                          setShowAddCustomer(true);
                          setShowDropdown(false);
                        }}
                        className="w-full px-3 py-2 text-left text-[#6B2837] font-semibold hover:bg-[#F7F3EC] flex items-center gap-1.5 cursor-pointer"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>Add &ldquo;{customerSearch.trim()}&rdquo; as new customer</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2. Minimalist Bill Summary */}
          <div className="rounded-md border border-[#D8CEC1] bg-[#F7F3EC] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[#71675E]">Subtotal</span>
              <span className="font-mono font-semibold text-[#292320] tabular-nums">
                {formatNPR(itemsSubtotal)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[#71675E]">Discount</span>
                <div className="inline-flex rounded border border-[#D8CEC1] bg-[#EEE7DD] p-0.5 text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setDiscountType("FLAT")}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      discountType === "FLAT" ? "bg-[#6B2837] text-[#FFFCF7]" : "text-[#71675E]"
                    }`}
                  >
                    Rs
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscountType("PERCENT")}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      discountType === "PERCENT" ? "bg-[#6B2837] text-[#FFFCF7]" : "text-[#71675E]"
                    }`}
                  >
                    %
                  </button>
                </div>
              </div>
              <input
                type="number"
                min={0}
                max={discountType === "PERCENT" ? 100 : itemsSubtotal}
                step="any"
                aria-label="Discount value"
                value={discountVal || ""}
                placeholder="0"
                onChange={(e) => setDiscountVal(Math.max(0, parseFloat(e.target.value) || 0))}
                className="w-24 h-7 px-2 text-right font-mono font-semibold tabular-nums rounded-md border border-[#D8CEC1] bg-[#FFFCF7] text-[#292320] focus:border-[#6B2837] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-1.5 text-[#71675E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyVat}
                  onChange={(e) => setApplyVat(e.target.checked)}
                  className="rounded border-[#D8CEC1] accent-[#6B2837]"
                />
                <span>VAT ({vatRate}%)</span>
              </label>
              <span className="font-mono text-[#292320] tabular-nums">{formatNPR(vatAmount)}</span>
            </div>

            {(activeDeliveryFee > 0 || activePackagingFee > 0) && (
              <div className="flex items-center justify-between text-[#71675E]">
                <span>Delivery &amp; Packaging</span>
                <span className="font-mono text-[#292320] tabular-nums">
                  {formatNPR(activeDeliveryFee + activePackagingFee)}
                </span>
              </div>
            )}

            <div className="pt-2 border-t border-[#D8CEC1] flex items-center justify-between">
              <span className="font-bold text-[#292320]">Net Payable</span>
              <span className="text-base font-bold font-mono text-[#6B2837] tabular-nums">
                {formatNPR(netPayableTotal)}
              </span>
            </div>
          </div>

          {/* 3. Compact Payment Method Selector */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold text-[#71675E] block">Payment Method</span>
            <div className="grid grid-cols-3 gap-1.5">
              {PAYMENT_METHODS.map(({ id, label, icon: Icon }) => {
                const active = paymentMethod === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPaymentMethod(id)}
                    className={`h-9 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? "border-[#6B2837] bg-[#6B2837] text-[#FFFCF7]"
                        : "border-[#D8CEC1] bg-[#FFFCF7] text-[#292320] hover:bg-[#EEE7DD]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Conditional Method Controls */}
          {paymentMethod === "CASH" && (
            <div className="rounded-md border border-[#D8CEC1] bg-[#F7F3EC] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#71675E]">Quick Cash</span>
                <div className="flex items-center gap-1">
                  {quickCashOptions.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTenderAmount(String(amt))}
                      className="h-6 px-2 rounded border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#EEE7DD] text-[11px] font-mono font-semibold tabular-nums cursor-pointer"
                    >
                      {amt}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 items-center">
                <div>
                  <label htmlFor="settle-tender" className="block text-[10px] text-[#71675E] mb-0.5">
                    Tendered (Rs.)
                  </label>
                  <input
                    id="settle-tender"
                    type="number"
                    min={0}
                    step="any"
                    placeholder={netPayableTotal.toFixed(2)}
                    value={tenderAmount}
                    onChange={(e) => setTenderAmount(e.target.value)}
                    className={`w-full h-8 px-2.5 font-mono font-bold tabular-nums rounded-md border bg-[#FFFCF7] text-xs focus:outline-none ${
                      isCashInsufficient
                        ? "border-[#B33432] text-[#B33432]"
                        : "border-[#D8CEC1] text-[#292320] focus:border-[#6B2837]"
                    }`}
                  />
                </div>
                <div className="text-right">
                  <span className="block text-[10px] text-[#71675E] mb-0.5">Change to Return</span>
                  <span className="font-mono font-bold text-sm text-[#28634B] tabular-nums">
                    {formatNPR(changeAmount)}
                  </span>
                </div>
              </div>
              {isCashInsufficient && (
                <p className="text-[11px] text-[#B33432] font-semibold flex items-center gap-1">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>Cash tendered must be at least {formatNPR(netPayableTotal)}.</span>
                </p>
              )}
            </div>
          )}

          {paymentMethod === "CREDIT" && missingCreditCustomer && (
            <div className="px-2.5 py-2 rounded-md border border-[#EDD7AD] bg-[#FDF5E7] text-[#946000] text-[11px] font-medium flex items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>Search and select an existing customer (or add a new one above) to record Credit (Khata).</span>
            </div>
          )}

          {paymentMethod === "ROOM_CHARGE" && (
            <div className="space-y-1">
              <label htmlFor="settle-stay-select" className="text-[11px] font-semibold text-[#71675E]">
                Post to Active Room Stay
              </label>
              <select
                id="settle-stay-select"
                value={selectedStayId}
                onChange={(e) => setSelectedStayId(e.target.value)}
                disabled={loadingStays}
                className="w-full h-8 px-2.5 rounded-md border border-[#D8CEC1] bg-[#F7F3EC] text-xs text-[#292320] focus:border-[#6B2837] focus:outline-none"
              >
                <option value="">{loadingStays ? "Loading active stays..." : "-- Select Guest Room --"}</option>
                {stays.map((st) => (
                  <option key={st.id} value={st.id}>
                    Room {st.room?.roomNumber || "N/A"} — {st.guestName}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Compact Footer */}
        <div className="px-4 py-3 border-t border-[#D8CEC1] bg-[#F7F3EC] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handleClose}
            disabled={isSettling}
            className="h-9 px-3 rounded-md border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#EEE7DD] text-xs font-semibold text-[#292320] cursor-pointer transition-colors"
          >
            Cancel
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrintBillOnly}
              disabled={isPrintingBill || isSettling}
              className="h-9 px-3 rounded-md border border-[#D8CEC1] bg-[#FFFCF7] hover:bg-[#EEE7DD] disabled:opacity-50 text-xs font-semibold text-[#292320] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <QrCode className="h-3.5 w-3.5 text-[#6B2837]" />
              <span>{isPrintingBill ? "Printing..." : "Print Bill"}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSettle(true)}
              disabled={isSettling || isCashInsufficient || missingCreditCustomer || missingStay}
              className="h-9 px-4 rounded-md bg-[#28634B] hover:bg-[#1E4D3A] disabled:opacity-50 text-[#FFFCF7] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors tabular-nums"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>{isSettling ? "Settling..." : `Pay & Print (${formatNPR(netPayableTotal)})`}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
