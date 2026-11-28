import type { Product } from "@/types";

export interface PackagePricing {
  totalEur: number;
  hasInstallment: boolean;
  depositEur: number;
  depositPercent: number;
  installmentCount: number;
  /** Largest installment; the remainder is spread evenly with extra euros on the first ones. */
  perInstallmentEur: number;
  perSessionEur: number | null;
}

// Mirrors the deposit and installment rules used by the marketplace checkout.
export function getPackagePricing(product: Product | undefined, fallbackEur = 0, sessions = 0): PackagePricing {
  const totalEur = Math.max(0, Number(product ? product.retailPriceEur || product.price : fallbackEur) || 0);
  const hasInstallment = !!product?.hasInstallment && totalEur > 0;
  const installmentCount = product?.installmentQty && product.installmentQty > 0 ? product.installmentQty : 4;

  let depositEur = Math.round(totalEur * 0.35);
  let depositPercent = 35;
  const raw = product?.initialPayment;
  if (raw && raw > 0) {
    if (raw > 100) {
      depositEur = Math.min(Math.round(raw), totalEur);
      depositPercent = totalEur > 0 ? Math.round((depositEur / totalEur) * 100) : 35;
    } else {
      depositPercent = Math.min(100, Math.round(raw));
      depositEur = Math.round(totalEur * (depositPercent / 100));
    }
  }
  depositEur = Math.min(Math.max(depositEur, 0), totalEur);

  const remaining = Math.max(0, totalEur - depositEur);
  const perInstallmentEur = Math.floor(remaining / installmentCount) + (remaining % installmentCount > 0 ? 1 : 0);

  return {
    totalEur,
    hasInstallment,
    depositEur,
    depositPercent,
    installmentCount,
    perInstallmentEur,
    perSessionEur: sessions >= 2 && totalEur > 0 ? Math.round((totalEur / sessions) * 100) / 100 : null,
  };
}
