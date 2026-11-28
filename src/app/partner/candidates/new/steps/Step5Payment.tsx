"use client";

import { useState, useEffect } from "react";
import {
  Copy,
  Check,
  CreditCard,
  Landmark,
  Smartphone,
  Banknote,
  ShieldCheck,
  Clock,
  CheckCircle2,
  Receipt,
  Sparkles,
} from "lucide-react";
import PaymentGateway from "@/app/marketplace/checkout/PaymentGateway";
import type { FinancialSplitResult } from "@/lib/engine/financial-split";
import type { PartnerPaymentData } from "@/app/partner/settings/actions";
import type { WizardState } from "../WizardShell";

export type PaymentPlanType = "full" | "deposit" | "custom";

export type CheckoutPaymentMethod =
  | "PayPal"
  | "Bank Transfer"
  | "bKash"
  | "Nagad"
  | "Online Payment"
  | "Cash"
  | string;

export interface PartnerPaymentSettings {
  bkashNumber?: string;
  bkashAccountType?: "Personal" | "Merchant" | "Agent";
  nagadNumber?: string;
  nagadAccountType?: "Personal" | "Merchant" | "Agent";
  bankAccountHolder?: string;
  bankName?: string;
  iban?: string;
  bic?: string;
  paymentNotes?: string;
}

interface Step5PaymentProps {
  depositAmount: number;
  totalServiceFee?: number;
  financialSplit?: FinancialSplitResult | null;
  paymentMethod: CheckoutPaymentMethod;
  paymentReference: string;
  paymentOption?: "pay-now" | "pay-later";
  paymentPlan?: PaymentPlanType;
  paidAmount?: number;
  paymentNote?: string;
  onChange: (patch: Partial<WizardState>) => void;
  onNext: () => void;
  onBack: () => void;
  partnerPaymentSettings?: PartnerPaymentSettings;
  partnerPaymentInfo?: PartnerPaymentData;
  secondaryCurrency?: string;
  exchangeRate?: number;
}

const CSYM: Record<string, string> = {
  EUR: "€", BDT: "৳", INR: "₹", USD: "$", GBP: "£",
  AED: "د.إ", SAR: "﷼", MYR: "RM", PKR: "₨", TRY: "₺",
};

const PAYMENT_METHODS: Array<{
  value: CheckoutPaymentMethod;
  label: string;
  subtitle: string;
  badge?: string;
}> = [
  {
    value: "PayPal",
    label: "PayPal (Euro Transfer)",
    subtitle: "International EUR transfer to SCCG Germany",
    badge: "EUR",
  },
  {
    value: "Bank Transfer",
    label: "Bank Transfer",
    subtitle: "The City Bank Ltd. / SEPA / Local Bank Transfer",
    badge: "EUR / BDT",
  },
  {
    value: "bKash",
    label: "bKash Mobile Banking",
    subtitle: "Instant BDT Send Money / Payment",
    badge: "BDT",
  },
  {
    value: "Nagad",
    label: "Nagad Mobile Banking",
    subtitle: "Instant BDT Send Money / Payment",
    badge: "BDT",
  },
  {
    value: "Online Payment",
    label: "Online Checkout Gateway",
    subtitle: "Interactive gateway for bKash, Nagad & City Bank",
    badge: "Instant",
  },
  {
    value: "Cash",
    label: "Cash / Office Receipt",
    subtitle: "Direct cash collection at office counter",
    badge: "Cash",
  },
];

export function Step5Payment({
  depositAmount,
  totalServiceFee,
  financialSplit,
  paymentMethod,
  paymentReference,
  paymentOption = "pay-now",
  paymentPlan = "deposit",
  paidAmount,
  paymentNote = "",
  onChange,
  onNext,
  onBack,
  partnerPaymentSettings,
  partnerPaymentInfo,
  secondaryCurrency = "BDT",
  exchangeRate = 140.2,
}: Step5PaymentProps) {
  const effectiveSettings = partnerPaymentSettings ?? (partnerPaymentInfo
    ? {
        bkashNumber: partnerPaymentInfo.bkashNumber,
        bkashAccountType: "Personal" as const,
        nagadNumber: partnerPaymentInfo.nagadNumber,
        nagadAccountType: "Personal" as const,
        bankAccountHolder: partnerPaymentInfo.accountHolderName,
        bankName: partnerPaymentInfo.bankName,
        iban: partnerPaymentInfo.iban || partnerPaymentInfo.accountNumber,
        bic: partnerPaymentInfo.bic,
        paymentNotes: partnerPaymentInfo.paymentNote,
      }
    : undefined);

  const netTotal = totalServiceFee ?? financialSplit?.totalServiceFee ?? depositAmount;
  const subtotal = financialSplit?.subtotal ?? netTotal;
  const discountAmount = financialSplit?.discountAmount ?? 0;
  const reqDeposit = Math.min(netTotal, depositAmount || netTotal);

  const [customAmountStr, setCustomAmountStr] = useState<string>(
    paidAmount !== undefined ? String(paidAmount) : String(reqDeposit)
  );
  const [showGatewayModal, setShowGatewayModal] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const effectiveRate = exchangeRate && exchangeRate > 1 ? exchangeRate : 140.2;
  const showSec = (secondaryCurrency && secondaryCurrency !== "EUR") || effectiveRate > 1;
  const secCode = secondaryCurrency && secondaryCurrency !== "EUR" ? secondaryCurrency : "BDT";
  const secSym = CSYM[secCode] || "৳";
  const fmtSec = (eur: number) => `${secSym}${Math.round(eur * effectiveRate).toLocaleString()}`;

  // Compute active payable amount based on paymentOption and paymentPlan
  const activePayableEur = (() => {
    if (paymentOption === "pay-later") return 0;
    if (paymentPlan === "full") return netTotal;
    if (paymentPlan === "deposit") return reqDeposit;
    const parsed = parseFloat(customAmountStr.replace(",", "."));
    return Number.isFinite(parsed) && parsed >= 0 ? Math.min(netTotal, Math.round(parsed * 100) / 100) : reqDeposit;
  })();

  useEffect(() => {
    if (paymentOption === "pay-later") {
      if (paidAmount !== 0) onChange({ paidAmount: 0 });
    } else if (paidAmount !== activePayableEur) {
      onChange({ paidAmount: activePayableEur });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentOption, paymentPlan, activePayableEur]);

  function copyText(key: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  const remainingDueEur = Math.max(0, Math.round((netTotal - activePayableEur) * 100) / 100);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Payment Checkout</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Complete the payment checkout now or reserve the service order for later payment.
        </p>
      </div>

      {/* Checkout Financial Breakdown Banner */}
      <div className="p-4 rounded-2xl border bg-muted/20 space-y-2.5">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Gross Service Value (Subtotal)</span>
          <span>€{subtotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
        </div>
        {discountAmount > 0 && (
          <div className="flex items-center justify-between text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <span>
              Discount Applied{" "}
              {financialSplit?.discountType === "percent" && financialSplit?.discountValue
                ? `(${financialSplit.discountValue}%)`
                : "(Direct Deduction)"}
            </span>
            <span>−€{discountAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
          </div>
        )}
        <div className="flex items-center justify-between pt-2 border-t text-sm font-semibold">
          <span>Net Total Service Fee</span>
          <div className="text-right">
            <span className="text-base font-bold text-foreground">
              €{netTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </span>
            {showSec && (
              <span className="block text-xs font-normal text-muted-foreground">
                ≈ {fmtSec(netTotal)} {secCode}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Step 1: Payment Timing — Pay Now vs Pay Later */}
      <div className="space-y-2">
        <label className="block text-sm font-medium">1. Checkout Timing</label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() =>
              onChange({
                paymentOption: "pay-now",
                paymentPlan: paymentPlan || "deposit",
              })
            }
            className={`p-4 rounded-xl border text-left transition-all ${
              paymentOption === "pay-now"
                ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                : "hover:border-primary/40"
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2
                className={`w-4 h-4 ${
                  paymentOption === "pay-now" ? "text-primary" : "text-muted-foreground"
                }`}
              />
              <span className="text-sm font-semibold">Pay Now (Checkout)</span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Record full payment, required deposit, or custom installment right now.
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              onChange({
                paymentOption: "pay-later",
                paymentReference: "PAY-LATER",
                paidAmount: 0,
              })
            }
            className={`p-4 rounded-xl border text-left transition-all ${
              paymentOption === "pay-later"
                ? "border-amber-500 bg-amber-50/50 dark:bg-amber-950/20 ring-2 ring-amber-500/20"
                : "hover:border-amber-400/40"
            }`}
          >
            <div className="flex items-center gap-2">
              <Clock
                className={`w-4 h-4 ${
                  paymentOption === "pay-later" ? "text-amber-600" : "text-muted-foreground"
                }`}
              />
              <span className="text-sm font-semibold">Pay Later (Invoice / Due)</span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Register the service order with pending payment status and collect payment later.
            </p>
          </button>
        </div>
      </div>

      {paymentOption === "pay-now" ? (
        <>
          {/* Step 2: Payment Plan (Full / Required Deposit / Custom Amount) */}
          <div className="space-y-3">
            <label className="block text-sm font-medium">2. Select Checkout Amount</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => onChange({ paymentPlan: "full", paidAmount: netTotal })}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  paymentPlan === "full"
                    ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                    : "hover:border-primary/40"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                    Full Payment (100%)
                  </span>
                </div>
                <p className="text-lg font-bold mt-1">
                  €{netTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </p>
                {showSec && (
                  <p className="text-xs text-muted-foreground">≈ {fmtSec(netTotal)}</p>
                )}
              </button>

              <button
                type="button"
                onClick={() => onChange({ paymentPlan: "deposit", paidAmount: reqDeposit })}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  paymentPlan === "deposit"
                    ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                    : "hover:border-primary/40"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    Initial Deposit
                  </span>
                </div>
                <p className="text-lg font-bold mt-1">
                  €{reqDeposit.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </p>
                {showSec && (
                  <p className="text-xs text-muted-foreground">≈ {fmtSec(reqDeposit)}</p>
                )}
              </button>

              <button
                type="button"
                onClick={() => onChange({ paymentPlan: "custom" })}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  paymentPlan === "custom"
                    ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                    : "hover:border-primary/40"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    Custom / Partial
                  </span>
                </div>
                <p className="text-sm font-semibold mt-1 text-foreground">Enter Custom €</p>
                <p className="text-xs text-muted-foreground mt-0.5">Flexible installment</p>
              </button>
            </div>

            {paymentPlan === "custom" && (
              <div className="p-3.5 rounded-xl border bg-background flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1">
                  <label className="block text-xs font-medium text-muted-foreground mb-1">
                    Custom Amount Paying Now (EUR)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                      €
                    </span>
                    <input
                      type="number"
                      min="0"
                      max={netTotal}
                      step="0.01"
                      value={customAmountStr}
                      onChange={(e) => {
                        setCustomAmountStr(e.target.value);
                        const val = parseFloat(e.target.value.replace(",", "."));
                        onChange({
                          paidAmount: Number.isFinite(val) ? Math.min(netTotal, Math.max(0, val)) : 0,
                        });
                      }}
                      className="w-full pl-8 pr-4 py-2 rounded-xl border bg-background text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary/20"
                    />
                  </div>
                </div>
                {showSec && (
                  <div className="sm:text-right">
                    <p className="text-xs text-muted-foreground">Converted Equivalent</p>
                    <p className="text-base font-bold text-primary">
                      {fmtSec(activePayableEur)} {secCode}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Payable Now & Remaining Balance Summary Bar */}
            <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                  Amount Due at Checkout Now
                </p>
                <p className="text-2xl font-bold text-blue-700 dark:text-blue-300 mt-0.5">
                  €{activePayableEur.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  {showSec && (
                    <span className="text-sm font-medium text-blue-500 ml-2">
                      (≈ {fmtSec(activePayableEur)} {secCode})
                    </span>
                  )}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-blue-600/80 dark:text-blue-400/80">Remaining Balance After Checkout</p>
                <p className="text-sm font-bold text-blue-800 dark:text-blue-200">
                  €{remainingDueEur.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  {showSec && ` (≈ ${fmtSec(remainingDueEur)})`}
                </p>
              </div>
            </div>
          </div>

          {/* Step 3: Payment Method Selection */}
          <div className="space-y-3">
            <label className="block text-sm font-medium">
              3. Payment Channel <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {PAYMENT_METHODS.map((pm) => {
                const isSelected = paymentMethod === pm.value;
                return (
                  <button
                    key={pm.value}
                    type="button"
                    onClick={() => {
                      const nextRef = paymentReference === "PAY-LATER" ? "" : paymentReference;
                      onChange({ paymentMethod: pm.value, paymentReference: nextRef });
                    }}
                    className={`p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between ${
                      isSelected
                        ? "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-xs"
                        : "hover:border-primary/40 bg-background"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{pm.label}</span>
                      {pm.badge && (
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                            isSelected
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {pm.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">{pm.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 4: Channel-Specific Checkout Details */}
          {paymentMethod === "PayPal" && (
            <div className="p-4 rounded-xl border bg-blue-50/40 dark:bg-blue-950/20 space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-foreground flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-blue-600" />
                  PayPal Euro Checkout Details
                </p>
                <button
                  type="button"
                  onClick={() => copyText("paypal", "mhasnainn@hotmail.com")}
                  className="text-xs px-2.5 py-1 rounded-lg border bg-background hover:bg-muted flex items-center gap-1 font-medium"
                >
                  {copiedKey === "paypal" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === "paypal" ? "Copied" : "Copy Email"}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-background border">
                  <span className="text-muted-foreground block">PayPal Account Email</span>
                  <span className="font-mono font-bold text-sm">mhasnainn@hotmail.com</span>
                </div>
                <div className="p-2.5 rounded-lg bg-background border">
                  <span className="text-muted-foreground block">Recipient & Currency</span>
                  <span className="font-semibold">Md Hasnain (SCCG Germany) · EUR (€)</span>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Send <strong>€{activePayableEur.toLocaleString("en-US", { minimumFractionDigits: 2 })} EUR</strong> via PayPal and paste the PayPal Transaction ID below.
              </p>
            </div>
          )}

          {paymentMethod === "Bank Transfer" && (
            <div className="p-4 rounded-xl border bg-muted/30 space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-foreground flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-primary" />
                  Bank Transfer Account Details
                </p>
                <button
                  type="button"
                  onClick={() => copyText("bank", "2303620513001")}
                  className="text-xs px-2.5 py-1 rounded-lg border bg-background hover:bg-muted flex items-center gap-1 font-medium"
                >
                  {copiedKey === "bank" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === "bank" ? "Copied A/C" : "Copy A/C No"}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-background border space-y-1">
                  <p className="font-semibold text-primary">SCCG Official Bank (Bangladesh)</p>
                  <p><span className="text-muted-foreground">Bank:</span> <strong>The City Bank Ltd.</strong></p>
                  <p><span className="text-muted-foreground">Account Name:</span> <strong>Md Hasnain</strong></p>
                  <p><span className="text-muted-foreground">Account No:</span> <strong className="font-mono">2303620513001</strong></p>
                  <p><span className="text-muted-foreground">Routing No:</span> <strong className="font-mono">225130834</strong></p>
                </div>
                {effectiveSettings?.bankName || effectiveSettings?.iban ? (
                  <div className="p-2.5 rounded-lg bg-background border space-y-1">
                    <p className="font-semibold text-foreground">Partner Bank Account</p>
                    {effectiveSettings.bankAccountHolder && (
                      <p><span className="text-muted-foreground">Account Holder:</span> {effectiveSettings.bankAccountHolder}</p>
                    )}
                    {effectiveSettings.bankName && (
                      <p><span className="text-muted-foreground">Bank:</span> {effectiveSettings.bankName}</p>
                    )}
                    {effectiveSettings.iban && (
                      <p><span className="text-muted-foreground">IBAN / A/C:</span> <span className="font-mono">{effectiveSettings.iban}</span></p>
                    )}
                    {effectiveSettings.bic && (
                      <p><span className="text-muted-foreground">BIC / Routing:</span> <span className="font-mono">{effectiveSettings.bic}</span></p>
                    )}
                  </div>
                ) : (
                  <div className="p-2.5 rounded-lg bg-background border flex flex-col justify-center">
                    <span className="text-muted-foreground">Payable Equivalent (BDT)</span>
                    <span className="text-base font-bold text-primary mt-0.5">
                      {fmtSec(activePayableEur)} {secCode}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      (€{activePayableEur.toLocaleString("en-US", { minimumFractionDigits: 2 })} EUR @ 1€ = {effectiveRate.toFixed(2)})
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {paymentMethod === "bKash" && (
            <div className="p-4 rounded-xl border bg-pink-50/40 dark:bg-pink-950/20 space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-foreground flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-[#D12053]" />
                  bKash Checkout Details
                </p>
                <button
                  type="button"
                  onClick={() => copyText("bkash", effectiveSettings?.bkashNumber || "01835898287")}
                  className="text-xs px-2.5 py-1 rounded-lg border bg-background hover:bg-muted flex items-center gap-1 font-medium"
                >
                  {copiedKey === "bkash" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === "bkash" ? "Copied" : "Copy Number"}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-background border">
                  <span className="text-muted-foreground block">SCCG bKash Number (Personal)</span>
                  <span className="font-mono font-bold text-sm">01835898287</span>
                  <span className="block text-[11px] text-muted-foreground">Rabiul H Chawdhury</span>
                </div>
                {effectiveSettings?.bkashNumber ? (
                  <div className="p-2.5 rounded-lg bg-background border">
                    <span className="text-muted-foreground block">Partner bKash ({effectiveSettings.bkashAccountType || "Personal"})</span>
                    <span className="font-mono font-bold text-sm">{effectiveSettings.bkashNumber}</span>
                  </div>
                ) : (
                  <div className="p-2.5 rounded-lg bg-background border">
                    <span className="text-muted-foreground block">Amount in BDT</span>
                    <span className="font-bold text-sm text-[#D12053]">{fmtSec(activePayableEur)} BDT</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {paymentMethod === "Nagad" && (
            <div className="p-4 rounded-xl border bg-orange-50/40 dark:bg-orange-950/20 space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-foreground flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-[#F7941D]" />
                  Nagad Checkout Details
                </p>
                <button
                  type="button"
                  onClick={() => copyText("nagad", effectiveSettings?.nagadNumber || "01835898287")}
                  className="text-xs px-2.5 py-1 rounded-lg border bg-background hover:bg-muted flex items-center gap-1 font-medium"
                >
                  {copiedKey === "nagad" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === "nagad" ? "Copied" : "Copy Number"}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-background border">
                  <span className="text-muted-foreground block">SCCG Nagad Number (Personal)</span>
                  <span className="font-mono font-bold text-sm">01835898287</span>
                  <span className="block text-[11px] text-muted-foreground">Rabiul H Chawdhury</span>
                </div>
                {effectiveSettings?.nagadNumber ? (
                  <div className="p-2.5 rounded-lg bg-background border">
                    <span className="text-muted-foreground block">Partner Nagad ({effectiveSettings.nagadAccountType || "Personal"})</span>
                    <span className="font-mono font-bold text-sm">{effectiveSettings.nagadNumber}</span>
                  </div>
                ) : (
                  <div className="p-2.5 rounded-lg bg-background border">
                    <span className="text-muted-foreground block">Amount in BDT</span>
                    <span className="font-bold text-sm text-[#F7941D]">{fmtSec(activePayableEur)} BDT</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {paymentMethod === "Online Payment" && (
            <div className="p-4 rounded-xl border bg-primary/5 space-y-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-primary" />
                    SCCG Interactive Payment Gateway
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Launch the checkout terminal for instant bKash, Nagad, or City Bank verification.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGatewayModal(true)}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 flex items-center gap-1.5 shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Launch Checkout Gateway
                </button>
              </div>
            </div>
          )}

          {paymentMethod === "Cash" && (
            <div className="p-4 rounded-xl border bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <p className="font-semibold flex items-center gap-2">
                  <Banknote className="w-4 h-4 text-emerald-600" />
                  Direct Cash Payment Receipt
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      paymentReference: `CASH-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`,
                    })
                  }
                  className="text-xs px-2.5 py-1 rounded-lg border bg-background hover:bg-muted flex items-center gap-1 font-medium"
                >
                  <Receipt className="w-3.5 h-3.5" /> Generate Cash Receipt #
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Collect <strong>€{activePayableEur.toLocaleString("en-US", { minimumFractionDigits: 2 })}</strong>
                {showSec ? ` (≈ ${fmtSec(activePayableEur)} ${secCode})` : ""} in cash and enter the receipt number below.
              </p>
            </div>
          )}

          {/* Step 5: Transaction Reference & Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">
                Transaction Reference / TrxID / Receipt # <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={paymentReference === "PAY-LATER" ? "" : paymentReference}
                onChange={(e) => onChange({ paymentReference: e.target.value })}
                placeholder={
                  paymentMethod === "bKash" || paymentMethod === "Nagad"
                    ? "Enter bKash / Nagad TrxID"
                    : paymentMethod === "PayPal"
                    ? "Enter PayPal Transaction ID"
                    : "Enter Bank Reference or Receipt #"
                }
                className="w-full px-3.5 py-2 rounded-xl border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Payment Note / Remarks <span className="text-xs text-muted-foreground">(Optional)</span>
              </label>
              <input
                type="text"
                value={paymentNote}
                onChange={(e) => onChange({ paymentNote: e.target.value })}
                placeholder="e.g. Paid 1st installment via bKash..."
                className="w-full px-3.5 py-2 rounded-xl border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>
        </>
      ) : (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-1">
          <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
            Pay Later — Invoice / Pending Balance
          </p>
          <p className="text-xs text-amber-700 dark:text-amber-400">
            The service order will be created with a net total of{" "}
            <strong>€{netTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}</strong> (Required initial deposit:{" "}
            <strong>€{reqDeposit.toLocaleString("en-US", { minimumFractionDigits: 2 })}</strong>). Payment can be collected and verified later from the Candidate Profile or Invoice Portal.
          </p>
        </div>
      )}

      {/* Navigation */}
      <div className="flex justify-between pt-2">
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-xl border text-sm font-medium hover:bg-muted transition-colors"
        >
          ← Back
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={
            paymentOption === "pay-now" &&
            (!paymentReference.trim() || paymentReference === "PAY-LATER" || activePayableEur <= 0)
          }
          className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 disabled:opacity-50 transition-colors"
        >
          Review & Submit →
        </button>
      </div>

      {/* Interactive Payment Gateway Modal */}
      {showGatewayModal && (
        <PaymentGateway
          amount={activePayableEur}
          currency="EUR"
          amountBdt={Math.round(activePayableEur * effectiveRate)}
          liveRate={effectiveRate}
          onSuccess={(ref) => {
            onChange({
              paymentReference: ref,
              paidAmount: activePayableEur,
            });
            setShowGatewayModal(false);
          }}
          onClose={() => setShowGatewayModal(false)}
        />
      )}
    </div>
  );
}
