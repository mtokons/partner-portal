"use client";

import { useState, useEffect } from "react";
import { Percent, Euro, Tag, X } from "lucide-react";
import { calculateFinancialSplit, type FinancialSplitResult } from "@/lib/engine/financial-split";
import type { PartnerMargin, Partner } from "@/types";
import type { SelectedService } from "../WizardShell";

interface Step4FinancialSplitProps {
  selectedServices: SelectedService[];
  partnerMargin?: PartnerMargin;
  partnerMarginPercentage?: PartnerMargin;
  partners?: Partner[];
  availablePartners?: Array<{ id: string; companyName: string; marginPercentage?: PartnerMargin }>;
  initialPartnerId?: string;
  discountType?: "percent" | "fixed";
  discountValue?: number;
  onCalculated?: (split: FinancialSplitResult) => void;
  onNext: (
    split: FinancialSplitResult,
    selectedPartnerId?: string,
    discount?: { discountType: "percent" | "fixed"; discountValue: number }
  ) => void;
  onBack: () => void;
  secondaryCurrency?: string;
  exchangeRate?: number;
}

const CSYM: Record<string, string> = {
  EUR: "€", BDT: "৳", INR: "₹", USD: "$", GBP: "£",
  AED: "د.إ", SAR: "﷼", MYR: "RM", PKR: "₨", TRY: "₺",
};

export function Step4FinancialSplit({
  selectedServices,
  partnerMargin,
  partnerMarginPercentage,
  partners,
  availablePartners,
  initialPartnerId,
  discountType: initialDiscountType = "percent",
  discountValue: initialDiscountValue = 0,
  onCalculated,
  onNext,
  onBack,
  secondaryCurrency = "EUR",
  exchangeRate = 1,
}: Step4FinancialSplitProps) {
  const defaultMargin = partnerMargin ?? partnerMarginPercentage ?? 15;
  const [split, setSplit] = useState<FinancialSplitResult | null>(null);
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>(
    initialPartnerId && initialPartnerId !== "SCCG-DIRECT" ? initialPartnerId : ""
  );
  const [sccgSale, setSccgSale] = useState(initialPartnerId === "SCCG-DIRECT");
  const [discountType, setDiscountType] = useState<"percent" | "fixed">(initialDiscountType);
  const [discountInput, setDiscountInput] = useState<string>(
    initialDiscountValue && initialDiscountValue > 0 ? String(initialDiscountValue) : ""
  );

  const partnerList = availablePartners || partners?.map((p) => ({
    id: p.id,
    companyName: p.company ? `${p.company} (${p.name})` : p.name,
    marginPercentage: p.marginPercentage,
  }));

  const selectedPartner = partnerList?.find((p) => p.id === selectedPartnerId);
  const activeMargin = sccgSale
    ? 0
    : (selectedPartner?.marginPercentage ?? defaultMargin);

  const parsedDiscountVal = Math.max(0, parseFloat(discountInput.replace(",", ".")) || 0);

  useEffect(() => {
    const result = calculateFinancialSplit({
      services: selectedServices.map((s) => ({
        servicePricingId: s.servicePricingId,
        serviceName: s.serviceName,
        basePrice: s.basePrice,
        quantity: s.quantity,
        initialPaymentAmount: s.initialPaymentAmount,
      })),
      partnerMarginPercentage: activeMargin as PartnerMargin,
      discountType,
      discountValue: parsedDiscountVal,
    });
    setSplit(result);
    onCalculated?.(result);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedServices, activeMargin, sccgSale, discountType, parsedDiscountVal]);

  if (!split) return null;

  const showSec = secondaryCurrency !== "EUR" && exchangeRate > 1;
  const secSym = CSYM[secondaryCurrency] || secondaryCurrency;
  const fmtSec = (eur: number) => `${secSym}${Math.round(eur * exchangeRate).toLocaleString()}`;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Financial Split & Discount</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Apply any discount (percentage or direct amount) and review the automatic revenue split based on the{" "}
          <strong>{activeMargin}%</strong> partner margin.
          {showSec && <span className="ml-1">All prices in EUR ({secondaryCurrency} equivalents shown).</span>}
        </p>
      </div>

      {/* Discount Box — Percent (%) or Direct Amount (€) */}
      <div className="p-4 rounded-xl border bg-muted/20 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-primary" />
            <span className="text-sm font-semibold">Discount Box</span>
            <span className="text-xs text-muted-foreground">(Deducted from Total Value)</span>
          </div>
          <div className="inline-flex rounded-lg border bg-background p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setDiscountType("percent")}
              className={`px-3 py-1 rounded-md font-medium flex items-center gap-1 transition-all ${
                discountType === "percent"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Percent className="w-3.5 h-3.5" /> Percentage (%)
            </button>
            <button
              type="button"
              onClick={() => setDiscountType("fixed")}
              className={`px-3 py-1 rounded-md font-medium flex items-center gap-1 transition-all ${
                discountType === "fixed"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Euro className="w-3.5 h-3.5" /> Direct Amount (€)
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
              {discountType === "percent" ? "%" : "€"}
            </span>
            <input
              type="number"
              min="0"
              max={discountType === "percent" ? 100 : split.subtotal}
              step="0.01"
              value={discountInput}
              onChange={(e) => setDiscountInput(e.target.value)}
              placeholder={
                discountType === "percent"
                  ? "Enter discount percentage (e.g. 10)"
                  : "Enter direct discount amount in EUR (e.g. 250)"
              }
              className="w-full pl-9 pr-9 py-2 rounded-xl border bg-background text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
            {discountInput && (
              <button
                type="button"
                onClick={() => setDiscountInput("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Clear discount"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {discountType === "percent" ? (
            <div className="flex items-center gap-1.5">
              {[5, 10, 15, 20, 25].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setDiscountInput(String(pct))}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    parsedDiscountVal === pct
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background hover:bg-muted text-muted-foreground"
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              {[50, 100, 250, 500].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setDiscountInput(String(amt))}
                  disabled={amt > split.subtotal}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-40 ${
                    parsedDiscountVal === amt
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background hover:bg-muted text-muted-foreground"
                  }`}
                >
                  €{amt}
                </button>
              ))}
            </div>
          )}
        </div>

        {split.discountAmount > 0 && (
          <div className="flex items-center justify-between text-xs bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 px-3 py-2 rounded-lg">
            <span>
              Discount Applied:{" "}
              <strong>
                {discountType === "percent"
                  ? `${Math.min(100, parsedDiscountVal)}% off Subtotal (€${split.subtotal.toLocaleString("en-US", { minimumFractionDigits: 2 })})`
                  : `Direct Deduction of €${split.discountAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}`}
              </strong>
            </span>
            <span className="font-bold">
              −€{split.discountAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
              {showSec && ` (≈ −${fmtSec(split.discountAmount)})`}
            </span>
          </div>
        )}
      </div>

      {/* Partner Selection for Admins */}
      {partnerList && partnerList.length > 0 && (
        <div className="p-4 rounded-xl border bg-muted/30 space-y-3">
          <div className="flex items-center justify-between">
            <label className="block text-sm font-medium">Assign to Partner</label>
            <label className="inline-flex items-center gap-2 cursor-pointer text-sm">
              <input
                type="checkbox"
                checked={sccgSale}
                onChange={(e) => {
                  setSccgSale(e.target.checked);
                  if (e.target.checked) setSelectedPartnerId("");
                }}
                className="w-4 h-4 accent-primary rounded"
              />
              <span className="font-medium text-primary">SCCG Direct Sale (100%)</span>
            </label>
          </div>
          {!sccgSale && (
            <select
              value={selectedPartnerId}
              onChange={(e) => setSelectedPartnerId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border bg-background text-sm"
            >
              <option value="">-- Select Partner (Default Margin: {defaultMargin}%) --</option>
              {partnerList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.companyName}{p.marginPercentage !== undefined ? ` — ${p.marginPercentage}% Margin` : ""}
                </option>
              ))}
            </select>
          )}
          {sccgSale && (
            <p className="text-xs text-muted-foreground">
              100% of revenue goes to SCCG. No partner commission on this registration.
            </p>
          )}
        </div>
      )}

      {/* Line items table */}
      <div className="rounded-xl border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="text-left px-4 py-2.5 font-medium">Service</th>
              <th className="text-right px-4 py-2.5 font-medium">Unit Price</th>
              <th className="text-right px-4 py-2.5 font-medium">Qty</th>
              <th className="text-right px-4 py-2.5 font-medium">Line Total</th>
              <th className="text-right px-4 py-2.5 font-medium">Initial Deposit</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {split.lineItems.map((li) => (
              <tr key={li.servicePricingId}>
                <td className="px-4 py-2.5">{li.serviceName}</td>
                <td className="px-4 py-2.5 text-right">
                  €{li.basePrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </td>
                <td className="px-4 py-2.5 text-right">{li.quantity}</td>
                <td className="px-4 py-2.5 text-right font-medium">
                  €{li.lineTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  {showSec && (
                    <span className="block text-[10px] font-normal text-muted-foreground">≈ {fmtSec(li.lineTotal)}</span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-right text-blue-600 dark:text-blue-400">
                  €{li.depositAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-muted/30 border-t text-sm">
            <tr>
              <td colSpan={3} className="px-4 py-2 text-right text-muted-foreground">Subtotal</td>
              <td className="px-4 py-2 text-right font-medium">
                €{split.subtotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </td>
              <td />
            </tr>
            {split.discountAmount > 0 && (
              <tr className="text-emerald-600 dark:text-emerald-400">
                <td colSpan={3} className="px-4 py-2 text-right font-medium">
                  Discount {discountType === "percent" ? `(${Math.min(100, parsedDiscountVal)}%)` : "(Direct Amount)"}
                </td>
                <td className="px-4 py-2 text-right font-semibold">
                  −€{split.discountAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </td>
                <td />
              </tr>
            )}
            <tr className="border-t font-bold">
              <td colSpan={3} className="px-4 py-2.5 text-right">Net Total Value</td>
              <td className="px-4 py-2.5 text-right text-primary">
                €{split.totalServiceFee.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                {showSec && (
                  <span className="block text-[10px] font-normal text-muted-foreground">≈ {fmtSec(split.totalServiceFee)}</span>
                )}
              </td>
              <td className="px-4 py-2.5 text-right text-blue-600 dark:text-blue-400">
                €{split.depositAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <SummaryCard
          label={split.discountAmount > 0 ? "Net Total Fee" : "Total Service Fee"}
          amount={split.totalServiceFee}
          secAmount={showSec ? fmtSec(split.totalServiceFee) : undefined}
          accent="text-foreground"
        />
        <SummaryCard
          label={`SCCG Share (${100 - split.marginPercentage}%)`}
          amount={split.sccgShare}
          secAmount={showSec ? fmtSec(split.sccgShare) : undefined}
          accent="text-primary"
        />
        <SummaryCard
          label={`Partner Share (${split.marginPercentage}%)`}
          amount={split.partnerShare}
          secAmount={showSec ? fmtSec(split.partnerShare) : undefined}
          accent="text-emerald-600 dark:text-emerald-400"
        />
        <SummaryCard
          label="Required Deposit"
          amount={split.depositAmount}
          secAmount={showSec ? fmtSec(split.depositAmount) : undefined}
          accent="text-blue-600 dark:text-blue-400"
        />
      </div>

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
          onClick={() =>
            onNext(
              split,
              sccgSale ? "SCCG-DIRECT" : (selectedPartnerId || initialPartnerId),
              { discountType, discountValue: parsedDiscountVal }
            )
          }
          className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors"
        >
          Continue to Payment Checkout →
        </button>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  amount,
  secAmount,
  accent,
}: {
  label: string;
  amount: number;
  secAmount?: string;
  accent: string;
}) {
  return (
    <div className="p-3.5 rounded-xl border bg-muted/20">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-lg font-bold mt-1 ${accent}`}>
        €{amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
      </p>
      {secAmount && (
        <p className="text-xs text-muted-foreground">≈ {secAmount}</p>
      )}
    </div>
  );
}
