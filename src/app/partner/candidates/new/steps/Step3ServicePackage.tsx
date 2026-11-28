"use client";

import { useState, useMemo } from "react";
import { Trash2, Search, Percent, Euro, Tag } from "lucide-react";
import type { WorkflowCategory, Product } from "@/types";
import type { SelectedService } from "../WizardShell";

interface Step3ServicePackageProps {
  workflowCategory: WorkflowCategory;
  selectedServices: SelectedService[];
  products: Product[];
  discountType?: "percent" | "fixed";
  discountValue?: number;
  onNext: (
    services: SelectedService[],
    category: WorkflowCategory,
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

const ALL_CATEGORIES: WorkflowCategory[] = [
  "Training & Language",
  "Ausbildung",
  "Student",
  "Opportunity Card",
  "Others",
];

function matchesWorkflowCategory(productCat: string | undefined, selectedCat: WorkflowCategory | "ALL"): boolean {
  if (selectedCat === "ALL") return true;
  const raw = (productCat || "").trim().toLowerCase();
  const target = selectedCat.toLowerCase();
  if (raw === target || raw.includes(target)) return true;
  if (selectedCat === "Training & Language" && (raw === "training" || raw === "language" || raw.includes("training") || raw.includes("language"))) {
    return true;
  }
  if (selectedCat === "Others" && (raw === "other" || raw === "others" || raw === "general" || !raw)) {
    return true;
  }
  return false;
}

export function Step3ServicePackage({
  workflowCategory: initialCategory,
  selectedServices: initial,
  products,
  discountType: initialDiscountType = "percent",
  discountValue: initialDiscountValue = 0,
  onNext,
  onBack,
  secondaryCurrency = "EUR",
  exchangeRate = 1,
}: Step3ServicePackageProps) {
  const [category, setCategory] = useState<WorkflowCategory>(initialCategory);
  const [viewCategory, setViewCategory] = useState<WorkflowCategory | "ALL">(initialCategory);
  const [searchQuery, setSearchQuery] = useState("");
  const [selected, setSelected] = useState<Map<string, SelectedService>>(
    new Map(initial.map((s) => [s.servicePricingId, s]))
  );
  const [discountType, setDiscountType] = useState<"percent" | "fixed">(initialDiscountType);
  const [discountInput, setDiscountInput] = useState<string>(
    initialDiscountValue && initialDiscountValue > 0 ? String(initialDiscountValue) : ""
  );

  const availableCategories = ALL_CATEGORIES;

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products
      .filter((p) => {
        if (p.isAvailable === false) return false;
        if (!matchesWorkflowCategory(p.category, viewCategory)) return false;
        if (q) {
          const hay = `${p.name} ${p.description || ""} ${p.sku || ""} ${p.category || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
  }, [products, viewCategory, searchQuery]);

  function toggle(p: Product) {
    const unitPrice = Number(p.retailPriceEur ?? p.price ?? 0);
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(p.id)) {
        next.delete(p.id);
      } else {
        next.set(p.id, {
          servicePricingId: p.id,
          serviceName: p.name,
          packageType: (p.tags?.find((t) =>
            ["all-inclusive", "premium-bundle", "add-on"].includes(t.toLowerCase().replace(/\s/g, "-"))
          ) as SelectedService["packageType"]) || "all-inclusive",
          basePrice: unitPrice,
          quantity: 1,
          initialPaymentAmount: p.initialPayment,
          workflowCategory: (p.category as WorkflowCategory) || category,
        });
      }
      return next;
    });
  }

  function updateQty(id: string, qty: number) {
    if (qty < 1) return;
    setSelected((prev) => {
      const next = new Map(prev);
      const item = next.get(id);
      if (item) next.set(id, { ...item, quantity: qty });
      return next;
    });
  }

  function remove(id: string) {
    setSelected((prev) => {
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
  }

  const selectedArray = Array.from(selected.values());
  const subtotal = Math.round(selectedArray.reduce((s, sv) => s + sv.basePrice * sv.quantity, 0) * 100) / 100;

  const parsedDiscountVal = Math.max(0, parseFloat(discountInput.replace(",", ".")) || 0);
  const discountAmount = useMemo(() => {
    if (parsedDiscountVal <= 0 || subtotal <= 0) return 0;
    if (discountType === "percent") {
      const pct = Math.min(100, parsedDiscountVal);
      return Math.round(subtotal * (pct / 100) * 100) / 100;
    }
    return Math.round(Math.min(subtotal, parsedDiscountVal) * 100) / 100;
  }, [parsedDiscountVal, discountType, subtotal]);

  const netTotal = Math.round(Math.max(0, subtotal - discountAmount) * 100) / 100;

  const showSec = secondaryCurrency !== "EUR" && exchangeRate > 1;
  const secSym = CSYM[secondaryCurrency] || secondaryCurrency;
  const fmtSec = (eur: number) => `${secSym}${Math.round(eur * exchangeRate).toLocaleString()}`;

  function handleNext() {
    onNext(selectedArray, category, {
      discountType,
      discountValue: parsedDiscountVal,
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Select Services</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Choose a workflow category, then select the services you need. You can also combine services across categories.
          {showSec && <span className="ml-1">All prices are in EUR.</span>}
        </p>
      </div>

      {/* Workflow Category Selector */}
      <div className="space-y-2">
        <label className="block text-sm font-medium">
          Workflow Category <span className="text-red-500">*</span>
        </label>
        <div className="flex flex-wrap gap-2">
          {availableCategories.map((cat) => {
            const countInCat = products.filter(
              (p) => p.isAvailable !== false && matchesWorkflowCategory(p.category, cat)
            ).length;
            const isActive = viewCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategory(cat);
                  setViewCategory(cat);
                }}
                className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-all flex items-center gap-1.5 ${
                  isActive
                    ? "bg-primary text-primary-foreground border-primary shadow-sm"
                    : "bg-background text-muted-foreground border-muted-foreground/20 hover:border-primary/40 hover:text-foreground"
                }`}
              >
                <span>{cat}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                    isActive ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {countInCat}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setViewCategory("ALL")}
            className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-all flex items-center gap-1.5 ${
              viewCategory === "ALL"
                ? "bg-primary text-primary-foreground border-primary shadow-sm"
                : "bg-background text-muted-foreground border-muted-foreground/20 hover:border-primary/40 hover:text-foreground"
            }`}
          >
            <span>All Services</span>
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                viewCategory === "ALL" ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-muted-foreground"
              }`}
            >
              {products.filter((p) => p.isAvailable !== false).length}
            </span>
          </button>
        </div>
      </div>

      {/* Search bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search services by name, SKU, or keyword..."
          className="w-full pl-9 pr-4 py-2 rounded-xl border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Left Col: Products */}
        <div className="flex-1 space-y-4">
          <div className="space-y-2 max-h-[440px] overflow-y-auto pr-2">
            {filtered.length === 0 && (
              <div className="text-center py-10 border-2 border-dashed rounded-xl border-muted">
                <p className="text-sm text-muted-foreground">
                  No services found{searchQuery ? ` matching "${searchQuery}"` : ` for ${viewCategory}`}.
                </p>
              </div>
            )}
            {filtered.map((p) => {
              const isSelected = selected.has(p.id);
              const unitPrice = Number(p.retailPriceEur ?? p.price ?? 0);
              return (
                <label
                  key={p.id}
                  className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-all ${
                    isSelected ? "border-primary bg-primary/5 shadow-sm" : "hover:border-primary/40 hover:bg-muted/30"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggle(p)}
                    className="mt-1 w-4 h-4 accent-primary rounded border-muted-foreground/30"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold">{p.name}</p>
                      {viewCategory === "ALL" && p.category && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-medium">
                          {p.category}
                        </span>
                      )}
                      {p.sku && (
                        <span className="text-[10px] font-mono text-muted-foreground">{p.sku}</span>
                      )}
                    </div>
                    {p.description && (
                      <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{p.description}</p>
                    )}
                    {p.initialPayment && p.initialPayment > 0 ? (
                      <p className="text-[11px] text-blue-600 dark:text-blue-400 mt-1 font-medium">
                        Initial Deposit: €{p.initialPayment.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        {p.hasInstallment && p.installmentQty ? ` · ${p.installmentQty} Installments available` : ""}
                      </p>
                    ) : null}
                  </div>
                  <span className="text-sm font-bold shrink-0 text-primary text-right">
                    €{unitPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    {showSec && (
                      <span className="block text-[10px] font-normal text-muted-foreground">≈ {fmtSec(unitPrice)}</span>
                    )}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Right Col: Floating Cart + Discount Box */}
        <div className="w-full lg:w-80 shrink-0">
          <div className="sticky top-6 bg-card border rounded-2xl p-5 shadow-sm flex flex-col max-h-[600px]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold flex items-center gap-2">
                <span className="bg-primary/10 text-primary w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold">
                  {selectedArray.length}
                </span>
                Selected Items
              </h3>
              {selectedArray.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelected(new Map())}
                  className="text-xs text-muted-foreground hover:text-red-500 transition-colors"
                >
                  Clear all
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1 max-h-[220px]">
              {selectedArray.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">Your cart is empty.</p>
              ) : (
                selectedArray.map((item) => (
                  <div key={item.servicePricingId} className="flex gap-3 justify-between items-start text-sm group">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate" title={item.serviceName}>{item.serviceName}</p>
                      <p className="text-muted-foreground text-xs mt-0.5">
                        €{item.basePrice.toLocaleString("en-US", { minimumFractionDigits: 2 })} × {item.quantity} ={" "}
                        <span className="font-semibold text-foreground">
                          €{(item.basePrice * item.quantity).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </span>
                      </p>
                      <div className="flex items-center gap-1 mt-1">
                        <button
                          type="button"
                          onClick={() => updateQty(item.servicePricingId, item.quantity - 1)}
                          className="w-5 h-5 rounded text-xs border flex items-center justify-center hover:bg-muted disabled:opacity-30"
                          disabled={item.quantity <= 1}
                        >
                          −
                        </button>
                        <span className="text-xs font-medium w-6 text-center">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateQty(item.servicePricingId, item.quantity + 1)}
                          className="w-5 h-5 rounded text-xs border flex items-center justify-center hover:bg-muted"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => remove(item.servicePricingId)}
                      className="text-muted-foreground hover:text-red-500 transition-opacity p-1 -mr-1"
                      aria-label="Remove item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Discount Box (Percent or Direct Amount) */}
            <div className="pt-3 mt-3 border-t space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-primary" />
                  Discount
                </label>
                <div className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setDiscountType("percent")}
                    className={`px-2 py-0.5 rounded-md font-medium flex items-center gap-1 transition-all ${
                      discountType === "percent"
                        ? "bg-primary text-primary-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Percent className="w-3 h-3" /> %
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscountType("fixed")}
                    className={`px-2 py-0.5 rounded-md font-medium flex items-center gap-1 transition-all ${
                      discountType === "fixed"
                        ? "bg-primary text-primary-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Euro className="w-3 h-3" /> Amount
                  </button>
                </div>
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                  {discountType === "percent" ? "%" : "€"}
                </span>
                <input
                  type="number"
                  min="0"
                  max={discountType === "percent" ? 100 : subtotal || undefined}
                  step="0.01"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  placeholder={discountType === "percent" ? "0 (e.g. 10%)" : "0.00 (EUR amount)"}
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
            </div>

            <div className="pt-3 mt-3 border-t border-dashed space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Subtotal</span>
                <span>€{subtotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex items-center justify-between text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <span>
                    Discount {discountType === "percent" ? `(${Math.min(100, parsedDiscountVal)}%)` : "(Direct)"}
                  </span>
                  <span>−€{discountAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
                </div>
              )}
              <div className="flex items-center justify-between pt-1 pb-3">
                <span className="text-sm text-foreground font-semibold">Total Value</span>
                <span className="text-lg font-bold text-foreground text-right">
                  €{netTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  {showSec && (
                    <span className="block text-xs font-normal text-muted-foreground">≈ {fmtSec(netTotal)}</span>
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={handleNext}
                disabled={selectedArray.length === 0}
                className="w-full py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm"
              >
                Continue to Split →
              </button>
              <button
                type="button"
                onClick={onBack}
                className="w-full mt-2 py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                ← Back
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
