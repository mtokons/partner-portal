"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Wallet, ArrowDownToLine, CheckCircle2, Clock, CreditCard } from "lucide-react";
import { toast } from "sonner";
import { savePaymentPreferencesAction, submitWithdrawalRequestAction } from "@/app/actions/expert-payments";
import type { Expert, ExpertPayment, Session, WithdrawalRequest } from "@/types";

const statusLabel: Record<string, { label: string; cls: string }> = {
  eligible: { label: "Awaiting Approval", cls: "bg-yellow-100 text-yellow-700" },
  approved: { label: "Earned / Approved", cls: "bg-blue-100 text-blue-700" },
  paid: { label: "Paid", cls: "bg-green-100 text-green-700" },
  pending: { label: "Pending", cls: "bg-gray-100 text-gray-600" },
  disputed: { label: "Disputed", cls: "bg-red-100 text-red-700" },
};

const wStatusLabel: Record<string, { label: string; cls: string }> = {
  drafted: { label: "Drafted", cls: "bg-gray-100 text-gray-700" },
  requested: { label: "Requested", cls: "bg-yellow-100 text-yellow-700" },
  "under review": { label: "Under Review", cls: "bg-blue-100 text-blue-700" },
  approved: { label: "Approved", cls: "bg-emerald-100 text-emerald-700" },
  paid: { label: "Paid Out", cls: "bg-green-100 text-green-700" },
  rejected: { label: "Rejected", cls: "bg-red-100 text-red-700" },
};

interface PaymentsClientProps {
  expert: Expert;
  dbProfile: any;
  payments: ExpertPayment[];
  completedSessions?: Session[];
  allSessions?: Session[];
  withdrawalRequests: WithdrawalRequest[];
  rate: number;
  honorariumRateBdt?: number;
}

export default function PaymentsClient({
  expert,
  dbProfile,
  payments,
  completedSessions = [],
  allSessions = [],
  withdrawalRequests: initialWithdrawalRequests,
  rate,
  honorariumRateBdt = 2000,
}: PaymentsClientProps) {
  const HONORARIUM_PER_SESSION_BDT = honorariumRateBdt;
  const rateLabel = `৳${honorariumRateBdt.toLocaleString("en-IN")} BDT`;
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"earnings" | "withdrawals" | "preferences">("earnings");
  const [withdrawalRequests, setWithdrawalRequests] = useState<WithdrawalRequest[]>(initialWithdrawalRequests);

  // Payment Preferences Form
  const [methodType, setMethodType] = useState<"bank_transfer" | "ewallet">(dbProfile?.paymentMethodType || "bank_transfer");
  const [methodDetails, setMethodDetails] = useState(dbProfile?.paymentMethodDetails || "");
  const [isSavingPrefs, startSavingPrefs] = useTransition();

  // Withdrawal Request Form
  const [isWithdrawOpen, setIsWithdrawOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawNotes, setWithdrawNotes] = useState("");
  const [isSubmitting, startSubmitting] = useTransition();

  // Session lookup for friendly session title & number
  const sessionById = new Map<string, Session>(allSessions.map((s) => [String(s.id), s]));

  // Derived Honorarium & Withdrawal Stats
  const totalHonorariumEarned = payments
    .filter((p) => p.status !== "disputed")
    .reduce((s, p) => s + (p.amount || HONORARIUM_PER_SESSION_BDT), 0);

  const paidViaWithdrawals = withdrawalRequests
    .filter((r) => r.status === "paid")
    .reduce((s, r) => s + Number(r.amount || 0), 0);

  const paidViaPayments = payments
    .filter((p) => p.status === "paid")
    .reduce((s, p) => s + (p.amount || HONORARIUM_PER_SESSION_BDT), 0);

  const totalPaidOut = Math.max(paidViaWithdrawals, paidViaPayments);

  const requestedOrApprovedWithdrawals = withdrawalRequests
    .filter((r) => r.status === "requested" || r.status === "under review" || r.status === "approved")
    .reduce((s, r) => s + Number(r.amount || 0), 0);

  const availableToWithdraw = Math.max(
    0,
    totalHonorariumEarned - totalPaidOut - requestedOrApprovedWithdrawals
  );

  const formatBdt = (amount: number) => `৳${Number(amount || 0).toLocaleString("en-IN")} BDT`;

  const handleSavePreferences = () => {
    if (!methodDetails || !methodDetails.trim()) {
      toast.error("Please provide payment method details.");
      return;
    }
    startSavingPrefs(async () => {
      const res = await savePaymentPreferencesAction(methodType, methodDetails.trim());
      if (res.success) {
        toast.success("Payment preferences saved successfully!");
        router.refresh();
      } else {
        toast.error(res.error || "Failed to save preferences.");
      }
    });
  };

  const handleWithdrawalRequest = () => {
    const amt = Number(withdrawAmount);
    if (isNaN(amt) || amt <= 0) {
      toast.error("Please enter a valid withdrawal amount in BDT.");
      return;
    }

    if (!methodDetails || methodDetails.trim() === "") {
      toast.error("Please enter your Bank or eWallet (bKash/Nagad) details to request a withdrawal.");
      return;
    }

    startSubmitting(async () => {
      // Save payment preferences automatically if provided in the modal
      await savePaymentPreferencesAction(methodType, methodDetails.trim()).catch(() => {});
      const res = await submitWithdrawalRequestAction(amt, "BDT", methodType, methodDetails.trim(), withdrawNotes);
      if (res.success) {
        toast.success("Withdrawal request submitted successfully!");
        if (res.request) {
          setWithdrawalRequests((prev) => [res.request!, ...prev]);
        }
        setIsWithdrawOpen(false);
        setWithdrawAmount("");
        setWithdrawNotes("");
        setActiveTab("withdrawals");
        router.refresh();
      } else {
        toast.error(res.error || "Failed to submit withdrawal request.");
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">My Earnings & Withdrawals</h1>
          <p className="text-gray-500 text-sm mt-1">
            Honorarium rate: <span className="font-semibold text-emerald-700">{rateLabel}</span> per completed session · Manage your earnings and send withdrawal requests.
          </p>
        </div>
        <Button
          className="gap-2"
          onClick={() => {
            if (!withdrawAmount && availableToWithdraw > 0) {
              setWithdrawAmount(String(availableToWithdraw));
            }
            setIsWithdrawOpen(true);
          }}
        >
          <ArrowDownToLine className="h-4 w-4" />
          Request Withdrawal
        </Button>

        <Dialog
          open={isWithdrawOpen}
          onOpenChange={(open) => {
            setIsWithdrawOpen(open);
            if (open && !withdrawAmount && availableToWithdraw > 0) {
              setWithdrawAmount(String(availableToWithdraw));
            }
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Send Withdrawal Request</DialogTitle>
              <DialogDescription>
                Submit a withdrawal request for your session honorarium ({rateLabel} per completed session).
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Withdrawal Amount (BDT)</Label>
                <Input
                  type="number"
                  placeholder="e.g. 2000"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Available honorarium balance: <span className="font-semibold text-foreground">{formatBdt(availableToWithdraw)}</span> ({completedSessions.length} completed session{completedSessions.length === 1 ? "" : "s"})
                </p>
              </div>
              <div className="space-y-2">
                <Label>Payout Method</Label>
                <Select value={methodType} onValueChange={(val: any) => setMethodType(val)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select payout method" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                    <SelectItem value="ewallet">eWallet (bKash / Nagad / Rocket)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>
                  {methodType === "bank_transfer"
                    ? "Bank Account Details (Bank Name, A/C No, Branch/Routing)"
                    : "eWallet Account Details (bKash / Nagad Number)"}
                </Label>
                <Input
                  placeholder={
                    methodType === "bank_transfer"
                      ? "e.g. Dutch Bangla Bank, A/C 1234567890"
                      : "e.g. bKash Personal: +88017XXXXXXXX"
                  }
                  value={methodDetails}
                  onChange={(e) => setMethodDetails(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>Notes (Optional)</Label>
                <Input
                  placeholder="Any additional note for SCCG Finance"
                  value={withdrawNotes}
                  onChange={(e) => setWithdrawNotes(e.target.value)}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setIsWithdrawOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleWithdrawalRequest} disabled={isSubmitting}>
                {isSubmitting ? "Submitting..." : "Send Withdrawal Request"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="border-emerald-200/70 bg-emerald-50/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              Total Honorarium Earned
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-emerald-800">{formatBdt(totalHonorariumEarned)}</p>
            <p className="text-xs text-emerald-700/80 mt-1">
              {payments.length} completed session{payments.length === 1 ? "" : "s"} · current rate {rateLabel}
            </p>
          </CardContent>
        </Card>

        <Card className="border-blue-200/70 bg-blue-50/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-blue-700 flex items-center gap-1.5">
              <Wallet className="h-4 w-4" />
              Available to Withdraw
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-blue-800">{formatBdt(availableToWithdraw)}</p>
            <p className="text-xs text-blue-700/80 mt-1">Ready for withdrawal request</p>
          </CardContent>
        </Card>

        <Card className="border-amber-200/70 bg-amber-50/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-amber-700 flex items-center gap-1.5">
              <Clock className="h-4 w-4" />
              Pending Withdrawal
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-amber-800">{formatBdt(requestedOrApprovedWithdrawals)}</p>
            <p className="text-xs text-amber-700/80 mt-1">
              {withdrawalRequests.filter((r) => r.status !== "paid").length} active request(s)
            </p>
          </CardContent>
        </Card>

        <Card className="border-gray-200 bg-gray-50/40">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-gray-600 flex items-center gap-1.5">
              <CreditCard className="h-4 w-4" />
              Total Withdrawn / Paid
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-gray-900">{formatBdt(totalPaidOut)}</p>
            <p className="text-xs text-gray-500 mt-1">Disbursed to your account</p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-border">
        <button
          onClick={() => setActiveTab("earnings")}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === "earnings"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Session Honorariums ({payments.length})
        </button>
        <button
          onClick={() => setActiveTab("withdrawals")}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === "withdrawals"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Withdrawal History ({withdrawalRequests.length})
        </button>
        <button
          onClick={() => setActiveTab("preferences")}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === "preferences"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Payment Preferences
        </button>
      </div>

      {activeTab === "earnings" && (
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Session Honorarium History</CardTitle>
                <CardDescription>
                  Every completed session automatically credits {rateLabel} honorarium to your earnings.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-gray-500 text-left">
                      <th className="pb-3 font-medium">Session</th>
                      <th className="pb-3 font-medium">Candidate</th>
                      <th className="pb-3 font-medium">Honorarium</th>
                      <th className="pb-3 font-medium">Status</th>
                      <th className="pb-3 font-medium">Completed Date</th>
                      <th className="pb-3 font-medium">Paid Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-gray-400">
                          No completed session honorariums yet. Once a session is marked completed, {rateLabel} will appear here.
                        </td>
                      </tr>
                    ) : (
                      payments.map((p) => {
                        const st = statusLabel[p.status] || { label: p.status, cls: "bg-gray-100 text-gray-600" };
                        const linkedSession = sessionById.get(String(p.sessionId));
                        const sessionLabel =
                          linkedSession?.sessionTitle ||
                          p.notes ||
                          (linkedSession ? `Session #${linkedSession.sessionNumber}` : `Session #${p.sessionId}`);
                        const displayAmount = p.currency === "BDT" || !p.currency ? formatBdt(p.amount || HONORARIUM_PER_SESSION_BDT) : `${p.currency} ${p.amount}`;
                        return (
                          <tr key={p.id} className="border-b last:border-0">
                            <td className="py-3 font-medium text-gray-900">
                              {sessionLabel}
                              <span className="block font-mono text-xs text-gray-400">ID: {p.sessionId}</span>
                            </td>
                            <td className="py-3">{p.customerName || linkedSession?.customerName || "Candidate"}</td>
                            <td className="py-3 font-semibold text-emerald-700">{displayAmount}</td>
                            <td className="py-3">
                              <span className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${st.cls}`}>{st.label}</span>
                            </td>
                            <td className="py-3 text-gray-500">
                              {p.eligibleAt ? new Date(p.eligibleAt).toLocaleDateString("en-GB") : "—"}
                            </td>
                            <td className="py-3 text-gray-500">
                              {p.paidAt ? new Date(p.paidAt).toLocaleDateString("en-GB") : "—"}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Also show Withdrawal History directly underneath so both are visible at a glance */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Withdrawal History</CardTitle>
                <CardDescription>Track all withdrawal requests sent to SCCG Finance.</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => setIsWithdrawOpen(true)}>
                Send Withdrawal Request
              </Button>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-gray-500 text-left">
                      <th className="pb-3 font-medium">Request Date</th>
                      <th className="pb-3 font-medium">Amount</th>
                      <th className="pb-3 font-medium">Payment Method</th>
                      <th className="pb-3 font-medium">Notes</th>
                      <th className="pb-3 font-medium">SCCG Admin Comment</th>
                      <th className="pb-3 font-medium">Status</th>
                      <th className="pb-3 font-medium">Processed Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {withdrawalRequests.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-gray-400">
                          No withdrawal requests submitted yet. Click &ldquo;Request Withdrawal&rdquo; to withdraw your honorarium.
                        </td>
                      </tr>
                    ) : (
                      withdrawalRequests.map((r) => {
                        const st = wStatusLabel[r.status] || { label: r.status, cls: "bg-gray-100 text-gray-600" };
                        return (
                          <tr key={r.id} className="border-b last:border-0">
                            <td className="py-3">{new Date(r.requestedAt).toLocaleDateString("en-GB")}</td>
                            <td className="py-3 font-semibold font-mono text-gray-900">
                              {r.currency === "BDT" || !r.currency ? formatBdt(r.amount) : `${r.currency} ${r.amount}`}
                            </td>
                            <td className="py-3">
                              {r.paymentMethodType === "bank_transfer" ? "Bank Transfer" : "eWallet"}
                              <span className="block text-xs text-muted-foreground truncate max-w-[220px]">
                                {r.paymentMethodDetails}
                              </span>
                            </td>
                            <td className="py-3 text-gray-500">{r.notes || "—"}</td>
                            <td className="py-3 text-xs text-gray-700">
                              {r.paymentReference && (
                                <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800 mr-1 mb-0.5">
                                  Ref: {r.paymentReference}
                                </span>
                              )}
                              {r.adminComment || "—"}
                            </td>
                            <td className="py-3">
                              <span className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${st.cls}`}>{st.label}</span>
                            </td>
                            <td className="py-3 text-gray-500">
                              {r.processedAt ? new Date(r.processedAt).toLocaleDateString("en-GB") : "—"}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "withdrawals" && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Withdrawal History</CardTitle>
              <CardDescription>History of all your withdrawal requests and their payout status (managed by SCCG Admin).</CardDescription>
            </div>
            <Button size="sm" onClick={() => setIsWithdrawOpen(true)}>
              Send Withdrawal Request
            </Button>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-gray-500 text-left">
                    <th className="pb-3 font-medium">Request Date</th>
                    <th className="pb-3 font-medium">Amount</th>
                    <th className="pb-3 font-medium">Method</th>
                    <th className="pb-3 font-medium">Notes</th>
                    <th className="pb-3 font-medium">SCCG Admin Comment</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium">Processed Date</th>
                  </tr>
                </thead>
                <tbody>
                  {withdrawalRequests.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-gray-400">
                        No withdrawal requests found.
                      </td>
                    </tr>
                  ) : (
                    withdrawalRequests.map((r) => {
                      const st = wStatusLabel[r.status] || { label: r.status, cls: "bg-gray-100 text-gray-600" };
                      return (
                        <tr key={r.id} className="border-b last:border-0">
                          <td className="py-3">{new Date(r.requestedAt).toLocaleDateString("en-GB")}</td>
                          <td className="py-3 font-semibold font-mono">
                            {r.currency === "BDT" || !r.currency ? formatBdt(r.amount) : `${r.currency} ${r.amount}`}
                          </td>
                          <td className="py-3">
                            {r.paymentMethodType === "bank_transfer" ? "Bank Transfer" : "eWallet"}
                            <span className="block text-xs text-muted-foreground truncate max-w-[200px]">
                              {r.paymentMethodDetails}
                            </span>
                          </td>
                          <td className="py-3 text-gray-500">{r.notes || "—"}</td>
                          <td className="py-3 text-xs text-gray-700">
                            {r.paymentReference && (
                              <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800 mr-1 mb-0.5">
                                Ref: {r.paymentReference}
                              </span>
                            )}
                            {r.adminComment || "—"}
                          </td>
                          <td className="py-3">
                            <span className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${st.cls}`}>{st.label}</span>
                          </td>
                          <td className="py-3 text-gray-500">
                            {r.processedAt ? new Date(r.processedAt).toLocaleDateString("en-GB") : "—"}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {activeTab === "preferences" && (
        <Card className="max-w-xl">
          <CardHeader>
            <CardTitle>Payment Preferences</CardTitle>
            <CardDescription>
              Configure how you want to receive your SCCG session honorariums (e.g. Bangladesh Bank Account, bKash, Nagad).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Method Type</Label>
              <Select value={methodType} onValueChange={(val: any) => setMethodType(val)}>
                <SelectTrigger>
                  <SelectValue placeholder="Select method" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                  <SelectItem value="ewallet">eWallet (bKash / Nagad / etc.)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>
                {methodType === "bank_transfer"
                  ? "Bank Details (Bank Name, Account No, Routing/Swift)"
                  : "eWallet Details (e.g. bKash Number)"}
              </Label>
              <Input
                placeholder={
                  methodType === "bank_transfer" ? "e.g. Dutch Bangla Bank, Acct 1234..." : "e.g. bKash: +88017..."
                }
                value={methodDetails}
                onChange={(e) => setMethodDetails(e.target.value)}
              />
            </div>

            <Button onClick={handleSavePreferences} disabled={isSavingPrefs} className="mt-2">
              {isSavingPrefs ? "Saving..." : "Save Preferences"}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
