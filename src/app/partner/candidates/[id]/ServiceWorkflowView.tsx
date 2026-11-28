"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Package,
  CreditCard,
  AlertCircle,
  Banknote,
  LockKeyhole,
  ShieldCheck,
  UserCheck,
  Pencil,
  Trash2,
  X,
  Loader2,
  Percent,
  Euro,
} from "lucide-react";
import type { WorkflowCategory, CandidateService, CandidatePaymentStatus } from "@/types";
import { WorkflowStepper } from "@/components/candidate/WorkflowStepper";
import { CandidateStatusAdvancer } from "./CandidateStatusAdvancer";
import { ServiceStatusAdvancer } from "./ServiceStatusAdvancer";
import { PaymentNotificationModal } from "./PaymentNotificationModal";
import {
  setCandidateSpecialApprovalAction,
  updateRegisteredServiceAction,
  deleteRegisteredServiceAction,
} from "../actions";
import { getAllowedTransitions, formatStatusLabel } from "@/lib/engine/candidate-workflow";

const WORKFLOW_CATEGORIES: WorkflowCategory[] = [
  "Ausbildung",
  "Study",
  "Direct Employment",
  "Language & Exam Prep",
  "Add-on",
];

interface ServiceWorkflowViewProps {
  services: CandidateService[];
  candidateWorkflowCategory: WorkflowCategory;
  candidateCurrentStatus: string;
  candidateId: string;
  candidateName: string;
  isAdmin: boolean;
  allowedTransitions: string[];
  /** dual-currency formatted amounts keyed by service id */
  formattedPrices: Record<string, string>;
  /** financial summary (formatted strings for display) */
  totalServiceFee: string;
  depositAmount: string;
  partnerShare: string;
  sccgShare: string;
  marginPercentage: number;
  paymentStatus: CandidatePaymentStatus;
  /** raw numbers for payment notification modal */
  totalServiceFeeRaw: number;
  depositRequired: number;
  paidAmountEur: number;
  secondaryCurrency: string;
  exchangeRate: number;
  serviceUnlocked?: boolean;
}

export function ServiceWorkflowView({
  services,
  candidateWorkflowCategory,
  candidateCurrentStatus,
  candidateId,
  candidateName,
  isAdmin,
  allowedTransitions,
  formattedPrices,
  totalServiceFee,
  depositAmount,
  partnerShare,
  sccgShare,
  marginPercentage,
  paymentStatus,
  totalServiceFeeRaw,
  depositRequired,
  paidAmountEur: paidAmountEurProp,
  secondaryCurrency,
  exchangeRate,
  serviceUnlocked: serviceUnlockedProp,
}: ServiceWorkflowViewProps) {
  const router = useRouter();
  const [isMutating, startMutation] = useTransition();

  // Selected service index — null means show primary candidate workflow
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  // Local payment state — updated optimistically after recording payment
  const [localPaymentStatus, setLocalPaymentStatus] = useState<CandidatePaymentStatus>(paymentStatus);
  const [localPaidAmount, setLocalPaidAmount] = useState<number>(paidAmountEurProp);

  // Payment modal state: which service triggered it
  const [paymentModal, setPaymentModal] = useState<CandidateService | null>(null);
  // Account-level Add Payment modal (not tied to a specific service)
  const [accountPaymentOpen, setAccountPaymentOpen] = useState(false);
  // Admin "Special Approval" — unlock service start without payment
  const [serviceUnlocked, setServiceUnlocked] = useState<boolean>(!!serviceUnlockedProp);
  const [unlockPending, setUnlockPending] = useState(false);

  // Edit Service Modal State
  const [editingService, setEditingService] = useState<CandidateService | null>(null);
  const [editServiceName, setEditServiceName] = useState("");
  const [editPackageType, setEditPackageType] = useState<"all-inclusive" | "premium-bundle" | "add-on">("all-inclusive");
  const [editWorkflowCategory, setEditWorkflowCategory] = useState<WorkflowCategory>("Ausbildung");
  const [editQuantity, setEditQuantity] = useState<string>("1");
  const [editBasePrice, setEditBasePrice] = useState<string>("0");
  const [editDiscountType, setEditDiscountType] = useState<"none" | "percent" | "amount">("none");
  const [editDiscountValue, setEditDiscountValue] = useState<string>("");
  const [editError, setEditError] = useState<string | null>(null);

  // Delete Service Confirmation Modal State
  const [deletingService, setDeletingService] = useState<CandidateService | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function openEditService(svc: CandidateService) {
    setEditingService(svc);
    setEditServiceName(svc.serviceName);
    setEditPackageType(svc.packageType || "all-inclusive");
    setEditWorkflowCategory((svc.workflowCategory || candidateWorkflowCategory) as WorkflowCategory);
    setEditQuantity(String(svc.quantity || 1));
    setEditBasePrice(String(svc.basePrice ?? svc.totalPrice ?? 0));
    const rawSubtotal = (svc.basePrice || 0) * (svc.quantity || 1);
    const diff = Math.round((rawSubtotal - (svc.totalPrice || 0)) * 100) / 100;
    if (diff > 0.01) {
      setEditDiscountType("amount");
      setEditDiscountValue(String(diff));
    } else {
      setEditDiscountType("none");
      setEditDiscountValue("");
    }
    setEditError(null);
  }

  const parsedEditQty = Math.max(1, parseInt(editQuantity, 10) || 1);
  const parsedEditBase = Math.max(0, parseFloat(editBasePrice.replace(",", ".")) || 0);
  const editSubtotal = Math.round(parsedEditBase * parsedEditQty * 100) / 100;
  const parsedEditDisc = Math.max(0, parseFloat(editDiscountValue.replace(",", ".")) || 0);
  const editDiscountEur =
    editDiscountType === "percent"
      ? Math.min(editSubtotal, Math.round(editSubtotal * (Math.min(100, parsedEditDisc) / 100) * 100) / 100)
      : editDiscountType === "amount"
      ? Math.min(editSubtotal, Math.round(parsedEditDisc * 100) / 100)
      : 0;
  const editFinalTotal = Math.max(0, Math.round((editSubtotal - editDiscountEur) * 100) / 100);

  function handleSaveServiceEdit() {
    if (!editingService) return;
    if (!editServiceName.trim()) {
      setEditError("Service name is required");
      return;
    }
    setEditError(null);
    startMutation(async () => {
      const res = await updateRegisteredServiceAction({
        candidateId,
        serviceId: editingService.id,
        serviceName: editServiceName.trim(),
        packageType: editPackageType,
        workflowCategory: editWorkflowCategory,
        quantity: parsedEditQty,
        basePrice: parsedEditBase,
        totalPrice: editFinalTotal,
      });
      if (!res.success) {
        setEditError(res.error || "Failed to update service");
      } else {
        setEditingService(null);
        router.refresh();
      }
    });
  }

  function handleConfirmDeleteService() {
    if (!deletingService) return;
    setDeleteError(null);
    startMutation(async () => {
      const res = await deleteRegisteredServiceAction(candidateId, deletingService.id);
      if (!res.success) {
        setDeleteError(res.error || "Failed to delete service");
      } else {
        if (selectedIdx !== null && services[selectedIdx]?.id === deletingService.id) {
          setSelectedIdx(null);
        }
        setDeletingService(null);
        router.refresh();
      }
    });
  }

  async function toggleSpecialApproval() {
    const next = !serviceUnlocked;
    setUnlockPending(true);
    setServiceUnlocked(next); // optimistic
    const res = await setCandidateSpecialApprovalAction(candidateId, next);
    if (!res.success) {
      setServiceUnlocked(!next); // revert
      alert(res.error || "Failed to update Special Approval");
    }
    setUnlockPending(false);
  }

  function handlePaymentSuccess(newPaidAmount: number, newStatus: CandidatePaymentStatus) {
    setLocalPaidAmount(newPaidAmount);
    setLocalPaymentStatus(newStatus);
    setPaymentModal(null);
    setAccountPaymentOpen(false);
  }

  // Determine what workflow to show
  const selectedService = selectedIdx !== null ? services[selectedIdx] : null;
  const activeCategory = selectedService
    ? ((selectedService.workflowCategory || candidateWorkflowCategory) as WorkflowCategory)
    : candidateWorkflowCategory;

  // Per-service status: use the service's own currentStatus field
  const activeStatus = selectedService
    ? (selectedService.currentStatus || "REGISTERED")
    : candidateCurrentStatus;

  const isPrimary = !selectedService;
  const isServiceOwnWorkflow = selectedService !== null && !!selectedService.workflowCategory;
  const noServiceWorkflow = selectedService !== null && !selectedService.workflowCategory;

  // Compute allowed transitions for the active workflow
  const activeAllowed = isPrimary
    ? allowedTransitions
    : getAllowedTransitions(activeCategory, activeStatus);

  // Payment status styling (use local state)
  const paymentStatusStyle =
    localPaymentStatus === "fully-paid"
      ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
      : localPaymentStatus === "deposit-paid"
      ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400"
      : "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400";

  const isPaymentPending = localPaymentStatus === "pending" && !serviceUnlocked;

  return (
    <div className="space-y-6">
      {/* Payment gate warning banner */}
      {isPaymentPending && (
        <div className="flex items-start gap-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl px-5 py-4">
          <LockKeyhole className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-semibold text-amber-800 dark:text-amber-300">Service Workflow Locked</p>
            <p className="text-amber-700 dark:text-amber-400 mt-0.5">
              Initial payment confirmation required before SCCG can start services. Use the
              <span className="font-semibold"> Payment Notification</span> button on any service to record the received amount.
            </p>
          </div>
        </div>
      )}

      {/* Workflow Stepper Card — changes based on selected service */}
      <div className="bg-card rounded-2xl border p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold text-foreground">{activeCategory} Workflow</h2>
            {isPrimary && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                Primary
              </span>
            )}
            {noServiceWorkflow && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-medium">
                Uses primary workflow
              </span>
            )}
            {isServiceOwnWorkflow && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 font-medium">
                {selectedService!.serviceName}
              </span>
            )}
          </div>
          {selectedService && (
            <button
              onClick={() => setSelectedIdx(null)}
              className="text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              Show primary workflow
            </button>
          )}
        </div>
        <WorkflowStepper
          category={activeCategory}
          currentStatus={activeStatus}
          isAdmin={isAdmin}
          allowedNext={activeAllowed}
        />

        {/* Bottom row of process flow: status advancer on the left + Assign Expert button in the bottom-right corner */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex-1 min-w-0">
            {/* Primary workflow advancer — blocked if payment pending */}
            {isAdmin && isPrimary && allowedTransitions.length > 0 && (
              isPaymentPending ? (
                <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 rounded-xl px-4 py-3">
                  <LockKeyhole className="w-4 h-4 shrink-0" />
                  Status advancement is locked until initial payment is confirmed.
                </div>
              ) : (
                <CandidateStatusAdvancer
                  candidateId={candidateId}
                  candidateName={candidateName}
                  currentStatus={candidateCurrentStatus}
                  allowedNext={allowedTransitions}
                />
              )
            )}
            {/* Per-service workflow advancer */}
            {isAdmin && !isPrimary && isServiceOwnWorkflow && activeAllowed.length > 0 && selectedService && (
              <ServiceStatusAdvancer
                serviceId={selectedService.id}
                serviceName={selectedService.serviceName}
                candidateId={candidateId}
                candidateName={candidateName}
                currentStatus={activeStatus}
                workflowCategory={activeCategory}
                allowedNext={activeAllowed}
              />
            )}
          </div>

          {isAdmin && (
            <Link
              href={`/sccg/assign-expert?candidateId=${encodeURIComponent(candidateId)}`}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 transition-colors"
            >
              <UserCheck className="w-3.5 h-3.5" />
              Assign Expert
            </Link>
          )}
        </div>
      </div>

      {/* Single Services Table */}
      <div className="bg-card rounded-2xl border overflow-hidden">
        <div className="px-6 py-4 border-b flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-muted-foreground" />
            <h2 className="font-semibold text-foreground">Services ({services.length})</h2>
          </div>
          <span className="text-xs text-muted-foreground hidden sm:inline">Click row to view workflow · Use Payment Notification to record payments</span>
        </div>
        {services.length === 0 ? (
          <div className="p-6 text-center text-muted-foreground text-sm">
            No services registered yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full min-w-[500px] text-sm">
            <thead>
              <tr className="bg-muted/30">
                <th className="text-left px-4 py-2 font-medium text-muted-foreground">Service</th>
                <th className="text-left px-4 py-2 font-medium text-muted-foreground">Workflow</th>
                <th className="text-left px-4 py-2 font-medium text-muted-foreground">Status</th>
                <th className="text-right px-4 py-2 font-medium text-muted-foreground">Qty</th>
                <th className="text-right px-4 py-2 font-medium text-muted-foreground">Total</th>
                <th className="text-right px-4 py-2 font-medium text-muted-foreground">Payment</th>
                <th className="text-right px-4 py-2 font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {services.map((s, idx) => {
                const isActive = selectedIdx === idx;
                const svcCat = s.workflowCategory || candidateWorkflowCategory;
                return (
                  <tr
                    key={s.id}
                    onClick={() => setSelectedIdx(isActive ? null : idx)}
                    className={`cursor-pointer transition-colors ${
                      isActive
                        ? "bg-primary/5 border-l-2 border-l-primary"
                        : "hover:bg-muted/30"
                    }`}
                  >
                    <td className="px-4 py-3">
                      <span className="font-medium">{s.serviceName}</span>
                      <span className="text-muted-foreground ml-2 text-xs capitalize">
                        {s.packageType.replace(/-/g, " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-primary/10 text-primary">
                        {svcCat}
                      </span>
                      {!s.workflowCategory && (
                        <span className="ml-1 text-[10px] text-muted-foreground">(inherited)</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                        {formatStatusLabel(s.currentStatus || "REGISTERED")}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">{s.quantity}</td>
                    <td className="px-4 py-3 text-right font-medium">
                      {formattedPrices[s.id] ?? `€${s.totalPrice.toFixed(2)}`}
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => setPaymentModal(s)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400 dark:hover:bg-emerald-900/50 transition-colors whitespace-nowrap border border-emerald-200 dark:border-emerald-800"
                      >
                        <Banknote className="w-3.5 h-3.5" />
                        Payment
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditService(s)}
                          title="Edit Service"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 dark:hover:bg-blue-900/50 transition-colors border border-blue-200 dark:border-blue-800"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeletingService(s);
                            setDeleteError(null);
                          }}
                          title="Delete Service"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-900/50 transition-colors border border-red-200 dark:border-red-800"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        )}
        {services.length > 0 && (
          <div className="px-4 py-2 text-[11px] text-muted-foreground border-t bg-muted/20">
            Click a service row to view its workflow progress
          </div>
        )}
      </div>

      {/* Payment & Account Status */}
      <div className="bg-card rounded-2xl border p-6 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-muted-foreground" />
            <h2 className="font-semibold text-foreground">Payment & Account Status</h2>
            {serviceUnlocked && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" /> Special Approval
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <button
                onClick={toggleSpecialApproval}
                disabled={unlockPending}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 ${
                  serviceUnlocked
                    ? "bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400"
                    : "bg-indigo-600 text-white hover:bg-indigo-700"
                }`}
                title="Unlock service start without payment (admin override)"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {serviceUnlocked ? "Revoke Approval" : "Special Approval"}
              </button>
            )}
            <button
              onClick={() => setAccountPaymentOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
            >
              <Banknote className="w-3.5 h-3.5" />
              Add Payment
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Total Fee</p>
            <p className="font-semibold text-foreground">{totalServiceFee}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Required Deposit</p>
            <p className="font-semibold text-foreground">{depositAmount}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Partner Share ({marginPercentage}%)</p>
            <p className="font-semibold text-green-600 dark:text-green-400">{partnerShare}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">SCCG Share</p>
            <p className="font-semibold text-foreground">{sccgShare}</p>
          </div>
        </div>
        {/* Payment progress bar */}
        {totalServiceFeeRaw > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Amount Paid</span>
              <span className="font-semibold text-foreground">€{localPaidAmount.toFixed(2)} / €{totalServiceFeeRaw.toFixed(2)}</span>
            </div>
            <div className="h-2 bg-muted rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                style={{ width: `${Math.min(100, (localPaidAmount / totalServiceFeeRaw) * 100).toFixed(1)}%` }}
              />
            </div>
            {depositRequired > 0 && localPaidAmount < depositRequired && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                Required deposit: €{depositRequired.toFixed(2)} · Remaining: €{Math.max(0, depositRequired - localPaidAmount).toFixed(2)}
              </p>
            )}
          </div>
        )}
        <div className="flex items-center gap-2 pt-1">
          <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${paymentStatusStyle}`}>
            {localPaymentStatus.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
          </span>
          {localPaymentStatus === "pending" && (
            <span className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
              <AlertCircle className="w-3 h-3" />
              Awaiting initial payment — use Payment Notification button to record
            </span>
          )}
          {localPaymentStatus === "deposit-paid" && (
            <span className="text-xs text-muted-foreground">
              Deposit received — remaining balance due before completion
            </span>
          )}
          {localPaymentStatus === "fully-paid" && (
            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              Full payment received
            </span>
          )}
        </div>
      </div>

      {/* Payment Notification Modal */}
      {paymentModal && (
        <PaymentNotificationModal
          candidateId={candidateId}
          candidateName={candidateName}
          serviceId={paymentModal.id}
          serviceName={paymentModal.serviceName}
          serviceTotal={paymentModal.totalPrice}
          depositRequired={depositRequired}
          alreadyPaid={localPaidAmount}
          totalServiceFee={totalServiceFeeRaw}
          secondaryCurrency={secondaryCurrency}
          exchangeRate={exchangeRate}
          onClose={() => setPaymentModal(null)}
          onSuccess={handlePaymentSuccess}
        />
      )}

      {/* Account-level Add Payment Modal */}
      {accountPaymentOpen && (
        <PaymentNotificationModal
          candidateId={candidateId}
          candidateName={candidateName}
          serviceName="Account Payment"
          serviceTotal={totalServiceFeeRaw}
          depositRequired={depositRequired}
          alreadyPaid={localPaidAmount}
          totalServiceFee={totalServiceFeeRaw}
          secondaryCurrency={secondaryCurrency}
          exchangeRate={exchangeRate}
          onClose={() => setAccountPaymentOpen(false)}
          onSuccess={handlePaymentSuccess}
        />
      )}

      {/* Edit Service Modal */}
      {editingService && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-background rounded-2xl shadow-2xl w-full max-w-lg border overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <div className="flex items-center gap-2">
                <Pencil className="w-5 h-5 text-blue-600" />
                <h2 className="font-semibold text-foreground">Edit Registered Service</h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingService(null)}
                disabled={isMutating}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {editError && (
                <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl px-4 py-3">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Service Name
                </label>
                <input
                  type="text"
                  value={editServiceName}
                  onChange={(e) => setEditServiceName(e.target.value)}
                  className="w-full rounded-xl border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">
                    Workflow Category
                  </label>
                  <select
                    value={editWorkflowCategory}
                    onChange={(e) => setEditWorkflowCategory(e.target.value as WorkflowCategory)}
                    className="w-full rounded-xl border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    {WORKFLOW_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">
                    Package Type
                  </label>
                  <select
                    value={editPackageType}
                    onChange={(e) =>
                      setEditPackageType(
                        e.target.value as "all-inclusive" | "premium-bundle" | "add-on"
                      )
                    }
                    className="w-full rounded-xl border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    <option value="all-inclusive">All-Inclusive</option>
                    <option value="premium-bundle">Premium Bundle</option>
                    <option value="add-on">Add-On</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">
                    Quantity
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={editQuantity}
                    onChange={(e) => setEditQuantity(e.target.value)}
                    className="w-full rounded-xl border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">
                    Unit Price (€)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editBasePrice}
                    onChange={(e) => setEditBasePrice(e.target.value)}
                    className="w-full rounded-xl border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
              </div>

              {/* Optional Discount Box */}
              <div className="rounded-xl border bg-muted/20 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">Service Discount</span>
                  <div className="inline-flex rounded-lg border bg-background p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setEditDiscountType("none");
                        setEditDiscountValue("");
                      }}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                        editDiscountType === "none"
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      None
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditDiscountType("percent")}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors ${
                        editDiscountType === "percent"
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Percent className="w-3 h-3" /> %
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditDiscountType("amount")}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors ${
                        editDiscountType === "amount"
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Euro className="w-3 h-3" /> Amount
                    </button>
                  </div>
                </div>

                {editDiscountType !== "none" && (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={editDiscountType === "percent" ? 100 : editSubtotal}
                      step="0.01"
                      placeholder={
                        editDiscountType === "percent"
                          ? "Discount percentage (e.g. 10)"
                          : "Discount amount in EUR (e.g. 50)"
                      }
                      value={editDiscountValue}
                      onChange={(e) => setEditDiscountValue(e.target.value)}
                      className="w-full rounded-xl border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </div>
                )}

                <div className="pt-1 border-t flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">
                    Subtotal: €{editSubtotal.toFixed(2)}
                    {editDiscountEur > 0 && (
                      <span className="text-emerald-600 dark:text-emerald-400 ml-2">
                        (−€{editDiscountEur.toFixed(2)} discount)
                      </span>
                    )}
                  </span>
                  <span className="font-bold text-sm text-foreground">
                    Final Total: €{editFinalTotal.toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingService(null)}
                  disabled={isMutating}
                  className="px-4 py-2 rounded-xl border text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveServiceEdit}
                  disabled={isMutating}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
                >
                  {isMutating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Service Confirmation Modal */}
      {deletingService && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-background rounded-2xl shadow-2xl w-full max-w-md border overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <div className="flex items-center gap-2">
                <Trash2 className="w-5 h-5 text-red-600" />
                <h2 className="font-semibold text-foreground">Delete Registered Service</h2>
              </div>
              <button
                type="button"
                onClick={() => setDeletingService(null)}
                disabled={isMutating}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {deleteError && (
                <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl px-4 py-3">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{deleteError}</span>
                </div>
              )}

              <p className="text-sm text-muted-foreground">
                Are you sure you want to remove{" "}
                <span className="font-semibold text-foreground">{deletingService.serviceName}</span>{" "}
                (€{deletingService.totalPrice.toFixed(2)}) from{" "}
                <span className="font-semibold text-foreground">{candidateName}</span>?
              </p>
              <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl px-3.5 py-2.5">
                The candidate&apos;s total service fee, required deposit, and revenue shares will be automatically recalculated.
              </p>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeletingService(null)}
                  disabled={isMutating}
                  className="px-4 py-2 rounded-xl border text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteService}
                  disabled={isMutating}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors disabled:opacity-50"
                >
                  {isMutating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Delete Service
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
