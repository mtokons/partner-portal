"use client";

import { useMemo, useState, useTransition } from "react";
import { Check, Edit3, MessageSquareText, Search, WalletCards, X } from "lucide-react";
import { toast } from "sonner";
import type { ExpertPayment, WithdrawalRequest, WithdrawalStatus } from "@/types";
import {
  approveExpertPaymentAction,
  markExpertPaymentPaidAction,
  updateExpertPaymentAdminAction,
  updateWithdrawalRequestAdminAction,
} from "../finance/actions";

const STATUS_STYLE: Record<ExpertPayment["status"], string> = {
  pending: "bg-gray-100 text-gray-700",
  eligible: "bg-amber-100 text-amber-800",
  approved: "bg-blue-100 text-blue-800",
  paid: "bg-emerald-100 text-emerald-800",
  disputed: "bg-red-100 text-red-800",
};

const WITHDRAWAL_STATUS_STYLE: Record<string, string> = {
  drafted: "bg-gray-100 text-gray-700",
  requested: "bg-amber-100 text-amber-800",
  "under review": "bg-blue-100 text-blue-800",
  approved: "bg-indigo-100 text-indigo-800",
  paid: "bg-emerald-100 text-emerald-800",
  rejected: "bg-red-100 text-red-800",
};

const WITHDRAWAL_STATUSES: WithdrawalStatus[] = [
  "requested",
  "under review",
  "approved",
  "paid",
  "rejected",
];

const PAYMENT_STATUSES: ExpertPayment["status"][] = [
  "pending",
  "eligible",
  "approved",
  "paid",
  "disputed",
];

export default function ExpertPaymentsClient({
  payments: initialPayments,
  withdrawals: initialWithdrawals = [],
}: {
  payments: ExpertPayment[];
  withdrawals?: WithdrawalRequest[];
}) {
  const [activeTab, setActiveTab] = useState<"withdrawals" | "sessions">("withdrawals");
  const [payments, setPayments] = useState(initialPayments);
  const [withdrawals, setWithdrawals] = useState(initialWithdrawals);
  const [query, setQuery] = useState("");
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<string>("");

  // Edit Withdrawal Modal State
  const [editingWithdrawal, setEditingWithdrawal] = useState<WithdrawalRequest | null>(null);
  const [wStatus, setWStatus] = useState<WithdrawalStatus>("requested");
  const [wAmount, setWAmount] = useState<string>("");
  const [wCurrency, setWCurrency] = useState<"BDT" | "EUR">("BDT");
  const [wMethodType, setWMethodType] = useState<"bank_transfer" | "ewallet">("bank_transfer");
  const [wMethodDetails, setWMethodDetails] = useState<string>("");
  const [wPaymentReference, setWPaymentReference] = useState<string>("");
  const [wAdminComment, setWAdminComment] = useState<string>("");

  // Edit Session Payment Modal State
  const [editingPayment, setEditingPayment] = useState<ExpertPayment | null>(null);
  const [pStatus, setPStatus] = useState<ExpertPayment["status"]>("approved");
  const [pAmount, setPAmount] = useState<string>("");
  const [pCurrency, setPCurrency] = useState<string>("BDT");
  const [pNotes, setPNotes] = useState<string>("");

  const filteredPayments = useMemo(
    () =>
      payments.filter((payment) =>
        `${payment.expertName || ""} ${payment.customerName || ""} ${payment.sessionId || ""} ${payment.notes || ""}`
          .toLowerCase()
          .includes(query.toLowerCase())
      ),
    [payments, query]
  );

  const filteredWithdrawals = useMemo(
    () =>
      withdrawals.filter((req) =>
        `${req.expertName || ""} ${req.id || ""} ${req.paymentMethodDetails || ""} ${req.notes || ""} ${req.adminComment || ""}`
          .toLowerCase()
          .includes(query.toLowerCase())
      ),
    [withdrawals, query]
  );

  const totalWithdrawalRequestedBdt = filteredWithdrawals
    .filter((w) => w.status !== "paid" && w.status !== "rejected")
    .reduce((sum, w) => sum + Number(w.amount || 0), 0);

  const totalWithdrawalPaidBdt = filteredWithdrawals
    .filter((w) => w.status === "paid")
    .reduce((sum, w) => sum + Number(w.amount || 0), 0);

  function openEditWithdrawal(req: WithdrawalRequest) {
    setEditingWithdrawal(req);
    setWStatus(req.status || "requested");
    setWAmount(String(req.amount || 0));
    setWCurrency(req.currency || "BDT");
    setWMethodType(req.paymentMethodType || "bank_transfer");
    setWMethodDetails(req.paymentMethodDetails || "");
    setWPaymentReference(req.paymentReference || "");
    setWAdminComment(req.adminComment || "");
  }

  function handleSaveWithdrawal() {
    if (!editingWithdrawal) return;
    const amt = Number(wAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Please enter a valid amount.");
      return;
    }

    startTransition(async () => {
      const res = await updateWithdrawalRequestAdminAction(editingWithdrawal.id, {
        status: wStatus,
        amount: amt,
        currency: wCurrency,
        paymentMethodType: wMethodType,
        paymentMethodDetails: wMethodDetails.trim(),
        paymentReference: wPaymentReference.trim(),
        adminComment: wAdminComment.trim(),
      });

      if (!res.success) {
        toast.error(res.error || "Failed to update withdrawal request.");
        setNotice(res.error || "Failed to update withdrawal request.");
        return;
      }

      setWithdrawals((prev) =>
        prev.map((item) =>
          item.id === editingWithdrawal.id
            ? {
                ...item,
                status: wStatus,
                amount: amt,
                currency: wCurrency,
                paymentMethodType: wMethodType,
                paymentMethodDetails: wMethodDetails.trim(),
                paymentReference: wPaymentReference.trim() || undefined,
                adminComment: wAdminComment.trim() || undefined,
                processedAt: new Date().toISOString(),
              }
            : item
        )
      );
      toast.success("Withdrawal request updated successfully.");
      setNotice(`Withdrawal request for ${editingWithdrawal.expertName} updated to "${wStatus}".`);
      setEditingWithdrawal(null);
    });
  }

  function openEditPayment(payment: ExpertPayment) {
    setEditingPayment(payment);
    setPStatus(payment.status);
    setPAmount(String(payment.amount || 2000));
    setPCurrency(payment.currency || "BDT");
    setPNotes(payment.notes || "");
  }

  function handleSavePayment() {
    if (!editingPayment) return;
    const amt = Number(pAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Please enter a valid amount.");
      return;
    }

    startTransition(async () => {
      const res = await updateExpertPaymentAdminAction(editingPayment.id, {
        status: pStatus,
        amount: amt,
        currency: pCurrency,
        notes: pNotes.trim(),
      });

      if (!res.success) {
        toast.error(res.error || "Failed to update session payment.");
        setNotice(res.error || "Failed to update session payment.");
        return;
      }

      setPayments((prev) =>
        prev.map((item) =>
          item.id === editingPayment.id
            ? {
                ...item,
                status: pStatus,
                amount: amt,
                currency: pCurrency,
                notes: pNotes.trim(),
                ...(pStatus === "paid" ? { paidAt: new Date().toISOString() } : {}),
              }
            : item
        )
      );
      toast.success("Expert session payment updated.");
      setNotice("Expert session payment updated.");
      setEditingPayment(null);
    });
  }

  function quickUpdatePayment(payment: ExpertPayment, action: "approve" | "paid") {
    startTransition(async () => {
      const result =
        action === "approve"
          ? await approveExpertPaymentAction(payment.id)
          : await markExpertPaymentPaidAction(payment.id);
      if (!result.success) {
        setNotice(result.error || "Payment update failed.");
        return;
      }
      setPayments((current) =>
        current.map((item) =>
          item.id === payment.id ? { ...item, status: action === "approve" ? "approved" : "paid" } : item
        )
      );
      setNotice(action === "approve" ? "Payment approved." : "Payment marked paid.");
    });
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-xl border border-border bg-muted/40 px-4 py-2.5 text-sm flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice("")} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Withdrawal Requests</p>
          <p className="mt-1 text-2xl font-bold">{filteredWithdrawals.length}</p>
          <p className="text-xs text-amber-600 mt-0.5">
            {filteredWithdrawals.filter((w) => w.status === "requested" || w.status === "under review").length} awaiting review
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Pending Payout Value</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">৳{totalWithdrawalRequestedBdt.toLocaleString()}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Requested / Approved</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Total Disbursed (Paid)</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">৳{totalWithdrawalPaidBdt.toLocaleString()}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Completed withdrawals</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Session Honorarium Records</p>
          <p className="mt-1 text-2xl font-bold">{filteredPayments.length}</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {filteredPayments.filter((item) => item.status === "eligible" || item.status === "approved").length} awaiting settlement
          </p>
        </div>
      </div>

      {/* Tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab("withdrawals")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              activeTab === "withdrawals"
                ? "bg-primary text-primary-foreground"
                : "bg-muted/50 text-muted-foreground hover:text-foreground"
            }`}
          >
            Withdrawal Requests ({withdrawals.length})
          </button>
          <button
            onClick={() => setActiveTab("sessions")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              activeTab === "sessions"
                ? "bg-primary text-primary-foreground"
                : "bg-muted/50 text-muted-foreground hover:text-foreground"
            }`}
          >
            Session Honorariums ({payments.length})
          </button>
        </div>

        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search expert, account, or comment..."
            className="w-full rounded-xl border border-input bg-background py-2 pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      {/* TAB 1: WITHDRAWAL REQUESTS */}
      {activeTab === "withdrawals" && (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-3">Requested Date</th>
                <th className="p-3">Expert</th>
                <th className="p-3">Amount</th>
                <th className="p-3">Payout Method & Details</th>
                <th className="p-3">Expert Note</th>
                <th className="p-3">Admin Comment & Ref</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">SCCG Admin Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredWithdrawals.map((req) => (
                <tr key={req.id} className="border-t border-border/60 align-top">
                  <td className="p-3 whitespace-nowrap text-xs text-muted-foreground">
                    {new Date(req.requestedAt).toLocaleDateString("en-GB")}
                    {req.processedAt && (
                      <span className="block text-[11px] text-emerald-700">
                        Updated: {new Date(req.processedAt).toLocaleDateString("en-GB")}
                      </span>
                    )}
                  </td>
                  <td className="p-3 font-medium">
                    {req.expertName || req.expertId}
                    <span className="block font-mono text-[11px] text-muted-foreground">ID: {req.id.slice(0, 8)}</span>
                  </td>
                  <td className="p-3 font-bold whitespace-nowrap">
                    {req.currency === "BDT" ? `৳${req.amount.toLocaleString()}` : `€${req.amount.toLocaleString()}`}{" "}
                    <span className="text-xs font-normal text-muted-foreground">{req.currency}</span>
                  </td>
                  <td className="p-3 max-w-[220px]">
                    <span className="font-medium text-xs uppercase tracking-wide text-foreground">
                      {req.paymentMethodType === "bank_transfer" ? "Bank Transfer" : "eWallet"}
                    </span>
                    <p className="text-xs text-muted-foreground whitespace-pre-wrap break-words mt-0.5">
                      {req.paymentMethodDetails}
                    </p>
                  </td>
                  <td className="p-3 text-xs text-muted-foreground max-w-[180px]">
                    {req.notes || "—"}
                  </td>
                  <td className="p-3 max-w-[240px]">
                    {req.paymentReference && (
                      <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800 mb-1">
                        Ref: {req.paymentReference}
                      </span>
                    )}
                    {req.adminComment ? (
                      <p className="text-xs text-foreground whitespace-pre-wrap">{req.adminComment}</p>
                    ) : (
                      <span className="text-xs text-muted-foreground italic">No admin comment yet</span>
                    )}
                    {req.processedBy && (
                      <span className="block text-[10px] text-muted-foreground mt-0.5">By: {req.processedBy}</span>
                    )}
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    <span
                      className={`rounded-md px-2.5 py-1 text-[10px] font-semibold uppercase ${
                        WITHDRAWAL_STATUS_STYLE[req.status] || "bg-gray-100 text-gray-700"
                      }`}
                    >
                      {req.status}
                    </span>
                  </td>
                  <td className="p-3 text-right whitespace-nowrap">
                    <button
                      disabled={pending}
                      onClick={() => openEditWithdrawal(req)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Modify / Comment / Status
                    </button>
                  </td>
                </tr>
              ))}
              {filteredWithdrawals.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-muted-foreground">
                    No withdrawal requests found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: SESSION HONORARIUMS */}
      {activeTab === "sessions" && (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-3">Expert</th>
                <th className="p-3">Customer</th>
                <th className="p-3">Session</th>
                <th className="p-3">Amount</th>
                <th className="p-3">Admin / Payment Comment</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">SCCG Admin Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredPayments.map((payment) => (
                <tr key={payment.id} className="border-t border-border/60">
                  <td className="p-3 font-medium">{payment.expertName || payment.expertId}</td>
                  <td className="p-3">{payment.customerName || "—"}</td>
                  <td className="p-3">{payment.sessionId}</td>
                  <td className="p-3 font-semibold">
                    {payment.currency} {Number(payment.amount || 0).toLocaleString()}
                  </td>
                  <td className="p-3 text-xs text-muted-foreground max-w-[240px]">
                    {payment.notes || "—"}
                  </td>
                  <td className="p-3">
                    <span
                      className={`rounded-md px-2 py-1 text-[10px] font-semibold uppercase ${
                        STATUS_STYLE[payment.status] || "bg-gray-100 text-gray-700"
                      }`}
                    >
                      {payment.status}
                    </span>
                  </td>
                  <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                    {payment.status === "eligible" && (
                      <button
                        disabled={pending}
                        onClick={() => quickUpdatePayment(payment, "approve")}
                        className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
                      >
                        <Check className="h-3 w-3" />
                        Approve
                      </button>
                    )}
                    {payment.status === "approved" && (
                      <button
                        disabled={pending}
                        onClick={() => quickUpdatePayment(payment, "paid")}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
                      >
                        <WalletCards className="h-3 w-3" />
                        Mark Paid
                      </button>
                    )}
                    <button
                      disabled={pending}
                      onClick={() => openEditPayment(payment)}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium hover:bg-muted disabled:opacity-50"
                    >
                      <MessageSquareText className="h-3 w-3" />
                      Modify / Comment
                    </button>
                  </td>
                </tr>
              ))}
              {filteredPayments.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-muted-foreground">
                    No expert session payments found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* MODAL: MODIFY WITHDRAWAL REQUEST (SCCG ADMIN ONLY) */}
      {editingWithdrawal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-foreground">
                  Modify Withdrawal & Record Payment Comment
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Expert: <span className="font-semibold text-foreground">{editingWithdrawal.expertName}</span> · ID:{" "}
                  {editingWithdrawal.id}
                </p>
              </div>
              <button
                onClick={() => setEditingWithdrawal(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">Status</label>
                <select
                  value={wStatus}
                  onChange={(e) => setWStatus(e.target.value as WithdrawalStatus)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm font-medium"
                >
                  {WITHDRAWAL_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">Amount</label>
                  <input
                    type="number"
                    value={wAmount}
                    onChange={(e) => setWAmount(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">Currency</label>
                  <select
                    value={wCurrency}
                    onChange={(e) => setWCurrency(e.target.value as "BDT" | "EUR")}
                    className="w-full rounded-xl border border-input bg-background px-2 py-2 text-sm"
                  >
                    <option value="BDT">BDT</option>
                    <option value="EUR">EUR</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">Payment Method</label>
                <select
                  value={wMethodType}
                  onChange={(e) => setWMethodType(e.target.value as "bank_transfer" | "ewallet")}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="ewallet">eWallet (bKash / Nagad)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Transaction / Payment Reference
                </label>
                <input
                  type="text"
                  value={wPaymentReference}
                  onChange={(e) => setWPaymentReference(e.target.value)}
                  placeholder="e.g. TrxID / Bank Ref after pay"
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-muted-foreground mb-1">
                Account / Wallet Details
              </label>
              <input
                type="text"
                value={wMethodDetails}
                onChange={(e) => setWMethodDetails(e.target.value)}
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-muted-foreground mb-1">
                SCCG Admin Comment (Before / After Payment)
              </label>
              <textarea
                rows={3}
                value={wAdminComment}
                onChange={(e) => setWAdminComment(e.target.value)}
                placeholder="Write payment confirmation note, transaction details, or remarks after paying..."
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
              />
              <p className="text-[11px] text-muted-foreground mt-1">
                This comment and status update can only be modified by SCCG Admin and will be visible to the expert in read-only mode.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingWithdrawal(null)}
                className="rounded-xl border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={handleSaveWithdrawal}
                className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {pending ? "Saving..." : "Save Changes & Status"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: MODIFY SESSION HONORARIUM PAYMENT (SCCG ADMIN ONLY) */}
      {editingPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-foreground">Modify Session Payment & Status</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Expert: <span className="font-semibold text-foreground">{editingPayment.expertName || editingPayment.expertId}</span> · Session #{editingPayment.sessionId}
                </p>
              </div>
              <button
                onClick={() => setEditingPayment(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">Status</label>
                <select
                  value={pStatus}
                  onChange={(e) => setPStatus(e.target.value as ExpertPayment["status"])}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm font-medium"
                >
                  {PAYMENT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Amount ({pCurrency})
                </label>
                <input
                  type="number"
                  value={pAmount}
                  onChange={(e) => setPAmount(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-muted-foreground mb-1">
                Admin Comment / Payment Note (After Pay)
              </label>
              <textarea
                rows={3}
                value={pNotes}
                onChange={(e) => setPNotes(e.target.value)}
                placeholder="Add payment comment, reference, or note after paying..."
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPayment(null)}
                className="rounded-xl border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={handleSavePayment}
                className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {pending ? "Saving..." : "Update Payment"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}