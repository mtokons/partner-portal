import { getAdminFirestore } from "@/lib/firebase-admin";
import {
  getPromoCodes,
  createPromoCode,
  updatePromoCode,
  deletePromoCode,
  createCommissionLedgerEntry,
  createPayout,
  getCoinWallet,
  createCoinWallet,
  updateCoinWallet,
  createCoinTransaction,
  getProducts,
  getPartners,
  getCustomers,
  createSccgExpenseRecord,
} from "@/lib/sharepoint";
import { computeStackedPricing, round2, splitAllocation } from "@/lib/referral-pricing";

export type CommissionRewardType = "percentage" | "fixed_eur" | "fixed_bdt" | "percent";
export type PromoterCommissionType = CommissionRewardType;
export type PromoterCategory =
  | "partner"
  | "influencer"
  | "student-ambassador"
  | "staff"
  | "customer"
  | "candidate"
  | "external";
export type PromoterRole = "candidate" | "customer" | "partner" | "influencer" | "staff";
export type PromoterTier = "bronze" | "silver" | "gold" | "ambassador";
export type BuyerDiscountType = "none" | "percentage" | "percent" | "fixed_eur";
/** "promo" = SCCG campaign discount (no commission); "referral" = owned by a referrer who earns commission. */
export type CodeKind = "referral" | "promo";
/** "default" = auto-created with the account; "custom" = created by the referrer for a client; "admin" = created by SCCG. */
export type CodeOrigin = "default" | "custom" | "admin";
export type ReferralConversionStatus =
  | "pending"
  | "on_hold"
  | "approved"
  | "credited"
  | "paid"
  | "cancelled"
  | "rejected";
export type PromoterPayoutMethod =
  | "bkash"
  | "bd_bank"
  | "paypal"
  | "sepa_iban"
  | "wallet_credit"
  | "account-wallet"
  | "bank-bd"
  | "sepa-eur";

export interface PromoterProfile {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: PromoterRole;
  tier: PromoterTier;
  referralCode: string;
  defaultCommissionType: CommissionRewardType;
  defaultCommissionRate: number;
  buyerDiscountPct: number;
  /** Total % a referrer may split between client discount and own commission (custom codes). */
  commissionAllocationPct?: number;
  payoutMethod: PromoterPayoutMethod;
  payoutAccountDetails: string;
  walletBalanceEur: number;
  walletBalanceBdt: number;
  totalEarnedEur: number;
  totalEarnedBdt: number;
  paidOutCommissionEur: number;
  paidOutCommissionBdt: number;
  pendingCommissionEur: number;
  pendingCommissionBdt: number;
  totalConversions: number;
  totalSalesVolumeEur: number;
  totalSalesVolumeBdt: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PromoterCodeRecord {
  id: string;
  code: string; // e.g. "HASNAIN10", "SCCG-PRO-RAFI"
  promoterId: string;
  promoterName: string;
  promoterEmail: string;
  promoterPhone?: string;
  promoterCategory?: PromoterCategory;
  codeKind?: CodeKind;
  codeOrigin?: CodeOrigin;
  /** Referrer allocation at the time the code was issued (discount + commission). */
  allocationPct?: number;
  clientName?: string;
  clientEmail?: string;
  campaignName: string;
  productScope: string; // "all" or specific product/service ID or title
  // Promoter commission configuration
  commissionType: CommissionRewardType;
  commissionRate: number; // e.g. 10 (for 10%), or 50 (for €50), or 5000 (for ৳5,000)
  commissionValue?: number;
  // Buyer discount configuration
  buyerDiscountType: BuyerDiscountType;
  buyerDiscountValue: number;
  // Usage & status
  usesCount: number;
  currentUses?: number;
  maxUses: number | null; // null or 0 = unlimited
  active: boolean;
  status?: "active" | "paused" | "expired";
  expiresAt?: string | null;
  minOrderEur?: number;
  applicableScope?: "all" | "specific-products" | "specific-categories";
  applicableProductIds?: string[];
  applicableProductNames?: string[];
  applicableCategories?: string[];
  preferredPayoutMethod?: PromoterPayoutMethod;
  payoutAccountDetails?: string;
  notes?: string;
  shareableLink?: string;
  sharepointPromoId?: string;
  createdAt: string;
  updatedAt?: string;
  createdBy?: string;
  createdByEmail?: string;
}

export interface ReferralConversionRecord {
  id: string;
  codeId?: string;
  code: string;
  promoterId: string;
  promoterName: string;
  promoterEmail: string;
  promoterCategory?: PromoterCategory;
  // Order & Buyer Info
  orderId?: string;
  orderNumber?: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone?: string;
  buyerCountry?: string;
  productId: string;
  productTitle: string;
  productCategory: "service" | "product" | "package" | "language_course";
  orderAmountEur: number;
  buyerDiscountEur: number;
  /** Promo code stacked before the referral code (if any). */
  promoCode?: string;
  promoDiscountEur?: number;
  referralDiscountEur?: number;
  codeOrigin?: CodeOrigin;
  allocationPct?: number;
  finalPaidEur: number;
  finalPaidBdt: number;
  liveEurToBdtRate?: number;
  // Promoter Commission Calculated
  commissionType: CommissionRewardType;
  commissionRate: number;
  commissionEarnedEur: number;
  commissionEarnedBdt: number;
  // Gateway & Custodian tracking
  paymentGateway?: string;
  receivedByAccount?: string;
  status: ReferralConversionStatus;
  creditedToAccountAt?: string;
  paidOutAt?: string;
  payoutMethod?: PromoterPayoutMethod;
  payoutReference?: string;
  adminNotes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ReferralPayoutRequest {
  id: string;
  promoterId: string;
  promoterName: string;
  promoterEmail: string;
  amountEur: number;
  amountBdt: number;
  payoutMethod: PromoterPayoutMethod;
  payoutAccountDetails: string;
  status: "pending" | "on_hold" | "approved" | "paid" | "rejected";
  paidByAccount?: "rabiul@mysccg.de" | "hasnain@mysccg.de";
  transactionReference?: string;
  notes?: string;
  requestedAt: string;
  processedAt?: string;
  processedBy?: string;
}

export type PromoterWithdrawalRequest = ReferralPayoutRequest;

export interface ReferralSystemState {
  promoters: PromoterProfile[];
  codes: PromoterCodeRecord[];
  conversions: ReferralConversionRecord[];
  payoutRequests: ReferralPayoutRequest[];
}

const PROMOTERS_COLLECTION = "referralPromoters";
const CODES_COLLECTION = "referralPromoterCodes";
const CONVERSIONS_COLLECTION = "referralConversions";
const PAYOUTS_COLLECTION = "referralPayouts";
const DEFAULT_EUR_TO_BDT = 130;

export function normalizeReferralCode(raw: string): string {
  return (raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "");
}

export function buildReferralLink(code: string, productId?: string): string {
  const clean = normalizeReferralCode(code);
  const base = "https://portal.mysccg.de/marketplace";
  if (productId && productId !== "all") {
    return `${base}?ref=${encodeURIComponent(clean)}&product=${encodeURIComponent(productId)}`;
  }
  return `${base}?ref=${encodeURIComponent(clean)}`;
}

function computeTier(conversions: number, salesEur: number): PromoterTier {
  if (conversions >= 20 || salesEur >= 15000) return "ambassador";
  if (conversions >= 10 || salesEur >= 7500) return "gold";
  if (conversions >= 3 || salesEur >= 2000) return "silver";
  return "bronze";
}

function normalizeCommissionType(t?: string): CommissionRewardType {
  if (t === "fixed_eur") return "fixed_eur";
  if (t === "fixed_bdt") return "fixed_bdt";
  return "percentage";
}

// ============================================================
// Seeded Default Promoters & Codes
// ============================================================

const SEED_PROMOTERS: PromoterProfile[] = [
  {
    id: "PROMO-RABIUL",
    name: "Rabiul H Chowdhury",
    email: "rabiul@mysccg.de",
    phone: "+8801835898287",
    role: "staff",
    tier: "ambassador",
    referralCode: "RABIUL10",
    defaultCommissionType: "percentage",
    defaultCommissionRate: 10,
    buyerDiscountPct: 5,
    payoutMethod: "bkash",
    payoutAccountDetails: "bKash Personal 01835898287 (Rabiul H Chowdhury)",
    walletBalanceEur: 0,
    walletBalanceBdt: 0,
    totalEarnedEur: 0,
    totalEarnedBdt: 0,
    paidOutCommissionEur: 0,
    paidOutCommissionBdt: 0,
    pendingCommissionEur: 0,
    pendingCommissionBdt: 0,
    totalConversions: 0,
    totalSalesVolumeEur: 0,
    totalSalesVolumeBdt: 0,
    active: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "PROMO-HASNAIN",
    name: "Muhammad Hasnain",
    email: "hasnain@mysccg.de",
    phone: "+4915229596597",
    role: "staff",
    tier: "ambassador",
    referralCode: "HASNAIN10",
    defaultCommissionType: "percentage",
    defaultCommissionRate: 10,
    buyerDiscountPct: 5,
    payoutMethod: "bd_bank",
    payoutAccountDetails: "The City Bank PLC - 2303620513001 (Md Hasnain) / PayPal",
    walletBalanceEur: 0,
    walletBalanceBdt: 0,
    totalEarnedEur: 0,
    totalEarnedBdt: 0,
    paidOutCommissionEur: 0,
    paidOutCommissionBdt: 0,
    pendingCommissionEur: 0,
    pendingCommissionBdt: 0,
    totalConversions: 0,
    totalSalesVolumeEur: 0,
    totalSalesVolumeBdt: 0,
    active: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

const SEED_CODES: PromoterCodeRecord[] = [
  {
    id: "CODE-RABIUL10",
    code: "RABIUL10",
    promoterId: "PROMO-RABIUL",
    promoterName: "Rabiul H Chowdhury",
    promoterEmail: "rabiul@mysccg.de",
    codeKind: "referral",
    codeOrigin: "default",
    allocationPct: 15,
    campaignName: "Bangladesh Career & Language Referral",
    productScope: "all",
    commissionType: "percentage",
    commissionRate: 10,
    buyerDiscountType: "percentage",
    buyerDiscountValue: 5,
    usesCount: 0,
    maxUses: null,
    active: true,
    shareableLink: buildReferralLink("RABIUL10"),
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "CODE-HASNAIN10",
    code: "HASNAIN10",
    promoterId: "PROMO-HASNAIN",
    promoterName: "Muhammad Hasnain",
    promoterEmail: "hasnain@mysccg.de",
    codeKind: "referral",
    codeOrigin: "default",
    allocationPct: 15,
    campaignName: "SCCG Direct Germany & Global Referral",
    productScope: "all",
    commissionType: "percentage",
    commissionRate: 10,
    buyerDiscountType: "percentage",
    buyerDiscountValue: 5,
    usesCount: 0,
    maxUses: null,
    active: true,
    shareableLink: buildReferralLink("HASNAIN10"),
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

// ============================================================
// 1. Core Data Fetch & Aggregate State
// ============================================================

export async function getReferralSystemData(): Promise<ReferralSystemState> {
  const db = getAdminFirestore();

  const [promotersSnap, codesSnap, conversionsSnap, payoutsSnap] = await Promise.all([
    db.collection(PROMOTERS_COLLECTION).get().catch(() => null),
    db.collection(CODES_COLLECTION).get().catch(() => null),
    db.collection(CONVERSIONS_COLLECTION).get().catch(() => null),
    db.collection(PAYOUTS_COLLECTION).get().catch(() => null),
  ]);

  const deletedPromoterIds = new Set<string>();
  const deletedPromoterEmails = new Set<string>();
  const rawPromoters: PromoterProfile[] = promotersSnap
    ? promotersSnap.docs
        .filter((d) => {
          const data = d.data() as any;
          if (data.deleted === true) {
            deletedPromoterIds.add(d.id);
            if (data.email) deletedPromoterEmails.add(String(data.email).toLowerCase());
            return false;
          }
          return true;
        })
        .map((d) => ({ ...(d.data() as PromoterProfile), id: d.id }))
    : [];

  const deletedCodeIds = new Set<string>();
  const deletedCodeNames = new Set<string>();
  const rawCodes: PromoterCodeRecord[] = codesSnap
    ? codesSnap.docs
        .filter((d) => {
          const data = d.data() as any;
          if (data.deleted === true) {
            deletedCodeIds.add(d.id);
            if (data.code) deletedCodeNames.add(normalizeReferralCode(data.code));
            return false;
          }
          return true;
        })
        .map((d) => {
          const data = d.data() as any;
          const statusActive =
            data.active !== undefined ? Boolean(data.active) : data.status ? data.status === "active" : true;
          const bType: BuyerDiscountType =
            data.buyerDiscountType === "fixed_eur"
              ? "fixed_eur"
              : data.buyerDiscountType === "none"
              ? "none"
              : "percentage";
          return {
            id: d.id,
            code: normalizeReferralCode(data.code || d.id),
            promoterId: data.promoterId || data.promoterEmail || d.id,
            promoterName: data.promoterName || "SCCG Promoter",
            promoterEmail: (data.promoterEmail || "").toLowerCase(),
            promoterPhone: data.promoterPhone || "",
            codeKind: data.codeKind === "promo" ? "promo" : "referral",
            codeOrigin: data.codeOrigin === "custom" || data.codeOrigin === "default" ? data.codeOrigin : "admin",
            allocationPct: data.allocationPct !== undefined ? Number(data.allocationPct) : undefined,
            clientName: data.clientName || undefined,
            clientEmail: data.clientEmail || undefined,
            campaignName: data.campaignName || data.notes || "Service & Product Promotion",
            productScope:
              data.productScope ||
              (Array.isArray(data.applicableProductNames) && data.applicableProductNames.length > 0
                ? data.applicableProductNames.join(", ")
                : "all"),
            commissionType: normalizeCommissionType(data.commissionType),
            commissionRate: Number(data.commissionRate ?? data.commissionValue ?? 10),
            buyerDiscountType: bType,
            buyerDiscountValue: Number(data.buyerDiscountValue ?? 0),
            usesCount: Number(data.usesCount ?? data.currentUses ?? 0),
            maxUses: data.maxUses && Number(data.maxUses) > 0 ? Number(data.maxUses) : null,
            active: statusActive,
            expiresAt: data.expiresAt || null,
            shareableLink: data.shareableLink || buildReferralLink(data.code || d.id),
            sharepointPromoId: data.sharepointPromoId,
            createdAt: data.createdAt || new Date().toISOString(),
            updatedAt: data.updatedAt || data.createdAt || new Date().toISOString(),
            createdByEmail: data.createdByEmail || data.createdBy || "admin@mysccg.de",
          } satisfies PromoterCodeRecord;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];

  const codeSet = new Set(rawCodes.map((c) => c.code.toUpperCase()));
  for (const sc of SEED_CODES) {
    if (!codeSet.has(sc.code) && !deletedCodeIds.has(sc.id) && !deletedCodeNames.has(sc.code)) {
      rawCodes.push(sc);
      codeSet.add(sc.code);
    }
  }

  try {
    const spCodes = await getPromoCodes();
    for (const sp of spCodes) {
      const clean = normalizeReferralCode(sp.code);
      if (!clean || codeSet.has(clean) || deletedCodeIds.has(`sp-${sp.id}`) || deletedCodeNames.has(clean)) continue;
      rawCodes.push({
        id: `sp-${sp.id}`,
        code: clean,
        promoterId: sp.ownerId || clean,
        promoterName: sp.ownerName || "SCCG Partner",
        promoterEmail: sp.ownerId?.includes("@") ? sp.ownerId.toLowerCase() : "partner@mysccg.de",
        codeKind: sp.codeType === "promo-general" ? "promo" : "referral",
        codeOrigin: "admin",
        campaignName: sp.codeType === "promo-general" ? "SCCG Promotion" : "SharePoint Linked Promo Code",
        productScope: sp.applicableProducts || "all",
        commissionType: "percentage",
        commissionRate: sp.codeType === "promo-general" ? 0 : 10,
        buyerDiscountType:
          sp.discountType === "fixed" ? "fixed_eur" : sp.discountType === "percent" ? "percentage" : "none",
        buyerDiscountValue: Number(sp.discountValue || 0),
        usesCount: Number(sp.currentUses || 0),
        maxUses: sp.maxUses && Number(sp.maxUses) > 0 ? Number(sp.maxUses) : null,
        active: sp.status === "active",
        shareableLink: sp.shareableLink || buildReferralLink(clean),
        expiresAt: sp.validUntil || null,
        sharepointPromoId: sp.id,
        createdAt: sp.createdAt || new Date().toISOString(),
        updatedAt: sp.updatedAt || sp.createdAt || new Date().toISOString(),
      });
      codeSet.add(clean);
    }
  } catch {
    // Ignore SharePoint transient errors
  }

  const conversions: ReferralConversionRecord[] = conversionsSnap
    ? conversionsSnap.docs
        .filter((d) => (d.data() as any).deleted !== true)
        .map((d) => {
          const data = d.data() as any;
          const orderAmountEur = Number(data.orderAmountEur ?? data.orderSubtotalEur ?? 0);
          const buyerDiscountEur = Number(data.buyerDiscountEur ?? 0);
          const finalPaidEur = Number(
            data.finalPaidEur ?? data.orderNetTotalEur ?? Math.max(0, orderAmountEur - buyerDiscountEur)
          );
          const finalPaidBdt = Number(
            data.finalPaidBdt ?? data.orderNetTotalBdt ?? Math.round(finalPaidEur * DEFAULT_EUR_TO_BDT)
          );
          return {
            id: d.id,
            codeId: data.codeId || "",
            code: normalizeReferralCode(data.code || ""),
            promoterId: data.promoterId || "",
            promoterName: data.promoterName || "Promoter",
            promoterEmail: (data.promoterEmail || "").toLowerCase(),
            orderId: data.orderId || "",
            orderNumber: data.orderNumber || data.orderId || "",
            buyerName: data.buyerName || "Client",
            buyerEmail: (data.buyerEmail || "").toLowerCase(),
            buyerPhone: data.buyerPhone || "",
            productId: data.productId || (Array.isArray(data.items) && data.items[0]?.productId) || "service",
            productTitle:
              data.productTitle ||
              data.productName ||
              (Array.isArray(data.items) ? data.items.map((i: any) => i.productName).join(", ") : "SCCG Service"),
            productCategory: data.productCategory || "service",
            orderAmountEur,
            buyerDiscountEur,
            promoCode: data.promoCode || undefined,
            promoDiscountEur: data.promoDiscountEur !== undefined ? Number(data.promoDiscountEur) : undefined,
            referralDiscountEur: data.referralDiscountEur !== undefined ? Number(data.referralDiscountEur) : undefined,
            codeOrigin: data.codeOrigin || undefined,
            allocationPct: data.allocationPct !== undefined ? Number(data.allocationPct) : undefined,
            finalPaidEur,
            finalPaidBdt,
            commissionType: normalizeCommissionType(data.commissionType),
            commissionRate: Number(data.commissionRate ?? data.commissionRateOrValue ?? 10),
            commissionEarnedEur: Number(data.commissionEarnedEur ?? 0),
            commissionEarnedBdt: Number(data.commissionEarnedBdt ?? 0),
            paymentGateway: data.paymentGateway || "BD Bank Account",
            receivedByAccount: data.receivedByAccount || "hasnain@mysccg.de",
            status: data.status || "credited",
            createdAt: data.createdAt || new Date().toISOString(),
            updatedAt: data.updatedAt || data.createdAt || new Date().toISOString(),
          } satisfies ReferralConversionRecord;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];

  const payoutRequests: ReferralPayoutRequest[] = payoutsSnap
    ? payoutsSnap.docs
        .filter((d) => (d.data() as any).deleted !== true)
        .map((d) => {
          const data = d.data() as any;
          return {
            id: d.id,
            promoterId: data.promoterId || "",
            promoterName: data.promoterName || "Promoter",
            promoterEmail: (data.promoterEmail || "").toLowerCase(),
            amountEur: Number(data.amountEur ?? 0),
            amountBdt: Number(data.amountBdt ?? Math.round(Number(data.amountEur ?? 0) * DEFAULT_EUR_TO_BDT)),
            payoutMethod: (data.payoutMethod || "bkash") as PromoterPayoutMethod,
            payoutAccountDetails: data.payoutAccountDetails || data.accountDetails || "",
            status: data.status || "pending",
            paidByAccount: data.paidByAccount,
            transactionReference: data.transactionReference || data.transactionRef || "",
            notes: data.notes || "",
            requestedAt: data.requestedAt || new Date().toISOString(),
            processedAt: data.processedAt,
          } satisfies ReferralPayoutRequest;
        })
        .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
    : [];

  const promoterMap = new Map<string, PromoterProfile>();
  for (const sp of SEED_PROMOTERS) {
    if (!deletedPromoterIds.has(sp.id) && !deletedPromoterEmails.has(sp.email.toLowerCase())) {
      promoterMap.set(sp.email.toLowerCase(), { ...sp });
    }
  }
  for (const p of rawPromoters) {
    const key = (p.email || p.id).toLowerCase();
    promoterMap.set(key, {
      ...p,
      email: p.email.toLowerCase(),
      walletBalanceEur: 0,
      walletBalanceBdt: 0,
      totalEarnedEur: 0,
      totalEarnedBdt: 0,
      paidOutCommissionEur: 0,
      paidOutCommissionBdt: 0,
      pendingCommissionEur: 0,
      pendingCommissionBdt: 0,
      totalConversions: 0,
      totalSalesVolumeEur: 0,
      totalSalesVolumeBdt: 0,
    });
  }

  for (const c of rawCodes) {
    if (c.codeKind === "promo") continue;
    const key = (c.promoterEmail || c.promoterId).toLowerCase();
    if (!promoterMap.has(key) && !deletedPromoterEmails.has(key) && !deletedPromoterIds.has(c.promoterId)) {
      promoterMap.set(key, {
        id: c.promoterId || `PROMO-${c.code}`,
        name: c.promoterName,
        email: c.promoterEmail || `${c.code.toLowerCase()}@mysccg.de`,
        phone: c.promoterPhone || "",
        role: "partner",
        tier: "bronze",
        referralCode: c.code,
        defaultCommissionType: c.commissionType,
        defaultCommissionRate: c.commissionRate,
        buyerDiscountPct: c.buyerDiscountType === "percentage" ? c.buyerDiscountValue : 0,
        payoutMethod: c.preferredPayoutMethod || "bkash",
        payoutAccountDetails: c.payoutAccountDetails || "",
        walletBalanceEur: 0,
        walletBalanceBdt: 0,
        totalEarnedEur: 0,
        totalEarnedBdt: 0,
        paidOutCommissionEur: 0,
        paidOutCommissionBdt: 0,
        pendingCommissionEur: 0,
        pendingCommissionBdt: 0,
        totalConversions: 0,
        totalSalesVolumeEur: 0,
        totalSalesVolumeBdt: 0,
        active: c.active,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt || c.createdAt,
      });
    }
  }

  for (const conv of conversions) {
    if (conv.status === "cancelled" || conv.status === "rejected") continue;
    const key = (conv.promoterEmail || conv.promoterId).toLowerCase();
    let prof = promoterMap.get(key);
    if (!prof) {
      prof = {
        id: conv.promoterId || `PROMO-${conv.code}`,
        name: conv.promoterName,
        email: conv.promoterEmail,
        role: "partner",
        tier: "bronze",
        referralCode: conv.code,
        defaultCommissionType: conv.commissionType,
        defaultCommissionRate: conv.commissionRate,
        buyerDiscountPct: 0,
        payoutMethod: "bkash",
        payoutAccountDetails: "",
        walletBalanceEur: 0,
        walletBalanceBdt: 0,
        totalEarnedEur: 0,
        totalEarnedBdt: 0,
        paidOutCommissionEur: 0,
        paidOutCommissionBdt: 0,
        pendingCommissionEur: 0,
        pendingCommissionBdt: 0,
        totalConversions: 0,
        totalSalesVolumeEur: 0,
        totalSalesVolumeBdt: 0,
        active: true,
        createdAt: conv.createdAt,
        updatedAt: conv.createdAt,
      };
      promoterMap.set(key, prof);
    }

    prof.totalConversions += 1;
    prof.totalSalesVolumeEur = Number((prof.totalSalesVolumeEur + conv.finalPaidEur).toFixed(2));
    prof.totalSalesVolumeBdt = Math.round(prof.totalSalesVolumeBdt + conv.finalPaidBdt);
    prof.totalEarnedEur = Number((prof.totalEarnedEur + conv.commissionEarnedEur).toFixed(2));
    prof.totalEarnedBdt = Math.round(prof.totalEarnedBdt + conv.commissionEarnedBdt);

    if (conv.status === "pending" || conv.status === "on_hold") {
      prof.pendingCommissionEur = Number((prof.pendingCommissionEur + conv.commissionEarnedEur).toFixed(2));
      prof.pendingCommissionBdt = Math.round(prof.pendingCommissionBdt + conv.commissionEarnedBdt);
    } else if (conv.status === "paid") {
      prof.paidOutCommissionEur = Number((prof.paidOutCommissionEur + conv.commissionEarnedEur).toFixed(2));
      prof.paidOutCommissionBdt = Math.round(prof.paidOutCommissionBdt + conv.commissionEarnedBdt);
    } else {
      prof.walletBalanceEur = Number((prof.walletBalanceEur + conv.commissionEarnedEur).toFixed(2));
      prof.walletBalanceBdt = Math.round(prof.walletBalanceBdt + conv.commissionEarnedBdt);
    }
  }

  for (const req of payoutRequests) {
    if (req.status === "rejected" || req.status === "on_hold") continue;
    const key = (req.promoterEmail || req.promoterId).toLowerCase();
    const prof = promoterMap.get(key);
    if (!prof) continue;
    if (req.status === "paid" || req.status === "approved") {
      prof.walletBalanceEur = Math.max(0, Number((prof.walletBalanceEur - req.amountEur).toFixed(2)));
      prof.walletBalanceBdt = Math.max(0, Math.round(prof.walletBalanceBdt - req.amountBdt));
      if (req.status === "paid") {
        prof.paidOutCommissionEur = Number((prof.paidOutCommissionEur + req.amountEur).toFixed(2));
        prof.paidOutCommissionBdt = Math.round(prof.paidOutCommissionBdt + req.amountBdt);
      }
    }
  }

  const promoters = Array.from(promoterMap.values())
    .map((p) => ({
      ...p,
      tier: computeTier(p.totalConversions, p.totalSalesVolumeEur),
    }))
    .sort((a, b) => b.totalEarnedEur - a.totalEarnedEur);

  return {
    promoters,
    codes: rawCodes,
    conversions,
    payoutRequests,
  };
}

// ============================================================
// 2. Create / Update Promoter Profile & Code
// ============================================================

export async function createOrUpdatePromoterProfile(input: {
  name: string;
  email: string;
  phone?: string;
  role?: PromoterRole;
  referralCode?: string;
  defaultCommissionType?: CommissionRewardType;
  defaultCommissionRate?: number;
  buyerDiscountPct?: number;
  payoutMethod?: PromoterPayoutMethod;
  payoutAccountDetails?: string;
  commissionAllocationPct?: number;
}): Promise<PromoterProfile> {
  const db = getAdminFirestore();
  const cleanEmail = input.email.trim().toLowerCase();
  const now = new Date().toISOString();

  const existingSnap = await db
    .collection(PROMOTERS_COLLECTION)
    .where("email", "==", cleanEmail)
    .get()
    .catch(() => null);

  const existingDoc = existingSnap && !existingSnap.empty ? existingSnap.docs[0] : null;
  const existingData = existingDoc ? (existingDoc.data() as PromoterProfile) : null;

  const docId = existingDoc ? existingDoc.id : `PROMO-${Date.now().toString(36).toUpperCase()}`;
  let defaultCode = normalizeReferralCode(
    input.referralCode ||
      existingData?.referralCode ||
      `${input.name.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase() || "SCCG"}${Math.random().toString(36).slice(2, 5).toUpperCase()}`
  );
  // Never attach a brand-new account to a code someone else already owns.
  if (!existingData?.referralCode && !input.referralCode) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const owner = await db.collection(CODES_COLLECTION).where("code", "==", defaultCode).get().catch(() => null);
      const ownerEmail = owner && !owner.empty ? String(owner.docs[0].data().promoterEmail || "").toLowerCase() : "";
      if (!ownerEmail || ownerEmail === cleanEmail) break;
      defaultCode = normalizeReferralCode(`${defaultCode.slice(0, 8)}${Math.random().toString(36).slice(2, 5)}`);
    }
  }

  const profile: PromoterProfile = {
    id: docId,
    name: input.name.trim() || existingData?.name || cleanEmail.split("@")[0],
    email: cleanEmail,
    phone: input.phone?.trim() ?? existingData?.phone ?? "",
    role: input.role || existingData?.role || "partner",
    tier: existingData?.tier || "bronze",
    referralCode: defaultCode,
    defaultCommissionType: normalizeCommissionType(
      input.defaultCommissionType || existingData?.defaultCommissionType || "percentage"
    ),
    defaultCommissionRate: Number(input.defaultCommissionRate ?? existingData?.defaultCommissionRate ?? 10),
    buyerDiscountPct: Number(input.buyerDiscountPct ?? existingData?.buyerDiscountPct ?? 5),
    commissionAllocationPct:
      input.commissionAllocationPct !== undefined
        ? Number(input.commissionAllocationPct)
        : existingData?.commissionAllocationPct,
    payoutMethod: input.payoutMethod || existingData?.payoutMethod || "bkash",
    payoutAccountDetails: input.payoutAccountDetails?.trim() ?? existingData?.payoutAccountDetails ?? "",
    walletBalanceEur: existingData?.walletBalanceEur ?? 0,
    walletBalanceBdt: existingData?.walletBalanceBdt ?? 0,
    totalEarnedEur: existingData?.totalEarnedEur ?? 0,
    totalEarnedBdt: existingData?.totalEarnedBdt ?? 0,
    paidOutCommissionEur: existingData?.paidOutCommissionEur ?? 0,
    paidOutCommissionBdt: existingData?.paidOutCommissionBdt ?? 0,
    pendingCommissionEur: existingData?.pendingCommissionEur ?? 0,
    pendingCommissionBdt: existingData?.pendingCommissionBdt ?? 0,
    totalConversions: existingData?.totalConversions ?? 0,
    totalSalesVolumeEur: existingData?.totalSalesVolumeEur ?? 0,
    totalSalesVolumeBdt: existingData?.totalSalesVolumeBdt ?? 0,
    active: true,
    createdAt: existingData?.createdAt || now,
    updatedAt: now,
  };

  await db.collection(PROMOTERS_COLLECTION).doc(docId).set(profile, { merge: true });

  const codeSnap = await db
    .collection(CODES_COLLECTION)
    .where("code", "==", defaultCode)
    .get()
    .catch(() => null);

  if (!codeSnap || codeSnap.empty) {
    await createPromoterCode({
      code: defaultCode,
      promoterId: profile.id,
      promoterName: profile.name,
      promoterEmail: profile.email,
      campaignName: `${profile.name} Personal Referral Code`,
      productScope: "all",
      commissionType: profile.defaultCommissionType,
      commissionRate: profile.defaultCommissionRate,
      buyerDiscountType: profile.buyerDiscountPct > 0 ? "percentage" : "none",
      buyerDiscountValue: profile.buyerDiscountPct,
      codeKind: "referral",
      codeOrigin: "default",
      allocationPct: round2(
        profile.commissionAllocationPct ?? profile.defaultCommissionRate + profile.buyerDiscountPct
      ),
      createdByEmail: profile.email,
    });
  }

  return profile;
}

export async function createPromoterCode(input: {
  code: string;
  promoterId: string;
  promoterName: string;
  promoterEmail: string;
  campaignName?: string;
  productScope?: string;
  commissionType: CommissionRewardType;
  commissionRate: number;
  buyerDiscountType?: BuyerDiscountType;
  buyerDiscountValue?: number;
  maxUses?: number | null;
  expiresAt?: string | null;
  createdByEmail?: string;
  codeKind?: CodeKind;
  codeOrigin?: CodeOrigin;
  allocationPct?: number;
  clientName?: string;
  clientEmail?: string;
  /** Refuse to overwrite a code that already exists (used for self-service custom codes). */
  rejectIfExists?: boolean;
}): Promise<PromoterCodeRecord> {
  const db = getAdminFirestore();
  const cleanCode = normalizeReferralCode(input.code);
  if (!cleanCode || cleanCode.length < 3) {
    throw new Error("Referral code must be at least 3 characters.");
  }

  const existingSnap = await db
    .collection(CODES_COLLECTION)
    .where("code", "==", cleanCode)
    .get()
    .catch(() => null);

  const existingDoc = existingSnap && !existingSnap.empty ? existingSnap.docs[0] : null;
  const existingData = existingDoc ? (existingDoc.data() as PromoterCodeRecord) : null;
  if (input.rejectIfExists && existingDoc && (existingDoc.data() as { deleted?: boolean }).deleted !== true) {
    throw new Error(`The code "${cleanCode}" is already taken. Please choose another one.`);
  }
  const now = new Date().toISOString();
  const docId = existingDoc ? existingDoc.id : `CODE-${cleanCode}`;

  const record: PromoterCodeRecord = {
    id: docId,
    code: cleanCode,
    promoterId: input.promoterId,
    promoterName: input.promoterName.trim(),
    promoterEmail: input.promoterEmail.trim().toLowerCase(),
    codeKind: input.codeKind || existingData?.codeKind || "referral",
    codeOrigin: input.codeOrigin || existingData?.codeOrigin || "admin",
    allocationPct: input.allocationPct ?? existingData?.allocationPct,
    clientName: input.clientName?.trim() || existingData?.clientName,
    clientEmail: input.clientEmail?.trim().toLowerCase() || existingData?.clientEmail,
    campaignName: input.campaignName?.trim() || "Service & Product Promotion",
    productScope: input.productScope?.trim() || "all",
    commissionType: normalizeCommissionType(input.commissionType),
    commissionRate: Math.max(0, Number(input.commissionRate ?? 10)),
    buyerDiscountType: input.buyerDiscountType || "percentage",
    buyerDiscountValue: Math.max(0, Number(input.buyerDiscountValue ?? 0)),
    usesCount: existingData?.usesCount ?? 0,
    maxUses: input.maxUses && Number(input.maxUses) > 0 ? Number(input.maxUses) : null,
    active: true,
    expiresAt: input.expiresAt || null,
    shareableLink: buildReferralLink(cleanCode, input.productScope),
    sharepointPromoId: existingData?.sharepointPromoId,
    createdAt: existingData?.createdAt || now,
    updatedAt: now,
    createdByEmail: input.createdByEmail || "admin@mysccg.de",
  };

  await db.collection(CODES_COLLECTION).doc(docId).set({ ...record, deleted: false }, { merge: true });

  try {
    if (!record.sharepointPromoId) {
      const spCreated = await createPromoCode({
        code: record.code,
        codeType: record.codeKind === "promo" ? "promo-general" : "referral-partner-individual",
        ownerId: record.promoterEmail || record.promoterId,
        ownerName: record.promoterName,
        discountType:
          record.buyerDiscountType === "fixed_eur"
            ? "fixed"
            : record.buyerDiscountType === "none"
            ? "none"
            : "percent",
        discountValue: record.buyerDiscountValue,
        maxUses: record.maxUses || 0,
        currentUses: record.usesCount,
        maxUsesPerUser: 5,
        minOrderAmount: 0,
        applicableProducts: record.productScope !== "all" ? record.productScope : undefined,
        validFrom: record.createdAt,
        status: "active",
        shareableLink: record.shareableLink || buildReferralLink(record.code),
        createdAt: record.createdAt,
        createdBy: record.createdByEmail || "admin@mysccg.de",
      });
      if (spCreated?.id) {
        record.sharepointPromoId = spCreated.id;
        await db.collection(CODES_COLLECTION).doc(docId).update({ sharepointPromoId: spCreated.id });
      }
    } else {
      await updatePromoCode(record.sharepointPromoId, {
        ownerName: record.promoterName,
        discountValue: record.buyerDiscountValue,
        status: record.active ? "active" : "paused",
      });
    }
  } catch {
    // Non-blocking SharePoint sync
  }

  return record;
}

export const createOrUpdatePromoterCode = createPromoterCode;

export async function togglePromoterCodeStatus(
  codeId: string,
  active: boolean | "active" | "paused" | "expired"
): Promise<void> {
  const db = getAdminFirestore();
  const isActive = typeof active === "boolean" ? active : active === "active";
  const now = new Date().toISOString();

  const state = await getReferralSystemData();
  const current = state.codes.find((c) => c.id === codeId);

  await db
    .collection(CODES_COLLECTION)
    .doc(codeId)
    .set(
      {
        ...(current || {}),
        id: codeId,
        active: isActive,
        status: isActive ? "active" : "paused",
        updatedAt: now,
      },
      { merge: true }
    );

  const spId = current?.sharepointPromoId || (codeId.startsWith("sp-") ? codeId.slice(3) : undefined);
  if (spId) {
    await updatePromoCode(spId, { status: isActive ? "active" : "paused" }).catch(() => {});
  }
}

export async function updatePromoterProfileById(
  promoterId: string,
  input: {
    name?: string;
    email?: string;
    phone?: string;
    role?: PromoterRole;
    tier?: PromoterTier;
    referralCode?: string;
    defaultCommissionType?: CommissionRewardType;
    defaultCommissionRate?: number;
    buyerDiscountPct?: number;
    commissionAllocationPct?: number;
    payoutMethod?: PromoterPayoutMethod;
    payoutAccountDetails?: string;
    active?: boolean;
  }
): Promise<PromoterProfile | null> {
  const db = getAdminFirestore();
  const state = await getReferralSystemData();
  const existing = state.promoters.find((p) => p.id === promoterId);
  if (!existing) return null;

  const now = new Date().toISOString();
  const updated: PromoterProfile = {
    ...existing,
    id: promoterId,
    name: input.name !== undefined ? input.name.trim() : existing.name,
    email: input.email !== undefined ? input.email.trim().toLowerCase() : existing.email,
    phone: input.phone !== undefined ? input.phone.trim() : existing.phone,
    role: input.role || existing.role,
    tier: input.tier || existing.tier,
    referralCode: input.referralCode ? normalizeReferralCode(input.referralCode) : existing.referralCode,
    defaultCommissionType: input.defaultCommissionType
      ? normalizeCommissionType(input.defaultCommissionType)
      : existing.defaultCommissionType,
    defaultCommissionRate:
      input.defaultCommissionRate !== undefined ? Number(input.defaultCommissionRate) : existing.defaultCommissionRate,
    buyerDiscountPct:
      input.buyerDiscountPct !== undefined ? Number(input.buyerDiscountPct) : existing.buyerDiscountPct,
    commissionAllocationPct:
      input.commissionAllocationPct !== undefined && !Number.isNaN(Number(input.commissionAllocationPct))
        ? Number(input.commissionAllocationPct)
        : existing.commissionAllocationPct,
    payoutMethod: input.payoutMethod || existing.payoutMethod,
    payoutAccountDetails:
      input.payoutAccountDetails !== undefined ? input.payoutAccountDetails.trim() : existing.payoutAccountDetails,
    active: input.active !== undefined ? input.active : existing.active,
    updatedAt: now,
  };

  await db.collection(PROMOTERS_COLLECTION).doc(promoterId).set(updated, { merge: true });
  return updated;
}

export async function togglePromoterHold(promoterId: string, active: boolean): Promise<void> {
  await updatePromoterProfileById(promoterId, { active });
}

export async function deletePromoterProfile(promoterId: string): Promise<void> {
  const db = getAdminFirestore();
  const state = await getReferralSystemData();
  const existing = state.promoters.find((p) => p.id === promoterId);
  await db
    .collection(PROMOTERS_COLLECTION)
    .doc(promoterId)
    .set(
      {
        ...(existing || {}),
        id: promoterId,
        email: existing?.email || "",
        deleted: true,
        active: false,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
}

export async function updatePromoterCodeById(
  codeId: string,
  input: {
    code?: string;
    promoterName?: string;
    promoterEmail?: string;
    campaignName?: string;
    productScope?: string;
    commissionType?: CommissionRewardType;
    commissionRate?: number;
    buyerDiscountType?: BuyerDiscountType;
    buyerDiscountValue?: number;
    maxUses?: number | null;
    active?: boolean;
  }
): Promise<PromoterCodeRecord | null> {
  const db = getAdminFirestore();
  const state = await getReferralSystemData();
  const existing = state.codes.find((c) => c.id === codeId);
  if (!existing) return null;

  const now = new Date().toISOString();
  const cleanCode = input.code ? normalizeReferralCode(input.code) : existing.code;
  const isActive = input.active !== undefined ? input.active : existing.active;

  const updated: PromoterCodeRecord = {
    ...existing,
    id: codeId,
    code: cleanCode,
    promoterName: input.promoterName !== undefined ? input.promoterName.trim() : existing.promoterName,
    promoterEmail: input.promoterEmail !== undefined ? input.promoterEmail.trim().toLowerCase() : existing.promoterEmail,
    campaignName: input.campaignName !== undefined ? input.campaignName.trim() : existing.campaignName,
    productScope: input.productScope !== undefined ? input.productScope.trim() : existing.productScope,
    commissionType: input.commissionType ? normalizeCommissionType(input.commissionType) : existing.commissionType,
    commissionRate: input.commissionRate !== undefined ? Number(input.commissionRate) : existing.commissionRate,
    buyerDiscountType: input.buyerDiscountType || existing.buyerDiscountType,
    buyerDiscountValue:
      input.buyerDiscountValue !== undefined ? Number(input.buyerDiscountValue) : existing.buyerDiscountValue,
    maxUses: input.maxUses !== undefined ? (input.maxUses && input.maxUses > 0 ? Number(input.maxUses) : null) : existing.maxUses,
    active: isActive,
    status: isActive ? "active" : "paused",
    shareableLink: buildReferralLink(cleanCode, input.productScope || existing.productScope),
    updatedAt: now,
  };

  await db.collection(CODES_COLLECTION).doc(codeId).set(updated, { merge: true });

  const spId = existing.sharepointPromoId || (codeId.startsWith("sp-") ? codeId.slice(3) : undefined);
  if (spId) {
    await updatePromoCode(spId, {
      code: updated.code,
      ownerName: updated.promoterName,
      discountType:
        updated.buyerDiscountType === "fixed_eur"
          ? "fixed"
          : updated.buyerDiscountType === "none"
          ? "none"
          : "percent",
      discountValue: updated.buyerDiscountValue,
      maxUses: updated.maxUses || 0,
      status: updated.active ? "active" : "paused",
    }).catch(() => {});
  }

  return updated;
}

export async function deletePromoterCodeById(codeId: string): Promise<void> {
  const db = getAdminFirestore();
  const state = await getReferralSystemData();
  const existing = state.codes.find((c) => c.id === codeId);

  await db
    .collection(CODES_COLLECTION)
    .doc(codeId)
    .set(
      {
        ...(existing || {}),
        id: codeId,
        code: existing?.code || codeId,
        deleted: true,
        active: false,
        status: "expired",
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

  const spId = existing?.sharepointPromoId || (codeId.startsWith("sp-") ? codeId.slice(3) : undefined);
  if (spId) {
    await deletePromoCode(spId).catch(() => {});
  }
}

export async function updateReferralConversionById(
  conversionId: string,
  input: {
    code?: string;
    buyerName?: string;
    buyerEmail?: string;
    productTitle?: string;
    finalPaidEur?: number;
    finalPaidBdt?: number;
    commissionEarnedEur?: number;
    commissionEarnedBdt?: number;
    paymentGateway?: string;
    receivedByAccount?: string;
    status?: ReferralConversionStatus;
  }
): Promise<ReferralConversionRecord | null> {
  const db = getAdminFirestore();
  const docRef = db.collection(CONVERSIONS_COLLECTION).doc(conversionId);
  const snap = await docRef.get();
  if (!snap.exists) return null;

  const existing = snap.data() as ReferralConversionRecord;
  const now = new Date().toISOString();

  const updated: ReferralConversionRecord = {
    ...existing,
    id: conversionId,
    code: input.code !== undefined ? normalizeReferralCode(input.code) : existing.code,
    buyerName: input.buyerName !== undefined ? input.buyerName.trim() : existing.buyerName,
    buyerEmail: input.buyerEmail !== undefined ? input.buyerEmail.trim().toLowerCase() : existing.buyerEmail,
    productTitle: input.productTitle !== undefined ? input.productTitle.trim() : existing.productTitle,
    finalPaidEur: input.finalPaidEur !== undefined ? Number(input.finalPaidEur) : existing.finalPaidEur,
    finalPaidBdt: input.finalPaidBdt !== undefined ? Number(input.finalPaidBdt) : existing.finalPaidBdt,
    commissionEarnedEur:
      input.commissionEarnedEur !== undefined ? Number(input.commissionEarnedEur) : existing.commissionEarnedEur,
    commissionEarnedBdt:
      input.commissionEarnedBdt !== undefined ? Number(input.commissionEarnedBdt) : existing.commissionEarnedBdt,
    paymentGateway: input.paymentGateway !== undefined ? input.paymentGateway : existing.paymentGateway,
    receivedByAccount: input.receivedByAccount !== undefined ? input.receivedByAccount : existing.receivedByAccount,
    status: input.status || existing.status,
    updatedAt: now,
  };

  await docRef.set(updated, { merge: true });
  // Manual approval of a pending commission makes it payable (same as automatic approval).
  if (existing.status === "pending" && (updated.status === "approved" || updated.status === "credited")) {
    await docRef.set({ creditedToAccountAt: now }, { merge: true });
    await postCommissionToWallet(updated);
  }
  return updated;
}

export async function toggleReferralConversionHold(conversionId: string, hold: boolean): Promise<void> {
  await updateReferralConversionById(conversionId, { status: hold ? "on_hold" : "credited" });
}

export async function deleteReferralConversionById(conversionId: string): Promise<void> {
  const db = getAdminFirestore();
  await db.collection(CONVERSIONS_COLLECTION).doc(conversionId).set(
    {
      deleted: true,
      status: "cancelled",
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}

export async function updateReferralPayoutById(
  payoutId: string,
  input: {
    promoterName?: string;
    promoterEmail?: string;
    amountEur?: number;
    amountBdt?: number;
    payoutMethod?: PromoterPayoutMethod;
    payoutAccountDetails?: string;
    status?: "pending" | "on_hold" | "approved" | "paid" | "rejected";
    notes?: string;
  }
): Promise<ReferralPayoutRequest | null> {
  const db = getAdminFirestore();
  const docRef = db.collection(PAYOUTS_COLLECTION).doc(payoutId);
  const snap = await docRef.get();
  if (!snap.exists) return null;

  const existing = snap.data() as ReferralPayoutRequest;
  const updated: ReferralPayoutRequest = {
    ...existing,
    id: payoutId,
    promoterName: input.promoterName !== undefined ? input.promoterName.trim() : existing.promoterName,
    promoterEmail: input.promoterEmail !== undefined ? input.promoterEmail.trim().toLowerCase() : existing.promoterEmail,
    amountEur: input.amountEur !== undefined ? Number(input.amountEur) : existing.amountEur,
    amountBdt: input.amountBdt !== undefined ? Number(input.amountBdt) : existing.amountBdt,
    payoutMethod: input.payoutMethod || existing.payoutMethod,
    payoutAccountDetails:
      input.payoutAccountDetails !== undefined ? input.payoutAccountDetails.trim() : existing.payoutAccountDetails,
    status: input.status || existing.status,
    notes: input.notes !== undefined ? input.notes : existing.notes,
  };

  await docRef.set(updated, { merge: true });
  return updated;
}

export async function toggleReferralPayoutHold(payoutId: string, hold: boolean): Promise<void> {
  await updateReferralPayoutById(payoutId, { status: hold ? "on_hold" : "pending" });
}

export async function deleteReferralPayoutById(payoutId: string): Promise<void> {
  const db = getAdminFirestore();
  await db.collection(PAYOUTS_COLLECTION).doc(payoutId).set(
    {
      deleted: true,
      status: "rejected",
      processedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}

// ============================================================
// 3. Validate Promo / Referral Code & Record Conversion
// ============================================================

export interface CodeValidationResult {
  valid: boolean;
  error?: string;
  code: string;
  codeKind: CodeKind;
  promoterId: string;
  promoterName: string;
  promoterEmail: string;
  buyerDiscountEur: number;
  promoterCommissionEur: number;
  promoterCommissionBdt: number;
  codeRecord?: PromoterCodeRecord;
}

export async function validatePromoterCode(
  rawCode: string,
  orderAmountEur: number,
  productId?: string,
  conversionRate = DEFAULT_EUR_TO_BDT,
  options: { expectedKind?: CodeKind; buyerEmail?: string; state?: ReferralSystemState } = {}
): Promise<CodeValidationResult> {
  const clean = normalizeReferralCode(rawCode);
  const emptyRes = {
    valid: false,
    code: clean,
    codeKind: options.expectedKind || ("referral" as CodeKind),
    promoterId: "",
    promoterName: "",
    promoterEmail: "",
    buyerDiscountEur: 0,
    promoterCommissionEur: 0,
    promoterCommissionBdt: 0,
  };

  if (!clean) {
    return { ...emptyRes, error: "Please enter a valid referral or promo code." };
  }

  const state = options.state || (await getReferralSystemData());
  const match = state.codes.find((c) => c.code.toUpperCase() === clean);

  if (!match) {
    return { ...emptyRes, error: `Promo/Referral code "${clean}" was not found.` };
  }
  const kind: CodeKind = match.codeKind === "promo" ? "promo" : "referral";
  if (options.expectedKind && options.expectedKind !== kind) {
    return {
      ...emptyRes,
      error:
        kind === "promo"
          ? `"${clean}" is a promo code — please enter it in the Promo code field.`
          : `"${clean}" is a referral code — please enter it in the Referral code field.`,
    };
  }
  if (match.expiresAt && new Date(match.expiresAt).getTime() < Date.now()) {
    return { ...emptyRes, error: `Promo/Referral code "${clean}" has expired.` };
  }
  if (
    kind === "referral" &&
    options.buyerEmail &&
    match.promoterEmail &&
    options.buyerEmail.trim().toLowerCase() === match.promoterEmail.toLowerCase()
  ) {
    return { ...emptyRes, error: "You cannot use your own referral code for your own purchase." };
  }
  if (!match.active) {
    return { ...emptyRes, error: `Promo/Referral code "${clean}" is currently paused.` };
  }
  if (match.maxUses && match.maxUses > 0 && match.usesCount >= match.maxUses) {
    return { ...emptyRes, error: `Promo/Referral code "${clean}" has reached its maximum usage limit.` };
  }

  const rate = conversionRate > 0 ? conversionRate : DEFAULT_EUR_TO_BDT;
  const pricing = computeStackedPricing({
    subtotalEur: orderAmountEur,
    referral: {
      discountType: match.buyerDiscountType,
      discountValue: match.buyerDiscountValue,
      commissionType: match.commissionType,
      commissionRate: kind === "promo" ? 0 : match.commissionRate,
    },
    eurToBdt: rate,
  });

  return {
    valid: true,
    code: match.code,
    codeKind: kind,
    promoterId: match.promoterId,
    promoterName: match.promoterName,
    promoterEmail: match.promoterEmail,
    buyerDiscountEur: pricing.referralDiscountEur,
    promoterCommissionEur: pricing.commissionEur,
    promoterCommissionBdt: pricing.commissionBdt,
    codeRecord: match,
  };
}

/**
 * Quote checkout with an optional promo code and an optional referral code.
 * Promo applies to the original price; the referral code applies to the promo-discounted price.
 */
export async function quoteCheckoutDiscounts(input: {
  subtotalEur: number;
  promoCode?: string;
  referralCode?: string;
  productId?: string;
  buyerEmail?: string;
  eurToBdt?: number;
}): Promise<{
  promo: CodeValidationResult | null;
  referral: CodeValidationResult | null;
  pricing: ReturnType<typeof computeStackedPricing>;
}> {
  const rate = input.eurToBdt && input.eurToBdt > 0 ? input.eurToBdt : DEFAULT_EUR_TO_BDT;
  const state = await getReferralSystemData();
  const subtotal = Math.max(0, Number(input.subtotalEur) || 0);

  const promo = input.promoCode?.trim()
    ? await validatePromoterCode(input.promoCode, subtotal, input.productId, rate, { expectedKind: "promo", state })
    : null;
  const promoRec = promo?.valid ? promo.codeRecord : undefined;
  const afterPromo = round2(subtotal - (promo?.valid ? promo.buyerDiscountEur : 0));

  const referral = input.referralCode?.trim()
    ? await validatePromoterCode(input.referralCode, afterPromo, input.productId, rate, {
        expectedKind: "referral",
        buyerEmail: input.buyerEmail,
        state,
      })
    : null;
  const refRec = referral?.valid ? referral.codeRecord : undefined;

  const pricing = computeStackedPricing({
    subtotalEur: subtotal,
    promo: promoRec ? { discountType: promoRec.buyerDiscountType, discountValue: promoRec.buyerDiscountValue } : null,
    referral: refRec
      ? {
          discountType: refRec.buyerDiscountType,
          discountValue: refRec.buyerDiscountValue,
          commissionType: refRec.commissionType,
          commissionRate: refRec.commissionRate,
        }
      : null,
    eurToBdt: rate,
  });

  return { promo, referral, pricing };
}

export async function recordPromoterConversion(input: {
  code: string;
  orderId?: string;
  orderNumber?: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone?: string;
  productId?: string;
  productTitle?: string;
  productName?: string;
  productCategory?: "service" | "product" | "package" | "language_course";
  /** Original order value before any promo/referral discount. */
  orderAmountEur: number;
  orderAmountBdt?: number;
  /** Promo code stacked before this referral code; the referral applies to the remaining price. */
  promoCode?: string;
  promoDiscountEur?: number;
  paymentGateway?: string;
  receivedByAccount?: string;
  conversionRate?: number;
  /** "pending" until payment is verified; "approved" makes the commission payable immediately. */
  status?: "pending" | "approved";
}): Promise<ReferralConversionRecord | null> {
  const rate =
    input.conversionRate && input.conversionRate > 0
      ? input.conversionRate
      : input.orderAmountBdt && input.orderAmountEur > 0
      ? input.orderAmountBdt / input.orderAmountEur
      : DEFAULT_EUR_TO_BDT;

  const orderAmountEur = Math.max(0, Number(input.orderAmountEur || 0));
  const promoDiscountEur = Math.min(orderAmountEur, Math.max(0, Number(input.promoDiscountEur || 0)));
  const afterPromoEur = round2(orderAmountEur - promoDiscountEur);

  const check = await validatePromoterCode(input.code, afterPromoEur, input.productId, rate, {
    buyerEmail: input.buyerEmail,
  });
  if (!check.valid || !check.codeRecord) {
    throw new Error(check.error || `Invalid referral code: ${input.code}`);
  }

  const db = getAdminFirestore();
  const now = new Date().toISOString();
  const codeRec = check.codeRecord;

  const referralDiscountEur = check.buyerDiscountEur;
  const buyerDiscountEur = round2(promoDiscountEur + referralDiscountEur);
  const finalPaidEur = Math.max(0, round2(orderAmountEur - buyerDiscountEur));
  const finalPaidBdt = input.orderAmountBdt
    ? Math.round(Number(input.orderAmountBdt))
    : Math.round(finalPaidEur * rate);
  const status = input.status || "approved";

  const gateway = input.paymentGateway || "BD Bank Account";
  const receivedBy =
    input.receivedByAccount ||
    (gateway.toLowerCase().includes("bkash") ? "rabiul@mysccg.de" : "hasnain@mysccg.de");

  const convId = `CONV-${Date.now().toString(36).toUpperCase()}`;
  const orderNumber = input.orderNumber || input.orderId || `ORD-${Date.now().toString().slice(-6)}`;
  const productTitle = input.productTitle || input.productName || "SCCG Service / Product";

  const record: ReferralConversionRecord = {
    id: convId,
    codeId: codeRec.id,
    code: codeRec.code,
    promoterId: codeRec.promoterId,
    promoterName: codeRec.promoterName,
    promoterEmail: codeRec.promoterEmail,
    orderId: input.orderId || orderNumber,
    orderNumber,
    buyerName: input.buyerName.trim(),
    buyerEmail: input.buyerEmail.trim().toLowerCase(),
    buyerPhone: input.buyerPhone?.trim() || "",
    productId: input.productId || "service",
    productTitle,
    productCategory: input.productCategory || "service",
    orderAmountEur,
    buyerDiscountEur,
    promoCode: input.promoCode ? normalizeReferralCode(input.promoCode) : undefined,
    promoDiscountEur,
    referralDiscountEur,
    codeOrigin: codeRec.codeOrigin,
    allocationPct: codeRec.allocationPct,
    finalPaidEur,
    finalPaidBdt,
    commissionType: codeRec.commissionType,
    commissionRate: codeRec.commissionRate,
    commissionEarnedEur: check.promoterCommissionEur,
    commissionEarnedBdt: check.promoterCommissionBdt,
    paymentGateway: gateway,
    receivedByAccount: receivedBy,
    status,
    creditedToAccountAt: status === "approved" ? now : undefined,
    createdAt: now,
    updatedAt: now,
  };

  await db.collection(CONVERSIONS_COLLECTION).doc(convId).set(record);

  await db
    .collection(CODES_COLLECTION)
    .doc(codeRec.id)
    .set(
      {
        usesCount: (codeRec.usesCount || 0) + 1,
        updatedAt: now,
      },
      { merge: true }
    )
    .catch(() => {});

  if (status === "approved") {
    await postCommissionToWallet(record);
  }

  return record;
}

/** Credit an approved conversion's commission to the referrer's wallet and commission ledger (payable). */
async function postCommissionToWallet(record: ReferralConversionRecord): Promise<void> {
  if (!record.commissionEarnedEur || record.commissionEarnedEur <= 0) return;
  const now = new Date().toISOString();
  const orderNumber = record.orderNumber || record.orderId || record.id;
  const productTitle = record.productTitle;
  const codeRec = {
    id: record.codeId || record.code,
    promoterEmail: record.promoterEmail,
    promoterId: record.promoterId,
    promoterName: record.promoterName,
  };

  try {
    const recipientKey = codeRec.promoterEmail || codeRec.promoterId;
    let wallet = await getCoinWallet(recipientKey);
    if (!wallet) {
      wallet = await createCoinWallet({
        userId: recipientKey,
        userEmail: codeRec.promoterEmail,
        userName: codeRec.promoterName,
        balance: record.commissionEarnedEur,
        currency: "EUR",
        totalEarned: record.commissionEarnedEur,
        totalSpent: 0,
        status: "active",
        createdAt: now,
      });
    } else {
      await updateCoinWallet(wallet.userId, {
        balance: Number((wallet.balance + record.commissionEarnedEur).toFixed(2)),
        totalEarned: Number(((wallet.totalEarned || 0) + record.commissionEarnedEur).toFixed(2)),
      });
    }

    if (wallet) {
      await createCoinTransaction({
        walletId: wallet.id,
        userId: wallet.userId,
        type: "earn-referral" as any,
        amount: record.commissionEarnedEur,
        currency: "EUR",
        description: `Promoter Commission (${record.code}) — Buyer: ${record.buyerName} (${productTitle})`,
        referenceId: orderNumber,
        createdAt: now,
      } as any);
    }

    await createCommissionLedgerEntry({
      entryType: "commission-posted",
      recipientId: recipientKey,
      recipientName: codeRec.promoterName,
      recipientType: "partner",
      salesOrderId: orderNumber,
      orderNumber,
      promoCodeId: codeRec.id,
      amount: record.commissionEarnedEur,
      currency: "EUR",
      runningBalance: record.commissionEarnedEur,
      description: `Promoter Referral Commission (${record.code}) — ${record.buyerName} — ${productTitle}`,
      createdAt: now,
      createdBy: "referral-engine",
    });
  } catch {
    // Non-blocking SharePoint wallet/ledger sync
  }
}

/**
 * Payment for an order was confirmed: make its pending referral commissions payable
 * (status "approved") and credit them to the referrer's wallet. Idempotent.
 */
export async function approveReferralConversionsForOrder(
  orderId: string,
  approvedBy = "payment-verification"
): Promise<number> {
  if (!orderId) return 0;
  const db = getAdminFirestore();
  const snap = await db.collection(CONVERSIONS_COLLECTION).where("orderId", "==", orderId).get().catch(() => null);
  if (!snap || snap.empty) return 0;

  const now = new Date().toISOString();
  let approved = 0;
  for (const doc of snap.docs) {
    const data = doc.data() as ReferralConversionRecord & { deleted?: boolean };
    if (data.deleted || data.status !== "pending") continue;
    await doc.ref.set(
      { status: "approved", creditedToAccountAt: now, updatedAt: now, adminNotes: `Auto-approved after payment (${approvedBy})` },
      { merge: true }
    );
    await postCommissionToWallet({ ...data, id: doc.id, status: "approved" });
    approved += 1;
  }
  return approved;
}

/** Order was cancelled before payment: cancel its pending commissions and release the code use. */
export async function cancelReferralConversionsForOrder(orderId: string, reason = "Order cancelled"): Promise<number> {
  if (!orderId) return 0;
  const db = getAdminFirestore();
  const snap = await db.collection(CONVERSIONS_COLLECTION).where("orderId", "==", orderId).get().catch(() => null);
  if (!snap || snap.empty) return 0;

  const now = new Date().toISOString();
  let cancelled = 0;
  for (const doc of snap.docs) {
    const data = doc.data() as ReferralConversionRecord & { deleted?: boolean };
    if (data.deleted || (data.status !== "pending" && data.status !== "on_hold")) continue;
    await doc.ref.set({ status: "cancelled", updatedAt: now, adminNotes: reason }, { merge: true });
    if (data.codeId) {
      const codeRef = db.collection(CODES_COLLECTION).doc(data.codeId);
      const codeDoc = await codeRef.get().catch(() => null);
      const uses = Number(codeDoc?.data()?.usesCount || 0);
      if (codeDoc?.exists && uses > 0) await codeRef.set({ usesCount: uses - 1, updatedAt: now }, { merge: true });
    }
    cancelled += 1;
  }
  return cancelled;
}

/** Count one use of a promo (non-commission) code. Best effort. */
export async function recordPromoCodeUse(rawCode: string): Promise<void> {
  const clean = normalizeReferralCode(rawCode);
  if (!clean) return;
  try {
    const state = await getReferralSystemData();
    const match = state.codes.find((c) => c.code === clean);
    if (!match) return;
    const now = new Date().toISOString();
    if (match.id.startsWith("sp-") && match.sharepointPromoId) {
      await updatePromoCode(match.sharepointPromoId, { currentUses: (match.usesCount || 0) + 1 });
    } else {
      await getAdminFirestore()
        .collection(CODES_COLLECTION)
        .doc(match.id)
        .set({ usesCount: (match.usesCount || 0) + 1, updatedAt: now }, { merge: true });
    }
  } catch {
    // Usage counters must never block checkout
  }
}

// ============================================================
// 3b. Commission Allocation, Custom Client Codes & Default Accounts
// ============================================================

/** Partners share up to this % of each referred sale between the client (upfront discount) and themselves. */
export const PARTNER_REFERRAL_ALLOCATION_PCT = 20;

/** A partner's referral share: the admin-set value, otherwise the 20% default. Never throws. */
export async function getPartnerReferralAllocationByEmail(email: string): Promise<number> {
  try {
    const snap = await getAdminFirestore()
      .collection(PROMOTERS_COLLECTION)
      .where("email", "==", email.trim().toLowerCase())
      .limit(1)
      .get();
    const pct = Number(snap.empty ? 0 : snap.docs[0].data().commissionAllocationPct || 0);
    return pct > 0 ? round2(pct) : PARTNER_REFERRAL_ALLOCATION_PCT;
  } catch {
    return PARTNER_REFERRAL_ALLOCATION_PCT;
  }
}

/**
 * The total % a referrer can split between a client discount and their own commission.
 * Priority: explicit allocation set by admin → partners: 20% → others: default commission + default discount.
 */
export async function getCommissionAllocationPct(profile: PromoterProfile, roleHint?: PromoterRole): Promise<number> {
  if (profile.commissionAllocationPct && profile.commissionAllocationPct > 0) {
    return round2(profile.commissionAllocationPct);
  }
  if (profile.role === "partner" || roleHint === "partner") return PARTNER_REFERRAL_ALLOCATION_PCT;
  const isPercentType = profile.defaultCommissionType === "percentage" || profile.defaultCommissionType === "percent";
  return round2((isPercentType ? profile.defaultCommissionRate : 0) + (profile.buyerDiscountPct || 0));
}

/**
 * Partners' default code gives the client no upfront discount — the partner keeps the whole
 * allocation and can share part of it with a client via a custom code. Migrates partner
 * defaults still on the legacy auto-generated 5% discount / 10% commission. Returns true if changed.
 */
async function alignPartnerDefaultCode(profile: PromoterProfile, codes: PromoterCodeRecord[]): Promise<boolean> {
  const isLegacyProfile = Number(profile.buyerDiscountPct) === 5 && Number(profile.defaultCommissionRate) === 10;
  const defaultCode = codes.find((c) => c.code === normalizeReferralCode(profile.referralCode));
  const isLegacyCode =
    !!defaultCode &&
    defaultCode.codeOrigin !== "custom" &&
    !defaultCode.id.startsWith("sp-") &&
    Number(defaultCode.buyerDiscountValue) === 5 &&
    Number(defaultCode.commissionRate) === 10;
  if (!isLegacyProfile && !isLegacyCode) return false;

  const allocation = await getCommissionAllocationPct(profile, "partner");
  const db = getAdminFirestore();
  const now = new Date().toISOString();
  if (isLegacyProfile) {
    await db.collection(PROMOTERS_COLLECTION).doc(profile.id).set(
      { role: "partner", buyerDiscountPct: 0, defaultCommissionRate: allocation, defaultCommissionType: "percentage", updatedAt: now },
      { merge: true }
    );
  }
  if (isLegacyCode && defaultCode) {
    await db.collection(CODES_COLLECTION).doc(defaultCode.id).set(
      {
        buyerDiscountType: "none",
        buyerDiscountValue: 0,
        commissionType: "percentage",
        commissionRate: allocation,
        allocationPct: allocation,
        codeKind: "referral",
        codeOrigin: "default",
        updatedAt: now,
      },
      { merge: true }
    );
    if (defaultCode.sharepointPromoId) {
      await updatePromoCode(defaultCode.sharepointPromoId, { discountType: "none", discountValue: 0 }).catch(() => {});
    }
  }
  return true;
}

function suggestCustomCode(ownerName: string, clientName?: string): string {
  const owner = (ownerName || "SCCG").replace(/[^a-zA-Z0-9]/g, "").slice(0, 5).toUpperCase() || "SCCG";
  const client = (clientName || "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase();
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();
  return normalizeReferralCode(`${owner}-${client || "VIP"}${suffix}`);
}

/**
 * A partner/referrer issues a custom referral code for a specific client.
 * The client discount comes out of the referrer's own allocation, so the referrer's
 * commission on purchases with this code is reduced by the same amount.
 */
export async function createCustomReferralCode(input: {
  ownerEmail: string;
  ownerName?: string;
  role?: PromoterRole;
  buyerDiscountPct: number;
  code?: string;
  clientName?: string;
  clientEmail?: string;
  maxUses?: number | null;
  expiresAt?: string | null;
  productScope?: string;
}): Promise<{ code: PromoterCodeRecord; allocationPct: number; commissionPct: number }> {
  const dashboard = await getPromoterDashboardByEmail(input.ownerEmail, input.ownerName, input.role || "partner");
  const profile = dashboard.profile;
  if (!profile.active) throw new Error("Your referral account is currently on hold. Please contact SCCG.");

  const allocationPct = await getCommissionAllocationPct(profile, input.role || "partner");
  const split = splitAllocation(allocationPct, input.buyerDiscountPct);
  if (!split.ok) throw new Error(split.error);

  const requested = input.code ? normalizeReferralCode(input.code) : "";
  if (requested && (requested.length < 4 || requested.length > 20)) {
    throw new Error("Custom code must be 4–20 characters (letters, numbers, - or _).");
  }

  let attempts = 0;
  let codeText = requested || suggestCustomCode(profile.name, input.clientName);
  for (;;) {
    try {
      const record = await createPromoterCode({
        code: codeText,
        promoterId: profile.id,
        promoterName: profile.name,
        promoterEmail: profile.email,
        campaignName: input.clientName?.trim()
          ? `Custom code for ${input.clientName.trim()}`
          : `Custom client code by ${profile.name}`,
        productScope: input.productScope || "all",
        commissionType: "percentage",
        commissionRate: split.commissionPct,
        buyerDiscountType: "percentage",
        buyerDiscountValue: split.buyerDiscountPct,
        maxUses: input.maxUses ?? null,
        expiresAt: input.expiresAt || null,
        createdByEmail: profile.email,
        codeKind: "referral",
        codeOrigin: "custom",
        allocationPct,
        clientName: input.clientName,
        clientEmail: input.clientEmail,
        rejectIfExists: true,
      });
      return { code: record, allocationPct, commissionPct: split.commissionPct };
    } catch (err) {
      // Auto-generated codes retry on collision; user-chosen codes report it.
      if (requested || attempts >= 4 || !(err instanceof Error) || !err.message.includes("already taken")) throw err;
      attempts += 1;
      codeText = suggestCustomCode(profile.name, input.clientName);
    }
  }
}

/**
 * Admin: set a partner's referral allocation (null/0 = default 20%). The partner's default code
 * follows the new allocation when it gives no client discount; issued custom codes keep their terms.
 */
export async function setPartnerReferralAllocation(input: {
  email: string;
  name?: string;
  allocationPct: number | null;
}): Promise<number> {
  const pct = input.allocationPct && input.allocationPct > 0 ? round2(input.allocationPct) : 0;
  if (pct > 100) throw new Error("Referral allocation cannot exceed 100%.");
  const dashboard = await getPromoterDashboardByEmail(input.email, input.name, "partner");
  await updatePromoterProfileById(dashboard.profile.id, { commissionAllocationPct: pct, role: "partner" });

  const effective = pct > 0 ? pct : PARTNER_REFERRAL_ALLOCATION_PCT;
  const defaultCode = dashboard.codes.find(
    (c) => c.code === normalizeReferralCode(dashboard.profile.referralCode) && c.codeOrigin !== "custom"
  );
  if (defaultCode && !defaultCode.id.startsWith("sp-") && Number(defaultCode.buyerDiscountValue || 0) === 0) {
    await getAdminFirestore()
      .collection(CODES_COLLECTION)
      .doc(defaultCode.id)
      .set(
        { commissionRate: effective, allocationPct: effective, updatedAt: new Date().toISOString() },
        { merge: true }
      );
    await getAdminFirestore()
      .collection(PROMOTERS_COLLECTION)
      .doc(dashboard.profile.id)
      .set({ defaultCommissionRate: effective, buyerDiscountPct: 0 }, { merge: true });
  }
  return effective;
}

/** Pause/resume a custom code — only its owner may do this, and only for custom codes. */
export async function setOwnCustomCodeActive(ownerEmail: string, codeId: string, active: boolean): Promise<void> {
  const db = getAdminFirestore();
  const ref = db.collection(CODES_COLLECTION).doc(codeId);
  const doc = await ref.get();
  const data = doc.data() as PromoterCodeRecord | undefined;
  if (!doc.exists || !data) throw new Error("Code not found.");
  if ((data.promoterEmail || "").toLowerCase() !== ownerEmail.trim().toLowerCase()) {
    throw new Error("You can only manage your own codes.");
  }
  if (data.codeOrigin !== "custom") throw new Error("Only custom client codes can be paused here.");
  await ref.set({ active, status: active ? "active" : "paused", updatedAt: new Date().toISOString() }, { merge: true });
}

/**
 * Called when an account is created: guarantees the person has a referral profile
 * and a default personal referral code. Never throws.
 */
export async function ensureDefaultReferralAccount(input: {
  email: string;
  name?: string;
  role?: string;
}): Promise<PromoterProfile | null> {
  try {
    const email = (input.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) return null;
    const r = (input.role || "").toLowerCase();
    const role: PromoterRole = r.startsWith("partner")
      ? "partner"
      : r === "customer"
      ? "customer"
      : ["admin", "sccg-admin", "sccg-staff", "project-admin"].includes(r)
      ? "staff"
      : "candidate";

    const existing = await getAdminFirestore()
      .collection(PROMOTERS_COLLECTION)
      .where("email", "==", email)
      .limit(1)
      .get()
      .catch(() => null);
    if (existing && !existing.empty) {
      const current = existing.docs[0].data() as PromoterProfile & { deleted?: boolean };
      if (!current.deleted) {
        const code = current.referralCode ? normalizeReferralCode(current.referralCode) : "";
        const codeSnap = code
          ? await getAdminFirestore().collection(CODES_COLLECTION).where("code", "==", code).limit(1).get().catch(() => null)
          : null;
        if (codeSnap && !codeSnap.empty) return { ...current, id: existing.docs[0].id };
        // Keep admin-tuned settings; only re-create the missing default code.
        return await createOrUpdatePromoterProfile({ name: current.name || input.name || email, email });
      }
    }

    // Partners: default code = no upfront client discount, full 20% commission.
    // Others: client gets 5% off, referrer earns 10%.
    const isPartner = role === "partner";
    return await createOrUpdatePromoterProfile({
      name: input.name || email.split("@")[0],
      email,
      role,
      defaultCommissionType: "percentage",
      defaultCommissionRate: isPartner ? PARTNER_REFERRAL_ALLOCATION_PCT : 10,
      buyerDiscountPct: isPartner ? 0 : 5,
      commissionAllocationPct: undefined,
    });
  } catch (err) {
    console.warn("[referral] ensureDefaultReferralAccount failed:", err instanceof Error ? err.message : err);
    return null;
  }
}

// ============================================================
// 4. User Promoter Dashboard & Payout Requests
// ============================================================

export async function getPromoterDashboardByEmail(
  email: string,
  name?: string,
  role: PromoterRole = "candidate"
): Promise<{
  profile: PromoterProfile;
  codes: PromoterCodeRecord[];
  conversions: ReferralConversionRecord[];
  payoutRequests: ReferralPayoutRequest[];
}> {
  const cleanEmail = email.trim().toLowerCase();
  let state = await getReferralSystemData();

  let profile = state.promoters.find((p) => p.email.toLowerCase() === cleanEmail);
  if (!profile) {
    profile =
      (await ensureDefaultReferralAccount({ email: cleanEmail, name: name || cleanEmail.split("@")[0], role })) ||
      (await createOrUpdatePromoterProfile({
        name: name || cleanEmail.split("@")[0],
        email: cleanEmail,
        role,
        defaultCommissionType: "percentage",
        defaultCommissionRate: 10,
        buyerDiscountPct: 5,
      }));
    state = await getReferralSystemData();
    profile = state.promoters.find((p) => p.email.toLowerCase() === cleanEmail) || profile;
  }

  if (role === "partner") {
    const ownCodes = state.codes.filter(
      (c) => c.promoterEmail.toLowerCase() === cleanEmail || c.promoterId === profile!.id
    );
    if (await alignPartnerDefaultCode(profile, ownCodes).catch(() => false)) {
      state = await getReferralSystemData();
      profile = state.promoters.find((p) => p.email.toLowerCase() === cleanEmail) || profile;
    }
  }

  const codes = state.codes.filter(
    (c) => c.promoterEmail.toLowerCase() === cleanEmail || c.promoterId === profile!.id
  );
  const conversions = state.conversions.filter(
    (c) => c.promoterEmail.toLowerCase() === cleanEmail || c.promoterId === profile!.id
  );
  const payoutRequests = state.payoutRequests.filter(
    (r) => r.promoterEmail.toLowerCase() === cleanEmail || r.promoterId === profile!.id
  );

  return {
    profile,
    codes,
    conversions,
    payoutRequests,
  };
}

export async function requestPromoterPayout(input: {
  promoterEmail: string;
  amountEur: number;
  payoutMethod: PromoterPayoutMethod;
  payoutAccountDetails: string;
  notes?: string;
}): Promise<ReferralPayoutRequest> {
  const cleanEmail = input.promoterEmail.trim().toLowerCase();
  const dashboard = await getPromoterDashboardByEmail(cleanEmail);
  const amountEur = Number(input.amountEur || 0);

  if (amountEur <= 0) {
    throw new Error("Withdrawal amount must be greater than €0.");
  }
  if (amountEur > dashboard.profile.walletBalanceEur) {
    throw new Error(
      `Requested €${amountEur.toFixed(2)} exceeds available wallet balance (€${dashboard.profile.walletBalanceEur.toFixed(2)}).`
    );
  }

  const db = getAdminFirestore();
  const now = new Date().toISOString();
  const id = `PAYREQ-${Date.now().toString(36).toUpperCase()}`;

  const req: ReferralPayoutRequest = {
    id,
    promoterId: dashboard.profile.id,
    promoterName: dashboard.profile.name,
    promoterEmail: cleanEmail,
    amountEur,
    amountBdt: Math.round(amountEur * DEFAULT_EUR_TO_BDT),
    payoutMethod: input.payoutMethod,
    payoutAccountDetails: input.payoutAccountDetails.trim(),
    status: "pending",
    notes: input.notes,
    requestedAt: now,
  };

  await db.collection(PAYOUTS_COLLECTION).doc(id).set(req);
  return req;
}

export async function approveReferralPayout(
  payoutId: string,
  status: "approved" | "paid" | "rejected",
  paidByAccount?: "rabiul@mysccg.de" | "hasnain@mysccg.de",
  transactionReference?: string,
  notes?: string
): Promise<ReferralPayoutRequest | null> {
  const db = getAdminFirestore();
  const docRef = db.collection(PAYOUTS_COLLECTION).doc(payoutId);
  const snap = await docRef.get();
  if (!snap.exists) return null;

  const current = snap.data() as ReferralPayoutRequest;
  const now = new Date().toISOString();

  const updated: ReferralPayoutRequest = {
    ...current,
    id: payoutId,
    status,
    paidByAccount: paidByAccount || current.paidByAccount || "rabiul@mysccg.de",
    transactionReference: transactionReference ?? current.transactionReference ?? "",
    notes: notes ?? current.notes ?? "",
    processedAt: now,
  };

  await docRef.set(updated, { merge: true });

  if (status === "paid" && current.status !== "paid") {
    try {
      const acct = updated.paidByAccount || "rabiul@mysccg.de";
      await createSccgExpenseRecord({
        title: `Promoter Commission Payout — ${current.promoterName}`,
        expenseType: "Marketing",
        expenseSubCategory: "Referral Commission",
        expenseDate: now.slice(0, 10),
        details: `${current.promoterName} (${current.promoterEmail}) — ${current.payoutMethod}: ${current.payoutAccountDetails}`,
        amountEur: current.amountEur,
        conversionRate: current.amountEur > 0 ? current.amountBdt / current.amountEur : DEFAULT_EUR_TO_BDT,
        custodianKey: acct === "rabiul@mysccg.de" ? "rabiul" : "hasnain",
        comments: `Referral Commission Payout Ref: ${updated.transactionReference || payoutId}`,
      });

      await createPayout({
        recipientId: current.promoterEmail || current.promoterId,
        recipientName: current.promoterName,
        recipientType: "partner",
        relatedOrderId: payoutId,
        relatedOrderNumber: payoutId,
        gross: current.amountEur,
        deductions: 0,
        net: current.amountEur,
        currency: "EUR",
        status: "paid",
        payoutDate: now,
        notes: `${current.payoutMethod} (${acct}) — Ref: ${updated.transactionReference || payoutId}`,
        createdAt: current.requestedAt || now,
      });
    } catch {
      // Non-blocking SharePoint sync
    }
  }

  return updated;
}

export async function getReferralCatalogDirectory() {
  const [products, partners, customers] = await Promise.all([
    getProducts().catch(() => []),
    getPartners().catch(() => []),
    getCustomers().catch(() => []),
  ]);

  return {
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category || "Service",
      priceEur: p.retailPriceEur || p.price || 0,
    })),
    people: [
      ...partners.map((p) => ({
        id: p.id,
        name: p.name,
        email: p.email,
        phone: p.phone || "",
        category: "partner" as PromoterCategory,
      })),
      ...customers.map((c) => ({
        id: c.id,
        name: c.name,
        email: c.email,
        phone: c.phone || "",
        category: "customer" as PromoterCategory,
      })),
    ],
  };
}
