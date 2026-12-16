import { formatCurrency, currencySymbol } from '../lib/currency';
import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import { QrCode, Plus, X, Undo2, Wallet, Clock, Check, XCircle, Sparkles, Loader2, RefreshCw, Layers, Coffee, Users, ArrowUpDown, AlertCircle } from "lucide-react";
import {
  listGamepassOrders,
  confirmGamepassOrder,
  rejectGamepassOrder,
  allowGamepassOrder,
  ApiGamepassOrder,
} from "../api/gamepass";
import {
  listBeverageOrders,
  confirmBeverageOrder,
  rejectBeverageOrder,
  ApiBeverageOrder,
} from "../api/beverages";
import { useAuth } from "../context/AuthContext";
import { ApiError } from "../api/client";
import {
  listPayments,
  recordPayment,
  refundPayment,
  createRazorpayOrder,
  verifyRazorpayPayment,
  RecordPaymentBody,
} from "../api/payments";
import { openRazorpayCheckout } from "../lib/razorpay";
import { getPaymentQr } from "../api/stores";
import { listTopupRequests, confirmTopupRequest, rejectTopupRequest, allowTopupRequest, ApiTopupRequest } from "../api/credits";
import { getPayLaterData, ApiPayLaterData } from "../api/customers";
import { ApiCustomer, ApiPayment, ApiPaymentMethod, ApiPaymentQr } from "../api/types";
import PaymentHistoryView from "./PaymentHistoryView";

interface PaymentsViewProps {
  currency: string;
  customers: ApiCustomer[];
  onNotify: (message: string, severity: "info" | "success" | "danger" | "warning") => void;
}

const METHODS: ApiPaymentMethod[] = ["cash", "card", "upi", "wallet", "credits"];

const STATUS_BADGE: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  failed: "bg-red-50 text-red-700 border-red-200",
  refunded: "bg-slate-100 text-slate-500 border-slate-200",
};

export default function PaymentsView({ currency, customers, onNotify }: PaymentsViewProps) {
  const { storeId, admin } = useAuth();
  const [view, setView] = useState<"main" | "pay_later" | "history">("main");
  const [qr, setQr] = useState<ApiPaymentQr | null>(null);
  const [payments, setPayments] = useState<ApiPayment[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const limit = 20;
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const [showRecordModal, setShowRecordModal] = useState<boolean>(false);
  const [refundTarget, setRefundTarget] = useState<ApiPayment | null>(null);
  const [refundReason, setRefundReason] = useState<string>("");
  const [refundAmount, setRefundAmount] = useState<string>("");

  const [payLaterData, setPayLaterData] = useState<ApiPayLaterData | null>(null);
  const [loadingPayLater, setLoadingPayLater] = useState<boolean>(false);
  const [payLaterSortOrder, setPayLaterSortOrder] = useState<"asc" | "desc">("asc");

  const [amount, setAmount] = useState<string>("");
  const [method, setMethod] = useState<ApiPaymentMethod>("upi");
  const [userId, setUserId] = useState<string>("");
  const [notes, setNotes] = useState<string>("");

  const [topupRequests, setTopupRequests] = useState<ApiTopupRequest[]>([]);
  const [rejectTarget, setRejectTarget] = useState<ApiTopupRequest | null>(null);
  const [rejectReason, setRejectReason] = useState<string>("");
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [gamepassOrders, setGamepassOrders] = useState<ApiGamepassOrder[]>([]);
  const [rejectOrderTarget, setRejectOrderTarget] = useState<ApiGamepassOrder | null>(null);
  const [rejectOrderReason, setRejectOrderReason] = useState<string>("");
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);

  const [beverageOrders, setBeverageOrders] = useState<ApiBeverageOrder[]>([]);
  const [processingBevOrderId, setProcessingBevOrderId] = useState<string | null>(null);
  const [razorpayBusy, setRazorpayBusy] = useState<boolean>(false);

  const handleRazorpayCheckout = async () => {
    if (!storeId) return;
    const numericAmount = parseFloat(amount);
    if (!Number.isFinite(numericAmount) || numericAmount < 1) {
      onNotify("Enter an amount of at least 1.00 for Razorpay.", "warning");
      return;
    }
    setRazorpayBusy(true);
    try {
      const order = await createRazorpayOrder(storeId, {
        amount: numericAmount,
        userId: userId || undefined,
        method: method === "card" ? "card" : "upi",
        notes: notes || undefined,
      });

      const opened = await openRazorpayCheckout({
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency,
        name: "Gaming Zone",
        description: notes || "Station / Lounge Payment",
        order_id: order.orderId,
        handler: async (response) => {
          try {
            await verifyRazorpayPayment(storeId, {
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
            onNotify(`Razorpay payment of ${formatCurrency(numericAmount, currency)} verified.`, "success");
            setShowRecordModal(false);
            setAmount("");
            setNotes("");
            const refreshed = await listPayments(storeId, { page, limit });
            setPayments(refreshed.data);
            setTotal(refreshed.meta?.total ?? refreshed.data.length);
          } catch (err) {
            onNotify(
              `Razorpay verification failed: ${err instanceof ApiError ? err.message : "unknown error"}`,
              "danger"
            );
          } finally {
            setRazorpayBusy(false);
          }
        },
        modal: {
          ondismiss: () => setRazorpayBusy(false),
        },
      });

      if (!opened) {
        setRazorpayBusy(false);
        onNotify("Failed to load Razorpay Checkout script.", "danger");
      }
    } catch (err) {
      setRazorpayBusy(false);
      onNotify(
        `Razorpay order failed: ${err instanceof ApiError ? err.message : "unknown error"}`,
        "danger"
      );
    }
  };

  // Date Filter State
  const [datePreset, setDatePreset] = useState<"all" | "today" | "week" | "month" | "custom">("all");
  const [customStartDate, setCustomStartDate] = useState<string>("");
  const [customEndDate, setCustomEndDate] = useState<string>("");

  const isDateInRange = (dateStr: string) => {
    if (datePreset === "all") return true;
    const d = new Date(dateStr);
    const now = new Date();
    if (datePreset === "today") {
      return (
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
      );
    }
    if (datePreset === "week") {
      const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      return d >= oneWeekAgo && d <= now;
    }
    if (datePreset === "month") {
      return (
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth()
      );
    }
    if (datePreset === "custom") {
      if (customStartDate && d < new Date(customStartDate)) return false;
      if (customEndDate) {
        const end = new Date(customEndDate);
        end.setHours(23, 59, 59, 999);
        if (d > end) return false;
      }
      return true;
    }
    return true;
  };

  const filteredPayments = payments.filter((p) => isDateInRange(p.createdAt));
  const filteredTopupRequests = topupRequests.filter((r) => isDateInRange(r.createdAt));
  const filteredGamepassOrders = gamepassOrders.filter((o) => isDateInRange(o.createdAt));
  const filteredBeverageOrders = beverageOrders.filter((b) => isDateInRange(b.createdAt));

  const canRecord = admin?.role === "super_admin" || admin?.role === "admin";
  const canRefund = admin?.role === "super_admin";
  const canReviewTopups = admin?.role === "super_admin" || admin?.role === "admin";

  const refreshTopupRequests = async () => {
    if (!storeId) return;
    try {
      const { data } = await listTopupRequests(storeId, { limit: 100 });
      const pendingAndAllowed = data.filter(r => r.status === "pending" || r.status === "allowed");
      setTopupRequests(pendingAndAllowed);
    } catch (err) {
      onNotify(`Failed to load top-up requests: ${err instanceof ApiError ? err.message : "unknown error"}`, "danger");
    }
  };

  const refreshGamepassOrders = async () => {
    if (!storeId) return;
    try {
      const { data } = await listGamepassOrders(storeId, { limit: 100 });
      const pendingAndAllowed = data.filter(o => o.status === "pending" || o.status === "allowed");
      setGamepassOrders(pendingAndAllowed);
    } catch (err) {
      // Non-fatal background fetch
    }
  };

  const refreshBeverageOrders = async () => {
    if (!storeId) return;
    try {
      const data = await listBeverageOrders(storeId, "pending_payment");
      setBeverageOrders(data);
    } catch (err) {
      // Non-fatal background fetch
    }
  };

  const handleConfirmBeverageOrder = async (order: ApiBeverageOrder, line?: "cash" | "upi" | "all") => {
    if (!storeId) return;
    setProcessingBevOrderId(order.id);
    try {
      await confirmBeverageOrder(storeId, order.id, line);
      onNotify(`Confirmed beverage order payment from ${order.user?.name || "player"}. Ready for delivery!`, "success");
      await refreshBeverageOrders();
    } catch (err) {
      onNotify(`Failed to confirm beverage order: ${err instanceof ApiError ? err.message : "unknown error"}`, "danger");
    } finally {
      setProcessingBevOrderId(null);
    }
  };

  const handleRejectBeverageOrder = async (order: ApiBeverageOrder) => {
    if (!storeId) return;
    const reason = window.prompt("Reason for rejecting beverage order:");
    if (!reason) return;
    setProcessingBevOrderId(order.id);
    try {
      await rejectBeverageOrder(storeId, order.id, reason);
      onNotify("Beverage order rejected.", "info");
      await refreshBeverageOrders();
    } catch (err) {
      onNotify(`Failed to reject beverage order: ${err instanceof ApiError ? err.message : "unknown error"}`, "danger");
    } finally {
      setProcessingBevOrderId(null);
    }
  };

  const handleConfirmOrder = async (order: ApiGamepassOrder, line?: "cash" | "upi" | "all") => {
    if (!storeId) return;
    setProcessingOrderId(order.id);
    try {
      const res = await confirmGamepassOrder(storeId, order.id, line);
      if (res.status === "confirmed") {
        onNotify(`Confirmed gamepass order (${order.itemCount} pass${order.itemCount > 1 ? 'es' : ''}) — all passes activated.`, "success");
      } else {
        onNotify(`Confirmed ${line ? line.toUpperCase() : "partial"} line. Passes will activate when both Cash & UPI are confirmed.`, "info");
      }
      await refreshGamepassOrders();
    } catch (err) {
      onNotify(`Failed to confirm order: ${err instanceof ApiError ? err.message : "unknown error"}`, "danger");
    } finally {
      setProcessingOrderId(null);
    }
  };

  const handleRejectOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !rejectOrderTarget) return;
    setProcessingOrderId(rejectOrderTarget.id);
    try {
      await rejectGamepassOrder(storeId, rejectOrderTarget.id, rejectOrderReason);
      onNotify("Gamepass order rejected.", "info");
      setRejectOrderTarget(null);
      setRejectOrderReason("");
      await refreshGamepassOrders();
    } catch (err) {
      onNotify(`Failed to reject gamepass order: ${err instanceof ApiError ? err.message : "unknown error"}`, "danger");
    } finally {
      setProcessingOrderId(null);
    }
  };

  const refreshQr = async () => {
    if (!storeId) return;
    try {
      setQr(await getPaymentQr(storeId));
    } catch (err) {
      onNotify(`Failed to load payment QR: ${err instanceof ApiError ? err.message : "unknown error"}`, "danger");
    }
  };

  const refreshPayments = async () => {
    if (!storeId) return;
    try {
      const { data, meta } = await listPayments(storeId, { page, limit });
      setPayments(data);
      setTotal(meta?.total ?? data.length);
    } catch (err) {
      onNotify(`Failed to load payments: ${err instanceof ApiError ? err.message : "unknown error"}`, "danger");
    }
  };

  useEffect(() => {
    refreshQr();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  useEffect(() => {
    refreshPayments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId, page]);

  const refreshPayLaterData = async () => {
    if (!storeId) return;
    setLoadingPayLater(true);
    try {
      const res = (await getPayLaterData(storeId)) as any;
      const normalized: ApiPayLaterData = {
        pendingAllowed: res.pendingAllowed || res.pending || [],
        customerSummary:
          res.customerSummary ||
          (res.debtors || []).map((d: any) => ({
            userId: d.userId,
            name: d.userName || d.name,
            email: d.userEmail || d.email,
            phone: d.userPhone || d.phone,
            totalDebt: typeof d.totalDebt === "number" ? d.totalDebt : parseFloat(d.totalDebt) || 0,
            unpaidCount: d.itemsCount || d.unpaidCount || 0,
            oldestUnpaidDate: d.oldestUnpaidAt || d.oldestUnpaidDate,
            dueDate: d.dueDate,
            isOverdue: d.isOverdue,
            daysRemaining: d.daysRemaining,
          })),
        history: (res.history || []).map((h: any) => ({
          ...h,
          customerName: h.customerName || h.userName,
          confirmedAt: h.confirmedAt || h.reviewedAt,
        })),
        settings: res.settings || res.limits,
      };
      setPayLaterData(normalized);
    } catch (err) {
      console.error("Failed to load Pay Later data:", err);
    } finally {
      setLoadingPayLater(false);
    }
  };

  useEffect(() => {
    if (!storeId) return;
    refreshTopupRequests();
    refreshGamepassOrders();
    refreshBeverageOrders();
    refreshPayLaterData();
    const interval = setInterval(() => {
      refreshTopupRequests();
      refreshGamepassOrders();
      refreshBeverageOrders();
      refreshPayLaterData();
    }, 8000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

    const handleAllowTopup = async (req: ApiTopupRequest) => {
    if (!storeId) return;
    setProcessingId(req.id);
    try {
      await allowTopupRequest(storeId, req.id);
      onNotify(`Allowed Pay Later top-up of ₹${parseFloat(req.amount).toFixed(2)}. Credits granted to gamer!`, "success");
      await refreshTopupRequests();
    } catch (err) {
      onNotify(`Failed to allow Pay Later: ${err instanceof ApiError ? err.message : "unknown error"}`, "danger");
    } finally {
      setProcessingId(null);
    }
  };

  const handleAllowGamepass = async (order: ApiGamepassOrder) => {
    if (!storeId) return;
    setProcessingOrderId(order.id);
    try {
      await allowGamepassOrder(storeId, order.id);
      onNotify(`Allowed Pay Later gamepass order of ₹${parseFloat(order.totalAmount).toFixed(2)}. Passes activated!`, "success");
      await refreshGamepassOrders();
    } catch (err) {
      onNotify(`Failed to allow Pay Later order: ${err instanceof ApiError ? err.message : "unknown error"}`, "danger");
    } finally {
      setProcessingOrderId(null);
    }
  };

  const handleConfirmTopup = async (req: ApiTopupRequest) => {
    if (!storeId) return;
    setProcessingId(req.id);
    try {
      await confirmTopupRequest(storeId, req.id);
      onNotify(`Confirmed ₹${parseFloat(req.amount).toFixed(2)} top-up — credits granted.`, "success");
      await refreshTopupRequests();
    } catch (err) {
      onNotify(`Failed to confirm top-up: ${err instanceof ApiError ? err.message : "unknown error"}`, "danger");
    } finally {
      setProcessingId(null);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !rejectTarget) return;
    setProcessingId(rejectTarget.id);
    try {
      await rejectTopupRequest(storeId, rejectTarget.id, rejectReason);
      onNotify("Top-up request rejected.", "info");
      setRejectTarget(null);
      setRejectReason("");
      await refreshTopupRequests();
    } catch (err) {
      onNotify(`Failed to reject top-up: ${err instanceof ApiError ? err.message : "unknown error"}`, "danger");
    } finally {
      setProcessingId(null);
    }
  };

  const handleRecordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !amount) return;
    const body: RecordPaymentBody = {
      amount: parseFloat(amount),
      method,
      userId: userId || undefined,
      notes: notes || undefined,
    };
    try {
      await recordPayment(storeId, body);
      onNotify("Payment recorded.", "success");
      setShowRecordModal(false);
      setAmount("");
      setUserId("");
      setNotes("");
      setMethod("upi");
      await refreshPayments();
    } catch (err) {
      onNotify(`Failed to record payment: ${err instanceof ApiError ? err.message : "unknown error"}`, "danger");
    }
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !refundTarget) return;
    try {
      await refundPayment(storeId, refundTarget.id, {
        amount: refundAmount ? parseFloat(refundAmount) : undefined,
        reason: refundReason,
      });
      onNotify("Payment refunded.", "success");
      setRefundTarget(null);
      setRefundReason("");
      setRefundAmount("");
      await refreshPayments();
    } catch (err) {
      onNotify(`Failed to refund payment: ${err instanceof ApiError ? err.message : "unknown error"}`, "danger");
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-precision">
        <div>
          <h2 className="text-xl font-bold text-slate-900 font-display">Payments</h2>
          <p className="text-xs text-slate-400 mt-1">
            Customers pay directly via your UPI QR — no gateway, no fees. Staff record each payment manually after collecting it.
          </p>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <button onClick={() => setShowQrModal(true)} className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5">
            <QrCode className="w-4 h-4" />
            <span>Show QR</span>
          </button>
          {canRecord && (
            <button onClick={() => setShowRecordModal(true)} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow-lg shadow-indigo-500/10 flex items-center gap-1.5">
              <Plus className="w-4 h-4" />
              <span>Record Payment</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setView("main")}
            className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              view === "main"
                ? "bg-indigo-600 text-white border-indigo-600"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            Approvals &amp; Payments
          </button>
          <button
            onClick={() => {
              setView("pay_later");
              refreshPayLaterData();
            }}
            className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
              view === "pay_later"
                ? "bg-indigo-600 text-white border-indigo-600"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <span>Pay Later Customers</span>
            {payLaterData?.pendingAllowed && payLaterData.pendingAllowed.length > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                view === "pay_later" ? "bg-white text-indigo-700" : "bg-amber-100 text-amber-800"
              }`}>
                {payLaterData.pendingAllowed.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setView("history")}
            className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              view === "history"
                ? "bg-indigo-600 text-white border-indigo-600"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            Payment History
          </button>
        </div>

        {view === "main" && (
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "today", "week", "month", "custom"] as const).map((preset) => (
              <button
                key={preset}
                onClick={() => setDatePreset(preset)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all ${
                  datePreset === preset
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "bg-white text-slate-600 hover:bg-slate-50 border border-slate-200"
                }`}
              >
                {preset === "all" ? "All Time" : preset === "week" ? "This Week" : preset === "month" ? "This Month" : preset}
              </button>
            ))}
            {datePreset === "custom" && (
              <div className="flex items-center gap-1.5 bg-white p-1 rounded-lg border border-slate-200">
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-slate-50 text-slate-700 font-mono"
                />
                <span className="text-slate-400 text-xs">to</span>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-slate-50 text-slate-700 font-mono"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {view === "history" && (
        <PaymentHistoryView currency={currency} customers={customers} onNotify={onNotify} />
      )}

      {view === "pay_later" && (
        <div className="space-y-6">
          {/* Top Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono block">Total Unpaid Pay Later Debt</span>
                <span className="text-xl font-bold font-mono text-slate-900">
                  {formatCurrency(
                    (payLaterData?.customerSummary?.reduce((acc, c) => acc + (c.totalDebt || 0), 0) || 0).toFixed(2),
                    currency
                  )}
                </span>
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono block">Pay Later Customers</span>
                <span className="text-xl font-bold font-mono text-slate-900">
                  {payLaterData?.customerSummary?.length || 0}
                </span>
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Check className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono block">Awaiting Confirmation</span>
                <span className="text-xl font-bold font-mono text-slate-900">
                  {payLaterData?.pendingAllowed?.length || 0}
                </span>
              </div>
            </div>
          </div>

          {/* Section 1: Pending Pay Later Confirmation Requests */}
          <div className="bg-white rounded-xl border border-amber-200 shadow-precision overflow-hidden">
            <div className="px-4 py-3 border-b border-amber-100 bg-amber-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600" />
                <h3 className="text-sm font-bold text-amber-950">
                  Pending Pay Later Confirmation Requests ({payLaterData?.pendingAllowed?.length || 0})
                </h3>
              </div>
              <button
                onClick={refreshPayLaterData}
                disabled={loadingPayLater}
                className="p-1 hover:bg-amber-100/60 rounded text-amber-700 transition-colors"
                title="Refresh"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingPayLater ? "animate-spin" : ""}`} />
              </button>
            </div>

            {(!payLaterData?.pendingAllowed || payLaterData.pendingAllowed.length === 0) ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No Pay Later orders waiting for payment confirmation.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {payLaterData.pendingAllowed.map((item) => (
                  <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0 mt-0.5">
                        {item.type === "topup" ? <Wallet className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                      </div>
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 text-sm">{item.customerName}</span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full font-bold uppercase bg-amber-100 text-amber-800 border border-amber-200">
                            {item.type === "topup" ? "Wallet Top-up" : "Gamepass Order"}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 font-mono">
                          Allowed on {new Date(item.createdAt).toLocaleString()}
                          {item.utrReference && ` · Ref: ${item.utrReference}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 justify-between sm:justify-end">
                      <span className="font-mono font-bold text-base text-slate-900">
                        {formatCurrency(parseFloat(item.amount).toFixed(2), currency)}
                      </span>
                      <button
                        onClick={async () => {
                          if (item.type === "topup") {
                            await handleConfirmTopup({ id: item.id, amount: item.amount } as any);
                          } else {
                            await handleConfirmOrder({ id: item.id, totalAmount: item.amount, paymentMethod: 'pay_later' } as any);
                          }
                          await refreshPayLaterData();
                        }}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-all shadow-sm flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Confirm Payment</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 2: Customer Debt Ranking Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-precision overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-600" />
                <h3 className="text-sm font-bold text-slate-800">
                  Customer Pay Later Outstanding Balances
                </h3>
              </div>
              <button
                onClick={() => setPayLaterSortOrder((prev) => (prev === "asc" ? "desc" : "asc"))}
                className="px-2.5 py-1 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 shadow-sm"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>Sort by Debt: {payLaterSortOrder === "asc" ? "Ascending ↑" : "Descending ↓"}</span>
              </button>
            </div>

            {(!payLaterData?.customerSummary || payLaterData.customerSummary.length === 0) ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No customer currently has outstanding Pay Later debt.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-mono text-slate-500 uppercase tracking-wider">
                      <th className="py-2.5 px-4 font-semibold">Customer</th>
                      <th className="py-2.5 px-4 font-semibold">Total Amount Left (Debt)</th>
                      <th className="py-2.5 px-4 font-semibold">Unpaid Requests</th>
                      <th className="py-2.5 px-4 font-semibold">Due Date</th>
                      <th className="py-2.5 px-4 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[...payLaterData.customerSummary]
                      .sort((a, b) => (payLaterSortOrder === "asc" ? a.totalDebt - b.totalDebt : b.totalDebt - a.totalDebt))
                      .map((cust) => (
                        <tr key={cust.userId} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4">
                            <span className="font-bold text-slate-900 block">{cust.name}</span>
                            <span className="text-[10px] text-slate-400 font-mono">{cust.phone || cust.email || "No phone"}</span>
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-sm text-slate-900">
                            {formatCurrency(cust.totalDebt.toFixed(2), currency)}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-600 font-semibold">
                            {cust.unpaidCount} order{cust.unpaidCount === 1 ? "" : "s"}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-500">
                            {new Date(cust.dueDate).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-4">
                            {cust.isOverdue ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-300">
                                Overdue
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Current ({cust.daysRemaining}d left)
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Section 3: Pay Later Transaction History */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-precision overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-600" />
                <h3 className="text-sm font-bold text-slate-800">
                  Pay Later History ({payLaterData?.history?.length || 0})
                </h3>
              </div>
            </div>

            {(!payLaterData?.history || payLaterData.history.length === 0) ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No Pay Later transaction history recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-mono text-slate-500 uppercase tracking-wider">
                      <th className="py-2.5 px-4 font-semibold">Transaction</th>
                      <th className="py-2.5 px-4 font-semibold">Customer</th>
                      <th className="py-2.5 px-4 font-semibold">Amount</th>
                      <th className="py-2.5 px-4 font-semibold">Status</th>
                      <th className="py-2.5 px-4 font-semibold">Requested At</th>
                      <th className="py-2.5 px-4 font-semibold">Confirmed At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payLaterData.history.map((tx) => (
                      <tr key={tx.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2.5 px-4 font-medium text-slate-700">
                          {tx.type === "topup" ? "Wallet Top-up (Pay Later)" : "Gamepass Order (Pay Later)"}
                        </td>
                        <td className="py-2.5 px-4 font-bold text-slate-900">{tx.customerName}</td>
                        <td className="py-2.5 px-4 font-mono font-bold text-slate-900">
                          {formatCurrency(parseFloat(tx.amount).toFixed(2), currency)}
                        </td>
                        <td className="py-2.5 px-4">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full capitalize ${
                            tx.status === "confirmed"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : tx.status === "allowed"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-slate-100 text-slate-600 border border-slate-200"
                          }`}>
                            {tx.status === "allowed" ? "Allowed (Unpaid)" : tx.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-500">
                          {new Date(tx.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-500">
                          {tx.confirmedAt ? new Date(tx.confirmedAt).toLocaleString() : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {view === "main" && (
      <>
      {/* Pending wallet top-up requests — player-submitted, needs staff confirm/reject */}
      {canReviewTopups && filteredTopupRequests.length > 0 && (
        <div className="bg-white rounded-xl border border-amber-200 shadow-precision overflow-hidden">
          <div className="px-4 py-3 border-b border-amber-100 bg-amber-50 flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-bold text-amber-900">Pending Wallet Top-Ups ({filteredTopupRequests.length})</h3>
          </div>
          <div className="divide-y divide-slate-50">
            {filteredTopupRequests.map((req) => {
              const cust = customers.find((c) => c.userId === req.userId);
              const isPayLater = req.paymentMethod === 'pay_later';
              const isAllowed = req.status === 'allowed';
              const isCash = req.paymentMethod === 'cash';
              const isSplit = Boolean(req.splitGroupId);
              return (
                <div key={req.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-mono font-bold text-slate-900 text-sm">{formatCurrency(parseFloat(req.amount).toFixed(2), currency)}</p>
                      {isPayLater ? (
                        <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${
                          isAllowed
                            ? 'bg-purple-100 text-purple-800 border border-purple-200'
                            : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}>
                          {isAllowed ? 'PAY LATER (ALLOWED · UNPAID)' : 'PAY LATER (PENDING)'}
                        </span>
                      ) : (
                        <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${isCash ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-blue-100 text-blue-800 border border-blue-200'}`}>
                          {isCash ? 'CASH' : 'UPI'}
                        </span>
                      )}
                      {isSplit && (
                        <span className="text-[10px] px-2 py-0.5 rounded font-semibold bg-purple-50 text-purple-700 border border-purple-200 flex items-center gap-1">
                          <Layers className="w-3 h-3 text-purple-600" />
                          Linked Split
                        </span>
                      )}
                      <span className="text-xs text-slate-500">{cust?.name || cust?.phone || req.userId.slice(0, 8)}</span>
                    </div>
                    <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                      {new Date(req.createdAt).toLocaleString()}
                      {req.utrReference && <> · UTR: {req.utrReference}</>}
                      {isSplit && <> · Linked split top-up (credits interchangeable)</>}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isAllowed ? (
                      <button
                        onClick={() => handleConfirmTopup(req)}
                        disabled={processingId === req.id}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1"
                        title="Customer paid - confirm collection"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Confirm Payment
                      </button>
                    ) : isPayLater ? (
                      <button
                        onClick={() => handleAllowTopup(req)}
                        disabled={processingId === req.id}
                        className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1"
                        title="Allow gamer to play now with Pay Later"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Allow Pay Later
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => handleConfirmTopup(req)}
                          disabled={processingId === req.id}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Confirm {isCash ? 'Cash' : 'UPI'}
                        </button>
                        <button
                          onClick={() => handleAllowTopup(req)}
                          disabled={processingId === req.id}
                          className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 disabled:opacity-50 rounded-lg text-xs font-semibold flex items-center gap-1"
                          title="Allow as Pay Later"
                        >
                          Pay Later
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => setRejectTarget(req)}
                      disabled={processingId === req.id}
                      className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-600 rounded-lg text-xs font-semibold flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Pending Gamepass Orders — player-submitted, needs staff confirm/reject */}
      {canReviewTopups && filteredGamepassOrders.length > 0 && (
        <div className="bg-white rounded-xl border border-indigo-200 shadow-precision overflow-hidden">
          <div className="px-4 py-3 border-b border-indigo-100 bg-indigo-50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-indigo-900">Pending Gamepass Orders ({filteredGamepassOrders.length})</h3>
            </div>
            <button
              onClick={refreshGamepassOrders}
              className="p-1 hover:bg-indigo-100 rounded text-indigo-600 transition-colors"
              title="Refresh gamepass orders"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {filteredGamepassOrders.map((order) => {
              const cust = customers.find((c) => c.userId === order.userId);
              const price = parseFloat(order.totalAmount).toFixed(2);
              const isPayLater = order.paymentMethod === 'pay_later';
              const isAllowed = order.status === 'allowed';
              const isSplit = order.paymentMethod === 'split';
              const isCash = order.paymentMethod === 'cash';
              return (
                <div key={order.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/50 transition-colors">
                  <div className="min-w-0 space-y-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-slate-900 text-base">
                        {formatCurrency(price, currency)}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-full font-bold uppercase tracking-wider bg-indigo-100 text-indigo-700">
                        {order.itemCount} pass{order.itemCount > 1 ? 'es' : ''}
                      </span>
                      {isPayLater ? (
                        <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${
                          isAllowed
                            ? 'bg-purple-100 text-purple-800 border border-purple-200'
                            : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}>
                          {isAllowed ? 'PAY LATER (ALLOWED · UNPAID)' : 'PAY LATER (PENDING)'}
                        </span>
                      ) : (
                        <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${isSplit ? 'bg-purple-100 text-purple-800 border border-purple-200' : isCash ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-blue-100 text-blue-800 border border-blue-200'}`}>
                          {isSplit ? 'SPLIT (CASH + UPI)' : isCash ? 'CASH' : 'UPI'}
                        </span>
                      )}
                      <span className="text-xs text-slate-600 font-medium">
                        {cust?.name || cust?.phone || `Player ${order.userId.slice(0, 8)}`}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        · {new Date(order.createdAt).toLocaleString()}
                      </span>
                    </div>

                    {/* Breakdown of items in this order */}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {order.items.map((item, idx) => (
                        <span
                          key={item.id || idx}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs text-slate-700 shadow-sm"
                        >
                          <span className="font-semibold">{item.packageName}</span>
                          <span className="text-slate-400 font-mono text-[11px]">&#8377;{parseFloat(item.price).toFixed(0)}</span>
                          <span className="text-[10px] text-indigo-600 font-medium font-mono">
                            ({item.durationMinutes}m)
                          </span>
                        </span>
                      ))}
                    </div>

                    {/* Split payment line details */}
                    {isSplit && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono ${order.cashConfirmedAt ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                          <span className="font-bold">CASH:</span>
                          <span>{formatCurrency(parseFloat(order.cashAmount || '0').toFixed(2), currency)}</span>
                          {order.cashConfirmedAt ? (
                            <span className="flex items-center gap-0.5 text-emerald-600 font-bold text-[10px]"><Check className="w-3 h-3" /> Confirmed</span>
                          ) : (
                            <span className="text-amber-600 text-[10px] font-medium">Waiting verification</span>
                          )}
                        </div>

                        <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono ${order.upiConfirmedAt ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                          <span className="font-bold">UPI:</span>
                          <span>{formatCurrency(parseFloat(order.upiAmount || '0').toFixed(2), currency)}</span>
                          {order.upiConfirmedAt ? (
                            <span className="flex items-center gap-0.5 text-emerald-600 font-bold text-[10px]"><Check className="w-3 h-3" /> Confirmed</span>
                          ) : (
                            <span className="text-amber-600 text-[10px] font-medium">Waiting verification</span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end md:self-center flex-wrap justify-end">
                    {isSplit ? (
                      <>
                        {!order.cashConfirmedAt && (
                          <button
                            onClick={() => handleConfirmOrder(order, 'cash')}
                            disabled={processingOrderId === order.id}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all"
                          >
                            {processingOrderId === order.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>Confirm Cash ({formatCurrency(parseFloat(order.cashAmount || '0').toFixed(2), currency)})</span>
                          </button>
                        )}
                        {!order.upiConfirmedAt && (
                          <button
                            onClick={() => handleConfirmOrder(order, 'upi')}
                            disabled={processingOrderId === order.id}
                            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all"
                          >
                            {processingOrderId === order.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>Confirm UPI ({formatCurrency(parseFloat(order.upiAmount || '0').toFixed(2), currency)})</span>
                          </button>
                        )}
                        {!order.cashConfirmedAt && !order.upiConfirmedAt && (
                          <button
                            onClick={() => handleConfirmOrder(order, 'all')}
                            disabled={processingOrderId === order.id}
                            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Confirm Both & Activate</span>
                          </button>
                        )}
                      </>
                    ) : isAllowed ? (
                        <button
                          onClick={() => handleConfirmOrder(order)}
                          disabled={processingOrderId === order.id}
                          className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all"
                          title="Customer paid - confirm collection"
                        >
                          {processingOrderId === order.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>Confirm Payment</span>
                        </button>
                      ) : isPayLater ? (
                        <button
                          onClick={() => handleAllowGamepass(order)}
                          disabled={processingOrderId === order.id}
                          className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all"
                          title="Allow gamer to play now with Pay Later"
                        >
                          {processingOrderId === order.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>Allow Pay Later</span>
                        </button>
                      ) : (
                        <>
                          <button
                            onClick={() => handleConfirmOrder(order)}
                            disabled={processingOrderId === order.id}
                            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all"
                          >
                            {processingOrderId === order.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>Approve Order</span>
                          </button>
                          <button
                            onClick={() => handleAllowGamepass(order)}
                            disabled={processingOrderId === order.id}
                            className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 disabled:opacity-50 rounded-lg text-xs font-semibold flex items-center gap-1"
                            title="Allow as Pay Later"
                          >
                            Pay Later
                          </button>
                        </>
                      )}
                    <button
                      onClick={() => {
                        setRejectOrderTarget(order);
                        setRejectOrderReason("");
                      }}
                      disabled={processingOrderId === order.id}
                      className="px-3.5 py-1.5 border border-slate-200 hover:bg-slate-100 disabled:opacity-50 text-slate-600 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Pending Beverage Orders — player-submitted via kiosk, needs staff confirmation */}
      {canReviewTopups && filteredBeverageOrders.length > 0 && (
        <div className="bg-white rounded-xl border border-amber-200 shadow-precision overflow-hidden">
          <div className="px-4 py-3 border-b border-amber-100 bg-amber-50/70 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Coffee className="w-4 h-4 text-amber-700" />
              <h3 className="text-sm font-bold text-amber-900">Pending Beverage Orders ({filteredBeverageOrders.length})</h3>
            </div>
            <button
              onClick={refreshBeverageOrders}
              className="p-1 hover:bg-amber-100 rounded text-amber-700 transition-colors"
              title="Refresh beverage orders"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {filteredBeverageOrders.map((ord) => {
              const isCash = ord.paymentMethod === 'cash';
              const isSplit = ord.paymentMethod === 'split';

              return (
                <div key={ord.id} className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 px-4 py-3.5 hover:bg-amber-50/20 transition-colors">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 bg-slate-900 text-white rounded text-[11px] font-mono font-bold">
                        {ord.system?.name || "Station"}
                      </span>
                      <p className="font-mono font-bold text-slate-900 text-sm">
                        {formatCurrency(parseFloat(ord.totalAmount).toFixed(2), currency)}
                      </p>
                      <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${isSplit ? 'bg-purple-100 text-purple-800 border border-purple-200' : isCash ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-blue-100 text-blue-800 border border-blue-200'}`}>
                        {isSplit ? 'SPLIT (CASH + UPI)' : isCash ? 'CASH' : 'UPI'}
                      </span>
                      <span className="text-xs text-slate-600 font-medium">
                        {ord.user?.name || `Player ${ord.userId.slice(0, 8)}`}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        · {new Date(ord.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>

                    {/* Items breakdown */}
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {ord.items && ord.items.map((it, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-xs text-slate-700">
                          <span className="font-semibold">{it.quantity}x {it.name}</span>
                          <span className="text-slate-400 font-mono text-[11px]">({formatCurrency(parseFloat(it.unitPrice), currency)})</span>
                        </span>
                      ))}
                    </div>

                    {/* Split line details */}
                    {isSplit && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <span className="text-xs font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                          Cash: Rs {ord.cashAmount} {ord.cashConfirmedAt ? '✓' : '(Pending)'}
                        </span>
                        <span className="text-xs font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                          UPI: Rs {ord.upiAmount} {ord.upiConfirmedAt ? '✓' : '(Pending)'}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end md:self-center flex-wrap justify-end">
                    {isSplit ? (
                      <>
                        {!ord.cashConfirmedAt && (
                          <button
                            onClick={() => handleConfirmBeverageOrder(ord, 'cash')}
                            disabled={processingBevOrderId === ord.id}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold"
                          >
                            Confirm Cash (Rs {ord.cashAmount})
                          </button>
                        )}
                        {!ord.upiConfirmedAt && (
                          <button
                            onClick={() => handleConfirmBeverageOrder(ord, 'upi')}
                            disabled={processingBevOrderId === ord.id}
                            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold"
                          >
                            Confirm UPI (Rs {ord.upiAmount})
                          </button>
                        )}
                        {!ord.cashConfirmedAt && !ord.upiConfirmedAt && (
                          <button
                            onClick={() => handleConfirmBeverageOrder(ord, 'all')}
                            disabled={processingBevOrderId === ord.id}
                            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold"
                          >
                            Confirm Both
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        onClick={() => handleConfirmBeverageOrder(ord, 'all')}
                        disabled={processingBevOrderId === ord.id}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
                      >
                        {processingBevOrderId === ord.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>Confirm Payment</span>
                      </button>
                    )}
                    <button
                      onClick={() => handleRejectBeverageOrder(ord)}
                      disabled={processingBevOrderId === ord.id}
                      className="px-3 py-1.5 border border-slate-200 hover:bg-slate-100 disabled:opacity-50 text-slate-600 rounded-lg text-xs font-semibold flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Payments table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-precision overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b border-slate-100 text-slate-400 font-mono uppercase text-[10px]">
            <tr>
              <th className="text-left px-4 py-3">Date</th>
              <th className="text-left px-4 py-3">Amount</th>
              <th className="text-left px-4 py-3">Method</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-left px-4 py-3">Customer</th>
              <th className="text-left px-4 py-3">Notes</th>
              <th></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {filteredPayments.length === 0 ? (
              <tr><td colSpan={7} className="text-center py-8 text-slate-400">No payments match this date filter.</td></tr>
            ) : (
              filteredPayments.map((p) => {
                const cust = p.userId ? customers.find((c) => c.userId === p.userId) : undefined;
                return (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-slate-500">{new Date(p.createdAt).toLocaleString()}</td>
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">{formatCurrency(parseFloat(p.amount).toFixed(2), currency)}</td>
                    <td className="px-4 py-3 uppercase text-slate-600 font-semibold">{p.method}</td>
                    <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full border font-bold ${STATUS_BADGE[p.status]}`}>{p.status}</span></td>
                    <td className="px-4 py-3 text-slate-600">{cust?.name || (p.userId ? p.userId.slice(0, 8) : "—")}</td>
                    <td className="px-4 py-3 text-slate-400 truncate max-w-[160px]">{p.notes || "—"}</td>
                    <td className="px-4 py-3 text-right">
                      {canRefund && p.status === "completed" && (
                        <button onClick={() => setRefundTarget(p)} className="text-red-600 font-semibold flex items-center gap-1 ml-auto">
                          <Undo2 className="w-3.5 h-3.5" />Refund
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 text-[11px] text-slate-400 font-mono">
          <span>Page {page} of {totalPages} · {filteredPayments.length} of {total} payments</span>
          <div className="flex gap-2">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-2.5 py-1 rounded border border-slate-200 disabled:opacity-40">Prev</button>
            <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-2.5 py-1 rounded border border-slate-200 disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>
      </>
      )}

      {/* MODAL: Show QR to customer */}
      {showQrModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white rounded-xl shadow-xl max-w-sm w-full border border-slate-200 overflow-hidden">
            <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-display">Scan to Pay</h3>
                <p className="text-xs text-slate-400 mt-1">Show this to the customer at checkout.</p>
              </div>
              <button onClick={() => setShowQrModal(false)} className="text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-6 flex flex-col items-center gap-4">
              {qr?.upiQrImage ? (
                <img src={qr.upiQrImage} alt="UPI QR code" className="w-56 h-56 object-contain rounded-lg border border-slate-200" />
              ) : (
                <div className="w-56 h-56 flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 text-slate-400 text-center px-4">
                  <QrCode className="w-8 h-8" />
                  <p className="text-xs">No QR uploaded yet. {admin?.role === "super_admin" ? "Upload one from Settings." : "Ask a super admin to upload one from Settings."}</p>
                </div>
              )}
              {qr?.upiId && <p className="text-xs font-mono text-slate-600">{qr.upiId}</p>}
              <p className="text-[11px] text-slate-400 text-center">After the customer pays, record it below so it appears in the ledger.</p>
            </div>
          </motion.div>
        </div>
      )}

      {/* MODAL: Record Payment */}
      {showRecordModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white rounded-xl shadow-xl max-w-md w-full border border-slate-200 overflow-hidden">
            <div className="p-6 border-b border-slate-100 bg-slate-50/50">
              <h3 className="text-lg font-bold text-slate-900 font-display">Record Payment</h3>
              <p className="text-xs text-slate-400 mt-1">Log a payment the customer already made directly to you.</p>
            </div>
            <form onSubmit={handleRecordSubmit} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Amount ({currencySymbol(currency)})</label>
                <input required type="number" step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Method</label>
                <div className="grid grid-cols-5 gap-1.5">
                  {METHODS.map((m) => (
                    <button key={m} type="button" onClick={() => setMethod(m)} className={`py-1.5 text-[10px] font-bold rounded-lg border uppercase ${method === m ? "bg-indigo-600 border-indigo-700 text-white" : "bg-slate-50 border-slate-200 text-slate-600"}`}>{m}</button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Customer (optional)</label>
                <select value={userId} onChange={(e) => setUserId(e.target.value)} className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50 focus:outline-none">
                  <option value="">-- Not linked to a member --</option>
                  {customers.map((c) => (
                    <option key={c.userId} value={c.userId}>{c.name || c.phone || c.userId.slice(0, 8)}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Notes (optional)</label>
                <input value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50 focus:outline-none" placeholder="e.g. Table 4, booking ref" />
              </div>
              <div className="flex space-x-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setShowRecordModal(false)} className="px-3 py-2 border border-slate-200 text-slate-500 rounded-lg text-xs font-semibold hover:bg-slate-50">Cancel</button>
                <button
                  type="button"
                  disabled={razorpayBusy}
                  onClick={handleRazorpayCheckout}
                  className="flex-1 py-2 bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-sm flex items-center justify-center gap-1.5"
                >
                  {razorpayBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  <span>Razorpay</span>
                </button>
                <button type="submit" className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow-lg shadow-indigo-500/10 flex items-center justify-center gap-1.5">
                  <Wallet className="w-4 h-4" /><span>Record</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* MODAL: Refund */}
      {refundTarget && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white rounded-xl shadow-xl max-w-sm w-full border border-slate-200 overflow-hidden">
            <div className="p-5 border-b border-slate-100 bg-slate-50/50">
              <h3 className="text-base font-bold text-slate-900 font-display">Refund Payment</h3>
              <p className="text-xs text-slate-400 mt-1">{formatCurrency(parseFloat(refundTarget.amount).toFixed(2), currency)} via {refundTarget.method.toUpperCase()}</p>
            </div>
            <form onSubmit={handleRefundSubmit} className="p-5 space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Refund amount (optional — full if blank)</label>
                <input type="number" step="0.01" min="0.01" max={refundTarget.amount} value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50" />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Reason</label>
                <textarea required minLength={5} value={refundReason} onChange={(e) => setRefundReason(e.target.value)} rows={2} className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50" />
              </div>
              <div className="flex space-x-3 pt-2">
                <button type="button" onClick={() => setRefundTarget(null)} className="flex-1 py-2 border border-slate-200 text-slate-500 rounded-lg text-xs font-semibold hover:bg-slate-50">Cancel</button>
                <button type="submit" className="flex-1 py-2 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-semibold shadow-lg">Confirm Refund</button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* MODAL: Reject Gamepass Order */}
      {rejectOrderTarget && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white rounded-xl shadow-xl max-w-sm w-full border border-slate-200 overflow-hidden"
          >
            <div className="p-5 border-b border-slate-100 bg-slate-50/50">
              <h3 className="text-base font-bold text-slate-900 font-display">Reject Gamepass Order</h3>
              <p className="text-xs text-slate-400 mt-1">Please provide a reason for rejecting this order of {rejectOrderTarget.itemCount} pass{rejectOrderTarget.itemCount > 1 ? 'es' : ''}.</p>
            </div>
            <form onSubmit={handleRejectOrderSubmit} className="p-5 space-y-4">
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Reason</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={rejectOrderReason}
                  onChange={(e) => setRejectOrderReason(e.target.value)}
                  placeholder="e.g. Payment not received on UPI"
                  className="w-full mt-1.5 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:border-red-500 focus:bg-white transition-all"
                />
              </div>
              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setRejectOrderTarget(null);
                    setRejectOrderReason("");
                  }}
                  className="flex-1 py-2 border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-lg text-xs font-semibold transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processingOrderId === rejectOrderTarget.id}
                  className="flex-1 py-2 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition-all shadow-lg shadow-red-500/10 flex items-center justify-center gap-1"
                >
                  {processingOrderId === rejectOrderTarget.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Reject</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* MODAL: Reject top-up request */}
      {rejectTarget && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white rounded-xl shadow-xl max-w-sm w-full border border-slate-200 overflow-hidden">
            <div className="p-5 border-b border-slate-100 bg-slate-50/50">
              <h3 className="text-base font-bold text-slate-900 font-display">Reject Top-Up Request</h3>
              <p className="text-xs text-slate-400 mt-1">{formatCurrency(parseFloat(rejectTarget.amount).toFixed(2), currency)} request will be marked rejected — no credits granted.</p>
            </div>
            <form onSubmit={handleRejectSubmit} className="p-5 space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Reason</label>
                <textarea required minLength={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} rows={2} className="w-full px-3 py-2 border border-slate-200 text-xs rounded-lg bg-slate-50" placeholder="e.g. Payment not received" />
              </div>
              <div className="flex space-x-3 pt-2">
                <button type="button" onClick={() => setRejectTarget(null)} className="flex-1 py-2 border border-slate-200 text-slate-500 rounded-lg text-xs font-semibold hover:bg-slate-50">Cancel</button>
                <button type="submit" className="flex-1 py-2 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-semibold shadow-lg">Confirm Reject</button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
}
