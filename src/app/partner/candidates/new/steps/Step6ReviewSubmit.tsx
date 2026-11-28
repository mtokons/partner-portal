"use client";

import { useState, useTransition } from "react";
import type { PartnerMargin } from "@/types";
import type { WizardState, SelectedService } from "../WizardShell";
import { finalizeRegistrationAction, addServiceOrderAction } from "../../actions";

interface Step6ReviewSubmitProps {
  state: WizardState;
  partnerMargin?: PartnerMargin;
  partnerMarginPercentage?: PartnerMargin;
  partnerId?: string;
  onDone?: (result: { candidateId: string; submissionId?: string }) => void;
  onBack: () => void;
  onReset?: () => void;
  isAddingOrderOnly?: boolean;
  basePath?: string;
  secondaryCurrency?: string;
  exchangeRate?: number;
}

const CSYM: Record<string, string> = {
  EUR: "€", BDT: "৳", INR: "₹", USD: "$", GBP: "£",
  AED: "د.إ", SAR: "﷼", MYR: "RM", PKR: "₨", TRY: "₺",
};

export function Step6ReviewSubmit({
  state,
  onDone,
  onBack,
  secondaryCurrency = "EUR",
  exchangeRate = 1,
}: Step6ReviewSubmitProps) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const { personalInfo: p, financialSplit: f } = state;
  const isExisting = !!state.existingCandidateId;
  const showSec = secondaryCurrency !== "EUR" && exchangeRate > 1;
  const secSym = CSYM[secondaryCurrency] || secondaryCurrency;
  const fmtSec = (eur: number) => `${secSym}${Math.round(eur * exchangeRate).toLocaleString()}`;

  const effectivePaidNow =
    state.paymentOption === "pay-now"
      ? state.paidAmount !== undefined
        ? state.paidAmount
        : f?.depositAmount ?? 0
      : 0;
  const remainingDue = Math.max(0, Math.round(((f?.totalServiceFee ?? 0) - effectivePaidNow) * 100) / 100);

  function handleSubmit() {
    setError(null);
    startTransition(async () => {
      if (isExisting) {
        const res = await addServiceOrderAction(state.existingCandidateId!, {
          selectedServices: state.selectedServices.map((s) => ({
            servicePricingId: s.servicePricingId,
            serviceName: s.serviceName,
            packageType: s.packageType,
            basePrice: s.basePrice,
            quantity: s.quantity,
            initialPaymentAmount: s.initialPaymentAmount,
          })),
          workflowCategory: p.workflowCategory,
          paymentOption: state.paymentOption,
          paymentPlan: state.paymentPlan,
          paidAmount: effectivePaidNow,
          paymentNote: state.paymentNote,
          paymentMethod: state.paymentMethod,
          paymentReference: state.paymentReference,
          paymentDate: state.paymentDate,
          discountType: state.discountType,
          discountValue: state.discountValue,
          selectedPartnerId: state.selectedPartnerId,
        });

        if (res.success && res.candidateId) {
          onDone?.({
            candidateId: res.candidateId,
            submissionId: res.submissionId || res.serviceOrderId,
          });
        } else {
          setError(res.error ?? "Submission failed.");
        }
      } else {
        const res = await finalizeRegistrationAction({
          personalInfo: p,
          selectedServices: state.selectedServices.map((s) => ({
            servicePricingId: s.servicePricingId,
            serviceName: s.serviceName,
            packageType: s.packageType,
            basePrice: s.basePrice,
            quantity: s.quantity,
            initialPaymentAmount: s.initialPaymentAmount,
          })),
          paymentOption: state.paymentOption,
          paymentPlan: state.paymentPlan,
          paidAmount: effectivePaidNow,
          paymentNote: state.paymentNote,
          paymentMethod: state.paymentMethod,
          paymentReference: state.paymentReference,
          paymentDate: state.paymentDate,
          discountType: state.discountType,
          discountValue: state.discountValue,
          selectedPartnerId: state.selectedPartnerId,
          uploadedDocuments: state.uploadedDocuments,
        });

        if (res.success && res.candidateId) {
          onDone?.({
            candidateId: res.candidateId,
            submissionId: res.submissionId || res.serviceOrderId,
          });
        } else {
          setError(res.error ?? "Submission failed.");
        }
      }
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Review & Submit</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Verify all details, discount deduction, and payment checkout before final submission.
        </p>
      </div>

      {/* Personal Info Summary */}
      <Section title="Personal Information">
        <Grid>
          <Field label="Full Name" value={p.fullName} />
          <Field label="Email" value={p.email} />
          <Field label="Phone" value={p.phone} />
          <Field label="Nationality" value={p.nationality} />
          <Field label="Country" value={p.country} />
          <Field label="Date of Birth" value={p.dateOfBirth || "—"} />
          <Field label="Passport" value={p.passportNumber || "—"} />
          <Field label="Candidate Type" value={p.candidateType || "—"} />
          <Field label="Workflow Category" value={p.workflowCategory} />
        </Grid>
      </Section>

      {/* Selected Services */}
      <Section title="Selected Services">
        <ul className="text-sm space-y-1">
          {state.selectedServices.map((s: SelectedService) => (
            <li key={s.servicePricingId} className="flex justify-between">
              <span>
                {s.serviceName} × {s.quantity}
              </span>
              <span className="font-medium">
                €{(s.basePrice * s.quantity).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                {showSec && (
                  <span className="text-xs font-normal text-muted-foreground ml-1">
                    (≈ {fmtSec(s.basePrice * s.quantity)})
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      {/* Financial Split & Discount */}
      {f && (
        <Section title="Financial Summary & Discount">
          <Grid>
            <Field
              label="Subtotal"
              value={`€${f.subtotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}${showSec ? ` (≈ ${fmtSec(f.subtotal)})` : ""}`}
            />
            <Field
              label="Discount Deducted"
              value={
                f.discountAmount > 0
                  ? `−€${f.discountAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })} (${
                      f.discountType === "percent" ? `${f.discountValue}%` : "Direct"
                    })`
                  : "None (€0.00)"
              }
            />
            <Field
              label="Net Total Value"
              value={`€${f.totalServiceFee.toLocaleString("en-US", { minimumFractionDigits: 2 })}${showSec ? ` (≈ ${fmtSec(f.totalServiceFee)})` : ""}`}
            />
            <Field
              label={`SCCG Share (${100 - f.marginPercentage}%)`}
              value={`€${f.sccgShare.toLocaleString("en-US", { minimumFractionDigits: 2 })}${showSec ? ` (≈ ${fmtSec(f.sccgShare)})` : ""}`}
            />
            <Field
              label={`Partner Share (${f.marginPercentage}%)`}
              value={`€${f.partnerShare.toLocaleString("en-US", { minimumFractionDigits: 2 })}${showSec ? ` (≈ ${fmtSec(f.partnerShare)})` : ""}`}
            />
            <Field
              label="Required Deposit"
              value={`€${f.depositAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}${showSec ? ` (≈ ${fmtSec(f.depositAmount)})` : ""}`}
            />
          </Grid>
        </Section>
      )}

      {/* Payment Checkout Summary */}
      <Section title="Payment Checkout">
        <Grid>
          <Field
            label="Checkout Option"
            value={
              state.paymentOption === "pay-now"
                ? `Pay Now (${
                    state.paymentPlan === "full"
                      ? "100% Full Payment"
                      : state.paymentPlan === "custom"
                      ? "Custom Partial Payment"
                      : "Initial Deposit"
                  })`
                : "Pay Later (Invoice Only)"
            }
          />
          <Field
            label="Amount Paid Now"
            value={`€${effectivePaidNow.toLocaleString("en-US", { minimumFractionDigits: 2 })}${
              showSec && effectivePaidNow > 0 ? ` (≈ ${fmtSec(effectivePaidNow)})` : ""
            }`}
          />
          <Field
            label="Remaining Due"
            value={`€${remainingDue.toLocaleString("en-US", { minimumFractionDigits: 2 })}${
              showSec && remainingDue > 0 ? ` (≈ ${fmtSec(remainingDue)})` : ""
            }`}
          />
          <Field label="Payment Method" value={String(state.paymentMethod ?? "—")} />
          <Field label="Reference / TrxID" value={state.paymentReference || "—"} />
          {state.paymentNote && <Field label="Checkout Note" value={state.paymentNote} />}
        </Grid>
      </Section>

      {/* Error */}
      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-sm">
          {error}
        </div>
      )}

      {/* Navigation */}
      <div className="flex justify-between pt-2">
        <button
          type="button"
          onClick={onBack}
          disabled={isPending}
          className="px-4 py-2 rounded-xl border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50"
        >
          ← Back
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={isPending}
          className="px-6 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors disabled:opacity-50"
        >
          {isPending
            ? isExisting
              ? "Adding Service Order…"
              : "Submitting…"
            : isExisting
            ? "Confirm & Add Service Order"
            : "Submit Registration ✓"}
        </button>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="p-4 rounded-xl border space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      {children}
    </div>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">{children}</div>;
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="text-muted-foreground">{label}:</span>{" "}
      <span className="font-medium">{value}</span>
    </div>
  );
}
