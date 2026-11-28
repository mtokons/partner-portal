import type {
  Partner, Product, Order, Client, Activity, Financial,
  Installment, Transaction, Expense, Invoice,
  Customer, Expert, ServicePackage, CustomerPackage,
  Session, ExpertPayment, AppNotification,
  SalesOffer, SalesOfferItem, SalesOrder, SalesOrderItem, ServiceTask,
  Promotion, Referral, Payout,
  EmailTracking, OfferAcceptanceLog,
  PromoCode, PromoCodeUsage, CommissionRule, CommissionLedgerEntry,
  PromoCodeType, PromoCodeStatus,
  CoinWallet, CoinTransaction, GiftCard, GiftCardTransaction, UserRoleEntry,
  SccgCard, SccgCardTransaction,
  KanbanTask,
  SchoolCertificate,
  Candidate, CandidateService, CandidateTask,
  SuccessStory,
  HelpdeskTicket, HelpdeskMessage,
  B2BCompany,
  TierStatus, PartnerMargin,
  ActivityLog,
  SccgCardTransactionType,
} from "@/types";

const isProduction = process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production";
void isProduction;

/**
 * Executes a SharePoint fetch operation.
 * Returns an empty result instead of crashing if SharePoint is unconfigured or failing.
 */
async function runSafe<T>(liveFn: () => Promise<T>, fallback?: () => T): Promise<T> {
  try {
    return await liveFn();
  } catch (err: any) {
    const stack = (new Error().stack || "").split("\n").slice(2, 6).join("\n");
    const msg = err?.message || String(err);
    const code = err?.code || err?.statusCode;

    // Missing list / 404 → warn-once style log; not actionable, just empty.
    if (code === 404 || code === "itemNotFound" || /does not exist/i.test(msg)) {
      console.warn(`[SharePoint] list missing (returning empty): ${msg.split("\n")[0]}`);
    } else if (code === 403 || code === "accessDenied" || /access denied/i.test(msg)) {
      console.warn(`[SharePoint] access denied (returning fallback/empty): ${msg.split("\n")[0]}`);
    } else if (/field name is not recognized|cannot be referenced in filter or orderby/i.test(msg)) {
      // List exists but our code references a column that's missing on this tenant.
      // Non-fatal: feature degrades to empty until the list schema is updated.
      console.warn(`[SharePoint] schema mismatch (returning empty): ${msg.split("\n")[0]}`);
    } else {
      console.error(`[SharePoint] failed: ${msg}\n  caller:\n${stack}`);
    }
    if (fallback) return fallback();
    return ([] as unknown as T);
  }
}

/**
 * Returns diagnostic information about the SharePoint connection.
 */
export async function getSharePointConnectionInfo() {
  const siteUrl = process.env.SHAREPOINT_SITE_URL || null;
  let base = siteUrl?.endsWith('/') ? siteUrl.slice(0, -1) : siteUrl;
  
  if (base && base.includes("/Lists/")) {
    base = base.split("/Lists/")[0];
  }
  
  // Build URLs for all known SharePoint lists
  const listUrls: Record<string, string> = {};
  if (base) {
    const lists = [
      "SalesOrders", "SalesOffers", "SalesOfferItems",
      "Clients", "Products", "Orders",
      "Financials", "Expenses", "Invoices",
      "KanbanTasks", "Activities", "Partners",
      "Installments", "Transactions",
      "Promotions", "Referrals", "Payouts",
      "CoinWallets", "CoinTransactions", "GiftCards", "GiftCardTransactions",
      "UserProfiles", "UserRoles", "SchoolCertificates", "CareerProfiles",
      "PromoCodes", "PromoCodeUsages", "CommissionRules", "CommissionLedger",
      "AppNotifications", "EmailTracking", "OfferAcceptanceLog",
      "Candidates", "CandidateServices", "CandidateTasks",
      "HelpdeskTickets", "HelpdeskMessages",
    ];
    lists.forEach(l => { listUrls[l] = `${base}/Lists/${l}/AllItems.aspx`; });
  }

  return {
    isProduction,
    env: process.env.VERCEL_ENV || process.env.NODE_ENV || "development",
    hasConfig: !!(process.env.AZURE_AD_CLIENT_ID && process.env.AZURE_AD_CLIENT_SECRET),
    siteUrl,
    listUrls,
  };
}

// ============================================================
// SharePoint Internal Field Mappings
// ============================================================
// If your SharePoint list uses internal names like 'field_1', 'field_2' instead 
// of 'Name', 'Email', etc., update these mappings below.
// ============================================================

const CL_COL = { // SCCG Client
  partnerId: "PartnerId",
  name: "Name",
  email: "Email",
  phone: "Phone",
  company: "Company",
  address: "Address",
  createdAt: "CreatedAt",
};

// Legacy intake list used in some live tenants ("SCCG Client") with auto-generated internal names.
// Discovered via scripts/inspect-list.mjs output (e.g. field_2 address, field_3 phone, field_4 email).
const LEGACY_SCCG_CLIENT_COL = {
  name: "Title",
  address: "field_2",
  phone: "field_3",
  email: "field_4",
} as const;

function encodeListName(listDisplayName: string): string {
  // Graph supports /lists/{list-id} or /lists/{list-title}. If using title, it must be URL-encoded.
  return encodeURIComponent(listDisplayName);
}

function escapeODataLiteral(value: string): string {
  return String(value).replace(/'/g, "''");
}

async function resolveFirstExistingListDisplayName(candidates: string[]): Promise<string> {
  const { graphGetSafe, resolveSiteId } = await import("@/lib/graph");
  const siteId = await resolveSiteId();
  for (const name of candidates) {
    const q = escapeODataLiteral(name);
    const res = await graphGetSafe<{ value?: Array<{ id: string; displayName: string }> }>(
      `/sites/${siteId}/lists?$filter=displayName eq '${q}'&$top=1`
    );
    if (res?.value?.[0]?.displayName) return res.value[0].displayName;
  }
  // Fall back to the first candidate (will later surface as 404 via runSafe if missing)
  return candidates[0]!;
}

async function getClientsListName(): Promise<string> {
  // Allow explicit override for tenant-specific naming.
  const override = process.env.SHAREPOINT_CLIENTS_LIST_NAME;
  if (override) return override;
  // Prefer the provisioned list, but fall back to legacy populated list if that's what exists.
  return resolveFirstExistingListDisplayName(["Clients", "SCCG Client"]);
}

const SO_COL = { // SCCG Sales Offers
  offerNumber: "OfferNumber",
  partnerId: "PartnerId",
  partnerName: "PartnerName",
  clientId: "ClientId",
  clientName: "ClientName",
  clientEmail: "ClientEmail",
  status: "Status",
  subtotal: "Subtotal",
  discount: "Discount",
  discountType: "DiscountType",
  totalAmount: "TotalAmount",
  validUntil: "ValidUntil",
  notes: "Notes",
  createdBy: "CreatedBy",
  createdAt: "CreatedAt",
  updatedAt: "UpdatedAt",
  sentAt: "SentAt",
  acceptedAt: "AcceptedAt",
  rejectedAt: "RejectedAt",
  salesOrderId: "SalesOrderId",
};

const SOI_COL = { // SCCG Sales Offer Items
  salesOfferId: "SalesOfferId",
  productId: "ProductId",
  productName: "ProductName",
  quantity: "Quantity",
  unitPrice: "UnitPrice",
  totalPrice: "TotalPrice",
};

const ORD_COL = { // SCCG Sales Orders
  orderNumber: "OrderNumber",
  salesOfferId: "SalesOfferId",
  offerNumber: "OfferNumber",
  partnerId: "PartnerId",
  partnerName: "PartnerName",
  clientId: "ClientId",
  clientName: "ClientName",
  clientEmail: "ClientEmail",
  status: "Status",
  totalAmount: "TotalAmount",
  notes: "Notes",
  createdBy: "CreatedBy",
  createdAt: "CreatedAt",
  updatedAt: "UpdatedAt",
  completedAt: "CompletedAt",
};

const ORDI_COL = { // SCCG Sales Order Items
  salesOrderId: "SalesOrderId",
  productId: "ProductId",
  productName: "ProductName",
  quantity: "Quantity",
  unitPrice: "UnitPrice",
  totalPrice: "TotalPrice",
};

const ST_COL = { // SCCG Service Tasks
  salesOrderId: "SalesOrderId",
  orderNumber: "OrderNumber",
  title: "Title",
  description: "Description",
  assignedTo: "AssignedTo",
  status: "Status",
  priority: "Priority",
  dueDate: "DueDate",
  completedAt: "CompletedAt",
  createdAt: "CreatedAt",
  updatedAt: "UpdatedAt",
};

const PR_COL = { // SCCG Products
  name: "Title", // Default SharePoint name field
  sku: "Sku",
  unit: "Unit",
  sessionsCount: "SessionsCount",
  retailPriceEur: "RetailPriceEur",
  retailPriceBdt: "RetailPriceBdt",
  initialPayment: "InitialPayment",
  category: "Category",
  price: "Price",
  description: "Description",
  stock: "Stock",
  imageUrl: "ImageUrl",
  discount: "Discount",
  discountType: "DiscountType",
  discountExpiry: "DiscountExpiry",
  isAvailable: "IsAvailable",
  tags: "SalesTags",
  sortOrder: "SortOrder",
  hasInstallment: "Instalment",
  installmentQty: "InstalmentQty",
};

const SO_COL_EXT = { // SCCG Sales Offers — extended fields
  saleType: "SaleType",
  referralId: "ReferralId",
  referralName: "ReferralName",
  referralPercent: "ReferralPercent",
};

const PROMO_COL = { // SCCG Promotions
  title: "Title",
  description: "Description",
  type: "Type",
  appliesTo: "AppliesTo",
  productId: "ProductId",
  category: "Category",
  discountType: "DiscountType",
  discountValue: "DiscountValue",
  startDate: "StartDate",
  endDate: "EndDate",
  isActive: "IsActive",
  imageUrl: "ImageUrl",
  priority: "Priority",
};

const REF_COL = { // SCCG Referrals
  referrerId: "ReferrerId",
  referrerName: "ReferrerName",
  referrerType: "ReferrerType",
  salesOfferId: "SalesOfferId",
  salesOrderId: "SalesOrderId",
  percentage: "Percentage",
  amount: "Amount",
  status: "Status",
  createdAt: "CreatedAt",
};

const ACT_COL = { // SCCG Activities
  clientId: "RelatedId",
  partnerId: "PartnerId",
  type: "Type",
  title: "Title",
  description: "Description",
  date: "CreatedAt",
  createdBy: "CreatedBy",
  createdAt: "CreatedAt",
};

const ACTLOG_COL = { // SCCG ActivityLog (audit trail)
  actorEmail: "Title",
  actorId: "ActorId",
  actorName: "ActorName",
  actorRole: "ActorRole",
  action: "Action",
  description: "Description",
  targetId: "TargetId",
  targetEmail: "TargetEmail",
  targetName: "TargetName",
  console: "Console",
  ipAddress: "IpAddress",
  userAgent: "UserAgent",
  createdAt: "CreatedAt",
};

const PAY_COL = { // SCCG Payouts
  recipientId: "RecipientId",
  recipientName: "RecipientName",
  recipientType: "RecipientType",
  relatedOrderId: "RelatedOrderId",
  relatedOrderNumber: "RelatedOrderNumber",
  gross: "Gross",
  deductions: "Deductions",
  net: "Net",
  currency: "Currency",
  status: "Status",
  payoutDate: "PayoutDate",
  notes: "Notes",
  createdAt: "CreatedAt",
};

const EXP_COL = { // SCCG Experts
  name: "Name",
  email: "Email",
  phone: "Phone",
  specialization: "Specialization",
  bio: "Bio",
  status: "Status",
  rating: "Rating",
  totalSessionsCompleted: "TotalSessionsCompleted",
  updatedByRabiulCount: "UpdatedByRabiulCount",
  historicalLoggedCount: "HistoricalLoggedCount",
  ratePerSession: "RatePerSession",
  sessionRateBdt: "SessionRateBdt",
  firebaseUid: "FirebaseUid",
  createdAt: "CreatedAt",
};

export const DEFAULT_SESSION_RATE_BDT = 2000;

const readRateBdt = (f: Record<string, any>) => {
  const n = Number(f[EXP_COL.sessionRateBdt]);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

const UP_COL = { // SCCG User Profiles
  displayName: "Title", // Default SharePoint Name field
  email: "Email",
  phone: "Phone",
  role: "Role",
  company: "Company",
  specialization: "Specialization",
  status: "Status",
  category: "Category",
  firebaseUid: "FirebaseUid",
  createdAt: "CreatedAt",
  updatedAt: "UpdatedAt",
};

const UR_COL = { // User Roles list
  userAccountId: "UserAccountId",
  role: "Role",
  status: "Status",
  grantedAt: "GrantedAt",
  grantedBy: "GrantedBy",
  revokedAt: "RevokedAt",
  notes: "Notes",
};

const CW_COL = { // Coin Wallets
  userId: "UserId",
  userName: "UserName",
  userEmail: "UserEmail",
  balance: "Balance",
  currency: "Currency",
  totalEarned: "TotalEarned",
  totalSpent: "TotalSpent",
  status: "Status",
  createdAt: "CreatedAt",
  updatedAt: "UpdatedAt",
};

const CT_COL = { // Coin Transactions
  walletId: "WalletId",
  userId: "UserId",
  type: "TransactionType",
  amount: "Amount",
  balanceBefore: "BalanceBefore", // Optional/May be missing
  balanceAfter: "RunningBalance",
  description: "Description",
  reference: "ReferenceId",
  date: "CreatedAt",
  createdBy: "CreatedBy",
};

const PART_COL = { // SCCG Partners
  name: "Title",
  email: "Email",
  passwordHash: "PasswordHash",
  role: "Role",
  status: "Status",
  company: "Company",
  phone: "Phone",
  partnerType: "PartnerType",
  partnerCode: "PartnerCode",
  commissionTier: "CommissionTier",
  tierStatus: "TierStatus",
  marginPercentage: "MarginPercentage",
  onboardingStatus: "OnboardingStatus",
  salesTarget: "SalesTarget",
  preferredCurrency: "PreferredCurrency",
  createdAt: "CreatedAt",
};

const KT_COL = { // Kanban Tasks
  title: "Title",
  description: "Description",
  status: "Status",
  priority: "Priority",
  dueDate: "DueDate",
  assignedTo: "AssignedTo",
  assignedToName: "AssignedToName",
  assignedToEmail: "AssignedToEmail",
  tags: "Tags",
  comments: "Comments",
  createdBy: "CreatedBy",
  createdAt: "CreatedAt",
  updatedAt: "UpdatedAt",
};

const SP_COL = { // Service Packages
  name: "Title",
  category: "Category",
  description: "Description",
  price: "Price",
  sessionsCount: "SessionsCount",
  durationWeeks: "DurationWeeks",
  isFeatured: "IsFeatured",
  isActive: "IsActive",
};

const CP_COL = { // Customer Packages
  customerId: "CustomerId",
  customerName: "CustomerName",
  partnerId: "PartnerId",
  packageId: "ServicePackageId",
  packageName: "PackageName",
  expertId: "ExpertId",
  expertName: "ExpertName",
  status: "Status",
  completedSessions: "CompletedSessions",
  totalSessions: "TotalSessions",
  totalAmount: "TotalAmount",
  amountPaid: "AmountPaid",
  startDate: "StartDate",
  endDate: "EndDate",
  createdAt: "CreatedAt",
};

const SESS_COL = { // Sessions
  packageId: "PackageId",
  customerId: "CustomerId",
  clientName: "ClientName",
  partnerId: "PartnerId",
  expertId: "ExpertId",
  expertName: "ExpertName",
  status: "Status",
  sessionNumber: "SessionNumber",
  totalSessions: "TotalSessions",
  scheduledAt: "ScheduledAt",
  completedAt: "CompletedAt",
  durationMinutes: "DurationMinutes",
  meetingUrl: "MeetingUrl",
  expertNotes: "ExpertNotes",
  studentNotes: "StudentNotes",
  candidateType: "CandidateType",
  attachmentUrl: "AttachmentUrl",
  sessionDetailsOverride: "SessionDetailsOverride",
  createdAt: "CreatedAt",
};

const TPL_COL = { // EmailTemplates
  templateKey: "Title",
  subjectTemplate: "SubjectTemplate",
  htmlBodyTemplate: "HtmlBodyTemplate",
};

// ============================================================
// Partners
// ============================================================

export async function getPartnerByEmail(email: string): Promise<Partner | null> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    let url = `${await getSiteListUrlAsync("Partners")}?$filter=fields/${PART_COL.email} eq '${email}'&$expand=fields`;
    let res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    if (!res.value.length && email.toLowerCase() !== email) {
      url = `${await getSiteListUrlAsync("Partners")}?$filter=fields/${PART_COL.email} eq '${email.toLowerCase()}'&$expand=fields`;
      res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    }
    if (!res.value.length) {
      const allUrl = `${await getSiteListUrlAsync("Partners")}?$expand=fields`;
      const allRes = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(allUrl);
      const matched = allRes.value.find(item => String(item.fields[PART_COL.email] || "").toLowerCase() === email.toLowerCase());
      if (matched) res = { value: [matched] };
    }
    if (!res.value.length) return null;
    const item = res.value[0];
    const f = item.fields;
    return { 
      id: String(item.id), 
      name: String(f[PART_COL.name] || ""), 
      email: String(f[PART_COL.email] || ""), 
      passwordHash: String(f[PART_COL.passwordHash] || ""), 
      role: String(f[PART_COL.role] || "partner") as Partner["role"], 
      status: String(f[PART_COL.status] || "active") as Partner["status"], 
      company: String(f[PART_COL.company] || ""), 
      partnerType: (f[PART_COL.partnerType] as any) || "individual",
      partnerCode: String(f[PART_COL.partnerCode] || ""),
      commissionTier: (f[PART_COL.commissionTier] as any) || "standard",
      tierStatus: f[PART_COL.tierStatus] ? (String(f[PART_COL.tierStatus]) as TierStatus) : undefined,
      marginPercentage: f[PART_COL.marginPercentage] ? (Number(f[PART_COL.marginPercentage]) as PartnerMargin) : undefined,
      onboardingStatus: (String(f[PART_COL.onboardingStatus] || "approved").toLowerCase() as any),
      salesTarget: f[PART_COL.salesTarget] ? Number(f[PART_COL.salesTarget]) : undefined,
      preferredCurrency: f[PART_COL.preferredCurrency] ? String(f[PART_COL.preferredCurrency]) : undefined,
      logoUrl: f.LogoUrl ? String(f.LogoUrl) : undefined,
      createdAt: String(f[PART_COL.createdAt] || new Date().toISOString()) 
    } as Partner;
  }, () => null);
}

export async function getPartners(): Promise<Partner[]> {
  return runSafe(
    async () => {
      const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
      const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(
        `${await getSiteListUrlAsync("Partners")}?$expand=fields`
      );
      return res.value.map((item) => {
        const f = item.fields;
        return {
          id: String(item.id),
          name: String(f[PART_COL.name] || ""),
          email: String(f[PART_COL.email] || ""),
          passwordHash: String(f[PART_COL.passwordHash] || ""),
          role: (f[PART_COL.role] as any) || "partner",
          status: (f[PART_COL.status] as any) || "active",
          company: String(f[PART_COL.company] || ""),
          phone: String(f[PART_COL.phone] || ""),
          partnerType: (f[PART_COL.partnerType] as any) || "individual",
          partnerCode: String(f[PART_COL.partnerCode] || ""),
          commissionTier: (f[PART_COL.commissionTier] as any) || "standard",
          tierStatus: f[PART_COL.tierStatus] ? (String(f[PART_COL.tierStatus]) as TierStatus) : undefined,
          marginPercentage: f[PART_COL.marginPercentage] ? (Number(f[PART_COL.marginPercentage]) as PartnerMargin) : undefined,
          onboardingStatus: (String(f[PART_COL.onboardingStatus] || "approved").toLowerCase() as any),
          salesTarget: f[PART_COL.salesTarget] ? Number(f[PART_COL.salesTarget]) : undefined,
          preferredCurrency: f[PART_COL.preferredCurrency] ? String(f[PART_COL.preferredCurrency]) : undefined,
          createdAt: String(f[PART_COL.createdAt] || ""),
        } as Partner;
      });
    }
  );
}

export async function createPartner(data: Omit<Partner, "id" | "createdAt">): Promise<Partner> {
  return runSafe(async () => {
    const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
    const body = {
      [PART_COL.name]: data.name,
      [PART_COL.email]: data.email,
      [PART_COL.passwordHash]: data.passwordHash,
      [PART_COL.role]: data.role,
      [PART_COL.status]: data.status,
      [PART_COL.company]: data.company,
      [PART_COL.phone]: data.phone,
      [PART_COL.partnerType]: data.partnerType,
      [PART_COL.partnerCode]: data.partnerCode || `PRT-${crypto.randomUUID().split("-")[0].toUpperCase()}`,
      [PART_COL.commissionTier]: data.commissionTier,
      [PART_COL.tierStatus]: data.tierStatus,
      [PART_COL.marginPercentage]: data.marginPercentage,
      [PART_COL.onboardingStatus]: data.onboardingStatus,
      [PART_COL.createdAt]: new Date().toISOString(),
    };
    const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("Partners"), { fields: body });
    return { ...data, id: String(res.id), createdAt: body[PART_COL.createdAt] as string };
  });
}

export async function updatePartnerStatus(id: string, status: Partner["status"]): Promise<void> {
  return runSafe(async () => {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    await graphPatch(`${await getSiteListUrlAsync("Partners")}/${id}/fields`, { [PART_COL.status]: status });
  });
}

export async function approvePartnerOnboarding(id: string): Promise<void> {
  return runSafe(async () => {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    await graphPatch(`${await getSiteListUrlAsync("Partners")}/${id}/fields`, { 
      [PART_COL.onboardingStatus]: "approved",
      [PART_COL.status]: "active"
    });
  });
}

export async function updatePartnerTierAndMargin(
  id: string,
  tierStatus: TierStatus,
  marginPercentage: PartnerMargin
): Promise<void> {
  return runSafe(async () => {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    await graphPatch(`${await getSiteListUrlAsync("Partners")}/${id}/fields`, {
      [PART_COL.tierStatus]: tierStatus,
      [PART_COL.marginPercentage]: marginPercentage,
    });
  });
}

export async function updatePartnerSalesTarget(id: string, salesTarget: number): Promise<void> {
  return runSafe(async () => {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    await graphPatch(`${await getSiteListUrlAsync("Partners")}/${id}/fields`, {
      [PART_COL.salesTarget]: salesTarget,
    });
  });
}

export async function getPartnerById(id: string): Promise<Partner | null> {
  return runSafe(async () => {
    const { graphGetSafe, getSiteListUrlAsync } = await import("@/lib/graph");
    const item = await graphGetSafe<{ id: string; fields: Record<string, any> }>(
      `${await getSiteListUrlAsync("Partners")}/${id}?$expand=fields`
    );
    if (!item) return null;
    const f = item.fields;
    return {
      id: String(item.id),
      name: String(f[PART_COL.name] || ""),
      email: String(f[PART_COL.email] || ""),
      passwordHash: String(f[PART_COL.passwordHash] || ""),
      role: (f[PART_COL.role] as any) || "partner",
      status: (f[PART_COL.status] as any) || "active",
      company: String(f[PART_COL.company] || ""),
      phone: String(f[PART_COL.phone] || ""),
      partnerType: (f[PART_COL.partnerType] as any) || "individual",
      partnerCode: String(f[PART_COL.partnerCode] || ""),
      commissionTier: (f[PART_COL.commissionTier] as any) || "standard",
      tierStatus: f[PART_COL.tierStatus] ? (String(f[PART_COL.tierStatus]) as TierStatus) : undefined,
      marginPercentage: f[PART_COL.marginPercentage] ? (Number(f[PART_COL.marginPercentage]) as PartnerMargin) : undefined,
      onboardingStatus: (String(f[PART_COL.onboardingStatus] || "approved").toLowerCase() as any),
      salesTarget: f[PART_COL.salesTarget] ? Number(f[PART_COL.salesTarget]) : undefined,
      preferredCurrency: f[PART_COL.preferredCurrency] ? String(f[PART_COL.preferredCurrency]) : undefined,
      createdAt: String(f[PART_COL.createdAt] || ""),
    } as Partner;
  });
}

export async function updatePartner(id: string, data: Partial<Omit<Partner, "id" | "createdAt">>): Promise<void> {
  return runSafe(async () => {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    const fields: Record<string, unknown> = {};
    if (data.name !== undefined)              fields[PART_COL.name]             = data.name;
    if (data.email !== undefined)             fields[PART_COL.email]            = data.email;
    if (data.passwordHash !== undefined)      fields[PART_COL.passwordHash]      = data.passwordHash;
    if (data.company !== undefined)           fields[PART_COL.company]          = data.company;
    if (data.phone !== undefined)             fields[PART_COL.phone]            = data.phone;
    if (data.partnerType !== undefined)       fields[PART_COL.partnerType]      = data.partnerType;
    if (data.tierStatus !== undefined)        fields[PART_COL.tierStatus]       = data.tierStatus;
    if (data.marginPercentage !== undefined)  fields[PART_COL.marginPercentage] = data.marginPercentage;
    if (data.onboardingStatus !== undefined)  fields[PART_COL.onboardingStatus] = data.onboardingStatus;
    if (data.status !== undefined)            fields[PART_COL.status]           = data.status;
    if (data.preferredCurrency !== undefined) fields[PART_COL.preferredCurrency]= data.preferredCurrency;
    if (data.salesTarget !== undefined)       fields[PART_COL.salesTarget]      = data.salesTarget;
    if (Object.keys(fields).length) {
      await graphPatch(`${await getSiteListUrlAsync("Partners")}/${id}/fields`, fields);
    }
  });
}

export async function updatePartnerCurrency(id: string, preferredCurrency: string): Promise<void> {
  return runSafe(async () => {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    await graphPatch(`${await getSiteListUrlAsync("Partners")}/${id}/fields`, {
      [PART_COL.preferredCurrency]: preferredCurrency,
    });
  });
}

// ============================================================
// Products
// ============================================================
export async function getProducts(): Promise<Product[]> {
  return runSafe(
    async () => {
      const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
      const { SERVICE_PRICING_DATA } = await import("@/lib/data/service-pricing");
      
      let spProducts: Product[] = [];
      try {
        const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
          `${await getSiteListUrlAsync("Products")}?$expand=fields`
        );
        spProducts = (res?.value || []).map((item) => {
          const f = item.fields;
          const hasInstRaw = f["Instalment"] ?? f["instalment"] ?? f["Installment"] ?? f["installment"] ?? f[PR_COL.hasInstallment];
          const instQtyRaw = f["InstalmentQty"] ?? f["instalmentQty"] ?? f["InstallmentQty"] ?? f["installmentQty"] ?? f[PR_COL.installmentQty];
          const hasInstallment = hasInstRaw === true || hasInstRaw === "Yes" || hasInstRaw === "true" || hasInstRaw === 1 || hasInstRaw === "1";
          const installmentQty = instQtyRaw !== undefined && instQtyRaw !== null && !isNaN(Number(instQtyRaw)) && Number(instQtyRaw) > 0 ? Number(instQtyRaw) : undefined;

            return {
              id: String(item.id),
              sku: String(f[PR_COL.sku] || ""),
              name: String(f[PR_COL.name] || ""),
              description: String(f[PR_COL.description] || ""),
              unit: String(f[PR_COL.unit] || "Package") as "Package" | "Session" | "Course" | "Card",
              sessionsCount: Number(f[PR_COL.sessionsCount] || 0),
              retailPriceEur: Number(f[PR_COL.retailPriceEur] || 0),
              retailPriceBdt: Number(f[PR_COL.retailPriceBdt] || 0),
              initialPayment: f[PR_COL.initialPayment] !== undefined ? Number(f[PR_COL.initialPayment]) : undefined,
              price: Number(f[PR_COL.retailPriceEur] || f[PR_COL.price] || 0),
              stock: Number(f[PR_COL.stock] || 0),
              category: String(f[PR_COL.category] || ""),
              imageUrl: f[PR_COL.imageUrl] ? String(f[PR_COL.imageUrl]) : undefined,
              discount: f[PR_COL.discount] ? Number(f[PR_COL.discount]) : undefined,
              discountType: f[PR_COL.discountType] ? String(f[PR_COL.discountType]) as "fixed" | "percent" : undefined,
              discountExpiry: f[PR_COL.discountExpiry] ? String(f[PR_COL.discountExpiry]) : undefined,
              isAvailable: f[PR_COL.isAvailable] !== undefined ? Boolean(f[PR_COL.isAvailable]) : true,
              tags: f[PR_COL.tags] ? String(f[PR_COL.tags]).split(",").filter(Boolean) : [],
              sortOrder: Number(f[PR_COL.sortOrder] || 0),
              hasInstallment,
              installmentQty,
            } as Product;
          });
        } catch {
          spProducts = [];
        }

      let liveBdtRate = 140.2;
      try {
        const { getEurToRate } = await import("@/lib/currency");
        liveBdtRate = await getEurToRate("BDT");
      } catch {
        liveBdtRate = 140.2;
      }

      // Convert SERVICE_PRICING_DATA to Product items
      const catalogProducts: Product[] = SERVICE_PRICING_DATA.map((sp) => ({
        id: sp.id,
        sku: sp.id,
        name: sp.serviceName,
        description: sp.description || "",
        unit: "Package",
        sessionsCount: 5,
        retailPriceEur: sp.basePrice,
        retailPriceBdt: Math.round(sp.basePrice * liveBdtRate),
        initialPayment: sp.packageType === "all-inclusive" ? Math.round(sp.basePrice * 0.4) : sp.basePrice,
        price: sp.basePrice,
        stock: 999,
        category: sp.workflowCategory,
        isAvailable: sp.isActive,
        tags: [sp.packageType],
        sortOrder: sp.sortOrder,
        hasInstallment: sp.packageType === "all-inclusive" || sp.packageType === "installment",
        installmentQty: 4,
      }));

      let allProducts: Product[] = [];
      if (spProducts.length > 0) {
        // SharePoint 'Products' list is the single source of truth for all marketplace products
        const seen = new Set<string>();
        allProducts = [];
        for (const p of spProducts) {
          const key = (p.id || p.sku || p.name).trim().toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            allProducts.push(p);
          }
        }
      } else {
        // Fallback only if SharePoint is completely empty or offline
        allProducts = catalogProducts;
      }

      // Merge Firestore product_overrides for custom positioning (sortOrder), logoText, and custom logoUrl
      try {
        const { getAdminFirestore } = await import("@/lib/firebase-admin");
        const firestore = getAdminFirestore();
        const snap = await firestore.collection("product_overrides").get();
        if (!snap.empty) {
          const overridesMap = new Map<string, Record<string, any>>();
          snap.docs.forEach((doc) => {
            overridesMap.set(doc.id, doc.data());
          });
          allProducts = allProducts.map((p) => {
            const ovr = overridesMap.get(p.id) || overridesMap.get(p.sku);
            if (ovr) {
              return {
                ...p,
                ...ovr,
                sortOrder: ovr.sortOrder !== undefined ? Number(ovr.sortOrder) : p.sortOrder,
                logoText: ovr.logoText !== undefined ? String(ovr.logoText) : p.logoText,

                retailPriceEur: ovr.retailPriceEur !== undefined ? Number(ovr.retailPriceEur) : p.retailPriceEur,
                retailPriceBdt: ovr.retailPriceBdt !== undefined ? Number(ovr.retailPriceBdt) : p.retailPriceBdt,

              };
            }
            return p;
          });
        }
      } catch {
        // Fallback gracefully if Firestore is offline
      }

      // Default sort by sortOrder (product positioning)
      return allProducts.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    }
  );
}

export async function getServiceCatalog(): Promise<
  Array<{
    id: string;
    title: string;
    category: string;
    price: number;
    priceEur: number;
    active: boolean;
  }>
> {
  const products = await getProducts();
  return products.map((p) => ({
    id: p.id,
    title: p.name,
    category: p.category || "Service",
    price: p.retailPriceEur ?? p.price ?? 0,
    priceEur: p.retailPriceEur ?? p.price ?? 0,
    active: p.isAvailable !== false,
  }));
}

export async function createProduct(data: Omit<Product, "id">): Promise<Product> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const body: Record<string, unknown> = {
    [PR_COL.name]: data.name,
    [PR_COL.category]: data.category,
    [PR_COL.isAvailable]: data.isAvailable,
  };
  if (data.price !== undefined && data.price !== null) body[PR_COL.price] = data.price;
  if (data.description) body[PR_COL.description] = data.description;
  if (data.stock !== undefined) body[PR_COL.stock] = data.stock;
  if (data.imageUrl) body[PR_COL.imageUrl] = data.imageUrl;
  if (data.discount !== undefined) body[PR_COL.discount] = data.discount;
  if (data.discountType) body[PR_COL.discountType] = data.discountType;
  if (data.discountExpiry) body[PR_COL.discountExpiry] = data.discountExpiry;
  if (data.tags?.length) body[PR_COL.tags] = data.tags.join(",");
  if (data.sortOrder !== undefined) body[PR_COL.sortOrder] = data.sortOrder;
  if (data.retailPriceEur !== undefined) body[PR_COL.retailPriceEur] = data.retailPriceEur;
  if (data.retailPriceBdt !== undefined) body[PR_COL.retailPriceBdt] = data.retailPriceBdt;
  if (data.sessionsCount !== undefined) body[PR_COL.sessionsCount] = data.sessionsCount;
  if (data.unit) body[PR_COL.unit] = data.unit;
  if (data.sku) body[PR_COL.sku] = data.sku;
  if (data.initialPayment !== undefined) body[PR_COL.initialPayment] = data.initialPayment;

  try {
    const res = await graphPost<{ id: string }>(`${await getSiteListUrlAsync("Products")}`, { fields: body });
    return { ...data, id: res.id };
  } catch {
    const newId = `prod-${Date.now()}`;
    await updateProduct(newId, data);
    return { ...data, id: newId };
  }
}

export async function updateProduct(id: string, data: Partial<Product>): Promise<void> {
  // 1. Persist to Firestore product_overrides
  try {
    const { getAdminFirestore } = await import("@/lib/firebase-admin");
    const firestore = getAdminFirestore();
    await firestore.collection("product_overrides").doc(id).set(
      {
        ...data,
        id,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn("Could not save to firestore product_overrides:", err);
  }

  // 2. Also try SharePoint patch if available
  try {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    const body: Record<string, unknown> = {};
    if (data.name !== undefined) body[PR_COL.name] = data.name;
    if (data.category !== undefined) body[PR_COL.category] = data.category;
    if (data.price !== undefined) body[PR_COL.price] = data.price;
    if (data.description !== undefined) body[PR_COL.description] = data.description;
    if (data.stock !== undefined) body[PR_COL.stock] = data.stock;
    if (data.imageUrl !== undefined) body[PR_COL.imageUrl] = data.imageUrl;
    if (data.discount !== undefined) body[PR_COL.discount] = data.discount;
    if (data.discountType !== undefined) body[PR_COL.discountType] = data.discountType;
    if (data.discountExpiry !== undefined) body[PR_COL.discountExpiry] = data.discountExpiry;
    if (data.isAvailable !== undefined) body[PR_COL.isAvailable] = data.isAvailable;
    if (data.tags !== undefined) body[PR_COL.tags] = data.tags.join(",");
    if (data.sortOrder !== undefined) body[PR_COL.sortOrder] = data.sortOrder;

    await graphPatch(`${await getSiteListUrlAsync("Products")}/${id}/fields`, body);
  } catch {
    // SharePoint may be offline in dev
  }
}

export async function deleteProduct(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("Products")}/${id}`);
}

export async function toggleProductHold(id: string, hold: boolean): Promise<void> {
  await updateProduct(id, { isAvailable: !hold });
}

// ============================================================
// Orders
// ============================================================
export async function getOrders(partnerId?: string): Promise<Order[]> {
  return runSafe(
    async () => {
      const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
      let url = `${await getSiteListUrlAsync("Orders")}?$expand=fields`;
      if (partnerId) url += `&$filter=fields/PartnerId eq '${partnerId}'`;
      const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(url);
      return res.value.map((item) => {
        const f = item.fields;
        return { id: String(item.id), partnerId: String(f.PartnerId), clientId: String(f.ClientId), clientName: String(f.ClientName || ""), items: JSON.parse(String(f.Items || "[]")), status: String(f.Status), totalAmount: Number(f.TotalAmount), createdAt: String(f.CreatedAt) } as Order;
      });
    }
  );
}

export async function createOrder(order: Omit<Order, "id">): Promise<Order> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("Orders"), { fields: { PartnerId: order.partnerId, ClientId: order.clientId, ClientName: order.clientName, Items: JSON.stringify(order.items), Status: order.status, TotalAmount: order.totalAmount, CreatedAt: order.createdAt } });
  return { ...order, id: String(res.id) } as Order;
}

export async function updateOrderStatus(id: string, status: Order["status"]): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("Orders")}/${id}/fields`, { Status: status });
}

// ============================================================
// Clients
// ============================================================
export async function getClients(partnerId?: string): Promise<Client[]> {
  return runSafe(
    async () => {
      const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
      const listName = await getClientsListName();
      const listUrl = await getSiteListUrlAsync(encodeListName(listName));
      let url = `${listUrl}?$expand=fields`;
      if (partnerId) url += `&$filter=fields/PartnerId eq '${partnerId}'`;
      const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, string> }> }>(url);
      return res.value.map((item) => {
        const f = item.fields;
        if (listName === "SCCG Client") {
          return {
            id: String(item.id),
            partnerId: "",
            name: String((f as any)[LEGACY_SCCG_CLIENT_COL.name] || ""),
            email: String((f as any)[LEGACY_SCCG_CLIENT_COL.email] || ""),
            phone: String((f as any)[LEGACY_SCCG_CLIENT_COL.phone] || ""),
            company: "",
            address: String((f as any)[LEGACY_SCCG_CLIENT_COL.address] || ""),
            createdAt: String((f as any).Created || ""),
          } as Client;
        }
        return { id: String(item.id), partnerId: f.PartnerId, name: f.Name, email: f.Email, phone: f.Phone, company: f.Company, address: f.Address, isOnHold: !!f.IsOnHold, createdAt: f.CreatedAt } as Client;
      });
    }
  );
}


export async function getClientById(id: string): Promise<Client | null> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const listName = await getClientsListName();
    const url = `${await getSiteListUrlAsync(encodeListName(listName))}/${id}?$expand=fields`;
    const res = await graphGet<{ id: string; fields: Record<string, any> }>(url);
    const f = res.fields;
    if (listName === "SCCG Client") {
      return {
        id: String(res.id),
        partnerId: "",
        name: String(f[LEGACY_SCCG_CLIENT_COL.name] || ""),
        email: String(f[LEGACY_SCCG_CLIENT_COL.email] || ""),
        phone: String(f[LEGACY_SCCG_CLIENT_COL.phone] || ""),
        company: "",
        address: String(f[LEGACY_SCCG_CLIENT_COL.address] || ""),
        createdAt: String(f.Created || ""),
      } as Client;
    }
    return { id: String(res.id), partnerId: String(f.PartnerId || ""), name: String(f.Name || ""), email: String(f.Email || ""), phone: String(f.Phone || ""), company: String(f.Company || ""), address: String(f.Address || ""), isOnHold: !!f.IsOnHold, createdAt: String(f.CreatedAt || "") } as Client;
  }, () => null);
}


export async function createClient(client: Omit<Client, "id">): Promise<Client> {
  return runSafe(async () => {
    const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
    const listName = await getClientsListName();
    const isLegacy = listName === "SCCG Client";
    const res = await graphPost<{ id: string }>(await getSiteListUrlAsync(encodeListName(listName)), {
      fields: isLegacy
        ? {
            [LEGACY_SCCG_CLIENT_COL.name]: client.name,
            [LEGACY_SCCG_CLIENT_COL.email]: client.email,
            [LEGACY_SCCG_CLIENT_COL.phone]: client.phone,
            [LEGACY_SCCG_CLIENT_COL.address]: client.address,
          }
        : {
            PartnerId: client.partnerId,
            Name: client.name,
            Email: client.email,
            Phone: client.phone,
            Company: client.company,
            Address: client.address,
            CreatedAt: client.createdAt,
          },
    });
    return { ...client, partnerId: isLegacy ? "" : client.partnerId, id: String(res.id) } as Client;
  });
}

export async function updateClient(id: string, data: Partial<Client>): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  const listName = await getClientsListName();
  const fields: Record<string, unknown> = {};

  if (listName === "SCCG Client") {
    if (data.name !== undefined) fields["Title"] = data.name;
    if (data.email !== undefined) fields["field_4"] = data.email;
    if (data.phone !== undefined) fields["field_3"] = data.phone;
    if (data.address !== undefined) fields["field_2"] = data.address;
    await graphPatch(`${await getSiteListUrlAsync(encodeListName(listName))}/${id}/fields`, fields);
    return;
  }

  // Standard "Clients" list mapping
  if (data.name !== undefined) fields["Name"] = data.name;
  if (data.email !== undefined) fields["Email"] = data.email;
  if (data.phone !== undefined) fields["Phone"] = data.phone;
  if (data.company !== undefined) fields["Company"] = data.company;
  if (data.address !== undefined) fields["Address"] = data.address;
  if (data.partnerId !== undefined) fields["PartnerId"] = data.partnerId;
  if ((data as any).isOnHold !== undefined) fields["IsOnHold"] = (data as any).isOnHold;

  await graphPatch(`${await getSiteListUrlAsync("Clients")}/${id}/fields`, fields);
}

export async function deleteClient(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  const listName = await getClientsListName();
  await graphDelete(`${await getSiteListUrlAsync(encodeListName(listName))}/${id}`);
}

// ============================================================
// Activities
// ============================================================


// ============================================================
// Financials
// ============================================================
export async function getFinancials(partnerId?: string): Promise<Financial[]> {
  return runSafe(
    async () => {
      const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
      let url = `${await getSiteListUrlAsync("Financials")}?$expand=fields`;
      if (partnerId) url += `&$filter=fields/PartnerId eq '${partnerId}'`;
      const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, string | number> }> }>(url);
      return res.value.map((item) => {
        const f = item.fields;
        return { id: String(item.id), partnerId: String(f.PartnerId), period: String(f.Period), revenue: Number(f.Revenue), outstanding: Number(f.Outstanding), paid: Number(f.Paid), createdAt: String(f.CreatedAt) } as Financial;
      });
    }
  );
}

// ============================================================
// Installments
// ============================================================
export async function getInstallments(partnerId?: string): Promise<Installment[]> {
  return runSafe(
    async () => {
      const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
      let url = `${await getSiteListUrlAsync("Installments")}?$expand=fields`;
      if (partnerId) url += `&$filter=fields/PartnerId eq '${partnerId}'`;
      const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(url);
      return res.value.map((item) => {
        const f = item.fields;
        return { id: String(item.id), orderId: String(f.OrderId), clientId: String(f.ClientId), clientName: String(f.ClientName || ""), partnerId: String(f.PartnerId), installmentNumber: Number(f.InstallmentNumber), totalInstallments: Number(f.TotalInstallments), amount: Number(f.Amount), amountEur: f.AmountEUR ? Number(f.AmountEUR) : undefined, conversionRate: f.ConversionRate ? Number(f.ConversionRate) : undefined, dueDate: String(f.DueDate), paidDate: f.PaidDate ? String(f.PaidDate) : undefined, status: String(f.Status), notes: f.Notes ? String(f.Notes) : undefined } as Installment;
      });
    }
  );
}

export async function getInstallmentsByClient(clientId: string): Promise<Installment[]> {
  const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
  const url = `${await getSiteListUrlAsync("Installments")}?$expand=fields&$filter=fields/ClientId eq '${clientId}'`;
  const res = await graphGet<{ value: Array<{ fields: Record<string, unknown> }> }>(url);
  return res.value.map((item) => {
    const f = item.fields;
    return { id: String(f.id), orderId: String(f.OrderId), clientId: String(f.ClientId), clientName: String(f.ClientName || ""), partnerId: String(f.PartnerId), installmentNumber: Number(f.InstallmentNumber), totalInstallments: Number(f.TotalInstallments), amount: Number(f.Amount), dueDate: String(f.DueDate), paidDate: f.PaidDate ? String(f.PaidDate) : undefined, status: String(f.Status) } as Installment;
  });
}

export async function createInstallmentPlan(orderId: string, clientId: string, clientName: string, partnerId: string, totalAmount: number, numInstallments: number, startDate: string): Promise<Installment[]> {
  const amount = Math.round((totalAmount / numInstallments) * 100) / 100;
  const installments: Installment[] = [];
  let rate: number | null = null;
  try {
    const { getBdtToEurRate } = await import("./currency");
    rate = await getBdtToEurRate();
  } catch (err) {
    rate = null;
  }
  for (let i = 0; i < numInstallments; i++) {
    const due = new Date(startDate);
    due.setMonth(due.getMonth() + i);
    const inst: Installment = {
      id: "pending",
      orderId, clientId, clientName, partnerId,
      installmentNumber: i + 1,
      totalInstallments: numInstallments,
      amount,
      amountEur: rate ? Math.round((amount * rate + Number.EPSILON) * 100) / 100 : undefined,
      conversionRate: rate ?? undefined,
      dueDate: due.toISOString().slice(0, 10),
      status: "upcoming",
    };
    installments.push(inst);
  }

  try {
    const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
    const url = await getSiteListUrlAsync("Installments");
    const created: Installment[] = [];
    for (const inst of installments) {
      try {
        const res = await graphPost<{ id: string }>(url, {
          fields: {
            OrderId: inst.orderId,
            ClientId: inst.clientId,
            ClientName: inst.clientName,
            PartnerId: inst.partnerId,
            InstallmentNumber: inst.installmentNumber,
            TotalInstallments: inst.totalInstallments,
            Amount: inst.amount,
            AmountEur: inst.amountEur,
            ConversionRate: inst.conversionRate,
            DueDate: inst.dueDate,
            Status: inst.status,
          },
        });
        created.push({ ...inst, id: String(res.id) });
      } catch (e) {
        console.error(`Failed to persist installment #${inst.installmentNumber} for order ${orderId}:`, (e as Error).message);
        created.push(inst);
      }
    }
    return created;
  } catch (e) {
    console.error("Installment persistence failed (Graph unreachable):", (e as Error).message);
    return installments;
  }
}

export async function markInstallmentPaid(id: string, paidDate: string): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("Installments")}/${id}/fields`, { Status: "paid", PaidDate: paidDate });
}

// ============================================================
// Transactions
// ============================================================

/** Follows @odata.nextLink so lists larger than one Graph page are read completely. */
async function graphGetAllItems(url: string): Promise<Array<{ id: string; fields: Record<string, unknown> }>> {
  const { graphGet } = await import("@/lib/graph");
  const out: Array<{ id: string; fields: Record<string, unknown> }> = [];
  let next: string | undefined = `${url}${url.includes("?") ? "&" : "?"}$top=999`;
  for (let page = 0; next && page < 50; page++) {
    const res: { value?: Array<{ id: string; fields: Record<string, unknown> }>; "@odata.nextLink"?: string } = await graphGet(next);
    out.push(...(res.value || []));
    next = res["@odata.nextLink"];
  }
  return out;
}

function mapTransaction(item: { id: string; fields: Record<string, unknown> }): Transaction {
  const f = item.fields;
  return { id: String(item.id), clientId: String(f.ClientId), clientName: f.Title ? String(f.Title) : undefined, partnerId: String(f.PartnerId), type: String(f.Type), amount: Number(f.Amount), amountEur: f.AmountEUR != null ? Number(f.AmountEUR) : undefined, conversionRate: f.ConversionRate ? Number(f.ConversionRate) : undefined, reference: String(f.Reference), orderId: f.OrderId ? String(f.OrderId) : undefined, description: f.Description ? String(f.Description) : undefined, date: String(f.Date) } as Transaction;
}

export async function getTransactions(partnerId?: string): Promise<Transaction[]> {
  const { getSiteListUrlAsync } = await import("@/lib/graph");
  let url = `${await getSiteListUrlAsync("Transactions")}?$expand=fields`;
  if (partnerId) url += `&$filter=fields/PartnerId eq '${partnerId}'`;
  return (await graphGetAllItems(url)).map(mapTransaction);
}

export async function getTransactionsByClient(clientId: string): Promise<Transaction[]> {
  return runSafe(async () => {
    const { getSiteListUrlAsync } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("Transactions")}?$expand=fields&$filter=fields/ClientId eq '${encodeURIComponent(clientId)}'`;
    return (await graphGetAllItems(url)).map(mapTransaction);
  }, () => []);
}


export async function createTransaction(tx: Omit<Transaction, "id">): Promise<Transaction> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("Transactions"), {
    fields: {
      Title: tx.clientName || tx.reference,
      ClientId: tx.clientId,
      PartnerId: tx.partnerId,
      Type: tx.type,
      Amount: tx.amount,
      ...(tx.amountEur != null && { AmountEUR: tx.amountEur }),
      ...(tx.conversionRate != null && { ConversionRate: tx.conversionRate }),
      Reference: tx.reference,
      OrderId: tx.orderId,
      Description: tx.description,
      Date: tx.date,
    },
  });
  return { ...tx, id: String(res.id) } as Transaction;
}

// ============================================================
// Expenses
// ============================================================
export async function getExpenses(partnerId?: string): Promise<Expense[]> {
  const { getSiteListUrlAsync } = await import("@/lib/graph");
  let url = `${await getSiteListUrlAsync("Expenses")}?$expand=fields`;
  if (partnerId) url += `&$filter=fields/PartnerId eq '${partnerId}'`;
  return (await graphGetAllItems(url)).map((item) => {
    const f = item.fields;
    return { id: String(item.id), partnerId: String(f.PartnerId), category: String(f.Category), amount: Number(f.Amount), amountEur: f.AmountEUR != null ? Number(f.AmountEUR) : undefined, conversionRate: f.ConversionRate ? Number(f.ConversionRate) : undefined, description: String(f.Description ?? f.Title ?? ""), date: String(f.Date) } as Expense;
  });
}

export async function createExpense(expense: Omit<Expense, "id">): Promise<Expense> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("Expenses"), {
    fields: {
      Title: expense.description.slice(0, 255),
      Description: expense.description,
      Amount: expense.amount,
      ...(expense.amountEur != null && { AmountEUR: expense.amountEur }),
      ...(expense.conversionRate != null && { ConversionRate: expense.conversionRate }),
      Category: expense.category,
      Date: expense.date,
      PartnerId: expense.partnerId,
    },
  });
  return { ...expense, id: String(res.id) } as Expense;
}

// ============================================================
// Invoices
// ============================================================
export async function getInvoices(partnerId?: string): Promise<Invoice[]> {
  const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
  let url = `${await getSiteListUrlAsync("Invoices")}?$expand=fields`;
  if (partnerId) url += `&$filter=fields/PartnerId eq '${partnerId}'`;
  const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(url);
  return res.value.map((item) => {
    const f = item.fields;
    return { id: String(item.id), partnerId: String(f.PartnerId), clientId: String(f.ClientId), clientName: String(f.ClientName || ""), orderId: f.OrderId ? String(f.OrderId) : undefined, amount: Number(f.Amount), amountEur: f.AmountEUR ? Number(f.AmountEUR) : undefined, conversionRate: f.ConversionRate ? Number(f.ConversionRate) : undefined, status: String(f.Status), dueDate: String(f.DueDate), createdAt: String(f.CreatedAt) } as Invoice;
  });
}

export async function createInvoice(invoice: Omit<Invoice, "id">): Promise<Invoice> {
  const { getBdtToEurRate } = await import("./currency");
  const rate = await getBdtToEurRate();
  const amountEur = Math.round((invoice.amount * rate + Number.EPSILON) * 100) / 100;
  
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("Invoices"), { fields: { PartnerId: invoice.partnerId, ClientId: invoice.clientId, ClientName: invoice.clientName, OrderId: invoice.orderId, Amount: invoice.amount, AmountEUR: amountEur, ConversionRate: rate, Status: invoice.status, DueDate: invoice.dueDate, CreatedAt: invoice.createdAt, InvoiceNumber: (invoice as any).invoiceNumber || "" } });
  return { ...invoice, id: String(res.id) } as Invoice;
}

export async function getInvoiceById(invoiceId: string): Promise<Invoice | null> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("Invoices")}/${invoiceId}?$expand=fields`;
    const item = await graphGet<{ id: string; fields: Record<string, unknown> }>(url);
    if (!item) return null;
    const f = item.fields;
    return { id: String(item.id), partnerId: String(f.PartnerId), clientId: String(f.ClientId), clientName: String(f.ClientName || ""), orderId: f.OrderId ? String(f.OrderId) : undefined, invoiceNumber: f.InvoiceNumber ? String(f.InvoiceNumber) : undefined, amount: Number(f.Amount), amountEur: f.AmountEUR ? Number(f.AmountEUR) : undefined, conversionRate: f.ConversionRate ? Number(f.ConversionRate) : undefined, status: String(f.Status), dueDate: String(f.DueDate), createdAt: String(f.CreatedAt) } as Invoice;
  }, () => null);
}

export async function updateInvoice(invoiceId: string, updates: Partial<Record<string, unknown>>): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  const fields: Record<string, unknown> = {};
  if (updates.status) fields.Status = updates.status;
  if (updates.updatedAt) fields.UpdatedAt = updates.updatedAt;
  if (updates.pdfUrl) fields.PdfUrl = updates.pdfUrl;
  await graphPatch(`${await getSiteListUrlAsync("Invoices")}/${invoiceId}`, { fields });
}

// ============================================================
// Customers
// ============================================================
export async function getCustomers(partnerId?: string): Promise<Customer[]> {
  return runSafe(
    async () => {
      const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
      const listName = await getClientsListName();
      let url = `${await getSiteListUrlAsync(encodeListName(listName))}?$expand=fields`;
      if (partnerId) url += `&$filter=fields/${CL_COL.partnerId} eq '${partnerId}'`;
      const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
      return res.value.map((item) => {
        const f = item.fields;
        const isLegacy = listName === "SCCG Client";
        return {
          id: String(item.id),
          name: String((isLegacy ? f[LEGACY_SCCG_CLIENT_COL.name] : f[CL_COL.name]) || f.Title || ""),
          email: String((isLegacy ? f[LEGACY_SCCG_CLIENT_COL.email] : f[CL_COL.email]) || ""),
          phone: String((isLegacy ? f[LEGACY_SCCG_CLIENT_COL.phone] : f[CL_COL.phone]) || ""),
          company: String(f[CL_COL.company] || ""),
          address: String((isLegacy ? f[LEGACY_SCCG_CLIENT_COL.address] : f[CL_COL.address]) || ""),
          partnerId: String(f[CL_COL.partnerId] || ""),
          status: (f.Status as any) || "active",
          createdAt: String(f[CL_COL.createdAt] || ""),
        } as Customer;
      });
    }
  );
}

export async function getCustomerById(id: string): Promise<Customer | null> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const listName = await getClientsListName();
    const url = `${await getSiteListUrlAsync(encodeListName(listName))}/${id}?$expand=fields`;
    const item = await graphGet<{ id: string; fields: Record<string, any> }>(url);
    if (!item) return null;
    const f = item.fields;
    const isLegacy = listName === "SCCG Client";
    return {
      id: String(item.id),
      name: String((isLegacy ? f[LEGACY_SCCG_CLIENT_COL.name] : f[CL_COL.name]) || f.Title || ""),
      email: String((isLegacy ? f[LEGACY_SCCG_CLIENT_COL.email] : f[CL_COL.email]) || ""),
      phone: String((isLegacy ? f[LEGACY_SCCG_CLIENT_COL.phone] : f[CL_COL.phone]) || ""),
      company: String(f[CL_COL.company] || ""),
      address: String((isLegacy ? f[LEGACY_SCCG_CLIENT_COL.address] : f[CL_COL.address]) || ""),
      partnerId: String(f[CL_COL.partnerId] || ""),
      status: (f.Status as any) || "active",
      createdAt: String(f[CL_COL.createdAt] || ""),
    } as Customer;
  }, () => null);
}

export async function createCustomer(data: Omit<Customer, "id" | "createdAt">): Promise<Customer> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const createdAt = new Date().toISOString();
  const listName = await getClientsListName();
  const isLegacy = listName === "SCCG Client";
  const fields: Record<string, unknown> = {
    Title: data.name || data.email,
    ...(isLegacy
      ? {
          [LEGACY_SCCG_CLIENT_COL.name]: data.name,
          [LEGACY_SCCG_CLIENT_COL.email]: data.email,
          [LEGACY_SCCG_CLIENT_COL.phone]: data.phone || "",
          [LEGACY_SCCG_CLIENT_COL.address]: (data as any).address || "",
        }
      : {
          [CL_COL.name]: data.name,
          [CL_COL.email]: data.email,
          [CL_COL.phone]: data.phone || "",
          [CL_COL.address]: (data as any).address || "",
        }),
    [CL_COL.company]: data.company || "",
    [CL_COL.partnerId]: data.partnerId || "",
    [CL_COL.createdAt]: createdAt,
  };
  const res = await graphPost<{ id: string }>(await getSiteListUrlAsync(encodeListName(listName)), {
    fields,
  });
  return { ...data, id: String(res.id), createdAt };
}

export async function getCustomerByEmail(email: string): Promise<Customer | null> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const listName = await getClientsListName();
    const isLegacy = listName === "SCCG Client";
    const emailCol = isLegacy ? LEGACY_SCCG_CLIENT_COL.email : CL_COL.email;
    let url = `${await getSiteListUrlAsync(encodeListName(listName))}?$expand=fields&$filter=fields/${emailCol} eq '${escapeOData(email)}'`;
    let res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    if (!res.value.length && email.toLowerCase() !== email) {
      url = `${await getSiteListUrlAsync(encodeListName(listName))}?$expand=fields&$filter=fields/${emailCol} eq '${escapeOData(email.toLowerCase())}'`;
      res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    }
    if (!res.value.length) {
      const allUrl = `${await getSiteListUrlAsync(encodeListName(listName))}?$expand=fields`;
      const allRes = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(allUrl);
      const matched = allRes.value.find(item => String(item.fields[emailCol] || "").toLowerCase() === email.toLowerCase());
      if (matched) res = { value: [matched] };
    }
    if (!res.value.length) return null;
    const item = res.value[0];
    const f = item.fields;
    return {
      id: String(item.id),
      name: String((isLegacy ? f[LEGACY_SCCG_CLIENT_COL.name] : f[CL_COL.name]) || f.Title || ""),
      email: String((isLegacy ? f[LEGACY_SCCG_CLIENT_COL.email] : f[CL_COL.email]) || ""),
      phone: String((isLegacy ? f[LEGACY_SCCG_CLIENT_COL.phone] : f[CL_COL.phone]) || ""),
      company: String(f[CL_COL.company] || ""),
      address: String((isLegacy ? f[LEGACY_SCCG_CLIENT_COL.address] : f[CL_COL.address]) || ""),
      partnerId: String(f[CL_COL.partnerId] || ""),
      status: (f.Status as any) || "active",
      createdAt: String(f[CL_COL.createdAt] || ""),
    } as Customer;
  }, () => null);
}



// ============================================================
// Experts
// ============================================================
export async function getExperts(): Promise<Expert[]> {
  return runSafe(
    async () => {
      const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
      const url = `${await getSiteListUrlAsync("Experts")}?$expand=fields`;
      const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
      return res.value.map((item) => {
        const f = item.fields;
        return {
          id: String(item.id),
          name: String(f[EXP_COL.name] || f.Title || ""),
          email: String(f[EXP_COL.email] || ""),
          phone: String(f[EXP_COL.phone] || ""),
          specialization: String(f[EXP_COL.specialization] || ""),
          status: (f[EXP_COL.status] as any) || "active",
          rating: Number(f[EXP_COL.rating] || 0),
          totalSessionsCompleted: Number(f[EXP_COL.totalSessionsCompleted] || 0),
          updatedByRabiulCount: Number(f[EXP_COL.updatedByRabiulCount] || 0),
          historicalLoggedCount: Number(f[EXP_COL.historicalLoggedCount] || 0),
          ratePerSession: Number(f[EXP_COL.ratePerSession] || 0),
          sessionRateBdt: readRateBdt(f),
          createdAt: String(f[EXP_COL.createdAt] || ""),
        } as Expert;
      });
    }
  );
}

export async function getExpertById(id: string): Promise<Expert | null> {
  const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
  try {
    const url = `${await getSiteListUrlAsync("Experts")}?$filter=fields/${EXP_COL.firebaseUid} eq '${id}'&$expand=fields`;
    let res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(url);
    if (!res.value.length) {
      const allUrl = `${await getSiteListUrlAsync("Experts")}?$expand=fields`;
      const allRes = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(allUrl);
      const matched = (allRes?.value || []).find(
        (item) => String(item.id) === String(id) || String(item.fields?.[EXP_COL.firebaseUid] || "") === String(id)
      );
      if (matched) res = { value: [matched] };
    }
    if (!res.value.length) return null;
    const f = res.value[0].fields;
    const item = res.value[0];
    return {
      id: String(item.id),
      name: String(f[EXP_COL.name] || f.Title || ""),
      email: String(f[EXP_COL.email] || ""),
      phone: f[EXP_COL.phone] ? String(f[EXP_COL.phone]) : undefined,
      specialization: String(f[EXP_COL.specialization] || ""),
      bio: f[EXP_COL.bio] ? String(f[EXP_COL.bio]) : undefined,
      status: String(f[EXP_COL.status] || "active") as Expert["status"],
      rating: Number(f[EXP_COL.rating] || 0),
      totalSessionsCompleted: Number(f[EXP_COL.totalSessionsCompleted] || 0),
      updatedByRabiulCount: Number(f[EXP_COL.updatedByRabiulCount] || 0),
      historicalLoggedCount: Number(f[EXP_COL.historicalLoggedCount] || 0),
      ratePerSession: Number(f[EXP_COL.ratePerSession] || 0),
      sessionRateBdt: readRateBdt(f),
      createdAt: String(f[EXP_COL.createdAt] || ""),
    } as Expert;
  } catch (err) {
    return null;
  }
}

export async function createExpert(expert: Omit<Expert, "id"> & { id: string }): Promise<Expert> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("Experts"), {
    fields: {
      [EXP_COL.name]: expert.name,
      [EXP_COL.email]: expert.email,
      [EXP_COL.phone]: expert.phone || "",
      [EXP_COL.specialization]: expert.specialization,
      [EXP_COL.bio]: expert.bio || "",
      [EXP_COL.status]: expert.status,
      [EXP_COL.rating]: expert.rating,
      [EXP_COL.totalSessionsCompleted]: expert.totalSessionsCompleted,
      [EXP_COL.ratePerSession]: expert.ratePerSession,
      [EXP_COL.firebaseUid]: expert.id,
      [EXP_COL.createdAt]: expert.createdAt,
    },
  });
  return { ...expert, id: res.id };
}

export async function getExpertByEmail(email: string): Promise<Expert | null> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    let url = `${await getSiteListUrlAsync("Experts")}?$expand=fields&$filter=fields/${EXP_COL.email} eq '${email}'`;
    let res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    if (!res.value.length && email.toLowerCase() !== email) {
      url = `${await getSiteListUrlAsync("Experts")}?$expand=fields&$filter=fields/${EXP_COL.email} eq '${email.toLowerCase()}'`;
      res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    }
    if (!res.value.length) {
      const allUrl = `${await getSiteListUrlAsync("Experts")}?$expand=fields`;
      const allRes = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(allUrl);
      const matched = allRes.value.find(item => String(item.fields[EXP_COL.email] || "").toLowerCase() === email.toLowerCase());
      if (matched) res = { value: [matched] };
    }
    if (!res.value.length) return null;
    const f = res.value[0].fields;
    const item = res.value[0];
    return {
      id: String(item.id),
      name: String(f[EXP_COL.name] || f.Title || ""),
      email: String(f[EXP_COL.email] || ""),
      phone: String(f[EXP_COL.phone] || ""),
      specialization: String(f[EXP_COL.specialization] || ""),
      status: (f[EXP_COL.status] as any) || "active",
      rating: Number(f[EXP_COL.rating] || 0),
      totalSessionsCompleted: Number(f[EXP_COL.totalSessionsCompleted] || 0),
      updatedByRabiulCount: Number(f[EXP_COL.updatedByRabiulCount] || 0),
      historicalLoggedCount: Number(f[EXP_COL.historicalLoggedCount] || 0),
      sessionRateBdt: readRateBdt(f),
      createdAt: String(f[EXP_COL.createdAt] || ""),
    } as Expert;
  }, () => null);
}

/** BDT honorarium to credit an expert per completed session. */
export async function getExpertSessionRateBdt(expertId?: string): Promise<number> {
  if (!expertId) return DEFAULT_SESSION_RATE_BDT;
  const expert = await getExpertById(expertId).catch(() => null);
  return expert?.sessionRateBdt || DEFAULT_SESSION_RATE_BDT;
}

export async function updateExpertStatus(id: string, status: Expert["status"]): Promise<void> {
  return updateExpert(id, { status });
}

export async function updateExpert(id: string, updates: Partial<Expert>): Promise<void> {
  return runSafe(async () => {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    const fields: Record<string, unknown> = {};
    if (updates.name !== undefined) fields[EXP_COL.name] = updates.name;
    if (updates.email !== undefined) fields[EXP_COL.email] = updates.email;
    if (updates.phone !== undefined) fields[EXP_COL.phone] = updates.phone;
    if (updates.specialization !== undefined) fields[EXP_COL.specialization] = updates.specialization;
    if (updates.bio !== undefined) fields[EXP_COL.bio] = updates.bio;
    if (updates.status !== undefined) fields[EXP_COL.status] = updates.status;
    if (updates.ratePerSession !== undefined) fields[EXP_COL.ratePerSession] = updates.ratePerSession;
    if (updates.totalSessionsCompleted !== undefined) fields[EXP_COL.totalSessionsCompleted] = updates.totalSessionsCompleted;
    if (updates.updatedByRabiulCount !== undefined) fields[EXP_COL.updatedByRabiulCount] = updates.updatedByRabiulCount;
    if (updates.historicalLoggedCount !== undefined) fields[EXP_COL.historicalLoggedCount] = updates.historicalLoggedCount;
    if (updates.rating !== undefined) fields[EXP_COL.rating] = updates.rating;

    await graphPatch(`${await getSiteListUrlAsync("Experts")}/${id}/fields`, fields);
  });
}

/** Separate patch so a missing SessionRateBdt column surfaces a clear error instead of being swallowed. */
export async function updateExpertSessionRateBdt(id: string, rateBdt: number): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  try {
    await graphPatch(`${await getSiteListUrlAsync("Experts")}/${id}/fields`, { [EXP_COL.sessionRateBdt]: rateBdt });
  } catch (err) {
    const msg = (err as Error)?.message || "";
    if (/SessionRateBdt|does not exist|not recognized/i.test(msg)) {
      throw new Error("The 'SessionRateBdt' column is missing in the Experts list. Run: node scripts/add-expert-session-rate-column.mjs");
    }
    throw err;
  }
}

export async function deleteExpert(id: string): Promise<void> {
  return runSafe(async () => {
    const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
    await graphDelete(`${await getSiteListUrlAsync("Experts")}/${id}`);
  });
}

// ============================================================
// Service Packages
// ============================================================
export async function getServicePackages(): Promise<ServicePackage[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(
      `${await getSiteListUrlAsync("ServicePackages")}?$expand=fields`
    );
    return res.value.map(item => {
      const f = item.fields;
      return {
        id: String(item.id),
        name: String(f[SP_COL.name] || ""),
        category: String(f[SP_COL.category] || ""),
        description: String(f[SP_COL.description] || ""),
        price: Number(f[SP_COL.price] || 0),
        totalSessions: Number(f[SP_COL.sessionsCount] || 0),
        sessionDurationMinutes: 60,
        validityDays: Number(f[SP_COL.durationWeeks] || 0) * 7,
        isFeatured: Boolean(f[SP_COL.isFeatured]),
        isActive: Boolean(f[SP_COL.isActive]),
      } as ServicePackage;
    });
  }, () => []);
}

// ============================================================
// Customer Packages
// ============================================================
export async function getCustomerPackages(customerId?: string, partnerId?: string, expertId?: string): Promise<CustomerPackage[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    let url = `${await getSiteListUrlAsync("CustomerPackages")}?$expand=fields`;
    const filters: string[] = [];
    if (customerId) filters.push(`fields/${CP_COL.customerId} eq '${escapeOData(customerId)}'`);
    if (partnerId) filters.push(`fields/${CP_COL.partnerId} eq '${escapeOData(partnerId)}'`);
    if (expertId) filters.push(`fields/${CP_COL.expertId} eq '${escapeOData(expertId)}'`);
    if (filters.length > 0) url += `&$filter=${filters.join(" and ")}`;
    
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    return res.value.map(item => {
      const f = item.fields;
      return {
        id: String(item.id),
        customerId: String(f[CP_COL.customerId] || ""),
        customerName: String(f[CP_COL.customerName] || ""),
        partnerId: String(f[CP_COL.partnerId] || ""),
        servicePackageId: String(f[CP_COL.packageId] || ""),
        packageName: String(f[CP_COL.packageName] || ""),
        expertId: f[CP_COL.expertId] ? String(f[CP_COL.expertId]) : undefined,
        expertName: f[CP_COL.expertName] ? String(f[CP_COL.expertName]) : undefined,
        status: String(f[CP_COL.status] || "active") as any,
        completedSessions: Number(f[CP_COL.completedSessions] || 0),
        totalSessions: Number(f[CP_COL.totalSessions] || 0),
        totalAmount: Number(f[CP_COL.totalAmount] || 0),
        amountPaid: Number(f[CP_COL.amountPaid] || 0),
        startDate: f[CP_COL.startDate] ? String(f[CP_COL.startDate]) : undefined,
        endDate: f[CP_COL.endDate] ? String(f[CP_COL.endDate]) : undefined,
        createdAt: String(f[CP_COL.createdAt] || ""),
      } as CustomerPackage;
    });
  }, () => []);
}

export async function getCustomerPackageById(id: string): Promise<CustomerPackage | null> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("CustomerPackages")}/${id}?$expand=fields`;
    const res = await graphGet<{ id: string; fields: Record<string, any> }>(url);
    const f = res.fields;
    return {
      id: String(res.id),
      customerId: String(f[CP_COL.customerId] || ""),
      customerName: String(f[CP_COL.customerName] || ""),
      partnerId: String(f[CP_COL.partnerId] || ""),
      servicePackageId: String(f[CP_COL.packageId] || ""),
      packageName: String(f[CP_COL.packageName] || ""),
      expertId: f[CP_COL.expertId] ? String(f[CP_COL.expertId]) : undefined,
      expertName: f[CP_COL.expertName] ? String(f[CP_COL.expertName]) : undefined,
      status: String(f[CP_COL.status] || "active") as any,
      completedSessions: Number(f[CP_COL.completedSessions] || 0),
      totalSessions: Number(f[CP_COL.totalSessions] || 0),
      totalAmount: Number(f[CP_COL.totalAmount] || 0),
      amountPaid: Number(f[CP_COL.amountPaid] || 0),
      startDate: f[CP_COL.startDate] ? String(f[CP_COL.startDate]) : undefined,
      endDate: f[CP_COL.endDate] ? String(f[CP_COL.endDate]) : undefined,
      createdAt: String(f[CP_COL.createdAt] || ""),
    } as CustomerPackage;
  }, () => null);
}

export async function createCustomerPackage(pkg: Omit<CustomerPackage, "id">): Promise<CustomerPackage> {
  return runSafe(async () => {
    const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
    const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("CustomerPackages"), {
      fields: {
        [CP_COL.customerId]: pkg.customerId,
        [CP_COL.customerName]: pkg.customerName || "",
        [CP_COL.partnerId]: pkg.partnerId,
        [CP_COL.packageId]: pkg.servicePackageId,
        [CP_COL.packageName]: pkg.packageName,
        [CP_COL.expertId]: pkg.expertId || null,
        [CP_COL.expertName]: pkg.expertName || null,
        [CP_COL.status]: pkg.status,
        [CP_COL.completedSessions]: pkg.completedSessions,
        [CP_COL.totalSessions]: pkg.totalSessions,
        [CP_COL.totalAmount]: pkg.totalAmount,
        [CP_COL.amountPaid]: pkg.amountPaid,
        [CP_COL.startDate]: pkg.startDate || null,
        [CP_COL.endDate]: pkg.endDate || null,
        [CP_COL.createdAt]: pkg.createdAt,
      }
    });
    return { ...pkg, id: String(res.id) } as CustomerPackage;
  }, () => ({ ...pkg, id: "failed" } as any));
}

/** Assign expert to a customer package and cascade to any of its unassigned sessions. */
export async function assignExpertToPackage(packageId: string, expertId: string, expertName: string): Promise<void> {
  return runSafe(async () => {
    const { graphGet, graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    try {
      await graphPatch(`${await getSiteListUrlAsync("CustomerPackages")}/${packageId}/fields`, {
        [CP_COL.expertId]: expertId,
        [CP_COL.expertName]: expertName,
      });
    } catch (err: any) {
      console.warn(`[assignExpertToPackage] patch CustomerPackages failed (continuing): ${err?.message}`);
    }

    try {
      const url = `${await getSiteListUrlAsync("Sessions")}?$expand=fields&$filter=fields/${SESS_COL.packageId} eq '${packageId}'`;
      const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
      const unassigned = res.value.filter((item) => !item.fields[SESS_COL.expertId]);
      await Promise.all(
        unassigned.map(async (item) =>
          graphPatch(`${await getSiteListUrlAsync("Sessions")}/${item.id}/fields`, {
            [SESS_COL.expertId]: expertId,
            [SESS_COL.expertName]: expertName,
          }).catch(() => {})
        )
      );
    } catch {}
  });
}

// ============================================================
// Sessions
// ============================================================
// Sessions Store & SharePoint Integration
// ============================================================

const _globalSessionStore: Map<string, Session> = (globalThis as any).__sccg_session_store || new Map<string, Session>();
(globalThis as any).__sccg_session_store = _globalSessionStore;

const SESSION_META_MARKER = "\n\n---SCCG_META---";

function packNotesWithMeta(
  notes?: string,
  meta?: {
    meetingUrl?: string;
    candidateType?: string;
    sessionTitle?: string;
    attachmentUrl?: string;
    sessionDetailsOverride?: string;
  }
): string {
  const cleanNotes = (notes || "").split(SESSION_META_MARKER)[0].trim();
  const cleanMeta: Record<string, string> = {};
  if (meta?.meetingUrl) cleanMeta.meetingUrl = meta.meetingUrl;
  if (meta?.candidateType) cleanMeta.candidateType = meta.candidateType;
  if (meta?.sessionTitle) cleanMeta.sessionTitle = meta.sessionTitle;
  if (meta?.attachmentUrl) cleanMeta.attachmentUrl = meta.attachmentUrl;
  if (meta?.sessionDetailsOverride) cleanMeta.sessionDetailsOverride = meta.sessionDetailsOverride;
  if (Object.keys(cleanMeta).length === 0) return cleanNotes;
  return `${cleanNotes}${SESSION_META_MARKER}${JSON.stringify(cleanMeta)}`;
}

function unpackNotesAndMeta(rawNotes?: string): {
  cleanNotes: string;
  meta: {
    meetingUrl?: string;
    candidateType?: string;
    sessionTitle?: string;
    attachmentUrl?: string;
    sessionDetailsOverride?: string;
  };
} {
  const raw = String(rawNotes || "");
  const idx = raw.indexOf(SESSION_META_MARKER);
  if (idx === -1) {
    return { cleanNotes: raw, meta: {} };
  }
  const cleanNotes = raw.slice(0, idx).trim();
  const jsonPart = raw.slice(idx + SESSION_META_MARKER.length).trim();
  try {
    const parsed = JSON.parse(jsonPart);
    return { cleanNotes, meta: parsed && typeof parsed === "object" ? parsed : {} };
  } catch {
    return { cleanNotes, meta: {} };
  }
}

function mapSessionFields(item: { id: string; fields?: Record<string, any> }, existing?: Session): Session {
  const f = item.fields || {};
  const rawNotesField = String(f[SESS_COL.studentNotes] || f.StudentNotes || f.Notes || existing?.notes || "");
  const { cleanNotes, meta } = unpackNotesAndMeta(rawNotesField);

  const rawTitle = String(f.SessionTitle || meta.sessionTitle || f.Title || "");
  const clientName = String(
    f[SESS_COL.clientName] ||
    f.ClientName ||
    f.CustomerName ||
    existing?.customerName ||
    (rawTitle.includes(" - Session ") ? rawTitle.split(" - Session ")[0] : "") ||
    ""
  );
  const sessionTitle = String(
    f.SessionTitle ||
    meta.sessionTitle ||
    existing?.sessionTitle ||
    (rawTitle && !rawTitle.includes(" - Session ") && rawTitle !== clientName ? rawTitle : "") ||
    ""
  ) || undefined;

  return {
    id: String(item.id),
    customerPackageId: String(f[SESS_COL.packageId] || f.PackageId || f.CustomerPackageId || existing?.customerPackageId || ""),
    customerId: String(f[SESS_COL.customerId] || f.CustomerId || existing?.customerId || ""),
    customerName: clientName,
    expertId: f[SESS_COL.expertId] ? String(f[SESS_COL.expertId]) : (f.ExpertId ? String(f.ExpertId) : existing?.expertId),
    expertName: f[SESS_COL.expertName] ? String(f[SESS_COL.expertName]) : (f.ExpertName ? String(f.ExpertName) : existing?.expertName),
    partnerId: String(f[SESS_COL.partnerId] || f.PartnerId || existing?.partnerId || ""),
    sessionNumber: Number(f[SESS_COL.sessionNumber] || f.SessionNumber || existing?.sessionNumber || 0),
    totalSessions: Number(f[SESS_COL.totalSessions] || f.TotalSessions || existing?.totalSessions || 5),
    status: String(f[SESS_COL.status] || f.Status || existing?.status || "pending") as any,
    scheduledAt: f[SESS_COL.scheduledAt] ? String(f[SESS_COL.scheduledAt]) : (f.ScheduledAt ? String(f.ScheduledAt) : existing?.scheduledAt),
    completedAt: f[SESS_COL.completedAt] ? String(f[SESS_COL.completedAt]) : (f.CompletedAt ? String(f.CompletedAt) : existing?.completedAt),
    durationMinutes: Number(f[SESS_COL.durationMinutes] || f.DurationMinutes || existing?.durationMinutes || 60),
    meetingUrl: f[SESS_COL.meetingUrl] ? String(f[SESS_COL.meetingUrl]) : (f.MeetingUrl ? String(f.MeetingUrl) : (meta.meetingUrl || existing?.meetingUrl)),
    notes: cleanNotes,
    expertNotes: String(f[SESS_COL.expertNotes] || f.ExpertNotes || existing?.expertNotes || ""),
    sessionTitle,
    candidateType: f[SESS_COL.candidateType] ? String(f[SESS_COL.candidateType]) : (f.CandidateType ? String(f.CandidateType) : (meta.candidateType || existing?.candidateType)),
    attachmentUrl: f[SESS_COL.attachmentUrl] ? String(f[SESS_COL.attachmentUrl]) : (f.AttachmentUrl ? String(f.AttachmentUrl) : (meta.attachmentUrl || existing?.attachmentUrl)),
    sessionDetailsOverride: f[SESS_COL.sessionDetailsOverride] ? String(f[SESS_COL.sessionDetailsOverride]) : (f.SessionDetailsOverride ? String(f.SessionDetailsOverride) : (meta.sessionDetailsOverride || existing?.sessionDetailsOverride)),
    createdAt: String(f[SESS_COL.createdAt] || f.CreatedAt || existing?.createdAt || ""),
  };
}

export async function getSessionsByPackage(packageId: string): Promise<Session[]> {
  const all = await getAllSessions();
  return all.filter(s => s.customerPackageId === packageId || s.customerId === packageId);
}

export async function getSessionsByExpert(expertId: string, expertEmail?: string, expertName?: string): Promise<Session[]> {
  const [all, spExpert, emailExpert] = await Promise.all([
    getAllSessions(),
    expertId ? getExpertById(expertId).catch(() => null) : Promise.resolve(null),
    expertEmail ? getExpertByEmail(expertEmail).catch(() => null) : Promise.resolve(null),
  ]);

  const validIds = new Set<string>([
    String(expertId || "").trim(),
    String(spExpert?.id || "").trim(),
    String(emailExpert?.id || "").trim(),
  ].filter(Boolean));

  const validNames = new Set<string>([
    String(expertName || "").trim().toLowerCase(),
    String(spExpert?.name || "").trim().toLowerCase(),
    String(emailExpert?.name || "").trim().toLowerCase(),
  ].filter(Boolean));

  return all.filter((s) => {
    if (s.expertId && validIds.has(String(s.expertId).trim())) return true;
    if (s.expertName && validNames.has(String(s.expertName).trim().toLowerCase())) return true;
    return false;
  });
}

export async function getSessionsByCustomer(customerId: string, customerEmail?: string, customerName?: string): Promise<Session[]> {
  const [all, allCandidates, spCustomer] = await Promise.all([
    getAllSessions(),
    customerEmail || customerName || customerId ? getCandidates().catch(() => []) : Promise.resolve([]),
    customerEmail ? getCustomerByEmail(customerEmail).catch(() => null) : Promise.resolve(null),
  ]);

  const emailLower = (customerEmail || "").trim().toLowerCase();
  const nameLower = (customerName || "").trim().toLowerCase();

  const validIds = new Set<string>([
    String(customerId || "").trim(),
    String(spCustomer?.id || "").trim(),
    String(spCustomer?.sccgId || "").trim(),
  ].filter(Boolean));

  const validNames = new Set<string>([
    nameLower,
    String(spCustomer?.name || "").trim().toLowerCase(),
  ].filter(Boolean));

  for (const c of allCandidates) {
    const cEmail = (c.email || "").trim().toLowerCase();
    const cName = (c.fullName || "").trim().toLowerCase();
    if (
      c.id === customerId ||
      c.sccgId === customerId ||
      (emailLower && cEmail === emailLower) ||
      (nameLower && cName === nameLower)
    ) {
      if (c.id) validIds.add(String(c.id).trim());
      if (c.sccgId) validIds.add(String(c.sccgId).trim());
      if (cName) validNames.add(cName);
    }
  }

  return all.filter((s) => {
    if (s.customerId && validIds.has(String(s.customerId).trim())) return true;
    if (s.customerPackageId && validIds.has(String(s.customerPackageId).trim())) return true;
    if (s.customerName && validNames.has(String(s.customerName).trim().toLowerCase())) return true;
    return false;
  });
}

export async function getSessionById(id: string): Promise<Session | null> {
  const cached = _globalSessionStore.get(id);
  if (cached && (id.startsWith("sess_") || id.startsWith("temp-"))) {
    return cached;
  }
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const item = await graphGet<{ id: string; fields: Record<string, any> }>(`${await getSiteListUrlAsync("Sessions")}/${id}?$expand=fields`);
    if (!item?.id) return cached || null;
    const mapped = mapSessionFields(item, cached);
    _globalSessionStore.set(mapped.id, mapped);
    return mapped;
  }, () => cached || null);
}

export async function scheduleSession(id: string, scheduledAt: string): Promise<void> {
  if (_globalSessionStore.has(id)) {
    const s = _globalSessionStore.get(id)!;
    s.scheduledAt = scheduledAt;
    s.status = "scheduled";
    _globalSessionStore.set(id, s);
  }
  if (!id || id.startsWith("sess_") || id.startsWith("temp-")) return;
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("Sessions")}/${id}/fields`, {
    [SESS_COL.scheduledAt]: scheduledAt,
    [SESS_COL.status]: "scheduled",
  });
}

/** Fetch every session across all experts/customers — merging live SharePoint data with runtime store. */
export async function getAllSessions(): Promise<Session[]> {
  const spSessions = await runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("Sessions")}?$expand=fields&$top=999`;
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    return (res?.value || []).map((item) => mapSessionFields(item, _globalSessionStore.get(String(item.id))));
  }, () => [] as Session[]);

  // Cache fetched SharePoint items into the registry
  for (const s of spSessions) {
    _globalSessionStore.set(s.id, s);
  }

  // Combine and deduplicate
  const sessionMap = new Map<string, Session>();
  for (const s of spSessions) {
    sessionMap.set(s.id, s);
  }
  for (const s of _globalSessionStore.values()) {
    if (!sessionMap.has(s.id)) {
      sessionMap.set(s.id, s);
    }
  }

  return Array.from(sessionMap.values()).sort((a, b) => {
    const timeA = new Date(a.scheduledAt || a.createdAt || 0).getTime();
    const timeB = new Date(b.scheduledAt || b.createdAt || 0).getTime();
    return timeB - timeA;
  });
}

export async function createSession(data: Omit<Session, "id">): Promise<Session> {
  const fallbackId = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const sessionObj: Session = {
    ...data,
    id: fallbackId,
    customerName: data.customerName || "Client",
    status: data.status || "scheduled",
    totalSessions: data.totalSessions || 5,
    createdAt: data.createdAt || new Date().toISOString(),
  };

  _globalSessionStore.set(fallbackId, sessionObj);

  try {
    const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("Sessions");
    const baseFields: Record<string, any> = {
      Title: data.sessionTitle || `${data.customerName || "Client"} - Session ${data.sessionNumber}`,
      CustomerPackageId: data.customerPackageId,
      [SESS_COL.customerId]: data.customerId,
      CustomerName: data.customerName || "",
      [SESS_COL.partnerId]: data.partnerId,
      [SESS_COL.sessionNumber]: data.sessionNumber,
      [SESS_COL.totalSessions]: data.totalSessions || 5,
      [SESS_COL.status]: data.status || "scheduled",
      [SESS_COL.createdAt]: sessionObj.createdAt,
    };
    if (data.expertId) baseFields[SESS_COL.expertId] = data.expertId;
    if (data.expertName) baseFields[SESS_COL.expertName] = data.expertName;
    if (data.scheduledAt) baseFields[SESS_COL.scheduledAt] = data.scheduledAt;
    if (data.durationMinutes) baseFields[SESS_COL.durationMinutes] = data.durationMinutes;
    const packedNotes = packNotesWithMeta(data.notes, {
      meetingUrl: data.meetingUrl,
      candidateType: data.candidateType,
      sessionTitle: data.sessionTitle,
      attachmentUrl: data.attachmentUrl,
      sessionDetailsOverride: data.sessionDetailsOverride,
    });
    if (packedNotes) baseFields.Notes = packedNotes;

    const extendedFields: Record<string, any> = {
      ...baseFields,
      [SESS_COL.packageId]: data.customerPackageId,
      [SESS_COL.clientName]: data.customerName || "",
    };
    if (data.sessionTitle) extendedFields.SessionTitle = data.sessionTitle;
    if (data.candidateType) extendedFields[SESS_COL.candidateType] = data.candidateType;
    if (data.sessionDetailsOverride) extendedFields[SESS_COL.sessionDetailsOverride] = data.sessionDetailsOverride;
    if (data.meetingUrl) extendedFields[SESS_COL.meetingUrl] = data.meetingUrl;
    if (data.notes) extendedFields[SESS_COL.studentNotes] = data.notes;
    if (data.attachmentUrl) extendedFields[SESS_COL.attachmentUrl] = data.attachmentUrl;

    let res: { id: string } | null = null;
    try {
      res = await graphPost<{ id: string }>(listUrl, { fields: extendedFields });
    } catch {
      res = await graphPost<{ id: string }>(listUrl, { fields: baseFields });
    }

    if (res?.id) {
      _globalSessionStore.delete(fallbackId);
      sessionObj.id = String(res.id);
      _globalSessionStore.set(sessionObj.id, sessionObj);
    }
  } catch (err: any) {
    console.warn("SharePoint Sessions list write failed, retained in runtime session registry:", err.message);
  }

  return sessionObj;
}

/** Update a session's schedule/meeting-link/status/expert assignment in one PATCH. */
export async function updateSessionSchedule(
  id: string,
  updates: Partial<Pick<Session, "scheduledAt" | "meetingUrl" | "status" | "expertId" | "expertName" | "durationMinutes" | "notes" | "attachmentUrl" | "sessionTitle" | "candidateType" | "sessionDetailsOverride">>
): Promise<void> {
  const existing = _globalSessionStore.get(id);
  const merged = existing ? { ...existing, ...updates } : updates;
  if (existing) {
    _globalSessionStore.set(id, merged as Session);
  }

  if (!id || id === "0" || id.startsWith("sess_") || id.startsWith("temp-")) return;

  return runSafe(async () => {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    const itemFieldsUrl = `${await getSiteListUrlAsync("Sessions")}/${id}/fields`;
    const baseFields: Record<string, unknown> = {};
    if (updates.scheduledAt !== undefined) baseFields[SESS_COL.scheduledAt] = updates.scheduledAt;
    if (updates.status !== undefined) baseFields[SESS_COL.status] = updates.status;
    if (updates.expertId !== undefined) baseFields[SESS_COL.expertId] = updates.expertId;
    if (updates.expertName !== undefined) baseFields[SESS_COL.expertName] = updates.expertName;
    if (updates.durationMinutes !== undefined) baseFields[SESS_COL.durationMinutes] = updates.durationMinutes;
    if (updates.sessionTitle !== undefined) baseFields.Title = updates.sessionTitle;

    if (
      updates.notes !== undefined ||
      updates.meetingUrl !== undefined ||
      updates.candidateType !== undefined ||
      updates.sessionTitle !== undefined ||
      updates.attachmentUrl !== undefined ||
      updates.sessionDetailsOverride !== undefined
    ) {
      baseFields.Notes = packNotesWithMeta(merged.notes, {
        meetingUrl: merged.meetingUrl,
        candidateType: merged.candidateType,
        sessionTitle: merged.sessionTitle,
        attachmentUrl: merged.attachmentUrl,
        sessionDetailsOverride: merged.sessionDetailsOverride,
      });
    }

    const extendedFields: Record<string, unknown> = { ...baseFields };
    if (updates.meetingUrl !== undefined) extendedFields[SESS_COL.meetingUrl] = updates.meetingUrl;
    if (updates.notes !== undefined) extendedFields[SESS_COL.studentNotes] = updates.notes;
    if (updates.attachmentUrl !== undefined) extendedFields[SESS_COL.attachmentUrl] = updates.attachmentUrl;
    if (updates.sessionTitle !== undefined) extendedFields.SessionTitle = updates.sessionTitle;
    if (updates.candidateType !== undefined) extendedFields[SESS_COL.candidateType] = updates.candidateType;
    if (updates.sessionDetailsOverride !== undefined) extendedFields[SESS_COL.sessionDetailsOverride] = updates.sessionDetailsOverride;

    try {
      await graphPatch(itemFieldsUrl, extendedFields);
    } catch {
      if (Object.keys(baseFields).length > 0) {
        await graphPatch(itemFieldsUrl, baseFields);
      }
    }

    if (updates.status === "completed") {
      const completedAt = new Date().toISOString();
      const sObj = (merged as Session) || (await getSessionById(id).catch(() => null));
      if (sObj && sObj.expertId) {
        const existingPayments = await getExpertPayments(sObj.expertId).catch(() => []);
        if (!existingPayments.some((p) => String(p.sessionId) === String(id))) {
          await createExpertPayment({
            expertId: sObj.expertId,
            expertName: sObj.expertName || "Expert",
            sessionId: String(id),
            customerId: sObj.customerId || sObj.customerPackageId || "",
            customerName: sObj.customerName || "Candidate",
            partnerId: sObj.partnerId || "",
            amount: await getExpertSessionRateBdt(sObj.expertId),
            currency: "BDT",
            status: "approved",
            eligibleAt: completedAt,
            approvedAt: completedAt,
            notes: sObj.sessionTitle || `Session #${sObj.sessionNumber} Honorarium`,
            createdAt: completedAt,
          }).catch(() => {});
        }
      }
    }
  });
}

export async function completeSession(
  sessionId: string,
  expertNotes: string,
  durationMinutes: number
): Promise<void> {
  const completedAt = new Date().toISOString();
  let sessionObj = _globalSessionStore.get(sessionId) || null;
  if (!sessionObj && sessionId && !sessionId.startsWith("sess_") && !sessionId.startsWith("temp-")) {
    sessionObj = await getSessionById(sessionId).catch(() => null);
  }
  if (sessionObj) {
    sessionObj = {
      ...sessionObj,
      expertNotes,
      durationMinutes,
      status: "completed",
      completedAt,
    };
    _globalSessionStore.set(sessionId, sessionObj);
  }
  if (sessionId && !sessionId.startsWith("sess_") && !sessionId.startsWith("temp-")) {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    try {
      await graphPatch(`${await getSiteListUrlAsync("Sessions")}/${sessionId}/fields`, {
        [SESS_COL.expertNotes]: expertNotes,
        [SESS_COL.durationMinutes]: durationMinutes,
        [SESS_COL.status]: "completed",
        [SESS_COL.completedAt]: completedAt,
      });
    } catch {
      await graphPatch(`${await getSiteListUrlAsync("Sessions")}/${sessionId}/fields`, {
        [SESS_COL.status]: "completed",
      }).catch(() => {});
    }
  }

  // Automatically record the expert's per-session BDT honorarium if not already recorded
  if (sessionObj && sessionObj.expertId) {
    try {
      const existingPayments = await getExpertPayments(sessionObj.expertId);
      const alreadyExists = existingPayments.some((p) => String(p.sessionId) === String(sessionId));
      if (!alreadyExists) {
        await createExpertPayment({
          expertId: sessionObj.expertId,
          expertName: sessionObj.expertName || "Expert",
          sessionId: String(sessionId),
          customerId: sessionObj.customerId || sessionObj.customerPackageId || "",
          customerName: sessionObj.customerName || "Candidate",
          partnerId: sessionObj.partnerId || "",
          amount: await getExpertSessionRateBdt(sessionObj.expertId),
          currency: "BDT",
          status: "approved",
          eligibleAt: completedAt,
          approvedAt: completedAt,
          notes: sessionObj.sessionTitle || `Session #${sessionObj.sessionNumber} Honorarium`,
          createdAt: completedAt,
        });
      }
    } catch (err) {
      console.warn("Auto-create expert session honorarium skipped:", err);
    }
  }
}

// ============================================================
// Expert Payments
// ============================================================
const _globalExpertPaymentStore: Map<string, ExpertPayment> =
  (globalThis as any).__sccg_expert_payment_store || new Map<string, ExpertPayment>();
(globalThis as any).__sccg_expert_payment_store = _globalExpertPaymentStore;

export async function getExpertPayments(expertId?: string, partnerId?: string): Promise<ExpertPayment[]> {
  const spPayments = await runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const filters: string[] = [];
    if (expertId) filters.push(`fields/ExpertId eq '${escapeOData(expertId)}'`);
    if (partnerId) filters.push(`fields/PartnerId eq '${escapeOData(partnerId)}'`);
    let url = `${await getSiteListUrlAsync("ExpertPayments")}?$expand=fields&$top=999`;
    if (filters.length) url += `&$filter=${filters.join(" and ")}`;
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(url);
    return res.value.map((item) => {
      const f = item.fields;
      const rawPaidAt = f.PaidAt || f.PaymentDate;
      const rawServiceType = f.ServiceType
        ? String(f.ServiceType)
        : String(f.CustomerId || "") === "LANGUAGE-SCHOOL"
        ? "Language Class"
        : "Career Consultancy";
      return {
        id: String(item.id),
        expertId: String(f.ExpertId || ""),
        expertName: f.ExpertName ? String(f.ExpertName) : undefined,
        sessionId: String(f.SessionId || ""),
        customerId: String(f.CustomerId || ""),
        customerName: f.CustomerName ? String(f.CustomerName) : undefined,
        partnerId: String(f.PartnerId || ""),
        serviceType: rawServiceType,
        amount: Number(f.Amount || 2000),
        currency: String(f.Currency || "BDT"),
        amountEur: f.AmountEUR ? Number(f.AmountEUR) : undefined,
        conversionRate: f.ConversionRate ? Number(f.ConversionRate) : undefined,
        status: String(f.Status || "approved") as ExpertPayment["status"],
        eligibleAt: f.EligibleAt ? String(f.EligibleAt) : undefined,
        approvedAt: f.ApprovedAt ? String(f.ApprovedAt) : undefined,
        paidAt: rawPaidAt ? String(rawPaidAt) : undefined,
        approvedBy: f.ApprovedBy ? String(f.ApprovedBy) : undefined,
        notes: f.Notes ? String(f.Notes) : undefined,
        createdAt: String(f.CreatedAt || ""),
      } as ExpertPayment;
    });
  }, () => [] as ExpertPayment[]);

  for (const p of spPayments) {
    _globalExpertPaymentStore.set(p.id, p);
  }

  const combined = new Map<string, ExpertPayment>();
  for (const p of spPayments) {
    combined.set(p.id, p);
  }
  for (const p of _globalExpertPaymentStore.values()) {
    if (!combined.has(p.id)) {
      if (expertId && p.expertId !== expertId) continue;
      if (partnerId && p.partnerId !== partnerId) continue;
      combined.set(p.id, p);
    }
  }

  return Array.from(combined.values()).sort((a, b) => {
    const timeA = new Date(a.createdAt || a.eligibleAt || 0).getTime();
    const timeB = new Date(b.createdAt || b.eligibleAt || 0).getTime();
    return timeB - timeA;
  });
}

export async function approveExpertPayment(id: string, adminId: string): Promise<void> {
  const existing = _globalExpertPaymentStore.get(id);
  if (existing) {
    _globalExpertPaymentStore.set(id, {
      ...existing,
      status: "approved",
      approvedAt: new Date().toISOString(),
      approvedBy: adminId,
    });
  }
  if (id.startsWith("ep_")) return;
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("ExpertPayments")}/${id}/fields`, {
    Status: "approved",
    ApprovedAt: new Date().toISOString(),
    ApprovedBy: adminId,
  });
}

export async function markExpertPaymentPaid(id: string): Promise<void> {
  const existing = _globalExpertPaymentStore.get(id);
  if (existing) {
    _globalExpertPaymentStore.set(id, {
      ...existing,
      status: "paid",
      paidAt: new Date().toISOString(),
    });
  }
  if (id.startsWith("ep_")) return;
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("ExpertPayments")}/${id}/fields`, {
    Status: "paid",
    PaidAt: new Date().toISOString(),
  });
}

export async function updateExpertPaymentRecord(
  id: string,
  updates: {
    status?: ExpertPayment["status"];
    notes?: string;
    amount?: number;
    currency?: string;
    amountEur?: number;
    conversionRate?: number;
    serviceType?: string;
    adminId?: string;
  }
): Promise<void> {
  const now = new Date().toISOString();
  const existing = _globalExpertPaymentStore.get(id);
  if (existing) {
    _globalExpertPaymentStore.set(id, {
      ...existing,
      ...(updates.status ? { status: updates.status } : {}),
      ...(updates.notes !== undefined ? { notes: updates.notes } : {}),
      ...(updates.amount !== undefined ? { amount: updates.amount } : {}),
      ...(updates.currency !== undefined ? { currency: updates.currency } : {}),
      ...(updates.amountEur !== undefined ? { amountEur: updates.amountEur } : {}),
      ...(updates.conversionRate !== undefined ? { conversionRate: updates.conversionRate } : {}),
      ...(updates.serviceType !== undefined ? { serviceType: updates.serviceType } : {}),
      ...(updates.status === "approved" ? { approvedAt: now, approvedBy: updates.adminId } : {}),
      ...(updates.status === "paid" ? { paidAt: now } : {}),
    });
  }
  if (id.startsWith("ep_")) return;
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  const fields: Record<string, unknown> = {};
  if (updates.status) fields.Status = updates.status;
  if (updates.notes !== undefined) fields.Notes = updates.notes;
  if (updates.amount !== undefined) fields.Amount = String(updates.amount);
  if (updates.currency !== undefined) fields.Currency = updates.currency;
  if (updates.amountEur !== undefined) fields.AmountEUR = updates.amountEur;
  if (updates.conversionRate !== undefined) fields.ConversionRate = updates.conversionRate;
  if (updates.serviceType !== undefined) fields.ServiceType = updates.serviceType;
  if (updates.status === "approved") {
    fields.ApprovedAt = now;
    if (updates.adminId) fields.ApprovedBy = updates.adminId;
  }
  if (updates.status === "paid") {
    fields.PaidAt = now;
  }
  if (Object.keys(fields).length > 0) {
    await graphPatch(`${await getSiteListUrlAsync("ExpertPayments")}/${id}/fields`, fields);
  }
}

export async function createExpertPayment(payment: Omit<ExpertPayment, "id">): Promise<ExpertPayment> {
  const fallbackId = `ep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const paymentObj: ExpertPayment = { ...payment, id: fallbackId };
  _globalExpertPaymentStore.set(fallbackId, paymentObj);

  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  try {
    const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("ExpertPayments"), {
      fields: {
        Title: payment.sessionId || `${payment.expertName || payment.expertId}`,
        ExpertId: payment.expertId,
        ExpertName: payment.expertName,
        SessionId: payment.sessionId,
        CustomerId: payment.customerId,
        CustomerName: payment.customerName,
        PartnerId: payment.partnerId,
        ServiceType: payment.serviceType || "Career Consultancy",
        Amount: String(payment.amount),
        Status: payment.status,
        Currency: payment.currency || "BDT",
        AmountEUR: payment.amountEur ?? null,
        ConversionRate: payment.conversionRate ?? null,
        EligibleAt: payment.eligibleAt || null,
        ApprovedAt: payment.approvedAt || null,
        ApprovedBy: payment.approvedBy || null,
        Notes: payment.notes || null,
        PaidAt: payment.paidAt || null,
        CreatedAt: payment.createdAt,
      },
    });
    if (res?.id) {
      _globalExpertPaymentStore.delete(fallbackId);
      paymentObj.id = String(res.id);
      _globalExpertPaymentStore.set(paymentObj.id, paymentObj);
    }
    return paymentObj;
  } catch (err) {
    console.error("createExpertPayment live write failed:", err);
    return paymentObj;
  }
}

// ============================================================
// Notifications
// ============================================================
function mapNotif(itemId: string, f: Record<string, unknown>): AppNotification {
  return {
    id: String(f.Id || itemId),
    userId: String(f.UserId || ""),
    userType: (String(f.UserType || "customer")) as AppNotification["userType"],
    type: String(f.Type || "info") as AppNotification["type"],
    title: String(f.Title || ""),
    message: String(f.Message || ""),
    read: Boolean(f.Read),
    relatedId: f.RelatedId ? String(f.RelatedId) : undefined,
    createdAt: String(f.CreatedAt || new Date().toISOString()),
  };
}

export async function getNotifications(userId: string): Promise<AppNotification[]> {
  try {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("AppNotifications")}?$expand=fields&$filter=fields/UserId eq '${escapeOData(userId)}'&$orderby=fields/CreatedAt desc&$top=200`;
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(url);
    return res.value.map((it) => mapNotif(it.id, it.fields));
  } catch (err) {
    console.error("getNotifications failed:", err);
    return [];
  }
}

export async function getNotificationById(id: string): Promise<AppNotification | null> {
  try {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("AppNotifications");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
      `${listUrl}?$expand=fields&$filter=fields/Id eq '${escapeOData(id)}'&$top=1`
    );
    const it = res.value[0];
    return it ? mapNotif(it.id, it.fields) : null;
  } catch (err) {
    console.error("getNotificationById failed:", err);
    return null;
  }
}

// ============================================================
// Activities (CRM Feed)
// ============================================================

export async function getActivities(partnerId?: string, clientId?: string): Promise<Activity[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    let url = `${await getSiteListUrlAsync("Activities")}?$expand=fields&$orderby=fields/${ACT_COL.createdAt} desc`;
    
    const filters: string[] = [];
    if (partnerId) filters.push(`fields/${ACT_COL.partnerId} eq '${partnerId}'`);
    if (clientId) filters.push(`fields/${ACT_COL.clientId} eq '${clientId}'`);
    
    if (filters.length > 0) {
      url += `&$filter=${filters.join(" and ")}`;
    }

    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    return res.value.map(item => {
      const f = item.fields;
      return {
        id: String(item.id),
        clientId: String(f[ACT_COL.clientId] || ""),
        partnerId: String(f[ACT_COL.partnerId] || ""),
        type: String(f[ACT_COL.type] || "email") as any,
        title: String(f[ACT_COL.title] || ""),
        description: String(f[ACT_COL.description] || ""),
        date: String(f[ACT_COL.date] || ""),
        createdBy: String(f[ACT_COL.createdBy] || ""),
        createdAt: String(f[ACT_COL.createdAt] || f[ACT_COL.date] || ""),
      } as Activity;
    });
  }, () => []);
}

export async function createActivity(data: Omit<Activity, "id">): Promise<Activity> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("Activities"), {
    fields: {
      [ACT_COL.clientId]: data.clientId || data.relatedId,
      [ACT_COL.partnerId]: data.partnerId,
      [ACT_COL.type]: data.type,
      [ACT_COL.title]: data.title,
      [ACT_COL.description]: data.description,
      [ACT_COL.date]: data.date,
      [ACT_COL.createdBy]: data.createdBy,
    }
  });
  return { ...data, id: String(res.id) };
}


async function findNotifSpItemId(notifId: string): Promise<{ listUrl: string; spItemId: string | null }> {
  const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
  const listUrl = await getSiteListUrlAsync("AppNotifications");
  const res = await graphGet<{ value: Array<{ id: string }> }>(
    `${listUrl}?$expand=fields&$filter=fields/Id eq '${escapeOData(notifId)}'&$top=1`
  );
  return { listUrl, spItemId: res.value[0]?.id ?? null };
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    const { graphPatch } = await import("@/lib/graph");
    const { listUrl, spItemId } = await findNotifSpItemId(id);
    if (!spItemId) return;
    await graphPatch(`${listUrl}/${spItemId}/fields`, { Read: true });
  } catch (err) {
    console.error("markNotificationRead failed:", err);
  }
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  try {
    const { graphGet, graphPatch, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("AppNotifications");
    const res = await graphGet<{ value: Array<{ id: string }> }>(
      `${listUrl}?$expand=fields&$filter=fields/UserId eq '${escapeOData(userId)}' and fields/Read eq false&$top=200`
    );
    for (const it of res.value) {
      try {
        await graphPatch(`${listUrl}/${it.id}/fields`, { Read: true });
      } catch (err) {
        console.error("markAllNotificationsRead patch failed:", err);
      }
    }
  } catch (err) {
    console.error("markAllNotificationsRead failed:", err);
  }
}

export async function createNotification(notification: Omit<AppNotification, "id">): Promise<AppNotification> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  try {
    const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("AppNotifications"), {
      fields: {
        UserId: notification.userId,
        UserType: notification.userType,
        Type: notification.type,
        Title: notification.title,
        Message: notification.message,
        Read: notification.read,
        RelatedId: notification.relatedId,
        CreatedAt: notification.createdAt,
      },
    });
    const newNotif = { ...notification, id: String(res.id) } as AppNotification;
    try {
      const { publish } = await import("@/lib/notifications-bus");
      publish(newNotif);
    } catch { /* ignore */ }
    return newNotif;
  } catch (err) {
    console.error("createNotification failed:", err);
    return { ...notification, id: "failed" } as AppNotification;
  }
}

/** Generate all session records for a newly purchased CustomerPackage. */
export async function generateSessionsForPackage(pkg: CustomerPackage): Promise<Session[]> {
  const sessions: Session[] = [];
  for (let i = 1; i <= pkg.totalSessions; i++) {
    const session: Session = {
      id: "pending",
      customerPackageId: pkg.id,
      customerId: pkg.customerId,
      customerName: pkg.customerName,
      expertId: pkg.expertId,
      expertName: pkg.expertName,
      partnerId: pkg.partnerId,
      sessionNumber: i,
      totalSessions: pkg.totalSessions,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    sessions.push(session);
  }
  return sessions;
}

// ============================================================
// Sales Offers
// ============================================================

/** Generate next offer number: SO-YYYY-NNNNN */
export async function generateOfferNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const offers = await getSalesOffers();
  const thisYear = offers.filter((o) => o.offerNumber.startsWith(`SO-${year}-`));
  const maxSeq = thisYear.reduce((max, o) => {
    const seq = parseInt(o.offerNumber.split("-")[2], 10);
    return seq > max ? seq : max;
  }, 0);
  return `SO-${year}-${String(maxSeq + 1).padStart(5, "0")}`;
}

/** Generate next order number: SCCG-NNNNN */
export async function generateOrderNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const orders = await getSalesOrders();
  // Filter for both old ORD- and new SCCG- formats to find the real max
  const relevant = orders.filter((o) => o.orderNumber.includes("-"));
  const maxSeq = relevant.reduce((max, o) => {
    const parts = o.orderNumber.split("-");
    const seq = parseInt(parts[parts.length - 1], 10);
    return !isNaN(seq) && seq > max ? seq : max;
  }, 0);
  return `SCCG-${String(maxSeq + 1).padStart(5, "0")}`;
}
/** Generate next invoice number: INV-YYYY-NNNNN */
export async function generateInvoiceNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const invoices = await getInvoices();
  return `INV-${year}-${String(invoices.length + 1).padStart(5, "0")}`;
}

export async function getSalesOffers(partnerId?: string): Promise<SalesOffer[]> {
  return runSafe(
    async () => {
      const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
      let url = `${await getSiteListUrlAsync("SalesOffers")}?$expand=fields&$orderby=fields/Created desc`;
      if (partnerId && partnerId.trim() !== "") {
        url += `&$filter=fields/PartnerId eq '${partnerId}'`;
      }
      const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(url);
      return res.value.map((item) => {
        const f = item.fields;
        return {
          id: String(item.id), // Use top-level SharePoint ID, not f.id
          offerNumber: String(f[SO_COL.offerNumber] || ""), 
          partnerId: String(f[SO_COL.partnerId] || ""),
          partnerName: String(f[SO_COL.partnerName] || ""), 
          clientId: String(f[SO_COL.clientId] || ""),
          clientName: String(f[SO_COL.clientName] || ""), 
          clientEmail: String(f[SO_COL.clientEmail] || ""),
          status: String(f[SO_COL.status] || "draft") as SalesOffer["status"], 
          subtotal: Number(f[SO_COL.subtotal] || 0),
          discount: Number(f[SO_COL.discount] || 0), 
          discountType: String(f[SO_COL.discountType] || "fixed") as SalesOffer["discountType"],
          totalAmount: Number(f[SO_COL.totalAmount] || 0), 
          validUntil: String(f[SO_COL.validUntil] || new Date().toISOString()),
          notes: String(f[SO_COL.notes] || ""), 
          createdBy: String(f[SO_COL.createdBy] || ""),
          createdAt: String(f[SO_COL.createdAt] || new Date().toISOString()), 
          updatedAt: String(f[SO_COL.updatedAt] || new Date().toISOString()),
          sentAt: f[SO_COL.sentAt] ? String(f[SO_COL.sentAt]) : undefined,
          acceptedAt: f[SO_COL.acceptedAt] ? String(f[SO_COL.acceptedAt]) : undefined,
          rejectedAt: f[SO_COL.rejectedAt] ? String(f[SO_COL.rejectedAt]) : undefined,
          salesOrderId: f[SO_COL.salesOrderId] ? String(f[SO_COL.salesOrderId]) : undefined,
          saleType: f[SO_COL_EXT.saleType] ? String(f[SO_COL_EXT.saleType]) as SalesOffer["saleType"] : "direct",
          referralId: f[SO_COL_EXT.referralId] ? String(f[SO_COL_EXT.referralId]) : undefined,
          referralName: f[SO_COL_EXT.referralName] ? String(f[SO_COL_EXT.referralName]) : undefined,
          referralPercent: f[SO_COL_EXT.referralPercent] ? Number(f[SO_COL_EXT.referralPercent]) : undefined,
        } as SalesOffer;
      });
    }
  );
}

export async function getSalesOfferById(id: string): Promise<SalesOffer | null> {
  const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
  try {
    const url = `${await getSiteListUrlAsync("SalesOffers")}('${id}')?$expand=fields`;
    const res = await graphGet<{ id: string; fields: Record<string, unknown> }>(url);
    if (!res || !res.fields) return null;
    const f = res.fields;
    return {
      id: String(res.id), // Always use top-level id, not f.id
      offerNumber: String(f[SO_COL.offerNumber] || ""), 
      partnerId: String(f[SO_COL.partnerId] || ""),
      partnerName: String(f[SO_COL.partnerName] || ""), 
      clientId: String(f[SO_COL.clientId] || ""),
      clientName: String(f[SO_COL.clientName] || ""), 
      clientEmail: String(f[SO_COL.clientEmail] || ""),
      status: String(f[SO_COL.status] || "draft") as SalesOffer["status"], 
      subtotal: Number(f[SO_COL.subtotal] || 0),
      discount: Number(f[SO_COL.discount] || 0), 
      discountType: String(f[SO_COL.discountType] || "fixed") as SalesOffer["discountType"],
      totalAmount: Number(f[SO_COL.totalAmount] || 0), 
      validUntil: String(f[SO_COL.validUntil] || new Date().toISOString()),
      notes: String(f[SO_COL.notes] || ""), 
      createdBy: String(f[SO_COL.createdBy] || ""),
      createdAt: String(f[SO_COL.createdAt] || new Date().toISOString()), 
      updatedAt: String(f[SO_COL.updatedAt] || new Date().toISOString()),
      sentAt: f[SO_COL.sentAt] ? String(f[SO_COL.sentAt]) : undefined,
      acceptedAt: f[SO_COL.acceptedAt] ? String(f[SO_COL.acceptedAt]) : undefined,
      rejectedAt: f[SO_COL.rejectedAt] ? String(f[SO_COL.rejectedAt]) : undefined,
      salesOrderId: f[SO_COL.salesOrderId] ? String(f[SO_COL.salesOrderId]) : undefined,
    } as SalesOffer;
  } catch (err) {
    console.warn(`[getSalesOfferById] Error fetching id=${id}:`, err);
    return null;
  }
}

export async function createSalesOffer(offer: Omit<SalesOffer, "id">): Promise<SalesOffer> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const res = await graphPost<{ id: string; fields: Record<string, any> }>(await getSiteListUrlAsync("SalesOffers"), {
    fields: {
      [SO_COL.offerNumber]: offer.offerNumber, 
      [SO_COL.partnerId]: offer.partnerId, 
      [SO_COL.partnerName]: offer.partnerName,
      [SO_COL.clientId]: offer.clientId, 
      [SO_COL.clientName]: offer.clientName, 
      [SO_COL.clientEmail]: offer.clientEmail,
      [SO_COL.status]: offer.status,
      [SO_COL_EXT.saleType]: offer.saleType,
      [SO_COL_EXT.referralId]: offer.referralId,
      [SO_COL_EXT.referralName]: offer.referralName,
      [SO_COL_EXT.referralPercent]: offer.referralPercent,
      [SO_COL.subtotal]: offer.subtotal, 
      [SO_COL.discount]: offer.discount,
      [SO_COL.discountType]: offer.discountType, 
      [SO_COL.totalAmount]: offer.totalAmount, 
      [SO_COL.validUntil]: offer.validUntil,
      [SO_COL.notes]: offer.notes, 
      [SO_COL.createdBy]: offer.createdBy,
      [SO_COL.createdAt]: offer.createdAt, 
      [SO_COL.updatedAt]: offer.updatedAt,
    }
  });
  return { ...offer, id: String(res.id) };
}


export async function getSalesOfferItems(offerId: string): Promise<SalesOfferItem[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("SalesOfferItems")}?$expand=fields&$filter=fields/${SOI_COL.salesOfferId} eq '${offerId}'`;
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    return res.value.map(item => {
      const f = item.fields;
      return {
        id: String(item.id),
        salesOfferId: String(f[SOI_COL.salesOfferId] || ""),
        productId: String(f[SOI_COL.productId] || ""),
        productName: String(f[SOI_COL.productName] || ""),
        quantity: Number(f[SOI_COL.quantity] || 0),
        unitPrice: Number(f[SOI_COL.unitPrice] || 0),
        totalPrice: Number(f[SOI_COL.totalPrice] || 0),
      };
    });
  }, () => []);
}

export async function createSalesOfferItem(item: Omit<SalesOfferItem, "id">): Promise<SalesOfferItem> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("SalesOfferItems"), {
    fields: {
      [SOI_COL.salesOfferId]: item.salesOfferId,
      [SOI_COL.productId]: item.productId,
      [SOI_COL.productName]: item.productName,
      [SOI_COL.quantity]: item.quantity,
      [SOI_COL.unitPrice]: item.unitPrice,
      [SOI_COL.totalPrice]: item.totalPrice,
    }
  });
  return { ...item, id: String(res.id) };
}

export async function deleteSalesOfferItem(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("SalesOfferItems")}/${id}`);
}

function parseOrderCompletedAt(f: Record<string, any>): string | undefined {
  if (f[ORD_COL.completedAt]) return String(f[ORD_COL.completedAt]);
  const notesStr = String(f[ORD_COL.notes] || "");
  const match = notesStr.match(/Completed(?:\s+at)?:\s*([^\r\n]+)/i);
  if (match && match[1]) {
    const raw = match[1].trim();
    if (!isNaN(Date.parse(raw))) return raw;
  }
  if (f[ORD_COL.status] === "completed") {
    return String(f[ORD_COL.updatedAt] || f.Modified || "");
  }
  return undefined;
}

export async function getSalesOrders(partnerId?: string): Promise<SalesOrder[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    let url = `${await getSiteListUrlAsync("SalesOrders")}?$expand=fields&$orderby=fields/CreatedAt desc`;
    if (partnerId) url += `&$filter=fields/${ORD_COL.partnerId} eq '${partnerId}'`;
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    return res.value.map(item => {
      const f = item.fields;
      return {
        id: String(item.id),
        orderNumber: String(f[ORD_COL.orderNumber] || ""),
        salesOfferId: String(f[ORD_COL.salesOfferId] || ""),
        offerNumber: String(f[ORD_COL.offerNumber] || ""),
        partnerId: String(f[ORD_COL.partnerId] || ""),
        partnerName: String(f[ORD_COL.partnerName] || ""),
        clientId: String(f[ORD_COL.clientId] || ""),
        clientName: String(f[ORD_COL.clientName] || ""),
        clientEmail: String(f[ORD_COL.clientEmail] || ""),
        status: String(f[ORD_COL.status] || "pending") as any,
        totalAmount: Number(f[ORD_COL.totalAmount] || 0),
        notes: String(f[ORD_COL.notes] || ""),
        createdBy: String(f[ORD_COL.createdBy] || ""),
        createdAt: String(f[ORD_COL.createdAt] || ""),
        updatedAt: String(f[ORD_COL.updatedAt] || ""),
        completedAt: parseOrderCompletedAt(f),
      };
    });
  }, () => []);
}

export async function getSalesOrderById(id: string): Promise<SalesOrder | null> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const item = await graphGet<{ id: string; fields: Record<string, any> }>(`${await getSiteListUrlAsync("SalesOrders")}/${id}?$expand=fields`);
    const f = item.fields;
    return {
      id: String(item.id),
      orderNumber: String(f[ORD_COL.orderNumber] || ""),
      salesOfferId: String(f[ORD_COL.salesOfferId] || ""),
      offerNumber: String(f[ORD_COL.offerNumber] || ""),
      partnerId: String(f[ORD_COL.partnerId] || ""),
      partnerName: String(f[ORD_COL.partnerName] || ""),
      clientId: String(f[ORD_COL.clientId] || ""),
      clientName: String(f[ORD_COL.clientName] || ""),
      clientEmail: String(f[ORD_COL.clientEmail] || ""),
      status: String(f[ORD_COL.status] || "pending") as any,
      totalAmount: Number(f[ORD_COL.totalAmount] || 0),
      notes: String(f[ORD_COL.notes] || ""),
      createdBy: String(f[ORD_COL.createdBy] || ""),
      createdAt: String(f[ORD_COL.createdAt] || ""),
      updatedAt: String(f[ORD_COL.updatedAt] || ""),
      completedAt: parseOrderCompletedAt(f),
    };
  }, () => null);
}

export async function createSalesOrder(order: Omit<SalesOrder, "id">): Promise<SalesOrder> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("SalesOrders"), {
    fields: {
      [ORD_COL.orderNumber]: order.orderNumber,
      [ORD_COL.salesOfferId]: order.salesOfferId,
      [ORD_COL.offerNumber]: order.offerNumber,
      [ORD_COL.partnerId]: order.partnerId,
      [ORD_COL.partnerName]: order.partnerName,
      [ORD_COL.clientId]: order.clientId,
      [ORD_COL.clientName]: order.clientName,
      [ORD_COL.clientEmail]: order.clientEmail,
      [ORD_COL.status]: order.status,
      [ORD_COL.totalAmount]: order.totalAmount,
      [ORD_COL.notes]: order.notes,
      [ORD_COL.createdBy]: order.createdBy,
      [ORD_COL.createdAt]: order.createdAt,
      [ORD_COL.updatedAt]: order.updatedAt,
    }
  });
  return { ...order, id: String(res.id) };
}

export async function getSalesOrderItems(orderId: string): Promise<SalesOrderItem[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("SalesOrderItems")}?$expand=fields&$filter=fields/${ORDI_COL.salesOrderId} eq '${orderId}'`;
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    return res.value.map(item => {
      const f = item.fields;
      return {
        id: String(item.id),
        salesOrderId: String(f[ORDI_COL.salesOrderId] || ""),
        productId: String(f[ORDI_COL.productId] || ""),
        productName: String(f[ORDI_COL.productName] || ""),
        quantity: Number(f[ORDI_COL.quantity] || 0),
        unitPrice: Number(f[ORDI_COL.unitPrice] || 0),
        totalPrice: Number(f[ORDI_COL.totalPrice] || 0),
      };
    });
  }, () => []);
}

export async function createSalesOrderItem(item: Omit<SalesOrderItem, "id">): Promise<SalesOrderItem> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("SalesOrderItems"), {
    fields: {
      [ORDI_COL.salesOrderId]: item.salesOrderId,
      [ORDI_COL.productId]: item.productId,
      [ORDI_COL.productName]: item.productName,
      [ORDI_COL.quantity]: item.quantity,
      [ORDI_COL.unitPrice]: item.unitPrice,
      [ORDI_COL.totalPrice]: item.totalPrice,
    }
  });
  return { ...item, id: String(res.id) };
}

export async function deleteSalesOrderItem(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("SalesOrderItems")}/${id}`);
}

export async function updateSalesOffer(id: string, data: Partial<SalesOffer>): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  const fields: Record<string, unknown> = { [SO_COL.updatedAt]: new Date().toISOString() };
  if (data.status) fields[SO_COL.status] = data.status;
  if (data.notes !== undefined) fields[SO_COL.notes] = data.notes;
  if (data.sentAt) fields[SO_COL.sentAt] = data.sentAt;
  if (data.acceptedAt) fields[SO_COL.acceptedAt] = data.acceptedAt;
  if (data.rejectedAt) fields[SO_COL.rejectedAt] = data.rejectedAt;
  if (data.salesOrderId) fields[SO_COL.salesOrderId] = data.salesOrderId;
  if (data.totalAmount !== undefined) fields[SO_COL.totalAmount] = data.totalAmount;
  if (data.subtotal !== undefined) fields[SO_COL.subtotal] = data.subtotal;
  if (data.discount !== undefined) fields[SO_COL.discount] = data.discount;
  if (data.discountType) fields[SO_COL.discountType] = data.discountType;
  if (data.validUntil) fields[SO_COL.validUntil] = data.validUntil;
  if (data.saleType) fields[SO_COL_EXT.saleType] = data.saleType;
  if (data.referralId !== undefined) fields[SO_COL_EXT.referralId] = data.referralId;
  if (data.referralName !== undefined) fields[SO_COL_EXT.referralName] = data.referralName;
  if (data.referralPercent !== undefined) fields[SO_COL_EXT.referralPercent] = data.referralPercent;
  await graphPatch(`${await getSiteListUrlAsync("SalesOffers")}/${id}/fields`, fields);
}

let salesOrdersHasCompletedAtColumn: boolean | null = false;

export async function updateSalesOrder(id: string, data: Partial<SalesOrder>): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  const fields: Record<string, unknown> = { [ORD_COL.updatedAt]: new Date().toISOString() };
  if (data.status) fields[ORD_COL.status] = data.status;
  if (data.notes !== undefined) fields[ORD_COL.notes] = data.notes;
  if (data.clientName) fields[ORD_COL.clientName] = data.clientName;
  if (data.clientEmail) fields[ORD_COL.clientEmail] = data.clientEmail;
  if (data.completedAt && salesOrdersHasCompletedAtColumn) {
    fields[ORD_COL.completedAt] = data.completedAt;
  }

  const listUrl = await getSiteListUrlAsync("SalesOrders");
  try {
    await graphPatch(`${listUrl}/${id}/fields`, fields);
  } catch (err: any) {
    const errMsg = String(err?.message || err);
    if (fields[ORD_COL.completedAt] && errMsg.toLowerCase().includes("completedat")) {
      salesOrdersHasCompletedAtColumn = false;
      delete fields[ORD_COL.completedAt];
      await graphPatch(`${listUrl}/${id}/fields`, fields);
    } else {
      throw err;
    }
  }
}

export async function deleteSalesOffer(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  // Delete items first
  const items = await getSalesOfferItems(id);
  for (const item of items) {
    await graphDelete(`${await getSiteListUrlAsync("SalesOfferItems")}/${item.id}`);
  }
  await graphDelete(`${await getSiteListUrlAsync("SalesOffers")}/${id}`);
}

export async function getServiceTasks(orderId?: string): Promise<ServiceTask[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    let url = `${await getSiteListUrlAsync("ServiceTasks")}?$expand=fields&$orderby=fields/${ST_COL.createdAt} desc`;
    if (orderId) url += `&$filter=fields/${ST_COL.salesOrderId} eq '${orderId}'`;
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    return res.value.map(item => {
      const f = item.fields;
      return {
        id: String(item.id),
        salesOrderId: String(f[ST_COL.salesOrderId] || ""),
        orderNumber: String(f[ST_COL.orderNumber] || ""),
        title: String(f[ST_COL.title] || ""),
        description: String(f[ST_COL.description] || ""),
        status: String(f[ST_COL.status] || "pending") as any,
        priority: String(f[ST_COL.priority] || "medium") as any,
        assignedTo: String(f[ST_COL.assignedTo] || ""),
        dueDate: f[ST_COL.dueDate] ? String(f[ST_COL.dueDate]) : undefined,
        createdAt: String(f[ST_COL.createdAt] || ""),
        updatedAt: String(f[ST_COL.updatedAt] || ""),
      };
    });
  }, () => []);
}

export async function createServiceTask(task: Omit<ServiceTask, "id">): Promise<ServiceTask> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPost(await getSiteListUrlAsync("ServiceTasks"), {
    fields: {
      [ST_COL.salesOrderId]: task.salesOrderId, 
      [ST_COL.orderNumber]: task.orderNumber,
      [ST_COL.title]: task.title, 
      [ST_COL.description]: task.description,
      [ST_COL.assignedTo]: task.assignedTo, 
      [ST_COL.status]: task.status,
      [ST_COL.dueDate]: task.dueDate, 
      [ST_COL.createdAt]: task.createdAt,
    },
  });
  return task as ServiceTask;
}

export async function updateServiceTask(id: string, data: Partial<ServiceTask>): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  const fields: Record<string, unknown> = {};
  if (data.status) fields[ST_COL.status] = data.status;
  if (data.assignedTo !== undefined) fields[ST_COL.assignedTo] = data.assignedTo;
  if (data.completedAt) fields[ST_COL.completedAt] = data.completedAt;
  if (data.title) fields[ST_COL.title] = data.title;
  if (data.description !== undefined) fields[ST_COL.description] = data.description;
  if (data.dueDate) fields[ST_COL.dueDate] = data.dueDate;
  await graphPatch(`${await getSiteListUrlAsync("ServiceTasks")}/${id}/fields`, fields);
}

/**
 * Convert an accepted Sales Offer into a Sales Order.
 * - Creates a new SalesOrder with a unique order number.
 * - Copies all SalesOfferItems to SalesOrderItems.
 * - Copies promo/commission/coin/giftcard fields from offer.
 * - Updates the SalesOffer with the new salesOrderId.
 * - On any failure after order creation, attempts compensating delete.
 */
export async function convertOfferToOrder(offerId: string): Promise<SalesOrder> {
  const offer = await getSalesOfferById(offerId);
  if (!offer) throw new Error("Sales Offer not found");
  if (offer.status !== "accepted") throw new Error("Only accepted offers can be converted");
  if (offer.salesOrderId) throw new Error("Offer already converted to order");

  const orderNumber = await generateOrderNumber();
  const now = new Date().toISOString();

  const newOrder = await createSalesOrder({
    orderNumber,
    salesOfferId: offer.id,
    offerNumber: offer.offerNumber,
    partnerId: offer.partnerId,
    partnerName: offer.partnerName,
    clientId: offer.clientId,
    clientName: offer.clientName,
    clientEmail: offer.clientEmail,
    status: "pending",
    totalAmount: offer.totalAmount,
    notes: `Converted from offer ${offer.offerNumber}`,
    createdBy: offer.createdBy,
    createdAt: now,
    updatedAt: now,
    // Copy commission/promo/coin/giftcard fields so commission engine can settle later
    promoCodeId: offer.promoCodeId,
    promoCodeValue: offer.promoCodeValue,
    promoDiscountAmount: offer.promoDiscountAmount,
    attributedPartnerId: offer.attributedPartnerId,
    attributedPartnerType: offer.attributedPartnerType,
    commissionRuleId: offer.commissionRuleId,
    commissionPercent: offer.commissionPercent,
    commissionAmount: offer.commissionAmount,
    commissionStatus: offer.commissionAmount ? "pending" : undefined,
    sccgCoinUsed: offer.sccgCoinUsed,
    giftCardId: offer.giftCardId,
    giftCardAmountUsed: offer.giftCardAmountUsed,
  });

  // Copy items — best-effort; if any fail, attempt rollback of the order.
  try {
    const offerItems = await getSalesOfferItems(offerId);
    for (const item of offerItems) {
      await createSalesOrderItem({
        salesOrderId: newOrder.id,
        productId: item.productId,
        productName: item.productName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        totalPrice: item.totalPrice,
      });
    }
  } catch (e) {
    // Compensating delete to keep state consistent
    try {
      const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
      await graphDelete(`${await getSiteListUrlAsync("SalesOrders")}('${newOrder.id}')`);
    } catch (rollbackErr) {
      console.error("Order rollback failed:", (rollbackErr as Error).message);
    }
    throw new Error(`Failed to copy offer items: ${(e as Error).message}`);
  }

  // Update offer with order reference
  await updateSalesOffer(offerId, { salesOrderId: newOrder.id });

  // Run commission engine: build pending Referral + Payout records.
  // Failures here are logged but do not block order creation.
  try {
    const { buildPayoutRecords, buildReferralRecord } = await import("@/lib/payouts");
    const referralRec = buildReferralRecord(offer);
    if (referralRec) {
      try {
        await createReferral({ ...referralRec, salesOrderId: newOrder.id });
      } catch (err) {
        console.error("createReferral failed (non-fatal):", err);
      }
    }
    const payouts = buildPayoutRecords(newOrder, offer, false);
    for (const p of payouts) {
      try {
        await createPayout(p);
      } catch (err) {
        console.error("createPayout failed (non-fatal):", err);
      }
    }
  } catch (err) {
    console.error("Commission engine failed (non-fatal):", err);
  }

  return newOrder;
}

// ============================================================
// Promotions
// ============================================================
export async function getPromotions(): Promise<Promotion[]> {
  return runSafe(
    async () => {
      const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
      const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
        `${await getSiteListUrlAsync("Promotions")}?$expand=fields&$orderby=fields/${PROMO_COL.priority} asc`
      );
      return res.value.map((item) => {
        const f = item.fields;
        return {
          id: item.id,
          title: String(f[PROMO_COL.title] || ""),
          description: f[PROMO_COL.description] ? String(f[PROMO_COL.description]) : undefined,
          type: String(f[PROMO_COL.type] || "promo") as Promotion["type"],
          appliesTo: String(f[PROMO_COL.appliesTo] || "all") as Promotion["appliesTo"],
          productId: f[PROMO_COL.productId] ? String(f[PROMO_COL.productId]) : undefined,
          category: f[PROMO_COL.category] ? String(f[PROMO_COL.category]) : undefined,
          discountType: String(f[PROMO_COL.discountType] || "percent") as "fixed" | "percent",
          discountValue: Number(f[PROMO_COL.discountValue] || 0),
          startDate: String(f[PROMO_COL.startDate] || new Date().toISOString()),
          endDate: f[PROMO_COL.endDate] ? String(f[PROMO_COL.endDate]) : undefined,
          isActive: Boolean(f[PROMO_COL.isActive]),
          imageUrl: f[PROMO_COL.imageUrl] ? String(f[PROMO_COL.imageUrl]) : undefined,
          priority: Number(f[PROMO_COL.priority] || 99),
        } as Promotion;
      });
    }
  );
}

export async function createPromotion(data: Omit<Promotion, "id">): Promise<Promotion> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  try {
    const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("Promotions"), {
      fields: {
        [PROMO_COL.title]: data.title,
        [PROMO_COL.description]: data.description,
        [PROMO_COL.type]: data.type,
        [PROMO_COL.appliesTo]: data.appliesTo,
        [PROMO_COL.productId]: data.productId,
        [PROMO_COL.category]: data.category,
        [PROMO_COL.discountType]: data.discountType,
        [PROMO_COL.discountValue]: data.discountValue,
        [PROMO_COL.startDate]: data.startDate,
        [PROMO_COL.endDate]: data.endDate,
        [PROMO_COL.isActive]: data.isActive,
        [PROMO_COL.imageUrl]: data.imageUrl,
        [PROMO_COL.priority]: data.priority,
      },
    });
    return { ...data, id: String(res.id) } as Promotion;
  } catch (err) {
    console.error("createPromotion failed:", err);
    return { ...data, id: "failed" } as Promotion;
  }
}

export async function updatePromotion(id: string, data: Partial<Promotion>): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("Promotions")}/${id}/fields`, data);
}

export async function deletePromotion(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("Promotions")}/${id}`);
}

// ============================================================
// Referrals
// ============================================================
export async function getReferrals(partnerId?: string): Promise<Referral[]> {
  const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
  const filter = partnerId
    ? `?$filter=fields/${REF_COL.referrerId} eq '${partnerId}'&$expand=fields`
    : `?$expand=fields`;
  const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
    `${await getSiteListUrlAsync("Referrals")}${filter}`
  );
  return res.value.map((item) => {
    const f = item.fields;
    return {
      id: item.id,
      referrerId: String(f[REF_COL.referrerId] || ""),
      referrerName: String(f[REF_COL.referrerName] || ""),
      referrerType: String(f[REF_COL.referrerType] || "partner") as Referral["referrerType"],
      salesOfferId: String(f[REF_COL.salesOfferId] || ""),
      salesOrderId: f[REF_COL.salesOrderId] ? String(f[REF_COL.salesOrderId]) : undefined,
      percentage: Number(f[REF_COL.percentage] || 0),
      amount: Number(f[REF_COL.amount] || 0),
      status: String(f[REF_COL.status] || "pending") as Referral["status"],
      createdAt: String(f[REF_COL.createdAt] || new Date().toISOString()),
    } as Referral;
  });
}

export async function createReferral(data: Omit<Referral, "id">): Promise<Referral> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const body = {
    [REF_COL.referrerId]: data.referrerId,
    [REF_COL.referrerName]: data.referrerName,
    [REF_COL.referrerType]: data.referrerType,
    [REF_COL.salesOfferId]: data.salesOfferId,
    [REF_COL.percentage]: data.percentage,
    [REF_COL.amount]: data.amount,
    [REF_COL.status]: data.status,
    [REF_COL.createdAt]: data.createdAt,
  };
  const res = await graphPost<{ id: string }>(`${await getSiteListUrlAsync("Referrals")}`, { fields: body });
  return { ...data, id: res.id };
}

export async function updateReferral(id: string, data: Partial<Referral>): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("Referrals")}/${id}/fields`, data);
}

// ============================================================
// Payouts
// ============================================================
export async function getPayouts(recipientId?: string): Promise<Payout[]> {
  const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
  const filter = recipientId
    ? `?$filter=fields/${PAY_COL.recipientId} eq '${recipientId}'&$expand=fields`
    : `?$expand=fields`;
  const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
    `${await getSiteListUrlAsync("Payouts")}${filter}`
  );
  return res.value.map((item) => {
    const f = item.fields;
    return {
      id: item.id,
      recipientId: String(f[PAY_COL.recipientId] || ""),
      recipientName: String(f[PAY_COL.recipientName] || ""),
      recipientType: String(f[PAY_COL.recipientType] || "partner") as Payout["recipientType"],
      relatedOrderId: String(f[PAY_COL.relatedOrderId] || ""),
      relatedOrderNumber: f[PAY_COL.relatedOrderNumber] ? String(f[PAY_COL.relatedOrderNumber]) : undefined,
      gross: Number(f[PAY_COL.gross] || 0),
      deductions: Number(f[PAY_COL.deductions] || 0),
      net: Number(f[PAY_COL.net] || 0),
      currency: String(f[PAY_COL.currency] || "BDT") as "BDT" | "EUR",
      status: String(f[PAY_COL.status] || "pending") as Payout["status"],
      payoutDate: f[PAY_COL.payoutDate] ? String(f[PAY_COL.payoutDate]) : undefined,
      notes: f[PAY_COL.notes] ? String(f[PAY_COL.notes]) : undefined,
      createdAt: String(f[PAY_COL.createdAt] || new Date().toISOString()),
    } as Payout;
  });
}

export async function createPayout(data: Omit<Payout, "id">): Promise<Payout> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const body: Record<string, unknown> = {
    Title: `${data.recipientName || data.recipientId} — ${data.recipientType}`,
    [PAY_COL.recipientId]: data.recipientId,
    [PAY_COL.recipientName]: data.recipientName,
    [PAY_COL.recipientType]: data.recipientType,
    [PAY_COL.relatedOrderId]: data.relatedOrderId,
    [PAY_COL.relatedOrderNumber]: data.relatedOrderNumber,
    [PAY_COL.gross]: String(data.gross),
    [PAY_COL.deductions]: String(data.deductions),
    [PAY_COL.net]: String(data.net),
    [PAY_COL.currency]: data.currency,
    [PAY_COL.status]: data.status,
    [PAY_COL.createdAt]: data.createdAt,
  };
  if (data.payoutDate) body[PAY_COL.payoutDate] = data.payoutDate;
  if (data.notes) body[PAY_COL.notes] = data.notes;
  const res = await graphPost<{ id: string }>(`${await getSiteListUrlAsync("Payouts")}`, { fields: body });
  return { ...data, id: res.id };
}

export async function updatePayoutStatus(
  id: string,
  status: Payout["status"],
  payoutDate?: string,
  notes?: string
): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  const fields: Record<string, unknown> = {
    [PAY_COL.status]: status,
  };
  if (payoutDate !== undefined) fields[PAY_COL.payoutDate] = payoutDate;
  if (notes !== undefined) fields[PAY_COL.notes] = notes;
  await graphPatch(`${await getSiteListUrlAsync("Payouts")}/${id}/fields`, fields);
}

export async function approvePayout(id: string): Promise<void> {
  await updatePayoutStatus(id, "approved");
}

export async function markPayoutPaid(id: string): Promise<void> {
  await updatePayoutStatus(id, "paid", new Date().toISOString());
}

// ============================================================
// RowActions helpers (delete / hold)
// ============================================================

export async function deletePartner(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("Partners")}/${id}`);
}

export async function togglePartnerHold(id: string, hold: boolean): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("Partners")}/${id}/fields`, { isOnHold: hold });
}

export async function deletePayout(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("Payouts")}/${id}`);
}

export async function togglePayoutHold(id: string, hold: boolean): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("Payouts")}/${id}/fields`, { isOnHold: hold });
}

export async function deleteReferral(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("Referrals")}/${id}`);
}

export async function toggleReferralHold(id: string, hold: boolean): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("Referrals")}/${id}/fields`, { isOnHold: hold });
}

export async function deleteExpertPayment(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("ExpertPayments")}/${id}`);
}

export async function toggleExpertPaymentHold(id: string, hold: boolean): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("ExpertPayments")}/${id}/fields`, { isOnHold: hold });
}

export async function deleteExpense(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("Expenses")}/${id}`);
}

export async function toggleExpenseHold(id: string, hold: boolean): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("Expenses")}/${id}/fields`, { isOnHold: hold });
}

export async function deleteInvoice(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("Invoices")}/${id}`);
}

export async function toggleInvoiceHold(id: string, hold: boolean): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("Invoices")}/${id}/fields`, { isOnHold: hold });
}

export async function deleteCustomer(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("Customers")}/${id}`);
}

export async function toggleCustomerHold(id: string, hold: boolean): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("Customers")}/${id}/fields`, { isOnHold: hold });
}

export async function deleteSession(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("Sessions")}/${id}`);
}

export async function toggleSessionHold(id: string, hold: boolean): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("Sessions")}/${id}/fields`, { isOnHold: hold });
}

export async function deleteSalesOrderRecord(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("SalesOrders")}/${id}`);
}

export async function toggleSalesOrderHold(id: string, hold: boolean): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("SalesOrders")}/${id}/fields`, { isOnHold: hold });
}

// Suppress unused variable warning for extended column map
void SO_COL_EXT;

// ============================================================
// Email Tracking
// ============================================================

export async function createEmailTracking(data: Omit<EmailTracking, "id">): Promise<EmailTracking> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  try {
    const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("EmailTracking"), {
      fields: {
        SalesOfferId: data.salesOfferId,
        OfferNumber: data.offerNumber,
        RecipientEmail: data.recipientEmail,
        RecipientName: data.recipientName,
        SenderName: data.senderName,
        Subject: data.subject,
        Status: data.status,
        SentAt: data.sentAt,
        OpenedAt: data.openedAt,
        AcceptToken: data.acceptToken,
        CreatedAt: data.createdAt,
      },
    });
    return { ...data, id: String(res.id) } as EmailTracking;
  } catch (err) {
    console.error("createEmailTracking failed:", err);
    return { ...data, id: "failed" } as EmailTracking;
  }
}

export async function getEmailTrackingByOffer(salesOfferId: string): Promise<EmailTracking[]> {
  try {
    const { graphGetSafe, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("EmailTracking")}?$expand=fields&$filter=fields/SalesOfferId eq '${escapeOData(salesOfferId)}'`;
    const res = await graphGetSafe<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(url);
    if (!res?.value) return [];
    return res.value.map((it) => mapEmailTracking(it.id, it.fields));
  } catch {
    return [];
  }
}

export async function getEmailTrackingByToken(acceptToken: string): Promise<EmailTracking | null> {
  try {
    const { graphGetSafe, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("EmailTracking")}?$expand=fields&$filter=fields/AcceptToken eq '${escapeOData(acceptToken)}'&$top=1`;
    const res = await graphGetSafe<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(url);
    if (!res?.value?.length) return null;
    return mapEmailTracking(res.value[0].id, res.value[0].fields);
  } catch {
    return null;
  }
}

export async function updateEmailTracking(id: string, data: Partial<EmailTracking>): Promise<void> {
  try {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    const fields: Record<string, unknown> = {};
    if (data.status) fields.Status = data.status;
    if (data.openedAt) fields.OpenedAt = data.openedAt;
    if (data.sentAt) fields.SentAt = data.sentAt;
    if (Object.keys(fields).length === 0) return;
    await graphPatch(`${await getSiteListUrlAsync("EmailTracking")}/${id}/fields`, fields);
  } catch (e) {
    console.error("updateEmailTracking failed:", (e as Error).message);
  }
}

function mapEmailTracking(id: string, f: Record<string, unknown>): EmailTracking {
  return {
    id: String(id),
    salesOfferId: f.SalesOfferId ? String(f.SalesOfferId) : undefined,
    offerNumber: f.OfferNumber ? String(f.OfferNumber) : undefined,
    recipientEmail: String(f.RecipientEmail || ""),
    recipientName: f.RecipientName ? String(f.RecipientName) : undefined,
    senderName: f.SenderName ? String(f.SenderName) : undefined,
    subject: String(f.Subject || ""),
    status: String(f.Status || "queued") as EmailTracking["status"],
    sentAt: String(f.SentAt || ""),
    openedAt: f.OpenedAt ? String(f.OpenedAt) : undefined,
    acceptToken: f.AcceptToken ? String(f.AcceptToken) : undefined,
    createdAt: String(f.CreatedAt || f.SentAt || new Date().toISOString()),
  };
}

// ============================================================
// Coin Wallets & Transactions
// ============================================================

export async function getAllCoinWallets(): Promise<CoinWallet[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(
      `${await getSiteListUrlAsync("CoinWallets")}?$expand=fields`
    );
    return res.value.map(item => {
      const f = item.fields;
      return {
        id: String(item.id),
        userId: String(f[CW_COL.userId] || ""),
        userName: String(f[CW_COL.userName] || ""),
        balance: Number(f[CW_COL.balance] || 0),
        totalEarned: Number(f[CW_COL.totalEarned] || 0),
        totalSpent: Number(f[CW_COL.totalSpent] || 0),
        status: String(f[CW_COL.status] || "active"),
        createdAt: String(f[CW_COL.createdAt] || ""),
        updatedAt: String(f[CW_COL.updatedAt] || ""),
      } as CoinWallet;
    });
  }, () => []);
}

export async function getCoinWallet(userId: string): Promise<CoinWallet | null> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("CoinWallets");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(
      `${listUrl}?$expand=fields&$filter=fields/${CW_COL.userId} eq '${escapeOData(userId)}'&$top=1`
    );
    if (!res.value.length) return null;
    const item = res.value[0];
    const f = item.fields;
    return {
      id: String(item.id),
      userId: String(f[CW_COL.userId] || ""),
      userName: String(f[CW_COL.userName] || ""),
      userEmail: String(f[CW_COL.userEmail] || ""),
      balance: Number(f[CW_COL.balance] || 0),
      totalEarned: Number(f[CW_COL.totalEarned] || 0),
      totalSpent: Number(f[CW_COL.totalSpent] || 0),
      currency: String(f[CW_COL.currency] || "SCCG"),
      status: String(f[CW_COL.status] || "active"),
      createdAt: String(f[CW_COL.createdAt] || ""),
      updatedAt: String(f[CW_COL.updatedAt] || ""),
    } as CoinWallet;
  }, () => null);
}

export async function createCoinWallet(data: Omit<CoinWallet, "id">): Promise<CoinWallet> {
  return runSafe(async () => {
    const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
    const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("CoinWallets"), {
      fields: {
        [CW_COL.userId]: data.userId,
        [CW_COL.userName]: data.userName ?? "",
        [CW_COL.balance]: data.balance,
        [CW_COL.totalEarned]: data.totalEarned ?? 0,
        [CW_COL.totalSpent]: data.totalSpent ?? 0,
        [CW_COL.status]: data.status,
        [CW_COL.createdAt]: data.createdAt ?? new Date().toISOString(),
        [CW_COL.updatedAt]: data.updatedAt ?? new Date().toISOString(),
      }
    });
    return { ...data, id: String(res.id) };
  }, () => ({ ...data, id: "failed" } as any));
}

export async function updateCoinWallet(userId: string, data: Partial<CoinWallet>): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  const wallet = await getCoinWallet(userId);
  if (!wallet) throw new Error("Wallet not found for user: " + userId);
  
  const body: Record<string, any> = {};
  if (data.balance !== undefined) body[CW_COL.balance] = data.balance;
  if (data.status) body[CW_COL.status] = data.status;
  body[CW_COL.updatedAt] = new Date().toISOString();

  await graphPatch(`${await getSiteListUrlAsync("CoinWallets")}/${wallet.id}/fields`, body);
}

export async function updateWalletBalance(id: string, newBalance: number): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("CoinWallets")}/${id}/fields`, {
    [CW_COL.balance]: newBalance,
    [CW_COL.updatedAt]: new Date().toISOString(),
  });
}

export async function getWalletTransactions(userId: string): Promise<CoinTransaction[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("CoinTransactions")}?$expand=fields&$filter=fields/${CT_COL.userId} eq '${escapeOData(userId)}'&$orderby=fields/${CT_COL.date} desc`;
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    return res.value.map(item => {
      const f = item.fields;
      return {
          id: String(item.id),
          walletId: String(f[CT_COL.walletId] || ""),
          userId: String(f[CT_COL.userId] || ""),
          transactionType: String(f[CT_COL.type] || "earn") as any,
          amount: Number(f[CT_COL.amount] || 0),
          runningBalance: Number(f[CT_COL.balanceAfter] || 0),
          description: String(f[CT_COL.description] || ""),
          referenceId: String(f[CT_COL.reference] || ""),
          createdAt: String(f[CT_COL.date] || ""),
          createdBy: String(f[CT_COL.createdBy] || "system"),
        } as CoinTransaction;
      });
    }, () => []);
  }
  
  export async function createCoinTransaction(tx: Omit<CoinTransaction, "id">): Promise<CoinTransaction> {
  return runSafe(async () => {
    const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
    const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("CoinTransactions"), {
      fields: {
        [CT_COL.walletId]: tx.walletId,
        [CT_COL.userId]: tx.userId,
        [CT_COL.type]: tx.transactionType,
        [CT_COL.amount]: tx.amount,
        [CT_COL.balanceAfter]: tx.runningBalance,
        [CT_COL.description]: tx.description,
        [CT_COL.reference]: tx.referenceId || "",
        [CT_COL.date]: tx.createdAt,
        [CT_COL.createdBy]: tx.createdBy,
      }
    });
    return { ...tx, id: String(res.id) } as CoinTransaction;
  }, () => ({ ...tx, id: "failed" } as any));
}

// ============================================================
// User Profiles & Identity
// ============================================================


export async function updateUserProfile(email: string, data: Partial<any>): Promise<void> {
  const { graphGet, graphPatch, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
  const listUrl = await getSiteListUrlAsync("UserProfiles");
  const lookup = await graphGet<{ value: Array<{ id: string }> }>(
    `${listUrl}?$expand=fields&$filter=fields/${UP_COL.email} eq '${escapeOData(email)}'&$top=1`
  );
  const spItemId = lookup.value[0]?.id;
  if (!spItemId) {
    if (data.role || data.category) {
      await createUserProfile({
        email,
        displayName: data.displayName || email.split("@")[0],
        role: data.role || "customer",
        company: data.company || "",
        category: data.category || "",
        status: data.status || "active",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);
    }
    return;
  }

  const fields: Record<string, any> = { [UP_COL.updatedAt]: new Date().toISOString() };
  if (data.displayName) fields[UP_COL.displayName] = data.displayName;
  if (data.phone) fields[UP_COL.phone] = data.phone;
  if (data.role !== undefined) fields[UP_COL.role] = data.role;
  if (data.company !== undefined) fields[UP_COL.company] = data.company;
  if (data.specialization !== undefined) fields[UP_COL.specialization] = data.specialization;
  if (data.status !== undefined) fields[UP_COL.status] = data.status;
  if (data.category !== undefined) fields[UP_COL.category] = data.category;
  if (data.firebaseUid !== undefined) fields[UP_COL.firebaseUid] = data.firebaseUid;

  await graphPatch(`${listUrl}/${spItemId}/fields`, fields);
}

export async function deleteUser(email: string): Promise<void> {
  // Mark profile as inactive and revoke all roles
  await updateUserProfile(email, { status: "inactive" });
  
  const { graphGet, graphPatch, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
  const rolesUrl = await getSiteListUrlAsync("UserRoles");
  const roles = await graphGet<{ value: Array<{ id: string }> }>(
    `${rolesUrl}?$expand=fields&$filter=fields/${UR_COL.userAccountId} eq '${escapeOData(email)}' and fields/${UR_COL.status} eq 'active'`
  );

  const revokedAt = new Date().toISOString();
  for (const role of roles.value) {
    await graphPatch(`${rolesUrl}/${role.id}/fields`, {
      [UR_COL.status]: "revoked",
      [UR_COL.revokedAt]: revokedAt,
    });
  }
}

// ============================================================
// Generic cascade-delete helpers (super-admin destructive ops)
// ============================================================

/**
 * Return the SharePoint item IDs of a list whose `fieldName` equals `value`.
 * Pages up to 500 items. Returns [] on error so callers can continue cascading.
 */
export async function getListItemIdsByField(
  listName: string,
  fieldName: string,
  value: string
): Promise<string[]> {
  try {
    const { graphGetSafe, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const base = await getSiteListUrlAsync(listName);
    const res = await graphGetSafe<{ value: Array<{ id: string }> }>(
      `${base}?$select=id&$expand=fields($select=id)&$filter=fields/${fieldName} eq '${escapeOData(value)}'&$top=500`
    );
    return (res?.value || []).map((it) => String(it.id));
  } catch (e) {
    console.error(`getListItemIdsByField(${listName}, ${fieldName}) failed:`, (e as Error).message);
    return [];
  }
}

/** Hard-delete a single list item. Swallows errors (logs) so cascades continue. */
export async function deleteListItemById(listName: string, id: string): Promise<boolean> {
  try {
    const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
    const base = await getSiteListUrlAsync(listName);
    await graphDelete(`${base}/${id}`);
    return true;
  } catch (e) {
    console.error(`deleteListItemById(${listName}, ${id}) failed:`, (e as Error).message);
    return false;
  }
}

/** Hard-delete every item in `listName` whose `fieldName` equals `value`. Returns count deleted. */
export async function deleteListItemsByField(
  listName: string,
  fieldName: string,
  value: string
): Promise<number> {
  const ids = await getListItemIdsByField(listName, fieldName, value);
  let deleted = 0;
  for (const id of ids) {
    if (await deleteListItemById(listName, id)) deleted++;
  }
  return deleted;
}

/** Hard-delete the SharePoint UserProfiles + UserRoles records for an email. */
export async function hardDeleteUserAccount(email: string): Promise<{ profiles: number; roles: number }> {
  const profiles = await deleteListItemsByField("UserProfiles", UP_COL.email, email);
  const roles = await deleteListItemsByField("UserRoles", UR_COL.userAccountId, email);
  return { profiles, roles };
}


// ============================================================
// Offer Acceptance Logs
// ============================================================

export async function createOfferAcceptanceLog(data: Omit<OfferAcceptanceLog, "id">): Promise<OfferAcceptanceLog> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  try {
    const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("OfferAcceptanceLog"), {
      fields: {
        SalesOfferId: data.salesOfferId,
        OfferNumber: data.offerNumber,
        AcceptToken: data.acceptToken,
        ClientEmail: data.clientEmail,
        Action: data.action,
        IpAddress: data.ipAddress,
        UserAgent: data.userAgent,
        Timestamp: data.timestamp,
      },
    });
    return { ...data, id: String(res.id) };
  } catch (e) {
    console.error("createOfferAcceptanceLog failed:", (e as Error).message);
    return { ...data, id: "failed" };
  }
}

export async function getOfferAcceptanceLogs(salesOfferId: string): Promise<OfferAcceptanceLog[]> {
  try {
    const { graphGetSafe, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("OfferAcceptanceLog")}?$expand=fields&$filter=fields/SalesOfferId eq '${escapeOData(salesOfferId)}'`;
    const res = await graphGetSafe<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(url);
    if (!res?.value) return [];
    return res.value.map((it) => ({
      id: String(it.id),
      salesOfferId: String(it.fields.SalesOfferId || ""),
      offerNumber: String(it.fields.OfferNumber || ""),
      acceptToken: String(it.fields.AcceptToken || ""),
      clientEmail: String(it.fields.ClientEmail || ""),
      action: String(it.fields.Action || "viewed") as OfferAcceptanceLog["action"],
      ipAddress: it.fields.IpAddress ? String(it.fields.IpAddress) : undefined,
      userAgent: it.fields.UserAgent ? String(it.fields.UserAgent) : undefined,
      timestamp: String(it.fields.Timestamp || new Date().toISOString()),
    }));
  } catch {
    return [];
  }
}

// ============================================================
// Kanban Tasks
// ============================================================

export async function getKanbanTasks(userId?: string): Promise<KanbanTask[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    // IMPORTANT: Some live tenants have KanbanTasks without a custom `CreatedAt` field populated.
    // Ordering by a missing field causes Graph to error ("cannot be referenced in filter or orderby"),
    // which previously made the whole board appear empty.
    // Use the built-in ListItem timestamp instead.
    let url = `${await getSiteListUrlAsync("KanbanTasks")}?$expand=fields&$orderby=createdDateTime desc`;
    if (userId) {
      url += `&$filter=fields/${KT_COL.assignedTo} eq '${escapeOData(userId)}'`;
    }
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any>; createdDateTime?: string; lastModifiedDateTime?: string }> }>(url);
    return res.value.map(item => {
      const f = item.fields;
      const rawTags = f[KT_COL.tags];
      const tags = (() => {
        if (!rawTags) return [];
        const s = String(rawTags);
        // Support either JSON array string or comma-separated string.
        try {
          const parsed = JSON.parse(s);
          if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
        } catch {}
        return s.split(",").map((t) => t.trim()).filter(Boolean);
      })();
      return {
        id: String(item.id),
        title: String(f[KT_COL.title] || ""),
        description: String(f[KT_COL.description] || ""),
        status: String(f[KT_COL.status] || "todo") as any,
        priority: String(f[KT_COL.priority] || "medium") as any,
        dueDate: f[KT_COL.dueDate] ? String(f[KT_COL.dueDate]) : undefined,
        assignedTo: f[KT_COL.assignedTo] ? String(f[KT_COL.assignedTo]) : undefined,
        assignedToName: f[KT_COL.assignedToName] ? String(f[KT_COL.assignedToName]) : undefined,
        assignedToEmail: f[KT_COL.assignedToEmail] ? String(f[KT_COL.assignedToEmail]) : undefined,
        tags,
        comments: f[KT_COL.comments] ? JSON.parse(String(f[KT_COL.comments])) : [],
        createdBy: String(f[KT_COL.createdBy] || ""),
        createdAt: String(f[KT_COL.createdAt] || item.createdDateTime || ""),
        updatedAt: String(f[KT_COL.updatedAt] || item.lastModifiedDateTime || ""),
      };
    });
  }, () => []);
}

export async function updateKanbanTask(id: string, data: Partial<KanbanTask>): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  const fields: Record<string, any> = {};
  if (data.title) fields[KT_COL.title] = data.title;
  if (data.description) fields[KT_COL.description] = data.description;
  if (data.status) fields[KT_COL.status] = data.status;
  if (data.priority) fields[KT_COL.priority] = data.priority;
  if (data.dueDate) fields[KT_COL.dueDate] = data.dueDate;
  if (data.assignedTo) fields[KT_COL.assignedTo] = data.assignedTo;
  if (data.tags) fields[KT_COL.tags] = JSON.stringify(data.tags);
  fields[KT_COL.updatedAt] = new Date().toISOString();

  await graphPatch(`${await getSiteListUrlAsync("KanbanTasks")}/${id}/fields`, fields);
}

export async function deleteKanbanTask(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("KanbanTasks")}/${id}`);
}

export async function getPromoCodes(ownerId?: string): Promise<PromoCode[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    let url = `${await getSiteListUrlAsync("PromoCodes")}?$expand=fields`;
    if (ownerId) url += `&$filter=fields/OwnerId eq '${escapeOData(ownerId)}'`;
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    return res.value.map(item => mapPromoCode(item.id, item.fields));
  }, () => []);
}

function mapPromoCode(id: string | number, f: Record<string, any>): PromoCode {
  return {
    id: String(id),
    code: String(f.Code || ""),
    codeType: String(f.CodeType || "promo-general") as PromoCodeType,
    ownerId: String(f.OwnerId || ""),
    ownerName: String(f.OwnerName || ""),
    partnerProfileId: f.PartnerProfileId ? String(f.PartnerProfileId) : undefined,
    discountType: String(f.DiscountType || "percent") as PromoCode["discountType"],
    discountValue: Number(f.DiscountValue || 0),
    commissionRuleId: f.CommissionRuleId ? String(f.CommissionRuleId) : undefined,
    maxUses: Number(f.MaxUses || 0),
    currentUses: Number(f.CurrentUses || 0),
    maxUsesPerUser: Number(f.MaxUsesPerUser ?? 1),
    minOrderAmount: Number(f.MinOrderAmount || 0),
    applicableProducts: f.ApplicableProducts ? String(f.ApplicableProducts) : undefined,
    applicableCategories: f.ApplicableCategories ? String(f.ApplicableCategories) : undefined,
    validFrom: String(f.ValidFrom || f.CreatedAt || ""),
    validUntil: f.ValidUntil ? String(f.ValidUntil) : undefined,
    status: String(f.Status || "active") as PromoCodeStatus,
    shareableLink: String(f.ShareableLink || ""),
    qrCodeData: f.QrCodeData ? String(f.QrCodeData) : undefined,
    createdAt: String(f.CreatedAt || ""),
    createdBy: String(f.CreatedBy || "system"),
  };
}

export async function getPromoCodeByCode(code: string): Promise<PromoCode | null> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("PromoCodes")}?$expand=fields&$filter=fields/Code eq '${escapeOData(code)}' and fields/Status eq 'active'`;
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    if (!res.value.length) return null;
    return mapPromoCode(res.value[0].id, res.value[0].fields);
  }, () => null);
}

export async function createPromoCode(data: Omit<PromoCode, "id">): Promise<PromoCode> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const fields: Record<string, unknown> = {
    Title: data.code,
    Code: data.code,
    CodeType: data.codeType,
    OwnerId: data.ownerId,
    OwnerName: data.ownerName,
    DiscountType: data.discountType,
    DiscountValue: data.discountValue,
    MaxUses: data.maxUses,
    CurrentUses: data.currentUses,
    MaxUsesPerUser: data.maxUsesPerUser,
    MinOrderAmount: data.minOrderAmount,
    ValidFrom: data.validFrom,
    Status: data.status,
    ShareableLink: data.shareableLink,
    CreatedAt: data.createdAt,
    CreatedBy: data.createdBy,
  };
  // Only include optional fields when present (empty dateTime/text can error)
  if (data.validUntil) fields.ValidUntil = data.validUntil;
  if (data.partnerProfileId) fields.PartnerProfileId = data.partnerProfileId;
  if (data.commissionRuleId) fields.CommissionRuleId = data.commissionRuleId;
  if (data.applicableProducts) fields.ApplicableProducts = data.applicableProducts;
  if (data.applicableCategories) fields.ApplicableCategories = data.applicableCategories;
  if (data.qrCodeData) fields.QrCodeData = data.qrCodeData;

  const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("PromoCodes"), { fields });
  return { ...data, id: String(res.id) } as PromoCode;
}

export async function updatePromoCode(id: string, data: Partial<PromoCode>): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  const fieldMap: Record<string, string> = {
    code: "Code",
    codeType: "CodeType",
    ownerId: "OwnerId",
    ownerName: "OwnerName",
    discountType: "DiscountType",
    discountValue: "DiscountValue",
    maxUses: "MaxUses",
    currentUses: "CurrentUses",
    maxUsesPerUser: "MaxUsesPerUser",
    minOrderAmount: "MinOrderAmount",
    validFrom: "ValidFrom",
    validUntil: "ValidUntil",
    status: "Status",
    shareableLink: "ShareableLink",
  };
  const fields: Record<string, unknown> = {};
  for (const [key, col] of Object.entries(fieldMap)) {
    const val = (data as Record<string, unknown>)[key];
    if (val !== undefined) fields[col] = val;
  }
  if (Object.keys(fields).length === 0) return;
  await graphPatch(`${await getSiteListUrlAsync("PromoCodes")}/${id}/fields`, fields);
}

export async function deletePromoCode(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("PromoCodes")}/${id}`);
}


export async function getPromoCodeUsages(promoCodeId?: string): Promise<PromoCodeUsage[]> {
  return [];
}

export async function createPromoCodeUsage(data: Omit<PromoCodeUsage, "id">): Promise<PromoCodeUsage> {
  return { ...data, id: "pending" } as PromoCodeUsage;
}

// ============================================================
// Commission Rules
// ============================================================

export async function getCommissionRules(): Promise<CommissionRule[]> {
  return [];
}

export async function getCommissionRuleById(id: string): Promise<CommissionRule | null> {
  return null;
}

export async function createCommissionRule(data: Omit<CommissionRule, "id">): Promise<CommissionRule> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  try {
    const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("CommissionRules"), {
      fields: {
        Title: data.name,
        Role: data.partnerTier,
        Percentage: data.commissionPercent,
        IsActive: data.isActive,
      },
    });
    return { ...data, id: String(res.id) } as CommissionRule;
  } catch (err) {
    console.error("createCommissionRule failed:", err);
    return { ...data, id: "failed" } as CommissionRule;
  }
}

export async function updateCommissionRule(id: string, data: Partial<CommissionRule>): Promise<void> {
}

export async function deleteCommissionRule(id: string): Promise<void> {
}

// ============================================================
// Commission Ledger
// ============================================================

export async function getCommissionLedger(recipientId?: string): Promise<CommissionLedgerEntry[]> {
  return [];
}

export async function createCommissionLedgerEntry(data: Omit<CommissionLedgerEntry, "id">): Promise<CommissionLedgerEntry> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  try {
    const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("CommissionLedger"), {
      fields: {
        RecipientId: data.recipientId,
        RecipientName: data.recipientName,
        OrderId: data.salesOrderId || "",
        Amount: data.amount,
        EntryType: data.entryType,
        RunningBalance: data.runningBalance,
        Description: data.description,
        CreatedAt: data.createdAt,
        CreatedBy: data.createdBy,
      },
    });
    return { ...data, id: String(res.id) } as CommissionLedgerEntry;
  } catch (err) {
    console.error("createCommissionLedgerEntry failed:", err);
    return { ...data, id: "failed" } as CommissionLedgerEntry;
  }
}

export async function getCommissionBalance(recipientId: string): Promise<number> {
  return 0;
}

// ============================================================
// SCCG Coin Wallets
// ============================================================

// ============================================================
// Certificates & Verification
// ============================================================

const CERT_COL = {
  sccgId: "Code",
  certificateNumber: "CertificateNumber",
  certificateType: "Type",
  studentUserId: "UserId",
  studentName: "UserName",
  studentEmail: "UserEmail",
  courseId: "CourseId",
  courseName: "CourseName",
  issueDate: "IssueDate",
  expiryDate: "ExpiryDate",
  issuerName: "IssuerName",
  status: "Status",
  pdfUrl: "PdfUrl",
  createdAt: "CreatedAt",
  updatedAt: "UpdatedAt",
};

export async function getCertificates(userId?: string): Promise<SchoolCertificate[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    let url = `${await getSiteListUrlAsync("Certificates")}?$expand=fields&$orderby=fields/${CERT_COL.issueDate} desc`;
    if (userId) {
      url += `&$filter=fields/${CERT_COL.studentUserId} eq '${escapeOData(userId)}'`;
    }
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    return res.value.map(item => {
      const f = item.fields;
      return {
        id: String(item.id),
        sccgId: String(f[CERT_COL.sccgId] || ""),
        certificateNumber: String(f[CERT_COL.certificateNumber] || ""),
        certificateType: String(f[CERT_COL.certificateType] || "participation") as any,
        studentUserId: String(f[CERT_COL.studentUserId] || ""),
        studentName: String(f[CERT_COL.studentName] || ""),
        studentSccgId: "",
        enrollmentId: "",
        courseId: String(f[CERT_COL.courseId] || ""),
        courseName: String(f[CERT_COL.courseName] || ""),
        courseLevel: "beginner" as any,
        batchId: "",
        batchCode: "",
        attendancePercentage: 0,
        issuedDate: String(f[CERT_COL.issueDate] || ""),
        issuedBy: "system",
        issuedByName: String(f[CERT_COL.issuerName] || ""),
        verificationCode: "",
        verificationUrl: "",
        qrCodeData: "",
        status: String(f[CERT_COL.status] || "active") as any,
        pdfUrl: f[CERT_COL.pdfUrl] ? String(f[CERT_COL.pdfUrl]) : undefined,
        createdAt: String(f[CERT_COL.createdAt] || ""),
        updatedAt: String(f[CERT_COL.updatedAt] || ""),
      } as SchoolCertificate;
    });
  }, () => []);
}

export async function getCertificateByCode(code: string): Promise<SchoolCertificate | null> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("Certificates")}?$expand=fields&$filter=fields/${CERT_COL.sccgId} eq '${escapeOData(code)}'&$top=1`;
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    if (!res.value.length) return null;
    const item = res.value[0];
    const f = item.fields;
    return {
      id: String(item.id),
      sccgId: String(f[CERT_COL.sccgId] || ""),
      certificateNumber: String(f[CERT_COL.certificateNumber] || ""),
      certificateType: String(f[CERT_COL.certificateType] || "participation") as any,
      studentUserId: String(f[CERT_COL.studentUserId] || ""),
      studentName: String(f[CERT_COL.studentName] || ""),
      studentSccgId: "",
      enrollmentId: "",
      courseId: String(f[CERT_COL.courseId] || ""),
      courseName: String(f[CERT_COL.courseName] || ""),
      courseLevel: "beginner" as any,
      batchId: "",
      batchCode: "",
      attendancePercentage: 0,
      issuedDate: String(f[CERT_COL.issueDate] || ""),
      issuedBy: "system",
      issuedByName: String(f[CERT_COL.issuerName] || ""),
      verificationCode: "",
      verificationUrl: "",
      qrCodeData: "",
      status: String(f[CERT_COL.status] || "active") as any,
      pdfUrl: f[CERT_COL.pdfUrl] ? String(f[CERT_COL.pdfUrl]) : undefined,
      createdAt: String(f[CERT_COL.createdAt] || ""),
      updatedAt: String(f[CERT_COL.updatedAt] || ""),
    } as SchoolCertificate;
  }, () => null);
}

export async function getCertificateById(id: string): Promise<SchoolCertificate | null> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const res = await graphGet<{ fields: Record<string, any> }>(
      `${await getSiteListUrlAsync("Certificates")}/${id}?$expand=fields`
    );
    const f = res.fields;
    return {
      id: String(id),
      sccgId: String(f[CERT_COL.sccgId] || ""),
      certificateNumber: String(f[CERT_COL.certificateNumber] || ""),
      certificateType: String(f[CERT_COL.certificateType] || "participation") as any,
      studentUserId: String(f[CERT_COL.studentUserId] || ""),
      studentName: String(f[CERT_COL.studentName] || ""),
      studentSccgId: "",
      enrollmentId: "",
      courseId: String(f[CERT_COL.courseId] || ""),
      courseName: String(f[CERT_COL.courseName] || ""),
      courseLevel: "beginner" as any,
      batchId: "",
      batchCode: "",
      attendancePercentage: 0,
      issuedDate: String(f[CERT_COL.issueDate] || ""),
      issuedBy: "system",
      issuedByName: String(f[CERT_COL.issuerName] || ""),
      verificationCode: "",
      verificationUrl: "",
      qrCodeData: "",
      status: String(f[CERT_COL.status] || "active") as any,
      pdfUrl: f[CERT_COL.pdfUrl] ? String(f[CERT_COL.pdfUrl]) : undefined,
      createdAt: String(f[CERT_COL.createdAt] || ""),
      updatedAt: String(f[CERT_COL.updatedAt] || ""),
    } as SchoolCertificate;
  }, () => null);
}

export async function createCertificate(data: Omit<SchoolCertificate, "id">): Promise<SchoolCertificate> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("Certificates"), {
    fields: {
      [CERT_COL.sccgId]: data.sccgId,
      [CERT_COL.certificateNumber]: data.certificateNumber,
      [CERT_COL.certificateType]: data.certificateType,
      [CERT_COL.studentUserId]: data.studentUserId,
      [CERT_COL.studentName]: data.studentName,
      [CERT_COL.studentEmail]: (data as any).studentEmail || "",
      [CERT_COL.courseId]: data.courseId,
      [CERT_COL.courseName]: data.courseName,
      [CERT_COL.issueDate]: data.issuedDate,
      [CERT_COL.expiryDate]: data.validUntil || null,
      [CERT_COL.issuerName]: data.issuedByName,
      [CERT_COL.status]: data.status,
      [CERT_COL.pdfUrl]: data.pdfUrl,
      [CERT_COL.createdAt]: data.createdAt,
    },
  });
  return { ...data, id: String(res.id) } as SchoolCertificate;
}

// ============================================================
// SCCG Gift Cards
// ============================================================

function mapGiftCardItem(item: { id?: string | number; fields?: Record<string, any> }): SccgCard {
  const f = item.fields || {};
  const bal = Number(f.Balance ?? f.CurrentBalance ?? 0);
  const initBal = Number(f.InitialBalance ?? f.Balance ?? bal);
  let meta: Record<string, any> = {};
  if (typeof f.Title === "string" && f.Title.startsWith("{")) {
    try {
      meta = JSON.parse(f.Title);
    } catch {
      meta = {};
    }
  }
  const design = (f.Design || meta.designTemplate || "standard") as SccgCard["designTemplate"];
  const tier = (meta.tier || (design === "premium" ? "premium" : "standard")) as SccgCard["tier"];
  return {
    id: String(item.id || f.id || ""),
    sccgId: String(f.SccgId || ""),
    cardNumber: String(f.CardNumber || ""),
    pinHash: String(f.PinHash || ""),
    pinAttempts: Number(f.PinAttempts || 0),
    status: (f.Status || "active") as SccgCard["status"],
    initialBalance: Number(meta.initialBalance || initBal || bal),
    currentBalance: bal,
    balance: bal,
    currency: (meta.currency || "EUR") as "EUR" | "BDT",
    tier,
    designTemplate: design,
    clientId: f.ClientId ? String(f.ClientId) : undefined,
    clientName: f.ClientName ? String(f.ClientName) : (f.IssuedToName ? String(f.IssuedToName) : undefined),
    clientEmail: f.ClientEmail ? String(f.ClientEmail) : (f.IssuedToEmail ? String(f.IssuedToEmail) : undefined),
    issuedToUserId: String(f.IssuedToUserId || ""),
    issuedToName: String(f.IssuedToName || f.ClientName || ""),
    issuedToEmail: String(f.IssuedToEmail || f.ClientEmail || ""),
    issuedByUserId: String(f.IssuedByUserId || ""),
    issuedBy: meta.issuedBy || String(f.IssuedByUserId || "SCCG Admin"),
    notes: meta.notes || (typeof f.Title === "string" && !f.Title.startsWith("{") ? f.Title : undefined),
    qrCodeData: meta.plainPin ? String(meta.plainPin) : undefined,
    activatedAt: String(f.IssuedAt || f.Created || new Date().toISOString()),
    issuedAt: String(f.IssuedAt || f.Created || new Date().toISOString()),
    expiresAt: String(f.ExpiresAt || ""),
    lastUsedAt: f.LastUsedAt ? String(f.LastUsedAt) : undefined,
  };
}

export async function getGiftCards(userId?: string, userEmail?: string): Promise<SccgCard[]> {
  return runSafe(async () => {
    const { graphGetSafe, getSiteListUrlAsync } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("GiftCards")}?$expand=fields&$top=500`;
    const res = await graphGetSafe<{ value: Array<{ id?: string; fields: Record<string, any> }> }>(url);
    if (!res || !res.value) return [];

    const all = res.value.map(mapGiftCardItem);
    all.sort((a, b) => new Date(b.issuedAt || 0).getTime() - new Date(a.issuedAt || 0).getTime());

    if (!userId && !userEmail) return all;

    const cleanEmail = (userEmail || "").trim().toLowerCase();
    return all.filter((c) => {
      if (userId && c.issuedToUserId === userId) return true;
      if (userId && c.clientId === userId) return true;
      if (cleanEmail && c.issuedToEmail.trim().toLowerCase() === cleanEmail) return true;
      if (cleanEmail && (c.clientEmail || "").trim().toLowerCase() === cleanEmail) return true;
      return false;
    });
  }, () => []);
}

export async function getGiftCardById(id: string): Promise<GiftCard | null> {
  return runSafe(async () => {
    const { graphGetSafe, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("GiftCards");
    const item = await graphGetSafe<{ id?: string; fields: Record<string, any> }>(`${listUrl}/${encodeURIComponent(id)}?$expand=fields`);
    if (item && item.fields && Object.keys(item.fields).length > 0) {
      return mapGiftCardItem(item);
    }
    const all = await getGiftCards();
    return all.find((c) => c.id === id || c.sccgId === id || c.cardNumber === id) || null;
  }, () => null);
}

export async function getGiftCardByNumber(cardNumber: string): Promise<SccgCard | null> {
  return runSafe(async () => {
    const normalized = cardNumber.trim().toUpperCase().replace(/\s+/g, "");
    const { graphGetSafe, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("GiftCards")}?$filter=fields/CardNumber eq '${escapeOData(normalized)}'&$expand=fields`;
    const res = await graphGetSafe<{ value: Array<{ id?: string; fields: Record<string, any> }> }>(url);

    if (res?.value && res.value.length > 0) {
      return mapGiftCardItem(res.value[0]);
    }
    const all = await getGiftCards();
    return (
      all.find(
        (c) =>
          c.cardNumber.trim().toUpperCase().replace(/[\s-]+/g, "") ===
            normalized.replace(/[\s-]+/g, "") ||
          c.sccgId.trim().toUpperCase() === normalized
      ) || null
    );
  }, () => null);
}

export async function createGiftCard(data: Omit<SccgCard, "id"> & { plainPin?: string }): Promise<SccgCard> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const validDesigns = ["standard", "premium", "birthday", "corporate"];
  const designVal = validDesigns.includes(data.designTemplate) ? data.designTemplate : "standard";

  const metaJson = JSON.stringify({
    initialBalance: data.initialBalance ?? data.balance,
    currency: data.currency || "EUR",
    tier: data.tier || "standard",
    notes: data.notes || "",
    issuedBy: data.issuedBy || "SCCG Admin",
    plainPin: data.plainPin || data.qrCodeData || undefined,
  });

  const fields: Record<string, unknown> = {
    Title: metaJson,
    SccgId: data.sccgId,
    CardNumber: data.cardNumber,
    PinHash: data.pinHash,
    PinAttempts: data.pinAttempts ?? 0,
    Status: data.status || "active",
    Balance: data.balance ?? data.currentBalance ?? 0,
    Design: designVal,
    ClientId: data.clientId || data.issuedToUserId || "",
    ClientName: data.clientName || data.issuedToName || "",
    ClientEmail: data.clientEmail || data.issuedToEmail || "",
    IssuedToUserId: data.issuedToUserId || "",
    IssuedToName: data.issuedToName || "",
    IssuedToEmail: data.issuedToEmail || "",
    IssuedByUserId: data.issuedByUserId || "",
    IssuedAt: data.issuedAt || new Date().toISOString(),
    ExpiresAt: data.expiresAt || new Date(Date.now() + 730 * 24 * 60 * 60 * 1000).toISOString(),
  };

  const res = await graphPost<any>(await getSiteListUrlAsync("GiftCards"), { fields });
  return mapGiftCardItem({ id: res.id, fields: { ...fields, ...(res.fields || {}) } });
}

export async function updateGiftCard(id: string, data: Partial<SccgCard>): Promise<void> {
  try {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("GiftCards");
    const fields: Record<string, unknown> = {};
    if (data.status !== undefined) fields.Status = data.status;
    if (data.balance !== undefined) fields.Balance = data.balance;
    else if (data.currentBalance !== undefined) fields.Balance = data.currentBalance;
    if (data.pinHash !== undefined) fields.PinHash = data.pinHash;
    if (data.pinAttempts !== undefined) fields.PinAttempts = data.pinAttempts;
    if (data.lastUsedAt !== undefined) fields.LastUsedAt = data.lastUsedAt;
    if (data.issuedToUserId !== undefined) fields.IssuedToUserId = data.issuedToUserId;
    if (data.issuedToName !== undefined) fields.IssuedToName = data.issuedToName;
    if (data.issuedToEmail !== undefined) fields.IssuedToEmail = data.issuedToEmail;
    if (Object.keys(fields).length === 0) return;
    await graphPatch(`${listUrl}/${encodeURIComponent(id)}/fields`, fields);
  } catch (err) {
    console.error("updateGiftCard live write failed:", err);
  }
}

export async function getGiftCardTransactions(giftCardId?: string): Promise<GiftCardTransaction[]> {
  return runSafe(async () => {
    const { graphGetSafe, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    let url = `${await getSiteListUrlAsync("GiftCardTransactions")}?$expand=fields&$top=200`;
    if (giftCardId) {
      url += `&$filter=fields/GiftCardId eq '${escapeOData(giftCardId)}'`;
    }
    const res = await graphGetSafe<{ value: Array<{ id?: string; fields: Record<string, any> }> }>(url);
    if (!res?.value) return [];
    return res.value.map((item) => {
      const f = item.fields || {};
      return {
        id: String(item.id || f.id || ""),
        sccgCardId: String(f.GiftCardId || ""),
        giftCardId: String(f.GiftCardId || ""),
        transactionType: (f.TransactionType || f.Type || "redeem") as SccgCardTransactionType,
        type: (f.Type || f.TransactionType || "redeem") as SccgCardTransactionType,
        amount: Number(f.Amount || 0),
        runningBalance: Number(f.RunningBalance ?? f.BalanceAfter ?? 0),
        balanceAfter: Number(f.BalanceAfter ?? f.RunningBalance ?? 0),
        description: String(f.Description || ""),
        createdAt: String(f.CreatedAt || new Date().toISOString()),
        createdBy: String(f.CreatedBy || "system"),
      };
    });
  }, () => []);
}

export async function createGiftCardTransaction(data: Omit<GiftCardTransaction, "id">): Promise<GiftCardTransaction> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const validTxTypes = ["issue", "redeem", "topup", "refund", "adjust", "expire"];
  const rawType = String(data.transactionType || data.type || "redeem");
  const spTxType = validTxTypes.includes(rawType)
    ? rawType
    : rawType === "activation" || rawType === "load"
    ? "issue"
    : rawType === "purchase-usage"
    ? "redeem"
    : rawType === "top-up"
    ? "topup"
    : "adjust";

  const res = await graphPost<any>(await getSiteListUrlAsync("GiftCardTransactions"), {
    fields: {
      GiftCardId: data.giftCardId || data.sccgCardId,
      TransactionType: spTxType,
      Type: rawType,
      Amount: data.amount,
      RunningBalance: data.runningBalance ?? data.balanceAfter ?? 0,
      BalanceAfter: data.balanceAfter ?? data.runningBalance ?? 0,
      Description: data.description || "",
      CreatedAt: data.createdAt || new Date().toISOString(),
      CreatedBy: data.createdBy || "system",
    }
  });

  return { ...data, id: String(res.id) } as GiftCardTransaction;
}

// ============================================================
// User Roles
// ============================================================

export async function getUserRoles(userId: string): Promise<UserRoleEntry[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const url = `${await getSiteListUrlAsync("UserRoles")}?$expand=fields&$filter=fields/${UR_COL.userAccountId} eq '${userId}'`;
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(url);
    return res.value.map(item => {
      const f = item.fields;
      return {
        id: String(item.id),
        userAccountId: String(f[UR_COL.userAccountId]),
        role: String(f[UR_COL.role]) as any,
        status: String(f[UR_COL.status]) as any,
        grantedAt: String(f[UR_COL.grantedAt] || ""),
        grantedBy: String(f[UR_COL.grantedBy] || ""),
        revokedAt: f[UR_COL.revokedAt] ? String(f[UR_COL.revokedAt]) : undefined,
        notes: f[UR_COL.notes] ? String(f[UR_COL.notes]) : undefined,
      };
    });
  }, () => []);
}

export async function addUserRole(entry: Omit<UserRoleEntry, "id">): Promise<UserRoleEntry> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("UserRoles"), {
    fields: {
      [UR_COL.userAccountId]: entry.userAccountId,
      [UR_COL.role]: entry.role,
      [UR_COL.status]: entry.status,
      [UR_COL.grantedAt]: entry.grantedAt,
      [UR_COL.grantedBy]: entry.grantedBy,
      [UR_COL.notes]: entry.notes || "",
    }
  });
  return { ...entry, id: String(res.id) };
}

export async function getUserProfileByEmail(email: string): Promise<UserProfile | null> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    let url = `${await getSiteListUrlAsync("UserProfiles")}?$expand=fields&$filter=fields/${UP_COL.email} eq '${email}'`;
    let res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(url);
    if (!res.value.length && email.toLowerCase() !== email) {
      url = `${await getSiteListUrlAsync("UserProfiles")}?$expand=fields&$filter=fields/${UP_COL.email} eq '${email.toLowerCase()}'`;
      res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(url);
    }
    if (!res.value.length) {
      const allUrl = `${await getSiteListUrlAsync("UserProfiles")}?$expand=fields`;
      const allRes = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(allUrl);
      const matched = allRes.value.find(item => String(item.fields[UP_COL.email] || "").toLowerCase() === email.toLowerCase());
      if (matched) res = { value: [matched] };
    }
    if (!res.value.length) return null;
    const item = res.value[0];
    const f = item.fields;
    return {
      id: String(item.id),
      firebaseUid: String(f[UP_COL.firebaseUid] || ""),
      email: String(f[UP_COL.email] || ""),
      displayName: String(f[UP_COL.displayName] || ""),
      phone: String(f[UP_COL.phone] || ""),
      role: String(f[UP_COL.role]) as any,
      company: String(f[UP_COL.company] || ""),
      specialization: String(f[UP_COL.specialization] || ""),
      status: String(f[UP_COL.status]) as any,
      createdAt: String(f[UP_COL.createdAt] || ""),
      updatedAt: String(f[UP_COL.updatedAt] || ""),
    };
  }, () => null);
}

// ============================================================
// User Profiles
// ============================================================
import type { UserProfile, UserRoleType } from "@/types";

export async function getAllUserProfiles(): Promise<(UserProfile & { roles: string[] })[]> {
  
  const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
  const [profRes, roleRes] = await Promise.all([
    graphGet<{ value: Array<{ fields: Record<string, unknown>; id: string }> }>(`${await getSiteListUrlAsync("UserProfiles")}?$expand=fields`),
    graphGet<{ value: Array<{ fields: Record<string, unknown>; id: string }> }>(`${await getSiteListUrlAsync("UserRoles")}?$expand=fields&$filter=fields/Status eq 'active'`),
  ]);

  const rolesMap = new Map<string, string[]>();
  roleRes.value.forEach(item => {
    const f = item.fields;
    const uid = String(f[UR_COL.userAccountId]);
    const role = String(f[UR_COL.role]);
    if (!rolesMap.has(uid)) rolesMap.set(uid, []);
    rolesMap.get(uid)!.push(role);
  });

  return profRes.value.map(item => {
    const f = item.fields;
    const userId = String(item.id);
    return {
      id: userId,
      firebaseUid: String(f[UP_COL.firebaseUid] || ""),
      email: String(f[UP_COL.email] || ""),
      displayName: String(f[UP_COL.displayName] || ""),
      phone: String(f[UP_COL.phone] || ""),
      role: String(f[UP_COL.role]) as any,
      company: String(f[UP_COL.company] || ""),
      specialization: String(f[UP_COL.specialization] || ""),
      category: String(f[UP_COL.category] || ""),
      status: String(f[UP_COL.status]) as any,
      createdAt: String(f[UP_COL.createdAt] || ""),
      updatedAt: String(f[UP_COL.updatedAt] || ""),
      roles: rolesMap.get(userId) || [String(f[UP_COL.role])],
    };
  });
}

export async function createUserProfile(data: Omit<UserProfile, "id">): Promise<UserProfile> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("UserProfiles"), {
    fields: {
      [UP_COL.displayName]: data.displayName,
      [UP_COL.email]: data.email,
      [UP_COL.phone]: data.phone,
      [UP_COL.role]: data.role,
      [UP_COL.company]: data.company,
      [UP_COL.category]: (data as any).category || "",
      [UP_COL.status]: data.status,
      [UP_COL.firebaseUid]: data.firebaseUid,
      [UP_COL.createdAt]: data.createdAt,
      [UP_COL.updatedAt]: data.updatedAt,
    }
  });
  
  return { ...data, id: String(res.id) };
}

export async function createUserRole(data: Omit<UserRoleEntry, "id">): Promise<void> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPost(await getSiteListUrlAsync("UserRoles"), {
    fields: {
      [UR_COL.userAccountId]: data.userAccountId,
      [UR_COL.role]: data.role,
      [UR_COL.status]: data.status,
      [UR_COL.grantedAt]: data.grantedAt,
      [UR_COL.grantedBy]: data.grantedBy,
    }
  });
}

export async function updateUserProfileRoles(userId: string, newRoles: UserRoleType[]): Promise<void> {

  const { graphGet, graphPost, graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  // 1. Get existing active roles
  const listUrl = await getSiteListUrlAsync("UserRoles");
  const existing = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
    `${listUrl}?$expand=fields&$filter=fields/UserAccountId eq '${userId}' and fields/Status eq 'active'`
  );

  // 2. Revoke them
  await Promise.all(existing.value.map(item => 
    graphPatch(`${listUrl}/${item.id}/fields`, {
      [UR_COL.status]: "revoked",
      [UR_COL.revokedAt]: new Date().toISOString()
    })
  ));

  // 3. Add new ones
  await Promise.all(newRoles.map(role => 
    graphPost(listUrl, {
      fields: {
        [UR_COL.userAccountId]: userId,
        [UR_COL.role]: role,
        [UR_COL.status]: "active",
        [UR_COL.grantedAt]: new Date().toISOString(),
        [UR_COL.grantedBy]: "admin"
      }
    })
  ));
}


// ============================================================
// Code Generation Helpers
// ============================================================

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generatePromoCodeString(prefix: string, length: number = 6): string {
  let code = prefix;
  for (let i = 0; i < length; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export function generateGiftCardNumber(): string {
  const group = () => {
    let s = "";
    for (let i = 0; i < 4; i++) s += Math.floor(Math.random() * 10);
    return s;
  };
  return `SCCG-GC-${group()}-${group()}-${group()}`;
}

export function generateGiftCardPin(length: number = 4): string {
  let pin = "";
  for (let i = 0; i < length; i++) {
    pin += Math.floor(Math.random() * 10).toString();
  }
  return pin;
}

export async function getKanbanTaskById(id: string): Promise<KanbanTask | null> {
  
  const { graphGetSafe, getSiteListUrlAsync } = await import("@/lib/graph");
  const url = `${await getSiteListUrlAsync("KanbanTasks")}('${id}')?$expand=fields`;
  const res = await graphGetSafe<{ id: string; fields: Record<string, unknown> }>(url);
  if (!res) return null;
  
  const f = res.fields;
  return {
    id: String(res.id),
    title: String(f[KT_COL.title] || ""),
    description: f[KT_COL.description] ? String(f[KT_COL.description]) : undefined,
    status: String(f[KT_COL.status] || "todo") as any,
    priority: String(f[KT_COL.priority] || "medium") as any,
    dueDate: f[KT_COL.dueDate] ? String(f[KT_COL.dueDate]) : undefined,
    assignedTo: f[KT_COL.assignedTo] ? String(f[KT_COL.assignedTo]) : undefined,
    assignedToName: f[KT_COL.assignedToName] ? String(f[KT_COL.assignedToName]) : undefined,
    assignedToEmail: f[KT_COL.assignedToEmail] ? String(f[KT_COL.assignedToEmail]) : undefined,
    tags: f[KT_COL.tags] ? String(f[KT_COL.tags]).split(",").filter(Boolean) : [],
    comments: f[KT_COL.comments] ? JSON.parse(String(f[KT_COL.comments])) : [],
    createdBy: String(f[KT_COL.createdBy] || ""),
    createdAt: String(f[KT_COL.createdAt] || ""),
    updatedAt: String(f[KT_COL.updatedAt] || ""),
  } as KanbanTask;
}

export async function createKanbanTask(data: Omit<KanbanTask, "id">): Promise<KanbanTask> {
  const now = new Date().toISOString();

  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const body = {
    [KT_COL.title]: data.title,
    [KT_COL.description]: data.description || "",
    [KT_COL.status]: data.status,
    [KT_COL.priority]: data.priority,
    [KT_COL.dueDate]: data.dueDate || null,
    [KT_COL.assignedTo]: data.assignedTo || null,
    [KT_COL.assignedToName]: data.assignedToName || null,
    [KT_COL.assignedToEmail]: data.assignedToEmail || null,
    [KT_COL.tags]: (data as any).tags?.join(",") || "",
    [KT_COL.comments]: JSON.stringify((data as any).comments || []),
    [KT_COL.createdBy]: data.createdBy,
    [KT_COL.createdAt]: now,
    [KT_COL.updatedAt]: now,
  };

  const res = await graphPost<{ id: string }>(`${await getSiteListUrlAsync("KanbanTasks")}`, { fields: body });
  return { ...data, id: res.id, createdAt: now, updatedAt: now } as KanbanTask;
}

export async function deleteOrder(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("Orders")}/${id}`);
}

export async function toggleOrderHold(id: string, hold: boolean): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphPatch(`${await getSiteListUrlAsync("Orders")}/${id}/fields`, { isOnHold: hold });
}

// ============================================================
// Career Profiles (AI engine persistence)
// ============================================================
export interface CareerProfileRecord {
  id: string;
  userId: string;
  userName: string;
  email: string;
  currentRole: string;
  yearsExperience: number;
  education: string[];
  skills: string[];
  goals: string[];
  industry: string;
  profile: string;
  suggestions: string; // serialized JSON
  lastModelVersion: string;
  generatedAt: string;
  updatedAt: string;
}

function serializeArr(a: string[] | undefined): string {
  return JSON.stringify(a ?? []);
}
function parseArr(s: unknown): string[] {
  if (!s) return [];
  try { const v = JSON.parse(String(s)); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
}

export async function getCareerProfile(userId: string): Promise<CareerProfileRecord | null> {
  try {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("CareerProfiles");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
      `${listUrl}?$expand=fields&$filter=fields/UserId eq '${escapeOData(userId)}'&$top=1`
    );
    const item = res.value[0];
    if (!item) return null;
    const f = item.fields;
    return {
      id: String(item.id),
      userId: String(f.UserId || ""),
      userName: String(f.UserName || ""),
      email: String(f.Email || ""),
      currentRole: String(f.CurrentRole || ""),
      yearsExperience: Number(f.YearsExperience || 0),
      education: parseArr(f.Education),
      skills: parseArr(f.Skills),
      goals: parseArr(f.Goals),
      industry: String(f.Industry || ""),
      profile: String(f.Profile || ""),
      suggestions: String(f.Suggestions || "[]"),
      lastModelVersion: String(f.LastModelVersion || ""),
      generatedAt: String(f.GeneratedAt || new Date().toISOString()),
      updatedAt: String(f.UpdatedAt || new Date().toISOString()),
    };
  } catch (err) {
    console.error("getCareerProfile failed:", err);
    return null;
  }
}

export async function upsertCareerProfile(rec: Omit<CareerProfileRecord, "id">): Promise<void> {
  try {
    const { graphGet, graphPost, graphPatch, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("CareerProfiles");
    const lookup = await graphGet<{ value: Array<{ id: string }> }>(
      `${listUrl}?$expand=fields&$filter=fields/UserId eq '${escapeOData(rec.userId)}'&$top=1`
    );
    const fields: Record<string, unknown> = {
      UserId: rec.userId,
      UserName: rec.userName,
      Email: rec.email,
      CurrentRole: rec.currentRole,
      YearsExperience: rec.yearsExperience,
      Education: serializeArr(rec.education),
      Skills: serializeArr(rec.skills),
      Goals: serializeArr(rec.goals),
      Industry: rec.industry,
      Profile: rec.profile,
      Suggestions: rec.suggestions,
      LastModelVersion: rec.lastModelVersion,
      GeneratedAt: rec.generatedAt,
      UpdatedAt: rec.updatedAt,
    };
    const existing = lookup.value[0]?.id;
    if (existing) {
      await graphPatch(`${listUrl}/${existing}/fields`, fields);
    } else {
      await graphPost(listUrl, { fields });
    }
  } catch (err) {
    console.error("upsertCareerProfile failed:", err);
  }
}

// ============================================================
// SCCG Partner Portal — Candidates
// ============================================================

const CAND_COL = {
  sccgId: "SccgId",
  submissionId: "SubmissionId",
  partnerId: "PartnerId",
  partnerName: "PartnerName",
  workflowCategory: "WorkflowCategory",
  currentStatus: "CurrentStatus",
  fullName: "Title",
  dateOfBirth: "DateOfBirth",
  email: "Email",
  phone: "Phone",
  address: "Address",
  passportNumber: "PassportNumber",
  nationalId: "NationalId",
  nationality: "Nationality",
  country: "Country",
  totalServiceFee: "TotalServiceFee",
  sccgShare: "SccgShare",
  partnerShare: "PartnerShare",
  depositAmount: "DepositAmount",
  marginPercentage: "MarginPercentage",
  paymentStatus: "PaymentStatus",
  paymentMethod: "PaymentMethod",
  paymentReference: "PaymentReference",
  isOnHold: "IsOnHold",
  serviceUnlocked: "ServiceUnlocked",
  notes: "Notes",
  createdBy: "CreatedBy",
  createdAt: "CreatedAt",
  updatedAt: "UpdatedAt",
  submittedAt: "SubmittedAt",
} as const;

function mapCandidate(item: { id: string; fields: Record<string, unknown> }): Candidate {
  const f = item.fields;
  const rawNotes = f[CAND_COL.notes] ? String(f[CAND_COL.notes]) : undefined;
  let candidateType: string | undefined;
  if (rawNotes && rawNotes.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(rawNotes);
      if (parsed && typeof parsed.candidateType === "string") {
        candidateType = parsed.candidateType;
      }
    } catch {}
  }
  return {
    id: String(item.id),
    sccgId: String(f[CAND_COL.sccgId] || ""),
    submissionId: f[CAND_COL.submissionId] ? String(f[CAND_COL.submissionId]) : undefined,
    partnerId: String(f[CAND_COL.partnerId] || ""),
    partnerName: f[CAND_COL.partnerName] ? String(f[CAND_COL.partnerName]) : undefined,
    workflowCategory: String(f[CAND_COL.workflowCategory] || "Training & Language") as Candidate["workflowCategory"],
    candidateType,
    currentStatus: String(f[CAND_COL.currentStatus] || "REGISTERED") as Candidate["currentStatus"],
    fullName: String(f[CAND_COL.fullName] || ""),
    dateOfBirth: String(f[CAND_COL.dateOfBirth] || ""),
    email: String(f[CAND_COL.email] || ""),
    phone: String(f[CAND_COL.phone] || ""),
    address: f[CAND_COL.address] ? String(f[CAND_COL.address]) : undefined,
    passportNumber: f[CAND_COL.passportNumber] ? String(f[CAND_COL.passportNumber]) : undefined,
    nationalId: f[CAND_COL.nationalId] ? String(f[CAND_COL.nationalId]) : undefined,
    nationality: String(f[CAND_COL.nationality] || ""),
    country: String(f[CAND_COL.country] || ""),
    totalServiceFee: Number(f[CAND_COL.totalServiceFee] || 0),
    sccgShare: Number(f[CAND_COL.sccgShare] || 0),
    partnerShare: Number(f[CAND_COL.partnerShare] || 0),
    depositAmount: Number(f[CAND_COL.depositAmount] || 0),
    marginPercentage: Number(f[CAND_COL.marginPercentage] || 8) as Candidate["marginPercentage"],
    paymentStatus: String(f[CAND_COL.paymentStatus] || "pending") as Candidate["paymentStatus"],
    paymentMethod: f[CAND_COL.paymentMethod] ? String(f[CAND_COL.paymentMethod]) : undefined,
    paymentReference: f[CAND_COL.paymentReference] ? String(f[CAND_COL.paymentReference]) : undefined,
    isOnHold: Boolean(f[CAND_COL.isOnHold]),
    serviceUnlocked: Boolean(f[CAND_COL.serviceUnlocked]),
    notes: f[CAND_COL.notes] ? String(f[CAND_COL.notes]) : undefined,
    createdBy: String(f[CAND_COL.createdBy] || ""),
    createdAt: String(f[CAND_COL.createdAt] || new Date().toISOString()),
    updatedAt: f[CAND_COL.updatedAt] ? String(f[CAND_COL.updatedAt]) : undefined,
    submittedAt: f[CAND_COL.submittedAt] ? String(f[CAND_COL.submittedAt]) : undefined,
  };
}

export async function deleteCandidate(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("Candidates")}/${id}`);
}

export async function getCandidates(partnerId?: string): Promise<Candidate[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("Candidates");
    const filter = partnerId
      ? `&$filter=fields/${CAND_COL.partnerId} eq '${escapeOData(partnerId)}'`
      : "";
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
      `${listUrl}?$expand=fields&$top=500&$orderby=fields/${CAND_COL.createdAt} desc${filter}`
    );
    return res.value.map(mapCandidate);
  }, () => []);
}

export async function getCandidateById(id: string): Promise<Candidate | null> {
  return runSafe(async () => {
    const { graphGetSafe, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("Candidates");
    const res = await graphGetSafe<{ id: string; fields: Record<string, unknown> }>(
      `${listUrl}/${id}?$expand=fields`
    );
    if (!res) return null;
    return mapCandidate(res);
  }, () => null);
}

export async function createCandidate(data: Omit<Candidate, "id">): Promise<Candidate> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const listUrl = await getSiteListUrlAsync("Candidates");
  const fields: Record<string, unknown> = {
    [CAND_COL.sccgId]: data.sccgId,
    [CAND_COL.submissionId]: data.submissionId,
    [CAND_COL.partnerId]: data.partnerId,
    [CAND_COL.partnerName]: data.partnerName,
    [CAND_COL.workflowCategory]: data.workflowCategory,
    [CAND_COL.currentStatus]: data.currentStatus,
    [CAND_COL.fullName]: data.fullName,
    [CAND_COL.email]: data.email,
    [CAND_COL.phone]: data.phone,
    [CAND_COL.nationality]: data.nationality,
    [CAND_COL.country]: data.country,
    [CAND_COL.totalServiceFee]: Number(data.totalServiceFee) || 0,
    [CAND_COL.sccgShare]: Number(data.sccgShare) || 0,
    [CAND_COL.partnerShare]: Number(data.partnerShare) || 0,
    [CAND_COL.depositAmount]: Number(data.depositAmount) || 0,
    [CAND_COL.marginPercentage]: Number(data.marginPercentage) || 0,
    [CAND_COL.paymentStatus]: data.paymentStatus,
    [CAND_COL.isOnHold]: Boolean(data.isOnHold),
    [CAND_COL.serviceUnlocked]: Boolean(data.serviceUnlocked),
    [CAND_COL.createdBy]: data.createdBy,
    [CAND_COL.createdAt]: data.createdAt || new Date().toISOString(),
    [CAND_COL.submittedAt]: data.submittedAt || new Date().toISOString(),
  };

  // DateOfBirth in SharePoint is a DateTime column. Only send if valid non-empty date.
  if (data.dateOfBirth && typeof data.dateOfBirth === "string" && data.dateOfBirth.trim()) {
    try {
      const d = new Date(data.dateOfBirth);
      if (!isNaN(d.getTime())) {
        fields[CAND_COL.dateOfBirth] = d.toISOString();
      }
    } catch {
      // omit invalid date to prevent SharePoint 400 badArgument error
    }
  }

  // Only include optional text fields when non-empty
  if (data.address && data.address.trim()) fields[CAND_COL.address] = data.address.trim();
  if (data.passportNumber && data.passportNumber.trim()) fields[CAND_COL.passportNumber] = data.passportNumber.trim();
  if (data.nationalId && data.nationalId.trim()) fields[CAND_COL.nationalId] = data.nationalId.trim();
  if (data.paymentMethod && data.paymentMethod.trim()) fields[CAND_COL.paymentMethod] = data.paymentMethod.trim();
  if (data.paymentReference && data.paymentReference.trim()) fields[CAND_COL.paymentReference] = data.paymentReference.trim();

  let finalNotes = data.notes?.trim() || "";
  if (data.candidateType) {
    let notesObj: Record<string, any> = {};
    if (finalNotes.startsWith("{")) {
      try {
        notesObj = JSON.parse(finalNotes);
      } catch {
        notesObj = { customNotes: finalNotes };
      }
    } else if (finalNotes) {
      notesObj = { customNotes: finalNotes };
    }
    notesObj.candidateType = data.candidateType;
    finalNotes = JSON.stringify(notesObj);
  }
  if (finalNotes) fields[CAND_COL.notes] = finalNotes;
  if (data.updatedAt) fields[CAND_COL.updatedAt] = data.updatedAt;

  const res = await graphPost<{ id: string; fields: Record<string, unknown> }>(listUrl, { fields });
  return mapCandidate(res);
}

export async function updateCandidate(id: string, data: Partial<Candidate>): Promise<void> {
  return runSafe(async () => {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("Candidates");
    const fields: Record<string, unknown> = {};
    if (data.currentStatus !== undefined) fields[CAND_COL.currentStatus] = data.currentStatus;
    if (data.paymentStatus !== undefined) fields[CAND_COL.paymentStatus] = data.paymentStatus;
    if (data.paymentMethod !== undefined) fields[CAND_COL.paymentMethod] = data.paymentMethod;
    if (data.paymentReference !== undefined) fields[CAND_COL.paymentReference] = data.paymentReference;
    if (data.totalServiceFee !== undefined) fields[CAND_COL.totalServiceFee] = data.totalServiceFee;
    if (data.sccgShare !== undefined) fields[CAND_COL.sccgShare] = data.sccgShare;
    if (data.partnerShare !== undefined) fields[CAND_COL.partnerShare] = data.partnerShare;
    if (data.depositAmount !== undefined) fields[CAND_COL.depositAmount] = data.depositAmount;
    if (data.isOnHold !== undefined) fields[CAND_COL.isOnHold] = data.isOnHold;
    if (data.serviceUnlocked !== undefined) fields[CAND_COL.serviceUnlocked] = data.serviceUnlocked;
    if (data.notes !== undefined) fields[CAND_COL.notes] = data.notes;
    if (data.submissionId !== undefined) fields[CAND_COL.submissionId] = data.submissionId;
    if (data.submittedAt !== undefined) fields[CAND_COL.submittedAt] = data.submittedAt;
    fields[CAND_COL.updatedAt] = new Date().toISOString();
    await graphPatch(`${listUrl}/${id}/fields`, fields);
  });
}

export async function advanceCandidateStatus(
  id: string,
  nextStatus: Candidate["currentStatus"]
): Promise<void> {
  return runSafe(async () => {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("Candidates");
    await graphPatch(`${listUrl}/${id}/fields`, {
      [CAND_COL.currentStatus]: nextStatus,
      [CAND_COL.updatedAt]: new Date().toISOString(),
    });
  });
}

// ─── Success Stories ──────────────────────────────────────────────────────────

const SUCCESS_STORY_COL = {
  name: "Title",
  profession: "Profession",
  service: "Service",
  photoUrl: "PhotoUrl",
  story: "Story",
  isPublished: "IsPublished",
  createdBy: "CreatedBy",
  createdAt: "CreatedAt",
} as const;

function mapSuccessStory(item: { id: string; fields: Record<string, unknown> }): SuccessStory {
  const f = item.fields;
  return {
    id: String(item.id),
    name: String(f[SUCCESS_STORY_COL.name] || ""),
    profession: String(f[SUCCESS_STORY_COL.profession] || ""),
    service: String(f[SUCCESS_STORY_COL.service] || ""),
    photoUrl: f[SUCCESS_STORY_COL.photoUrl] ? String(f[SUCCESS_STORY_COL.photoUrl]) : undefined,
    story: f[SUCCESS_STORY_COL.story] ? String(f[SUCCESS_STORY_COL.story]) : undefined,
    isPublished: Boolean(f[SUCCESS_STORY_COL.isPublished]),
    createdBy: f[SUCCESS_STORY_COL.createdBy] ? String(f[SUCCESS_STORY_COL.createdBy]) : undefined,
    createdAt: String(f[SUCCESS_STORY_COL.createdAt] || new Date().toISOString()),
  };
}

export async function getSuccessStories(): Promise<SuccessStory[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("SuccessStories");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
      `${listUrl}?$expand=fields&$top=200&$orderby=fields/${SUCCESS_STORY_COL.createdAt} desc`
    );
    return res.value.map(mapSuccessStory);
  }, () => []);
}

export async function createSuccessStory(data: Omit<SuccessStory, "id">): Promise<SuccessStory> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const listUrl = await getSiteListUrlAsync("SuccessStories");
  const fields: Record<string, unknown> = {
    [SUCCESS_STORY_COL.name]: data.name,
    [SUCCESS_STORY_COL.profession]: data.profession,
    [SUCCESS_STORY_COL.service]: data.service,
    [SUCCESS_STORY_COL.photoUrl]: data.photoUrl,
    [SUCCESS_STORY_COL.story]: data.story,
    [SUCCESS_STORY_COL.isPublished]: data.isPublished,
    [SUCCESS_STORY_COL.createdBy]: data.createdBy,
    [SUCCESS_STORY_COL.createdAt]: data.createdAt,
  };
  const res = await graphPost<{ id: string; fields: Record<string, unknown> }>(listUrl, { fields });
  return mapSuccessStory(res);
}

export async function deleteSuccessStory(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  await graphDelete(`${await getSiteListUrlAsync("SuccessStories")}/${id}`);
}

// ─── Candidate Services ───────────────────────────────────────────────────────

const CANDS_COL = {  candidateId: "CandidateId",
  servicePricingId: "ServicePricingId",
  serviceName: "Title",
  packageType: "PackageType",
  workflowCategory: "WorkflowCategory",
  currentStatus: "CurrentStatus",
  basePrice: "BasePrice",
  quantity: "Quantity",
  totalPrice: "TotalPrice",
  createdAt: "CreatedAt",
} as const;

function mapCandidateService(item: { id: string; fields: Record<string, unknown> }): CandidateService {
  const f = item.fields;
  return {
    id: String(item.id),
    candidateId: String(f[CANDS_COL.candidateId] || ""),
    servicePricingId: String(f[CANDS_COL.servicePricingId] || ""),
    serviceName: String(f[CANDS_COL.serviceName] || ""),
    packageType: String(f[CANDS_COL.packageType] || "all-inclusive") as CandidateService["packageType"],
    workflowCategory: (f[CANDS_COL.workflowCategory] as CandidateService["workflowCategory"]) || undefined,
    currentStatus: (f[CANDS_COL.currentStatus] as string) || "REGISTERED",
    basePrice: Number(f[CANDS_COL.basePrice] || 0),
    quantity: Number(f[CANDS_COL.quantity] || 1),
    totalPrice: Number(f[CANDS_COL.totalPrice] || 0),
    createdAt: String(f[CANDS_COL.createdAt] || new Date().toISOString()),
  };
}

export async function getAllCandidateServices(): Promise<CandidateService[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("CandidateServices");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
      `${listUrl}?$expand=fields&$top=999`
    );
    return res.value.map(mapCandidateService);
  }, () => []);
}

export async function getCandidateServices(candidateId: string): Promise<CandidateService[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("CandidateServices");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
      `${listUrl}?$expand=fields&$filter=fields/${CANDS_COL.candidateId} eq '${escapeOData(candidateId)}'&$top=100`
    );
    return res.value.map(mapCandidateService);
  }, () => []);
}

export async function createCandidateService(data: Omit<CandidateService, "id">): Promise<CandidateService> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const listUrl = await getSiteListUrlAsync("CandidateServices");
  const fields: Record<string, unknown> = {
    [CANDS_COL.candidateId]: data.candidateId,
    [CANDS_COL.servicePricingId]: data.servicePricingId,
    [CANDS_COL.serviceName]: data.serviceName,
    [CANDS_COL.packageType]: data.packageType,
    [CANDS_COL.basePrice]: data.basePrice,
    [CANDS_COL.quantity]: data.quantity,
    [CANDS_COL.totalPrice]: data.totalPrice,
    [CANDS_COL.createdAt]: data.createdAt,
  };
  // Write WorkflowCategory if provided
  if (data.workflowCategory) fields[CANDS_COL.workflowCategory] = data.workflowCategory;
  // Write CurrentStatus — default to REGISTERED
  fields[CANDS_COL.currentStatus] = data.currentStatus || "REGISTERED";

  let res: { id: string; fields: Record<string, unknown> };
  try {
    res = await graphPost<{ id: string; fields: Record<string, unknown> }>(listUrl, { fields });
  } catch (err) {
    // If SP WorkflowCategory column doesn't exist yet, retry without it
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("WorkflowCategory") || msg.includes("not recognized")) {
      const { [CANDS_COL.workflowCategory]: _drop, ...safeFields } = fields;
      res = await graphPost<{ id: string; fields: Record<string, unknown> }>(listUrl, { fields: safeFields });
    } else {
      throw err;
    }
  }
  return mapCandidateService(res);
}

export async function deleteCandidateServices(candidateId: string): Promise<void> {
  return runSafe(async () => {
    const { graphGet, graphDelete, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("CandidateServices");
    const res = await graphGet<{ value: Array<{ id: string }> }>(
      `${listUrl}?$select=id&$filter=fields/${CANDS_COL.candidateId} eq '${escapeOData(candidateId)}'&$top=500`
    );
    await Promise.all(res.value.map((item) => graphDelete(`${listUrl}/${item.id}`)));
  });
}

export async function updateCandidateServiceStatus(
  serviceId: string,
  nextStatus: string
): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  const listUrl = await getSiteListUrlAsync("CandidateServices");
  await graphPatch(`${listUrl}/${serviceId}/fields`, {
    [CANDS_COL.currentStatus]: nextStatus,
  });
}

export async function updateCandidateService(
  serviceId: string,
  data: Partial<Pick<CandidateService, "serviceName" | "packageType" | "workflowCategory" | "currentStatus" | "basePrice" | "quantity" | "totalPrice">>
): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  const listUrl = await getSiteListUrlAsync("CandidateServices");
  const fields: Record<string, unknown> = {};
  if (data.serviceName !== undefined) fields[CANDS_COL.serviceName] = data.serviceName;
  if (data.packageType !== undefined) fields[CANDS_COL.packageType] = data.packageType;
  if (data.workflowCategory !== undefined) fields[CANDS_COL.workflowCategory] = data.workflowCategory;
  if (data.currentStatus !== undefined) fields[CANDS_COL.currentStatus] = data.currentStatus;
  if (data.basePrice !== undefined) fields[CANDS_COL.basePrice] = data.basePrice;
  if (data.quantity !== undefined) fields[CANDS_COL.quantity] = data.quantity;
  if (data.totalPrice !== undefined) fields[CANDS_COL.totalPrice] = data.totalPrice;

  if (Object.keys(fields).length === 0) return;

  try {
    await graphPatch(`${listUrl}/${serviceId}/fields`, fields);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("WorkflowCategory") || msg.includes("not recognized")) {
      const { [CANDS_COL.workflowCategory]: _drop, ...safeFields } = fields;
      if (Object.keys(safeFields).length > 0) {
        await graphPatch(`${listUrl}/${serviceId}/fields`, safeFields);
      }
    } else {
      throw err;
    }
  }
}

export async function deleteCandidateServiceById(serviceId: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  const listUrl = await getSiteListUrlAsync("CandidateServices");
  await graphDelete(`${listUrl}/${serviceId}`);
}

// ─── Candidate Tasks ──────────────────────────────────────────────────────────

const CANDTASK_COL = {
  title: "Title",
  description: "Description",
  status: "Status",
  priority: "Priority",
  dueDate: "DueDate",
  assignedTo: "AssignedTo",
  assignedToName: "AssignedToName",
  assignedToEmail: "AssignedToEmail",
  partnerId: "PartnerId",
  createdBy: "CreatedBy",
  createdAt: "CreatedAt",
  updatedAt: "UpdatedAt",
  candidateId: "CandidateId",
  candidateName: "CandidateName",
  taskCategory: "TaskCategory",
  workflowCategory: "WorkflowCategory",
  taskFlow: "TaskFlow",
  tags: "Tags",
} as const;

function mapCandidateTask(item: { id: string; fields: Record<string, unknown> }): CandidateTask {
  const f = item.fields;
  let rawDesc = f[CANDTASK_COL.description] ? String(f[CANDTASK_COL.description]) : undefined;
  let metaAssignees: CandidateTask["assignees"] = undefined;
  let metaComments: CandidateTask["comments"] = undefined;

  if (rawDesc && rawDesc.includes("<!-- METADATA:")) {
    const metaMatch = rawDesc.match(/<!-- METADATA:(.*?) -->/s);
    if (metaMatch && metaMatch[1]) {
      try {
        const parsed = JSON.parse(metaMatch[1]);
        if (Array.isArray(parsed.assignees)) metaAssignees = parsed.assignees;
        if (Array.isArray(parsed.comments)) metaComments = parsed.comments;
        rawDesc = rawDesc.replace(/<!-- METADATA:.*? -->/s, "").trim();
        if (!rawDesc) rawDesc = undefined;
      } catch (e) {
        // ignore JSON parse error
      }
    }
  }

  // Determine assignees array: prefer metadata, fallback to single legacy assignedTo
  let assignees = metaAssignees;
  if (!assignees || assignees.length === 0) {
    if (f[CANDTASK_COL.assignedTo]) {
      assignees = [
        {
          id: String(f[CANDTASK_COL.assignedTo]),
          name: f[CANDTASK_COL.assignedToName] ? String(f[CANDTASK_COL.assignedToName]) : String(f[CANDTASK_COL.assignedTo]),
          email: f[CANDTASK_COL.assignedToEmail] ? String(f[CANDTASK_COL.assignedToEmail]) : "",
          category: "sccg-staff",
        },
      ];
    } else {
      assignees = [];
    }
  }

  return {
    id: String(item.id),
    title: String(f[CANDTASK_COL.title] || ""),
    description: rawDesc,
    status: String(f[CANDTASK_COL.status] || "todo") as CandidateTask["status"],
    priority: String(f[CANDTASK_COL.priority] || "medium") as CandidateTask["priority"],
    dueDate: f[CANDTASK_COL.dueDate] ? String(f[CANDTASK_COL.dueDate]) : undefined,
    assignedTo: f[CANDTASK_COL.assignedTo] ? String(f[CANDTASK_COL.assignedTo]) : undefined,
    assignedToName: f[CANDTASK_COL.assignedToName] ? String(f[CANDTASK_COL.assignedToName]) : undefined,
    assignedToEmail: f[CANDTASK_COL.assignedToEmail] ? String(f[CANDTASK_COL.assignedToEmail]) : undefined,
    assignees,
    comments: metaComments || [],
    partnerId: f[CANDTASK_COL.partnerId] ? String(f[CANDTASK_COL.partnerId]) : undefined,
    tags: f[CANDTASK_COL.tags] ? (String(f[CANDTASK_COL.tags])).split(",").filter(Boolean) : [],
    createdBy: String(f[CANDTASK_COL.createdBy] || ""),
    createdAt: String(f[CANDTASK_COL.createdAt] || new Date().toISOString()),
    updatedAt: f[CANDTASK_COL.updatedAt] ? String(f[CANDTASK_COL.updatedAt]) : undefined,
    candidateId: String(f[CANDTASK_COL.candidateId] || ""),
    candidateName: f[CANDTASK_COL.candidateName] ? String(f[CANDTASK_COL.candidateName]) : undefined,
    taskCategory: String(f[CANDTASK_COL.taskCategory] || "General Task") as CandidateTask["taskCategory"],
    workflowCategory: String(f[CANDTASK_COL.workflowCategory] || "Training & Language") as CandidateTask["workflowCategory"],
    taskFlow: f[CANDTASK_COL.taskFlow] ? String(f[CANDTASK_COL.taskFlow]) as CandidateTask["taskFlow"] : "partner",
  };
}

export async function getCandidateTasks(candidateId: string): Promise<CandidateTask[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("CandidateTasks");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
      `${listUrl}?$expand=fields&$filter=fields/${CANDTASK_COL.candidateId} eq '${escapeOData(candidateId)}'&$top=200`
    );
    return res.value.map(mapCandidateTask);
  }, () => []);
}

export async function getCandidateTasksByPartner(partnerId: string): Promise<CandidateTask[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("CandidateTasks");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
      `${listUrl}?$expand=fields&$filter=fields/${CANDTASK_COL.partnerId} eq '${escapeOData(partnerId)}'&$top=500`
    );
    return res.value.map(mapCandidateTask);
  }, () => []);
}

export async function getAllCandidateTasks(): Promise<CandidateTask[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("CandidateTasks");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
      `${listUrl}?$expand=fields&$top=1000`
    );
    return res.value.map(mapCandidateTask);
  }, () => []);
}

export async function createCandidateTask(data: Omit<CandidateTask, "id">): Promise<CandidateTask> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const listUrl = await getSiteListUrlAsync("CandidateTasks");

  // Construct description with metadata for assignees & comments
  let baseDesc = (data.description || "").replace(/<!-- METADATA:.*? -->/s, "").trim();
  const meta: Record<string, unknown> = {};
  if (data.assignees && data.assignees.length > 0) meta.assignees = data.assignees;
  if (data.comments && data.comments.length > 0) meta.comments = data.comments;

  let finalDesc = baseDesc;
  if (Object.keys(meta).length > 0) {
    finalDesc = (finalDesc ? finalDesc + "\n\n" : "") + `<!-- METADATA:${JSON.stringify(meta)} -->`;
  }

  const primaryAssignee = (data.assignees && data.assignees.length > 0) ? data.assignees[0] : null;

  const fields: Record<string, unknown> = {
    [CANDTASK_COL.title]: data.title,
    [CANDTASK_COL.description]: finalDesc || undefined,
    [CANDTASK_COL.status]: data.status,
    [CANDTASK_COL.priority]: data.priority,
    [CANDTASK_COL.dueDate]: data.dueDate,
    [CANDTASK_COL.assignedTo]: primaryAssignee?.id || data.assignedTo,
    [CANDTASK_COL.assignedToName]: primaryAssignee?.name || data.assignedToName,
    [CANDTASK_COL.assignedToEmail]: primaryAssignee?.email || data.assignedToEmail,
    [CANDTASK_COL.partnerId]: data.partnerId,
    [CANDTASK_COL.createdBy]: data.createdBy,
    [CANDTASK_COL.createdAt]: data.createdAt,
    [CANDTASK_COL.candidateId]: data.candidateId,
    [CANDTASK_COL.candidateName]: data.candidateName,
    [CANDTASK_COL.taskCategory]: data.taskCategory,
    [CANDTASK_COL.workflowCategory]: data.workflowCategory,
    [CANDTASK_COL.taskFlow]: data.taskFlow,
  };

  // Clean undefined / null values
  for (const k of Object.keys(fields)) {
    if (fields[k] === undefined || fields[k] === null) {
      delete fields[k];
    }
  }

  let res: { id: string; fields: Record<string, unknown> };
  while (true) {
    try {
      res = await graphPost<{ id: string; fields: Record<string, unknown> }>(listUrl, { fields });
      break;
    } catch (err: any) {
      const msg = err?.message || String(err);
      const match = msg.match(/Field '([^']+)' is not recognized/i) || msg.match(/Field '([^']+)' does not exist/i);
      if (match && match[1] && match[1] in fields) {
        delete fields[match[1]];
        continue;
      }
      if (msg.includes("WorkflowCategory") && CANDTASK_COL.workflowCategory in fields) {
        delete fields[CANDTASK_COL.workflowCategory];
        continue;
      }
      throw err;
    }
  }
  return mapCandidateTask(res);
}

export async function updateCandidateTask(
  id: string,
  data: Partial<CandidateTask>
): Promise<void> {
  return runSafe(async () => {
    const { graphPatch, getSiteListUrlAsync, graphGet } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("CandidateTasks");

    let finalDesc: string | undefined = undefined;
    if (data.description !== undefined || data.assignees !== undefined || data.comments !== undefined) {
      let baseDesc = (data.description || "").replace(/<!-- METADATA:.*? -->/s, "").trim();
      
      // If description wasn't explicitly provided, fetch existing description
      if (data.description === undefined) {
        try {
          const cur = await graphGet<{ fields: Record<string, unknown> }>(`${listUrl}/${id}?$expand=fields`);
          baseDesc = (String(cur?.fields?.[CANDTASK_COL.description] || "")).replace(/<!-- METADATA:.*? -->/s, "").trim();
        } catch(e) {}
      }

      const meta: Record<string, unknown> = {};
      if (data.assignees && data.assignees.length > 0) meta.assignees = data.assignees;
      if (data.comments && data.comments.length > 0) meta.comments = data.comments;

      finalDesc = baseDesc;
      if (Object.keys(meta).length > 0) {
        finalDesc = (finalDesc ? finalDesc + "\n\n" : "") + `<!-- METADATA:${JSON.stringify(meta)} -->`;
      }
    }

    const primaryAssignee = (data.assignees && data.assignees.length > 0) ? data.assignees[0] : null;

    const fields: Record<string, unknown> = {};
    if (data.status !== undefined) fields[CANDTASK_COL.status] = data.status;
    if (primaryAssignee) {
      fields[CANDTASK_COL.assignedTo] = primaryAssignee.id;
      fields[CANDTASK_COL.assignedToName] = primaryAssignee.name;
      fields[CANDTASK_COL.assignedToEmail] = primaryAssignee.email;
    } else if (data.assignedTo !== undefined) {
      fields[CANDTASK_COL.assignedTo] = data.assignedTo;
      if (data.assignedToName !== undefined) fields[CANDTASK_COL.assignedToName] = data.assignedToName;
      if (data.assignedToEmail !== undefined) fields[CANDTASK_COL.assignedToEmail] = data.assignedToEmail;
    }

    if (data.dueDate !== undefined) fields[CANDTASK_COL.dueDate] = data.dueDate;
    if (data.title !== undefined) fields[CANDTASK_COL.title] = data.title;
    if (finalDesc !== undefined) fields[CANDTASK_COL.description] = finalDesc;
    if (data.priority !== undefined) fields[CANDTASK_COL.priority] = data.priority;
    if (data.taskCategory !== undefined) fields[CANDTASK_COL.taskCategory] = data.taskCategory;
    if (data.workflowCategory !== undefined) fields[CANDTASK_COL.workflowCategory] = data.workflowCategory;
    if (data.taskFlow !== undefined) fields[CANDTASK_COL.taskFlow] = data.taskFlow;
    fields[CANDTASK_COL.updatedAt] = new Date().toISOString();

    for (const k of Object.keys(fields)) {
      if (fields[k] === undefined || fields[k] === null) {
        delete fields[k];
      }
    }

    while (Object.keys(fields).length > 0) {
      try {
        await graphPatch(`${listUrl}/${id}/fields`, fields);
        break;
      } catch (err: any) {
        const msg = err?.message || String(err);
        const match = msg.match(/Field '([^']+)' is not recognized/i) || msg.match(/Field '([^']+)' does not exist/i);
        if (match && match[1] && match[1] in fields) {
          delete fields[match[1]];
          continue;
        }
        if (msg.includes("WorkflowCategory") && CANDTASK_COL.workflowCategory in fields) {
          delete fields[CANDTASK_COL.workflowCategory];
          continue;
        }
        throw err;
      }
    }
  });
}

export async function deleteCandidateTask(id: string): Promise<void> {
  return runSafe(async () => {
    const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("CandidateTasks");
    await graphDelete(`${listUrl}/${id}`);
  });
}


// ─── Helpdesk Tickets ─────────────────────────────────────────────────────────

const HT_COL = {
  sccgId: "SccgId",
  submittedByUserId: "SubmittedByUserId",
  submittedByName: "SubmittedByName",
  submittedByEmail: "SubmittedByEmail",
  partnerId: "PartnerId",
  category: "Category",
  priority: "Priority",
  subject: "Title",
  description: "Description",
  status: "Status",
  assignedTo: "AssignedTo",
  relatedCandidateId: "RelatedCandidateId",
  createdAt: "CreatedAt",
  updatedAt: "UpdatedAt",
  resolvedAt: "ResolvedAt",
} as const;

function mapHelpdeskTicket(item: { id: string; fields: Record<string, unknown> }): HelpdeskTicket {
  const f = item.fields;
  return {
    id: String(item.id),
    sccgId: String(f[HT_COL.sccgId] || ""),
    submittedByUserId: String(f[HT_COL.submittedByUserId] || ""),
    submittedByName: String(f[HT_COL.submittedByName] || ""),
    submittedByEmail: String(f[HT_COL.submittedByEmail] || ""),
    partnerId: String(f[HT_COL.partnerId] || ""),
    category: String(f[HT_COL.category] || "general") as HelpdeskTicket["category"],
    priority: String(f[HT_COL.priority] || "medium") as HelpdeskTicket["priority"],
    subject: String(f[HT_COL.subject] || ""),
    description: String(f[HT_COL.description] || ""),
    status: String(f[HT_COL.status] || "open") as HelpdeskTicket["status"],
    assignedTo: f[HT_COL.assignedTo] ? String(f[HT_COL.assignedTo]) : undefined,
    relatedCandidateId: f[HT_COL.relatedCandidateId] ? String(f[HT_COL.relatedCandidateId]) : undefined,
    createdAt: String(f[HT_COL.createdAt] || new Date().toISOString()),
    updatedAt: f[HT_COL.updatedAt] ? String(f[HT_COL.updatedAt]) : undefined,
    resolvedAt: f[HT_COL.resolvedAt] ? String(f[HT_COL.resolvedAt]) : undefined,
  };
}

export async function getHelpdeskTickets(partnerId?: string): Promise<HelpdeskTicket[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("HelpdeskTickets");
    const filter = partnerId
      ? `&$filter=fields/${HT_COL.partnerId} eq '${escapeOData(partnerId)}'`
      : "";
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
      `${listUrl}?$expand=fields&$top=200&$orderby=fields/${HT_COL.createdAt} desc${filter}`
    );
    return res.value.map(mapHelpdeskTicket);
  }, () => []);
}

export async function createHelpdeskTicket(data: Omit<HelpdeskTicket, "id">): Promise<HelpdeskTicket> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const listUrl = await getSiteListUrlAsync("HelpdeskTickets");
  const fields: Record<string, unknown> = {
    [HT_COL.sccgId]: data.sccgId,
    [HT_COL.submittedByUserId]: data.submittedByUserId,
    [HT_COL.submittedByName]: data.submittedByName,
    [HT_COL.submittedByEmail]: data.submittedByEmail,
    [HT_COL.partnerId]: data.partnerId,
    [HT_COL.category]: data.category,
    [HT_COL.priority]: data.priority,
    [HT_COL.subject]: data.subject,
    [HT_COL.description]: data.description,
    [HT_COL.status]: data.status,
    [HT_COL.assignedTo]: data.assignedTo,
    [HT_COL.relatedCandidateId]: data.relatedCandidateId,
    [HT_COL.createdAt]: data.createdAt,
  };
  const res = await graphPost<{ id: string; fields: Record<string, unknown> }>(listUrl, { fields });
  return mapHelpdeskTicket(res);
}

export async function updateHelpdeskTicket(
  id: string,
  data: Partial<Pick<HelpdeskTicket, "status" | "assignedTo" | "resolvedAt">>
): Promise<void> {
  return runSafe(async () => {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("HelpdeskTickets");
    const fields: Record<string, unknown> = {};
    if (data.status !== undefined) fields[HT_COL.status] = data.status;
    if (data.assignedTo !== undefined) fields[HT_COL.assignedTo] = data.assignedTo;
    if (data.resolvedAt !== undefined) fields[HT_COL.resolvedAt] = data.resolvedAt;
    fields[HT_COL.updatedAt] = new Date().toISOString();
    await graphPatch(`${listUrl}/${id}/fields`, fields);
  });
}

// ─── Helpdesk Messages ────────────────────────────────────────────────────────

const HM_COL = {
  ticketId: "TicketId",
  senderUserId: "SenderUserId",
  senderName: "SenderName",
  isStaff: "IsStaff",
  message: "Title",
  messageBody: "MessageBody",
  attachmentUrl: "AttachmentUrl",
  createdAt: "CreatedAt",
} as const;

function mapHelpdeskMessage(item: { id: string; fields: Record<string, unknown> }): HelpdeskMessage {
  const f = item.fields;
  return {
    id: String(item.id),
    ticketId: String(f[HM_COL.ticketId] || ""),
    senderUserId: String(f[HM_COL.senderUserId] || ""),
    senderName: String(f[HM_COL.senderName] || ""),
    isStaff: Boolean(f[HM_COL.isStaff]),
    message: String(f[HM_COL.messageBody] || f[HM_COL.message] || ""),
    attachmentUrl: f[HM_COL.attachmentUrl] ? String(f[HM_COL.attachmentUrl]) : undefined,
    createdAt: String(f[HM_COL.createdAt] || new Date().toISOString()),
  };
}

export async function getHelpdeskMessages(ticketId: string): Promise<HelpdeskMessage[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("HelpdeskMessages");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
      `${listUrl}?$expand=fields&$filter=fields/${HM_COL.ticketId} eq '${escapeOData(ticketId)}'&$top=500&$orderby=fields/${HM_COL.createdAt} asc`
    );
    return res.value.map(mapHelpdeskMessage);
  }, () => []);
}

export async function createHelpdeskMessage(data: Omit<HelpdeskMessage, "id">): Promise<HelpdeskMessage> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const listUrl = await getSiteListUrlAsync("HelpdeskMessages");
  const fields: Record<string, unknown> = {
    [HM_COL.ticketId]: data.ticketId,
    [HM_COL.senderUserId]: data.senderUserId,
    [HM_COL.senderName]: data.senderName,
    [HM_COL.isStaff]: data.isStaff,
    [HM_COL.message]: data.message.slice(0, 255),
    [HM_COL.messageBody]: data.message,
    [HM_COL.attachmentUrl]: data.attachmentUrl,
    [HM_COL.createdAt]: data.createdAt,
  };
  const res = await graphPost<{ id: string; fields: Record<string, unknown> }>(listUrl, { fields });
  return mapHelpdeskMessage(res);
}

// ============================================================
// B2B Companies
// ============================================================
const B2B_COL = {
  globalId:      "GlobalId",
  partnerId:     "PartnerId",
  partnerName:   "PartnerName",
  companyName:   "CompanyName",
  entityType:    "EntityType",
  registrationNumber: "RegistrationNumber",
  contactPerson: "ContactPerson",
  designation:   "Designation",
  contactNumber: "ContactNumber",
  email:         "Email",
  address:       "Address",
  city:          "City",
  website:       "Website",
  industry:      "Industry",
  logoUrl:       "LogoUrl",
  status:        "Status",
  agreementUrl:  "AgreementUrl",
  certCode:      "CertCode",
  certIssuedAt:  "CertIssuedAt",
  notes:         "Notes",
  createdAt:     "CreatedAt",
  updatedAt:     "UpdatedAt",
};

function mapB2BCompany(item: { id: string; fields: Record<string, any> }): B2BCompany {
  const f = item.fields;
  return {
    id: String(item.id),
    globalId: f[B2B_COL.globalId] ? String(f[B2B_COL.globalId]) : undefined,
    partnerId: String(f[B2B_COL.partnerId] || ""),
    partnerName: String(f[B2B_COL.partnerName] || ""),
    companyName: String(f[B2B_COL.companyName] || ""),
    entityType: f[B2B_COL.entityType] ? String(f[B2B_COL.entityType]) : undefined,
    registrationNumber: f[B2B_COL.registrationNumber] ? String(f[B2B_COL.registrationNumber]) : undefined,
    contactPerson: String(f[B2B_COL.contactPerson] || ""),
    designation: f[B2B_COL.designation] ? String(f[B2B_COL.designation]) : undefined,
    contactNumber: String(f[B2B_COL.contactNumber] || ""),
    email: f[B2B_COL.email] ? String(f[B2B_COL.email]) : undefined,
    address: f[B2B_COL.address] ? String(f[B2B_COL.address]) : undefined,
    city: f[B2B_COL.city] ? String(f[B2B_COL.city]) : undefined,
    website: f[B2B_COL.website] ? String(f[B2B_COL.website]) : undefined,
    industry: f[B2B_COL.industry] ? String(f[B2B_COL.industry]) : undefined,
    logoUrl: f[B2B_COL.logoUrl] ? String(f[B2B_COL.logoUrl]) : undefined,
    status: (f[B2B_COL.status] || "pending") as B2BCompany["status"],
    agreementUrl: f[B2B_COL.agreementUrl] ? String(f[B2B_COL.agreementUrl]) : undefined,
    certCode: f[B2B_COL.certCode] ? String(f[B2B_COL.certCode]) : undefined,
    certIssuedAt: f[B2B_COL.certIssuedAt] ? String(f[B2B_COL.certIssuedAt]) : undefined,
    notes: f[B2B_COL.notes] ? String(f[B2B_COL.notes]) : undefined,
    createdAt: String(f[B2B_COL.createdAt] || f.Created || new Date().toISOString()),
    updatedAt: f[B2B_COL.updatedAt] ? String(f[B2B_COL.updatedAt]) : undefined,
  };
}

// In-memory fallback store for environments without SharePoint
const MOCK_B2B_COMPANIES: B2BCompany[] = [
  {
    id: "b2b-demo-1",
    partnerId: "demo-partner",
    partnerName: "Demo Partner",
    companyName: "Tech Solutions GmbH",
    contactPerson: "Hans Müller",
    contactNumber: "+49 30 123456",
    email: "hans@techsolutions.de",
    address: "Berlin, Germany",
    industry: "Technology",
    status: "active",
    createdAt: new Date(Date.now() - 30 * 86400000).toISOString(),
  },
  {
    id: "b2b-demo-2",
    partnerId: "demo-partner",
    partnerName: "Demo Partner",
    companyName: "Bildung Plus e.V.",
    contactPerson: "Anna Schmidt",
    contactNumber: "+49 89 654321",
    email: "anna@bildungplus.de",
    address: "Munich, Germany",
    industry: "Education",
    status: "pending",
    createdAt: new Date(Date.now() - 7 * 86400000).toISOString(),
  },
];

export async function getB2BCompanies(partnerId?: string): Promise<B2BCompany[]> {
  return runSafe(
    async () => {
      const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
      const listUrl = await getSiteListUrlAsync("B2BCompanies");
      let url = `${listUrl}?$expand=fields&$orderby=fields/Created desc`;
      if (partnerId) url = `${listUrl}?$expand=fields&$filter=fields/PartnerId eq '${partnerId}'&$orderby=fields/Created desc`;
      const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
      return res.value.map(mapB2BCompany);
    },
    () => partnerId
      ? MOCK_B2B_COMPANIES.filter((b) => b.partnerId === partnerId)
      : [...MOCK_B2B_COMPANIES],
  );
}

export async function createB2BCompany(data: Omit<B2BCompany, "id">): Promise<B2BCompany> {
  return runSafe(
    async () => {
      const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
      const listUrl = await getSiteListUrlAsync("B2BCompanies");
      const fields: Record<string, string> = {
        Title:                   data.companyName,
        [B2B_COL.globalId]:      data.globalId || "",
        [B2B_COL.partnerId]:     data.partnerId,
        [B2B_COL.partnerName]:   data.partnerName || "",
        [B2B_COL.companyName]:   data.companyName,
        [B2B_COL.entityType]:    data.entityType || "",
        [B2B_COL.registrationNumber]: data.registrationNumber || "",
        [B2B_COL.contactPerson]: data.contactPerson,
        [B2B_COL.designation]:   data.designation || "",
        [B2B_COL.contactNumber]: data.contactNumber,
        [B2B_COL.email]:         data.email || "",
        [B2B_COL.address]:       data.address || "",
        [B2B_COL.city]:          data.city || "",
        [B2B_COL.website]:       data.website || "",
        [B2B_COL.industry]:      data.industry || "",
        [B2B_COL.logoUrl]:       data.logoUrl || "",
        [B2B_COL.status]:        data.status,
        [B2B_COL.agreementUrl]:  data.agreementUrl || "",
        [B2B_COL.certCode]:      data.certCode || "",
        [B2B_COL.certIssuedAt]:  data.certIssuedAt || "",
        [B2B_COL.notes]:         data.notes || "",
        [B2B_COL.createdAt]:     data.createdAt,
      };
      const res = await graphPost<{ id: string; fields: Record<string, any> }>(listUrl, { fields });
      return mapB2BCompany(res);
    },
    () => {
      const newEntry: B2BCompany = { ...data, id: `b2b-${Date.now()}` };
      MOCK_B2B_COMPANIES.unshift(newEntry);
      return newEntry;
    },
  );
}

export async function updateB2BCompanyStatus(id: string, status: B2BCompany["status"], agreementUrl?: string): Promise<void> {
  return runSafe(async () => {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("B2BCompanies");
    const fields: Record<string, string> = { [B2B_COL.status]: status };
    if (agreementUrl) fields[B2B_COL.agreementUrl] = agreementUrl;
    await graphPatch(`${listUrl}/${id}`, { fields });
  });
}

export async function updateB2BCertificate(id: string, certCode: string, certIssuedAt: string): Promise<void> {
  return runSafe(async () => {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("B2BCompanies");
    await graphPatch(`${listUrl}/${id}`, {
      fields: {
        [B2B_COL.certCode]:     certCode,
        [B2B_COL.certIssuedAt]: certIssuedAt,
        [B2B_COL.status]:       "active",
      },
    });
  });
}

export async function getB2BCompanyByCertCode(certCode: string): Promise<B2BCompany | null> {
  return runSafe(async () => {
    const { graphGetSafe, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    // Try indexed filter first; if column not indexed SP returns 400 — catch and fall back to full scan
    const listUrl = await getSiteListUrlAsync("B2BCompanies");
    type B2BItem = { id: string; fields: Record<string, any> };
    let items: B2BItem[] | null = null;
    try {
      const filtered = await graphGetSafe<{ value: B2BItem[] }>(
        `${listUrl}?$expand=fields&$filter=fields/CertCode eq '${escapeOData(certCode)}'&$top=1`
      );
      items = filtered?.value ?? null;
    } catch {
      // Column not indexed — fall back to full scan (max 200 items)
    }
    if (!items?.length) {
      const all = await graphGetSafe<{ value: B2BItem[] }>(
        `${listUrl}?$expand=fields&$top=200`
      );
      items = (all?.value ?? []).filter(
        (i) => i.fields?.[B2B_COL.certCode] === certCode
      );
    }
    if (!items?.length) return null;
    return mapB2BCompany(items[0]);
  }, () => {
    // Mock fallback
    return MOCK_B2B_COMPANIES.find((c) => c.certCode === certCode) ?? null;
  });
}

// ============================================================
// Activity / Audit Log — "ActivityLog" SharePoint list
// ============================================================

function mapActivityLog(id: string, f: Record<string, any>): ActivityLog {
  const actorEmail = f[ACTLOG_COL.actorEmail] || f.Title || f.LinkTitle || "";
  const actorName = f[ACTLOG_COL.actorName] || (actorEmail ? actorEmail.split("@")[0] : undefined);
  const createdAt = f[ACTLOG_COL.createdAt] || f.Created || f.Modified || "";
  return {
    id: String(id),
    actorEmail,
    actorId: f[ACTLOG_COL.actorId] || undefined,
    actorName,
    actorRole: f[ACTLOG_COL.actorRole] || undefined,
    action: (f[ACTLOG_COL.action] || "other") as ActivityLog["action"],
    description: f[ACTLOG_COL.description] || "",
    targetId: f[ACTLOG_COL.targetId] || undefined,
    targetEmail: f[ACTLOG_COL.targetEmail] || undefined,
    targetName: f[ACTLOG_COL.targetName] || undefined,
    console: f[ACTLOG_COL.console] || undefined,
    ipAddress: f[ACTLOG_COL.ipAddress] || undefined,
    userAgent: f[ACTLOG_COL.userAgent] || undefined,
    createdAt,
  };
}

/**
 * Persist a single audit-log entry. Never throws — logging must not break the
 * action it records.
 */
export async function createActivityLog(entry: Omit<ActivityLog, "id">): Promise<void> {
  try {
    const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
    await graphPost(await getSiteListUrlAsync("ActivityLog"), {
      fields: {
        [ACTLOG_COL.actorEmail]: entry.actorEmail || "unknown",
        [ACTLOG_COL.actorId]: entry.actorId || "",
        [ACTLOG_COL.actorName]: entry.actorName || "",
        [ACTLOG_COL.actorRole]: entry.actorRole || "",
        [ACTLOG_COL.action]: entry.action,
        [ACTLOG_COL.description]: entry.description || "",
        [ACTLOG_COL.targetId]: entry.targetId || "",
        [ACTLOG_COL.targetEmail]: entry.targetEmail || "",
        [ACTLOG_COL.targetName]: entry.targetName || "",
        [ACTLOG_COL.console]: entry.console || "",
        [ACTLOG_COL.ipAddress]: entry.ipAddress || "",
        [ACTLOG_COL.userAgent]: (entry.userAgent || "").slice(0, 255),
        [ACTLOG_COL.createdAt]: entry.createdAt || new Date().toISOString(),
      },
    });
  } catch (err: any) {
    console.warn("[ActivityLog] failed to write entry:", err?.message || err);
  }
}

/**
 * Read audit-log entries, most-recent first. Optionally filter by a single
 * actor email and/or action type.
 */
export async function getActivityLogs(opts?: {
  actorEmail?: string;
  action?: string;
  limit?: number;
}): Promise<ActivityLog[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
    const top = Math.min(Math.max(opts?.limit ?? 500, 1), 2000);
    const baseUrl = await getSiteListUrlAsync("ActivityLog");

    const filters: string[] = [];
    if (opts?.actorEmail) {
      filters.push(`fields/${ACTLOG_COL.actorEmail} eq '${escapeOData(opts.actorEmail)}'`);
    }
    if (opts?.action) {
      filters.push(`fields/${ACTLOG_COL.action} eq '${escapeOData(opts.action)}'`);
    }
    const filterParam = filters.length > 0 ? `&$filter=${filters.join(" and ")}` : "";

    let items: Array<{ id: string; fields: Record<string, any> }> = [];
    try {
      const url = `${baseUrl}?$expand=fields&$orderby=fields/${ACTLOG_COL.createdAt} desc&$top=${top}${filterParam}`;
      const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
      items = res.value || [];
    } catch {
      // Fallback without orderby if non-indexed sorting is rejected by SharePoint
      const fallbackUrl = `${baseUrl}?$expand=fields&$top=${top}${filterParam}`;
      const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(fallbackUrl);
      items = res.value || [];
    }

    const mapped = items.map((it) => mapActivityLog(it.id, it.fields));
    mapped.sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta;
    });
    return mapped;
  }, () => []);
}

// ============================================================
// EmailTemplates
// ============================================================

export async function getEmailTemplateByKey(templateKey: string): Promise<import("@/types").EmailTemplate | null> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    let url = `${await getSiteListUrlAsync("EmailTemplates")}?$filter=fields/${TPL_COL.templateKey} eq '${templateKey}'&$expand=fields&$top=1`;
    let res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(url);
    if (!res.value.length) return null;
    const item = res.value[0];
    const f = item.fields;
    return {
      id: String(item.id),
      templateKey: String(f[TPL_COL.templateKey] || ""),
      subjectTemplate: String(f[TPL_COL.subjectTemplate] || ""),
      htmlBodyTemplate: String(f[TPL_COL.htmlBodyTemplate] || ""),
    };
  }, () => null);
}

export async function getAllEmailTemplates(): Promise<import("@/types").EmailTemplate[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(
      `${await getSiteListUrlAsync("EmailTemplates")}?$expand=fields`
    );
    return res.value.map((item) => ({
      id: String(item.id),
      templateKey: String(item.fields[TPL_COL.templateKey] || ""),
      subjectTemplate: String(item.fields[TPL_COL.subjectTemplate] || ""),
      htmlBodyTemplate: String(item.fields[TPL_COL.htmlBodyTemplate] || ""),
    }));
  }, () => []);
}

export async function createEmailTemplate(data: Omit<import("@/types").EmailTemplate, "id">): Promise<import("@/types").EmailTemplate> {
  return runSafe(async () => {
    const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
    const res = await graphPost<{ id: string }>(await getSiteListUrlAsync("EmailTemplates"), {
      fields: {
        [TPL_COL.templateKey]: data.templateKey,
        [TPL_COL.subjectTemplate]: data.subjectTemplate,
        [TPL_COL.htmlBodyTemplate]: data.htmlBodyTemplate,
      },
    });
    return { ...data, id: String(res.id) };
  });
}

export async function updateEmailTemplate(id: string, data: Partial<import("@/types").EmailTemplate>): Promise<void> {
  return runSafe(async () => {
    const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
    const fields: Record<string, any> = {};
    if (data.templateKey !== undefined) fields[TPL_COL.templateKey] = data.templateKey;
    if (data.subjectTemplate !== undefined) fields[TPL_COL.subjectTemplate] = data.subjectTemplate;
    if (data.htmlBodyTemplate !== undefined) fields[TPL_COL.htmlBodyTemplate] = data.htmlBodyTemplate;
    await graphPatch(`${await getSiteListUrlAsync("EmailTemplates")}/${id}/fields`, fields);
  });
}

export async function deleteEmailTemplate(id: string): Promise<void> {
  return runSafe(async () => {
    const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
    await graphDelete(`${await getSiteListUrlAsync("EmailTemplates")}/${id}`);
  });
}

// ============================================================
// Power BI Live Ledger Lists:
// - "SCCG Income" (b3e0d04e-7af4-4749-b610-2fcc109eb5e7)
// - "SCCG Expenses" (f3e0625a-5cab-4d1e-8988-877e9f725791)
// - "SCCG Expert Payment" (91c2654f-2a9d-449a-ab62-4eae89bb41c0)
// - "Expert Pannel and Career Coach" (5215b833-6053-4074-acef-f0e671fd4d79)
// ============================================================

export type SccgCustodianKey = "hasnain" | "rabiul" | "admin_hasnain";

export interface SccgCustodianInfo {
  key: SccgCustodianKey;
  siteUserId: string;
  title: string;
  email: string;
  gateways: string[];
  primaryGatewayLabel: string;
  accountDetails: string;
}

export const SCCG_CUSTODIANS: Record<SccgCustodianKey, SccgCustodianInfo> = {
  hasnain: {
    key: "hasnain",
    siteUserId: "10",
    title: "Muhammad Hasnain",
    email: "hasnain@mysccg.de",
    gateways: ["BD Bank Account", "Paypal"],
    primaryGatewayLabel: "PayPal & Bangladesh Bank (City Bank PLC)",
    accountDetails: "PayPal (mhasnainn@hotmail.com) & The City Bank PLC (A/C 2303620513001)",
  },
  rabiul: {
    key: "rabiul",
    siteUserId: "11",
    title: "Rabiul H Chowdhury",
    email: "rabiul@mysccg.de",
    gateways: ["Bkash"],
    primaryGatewayLabel: "bKash Merchant / Personal",
    accountDetails: "bKash (+880 1835-898287)",
  },
  admin_hasnain: {
    key: "admin_hasnain",
    siteUserId: "6",
    title: "Admin Hasnain",
    email: "mhasnainn@mtokons.onmicrosoft.com",
    gateways: ["BD Bank Account"],
    primaryGatewayLabel: "BD Bank Account (Admin)",
    accountDetails: "The City Bank PLC (Admin Ledger)",
  },
};

export function resolveCustodianFromLookupOrText(
  lookupId?: string | number | null,
  paidByText?: string | null,
  gatewayText?: string | null
): SccgCustodianInfo {
  const idStr = String(lookupId || "").trim();
  if (idStr === "11") return SCCG_CUSTODIANS.rabiul;
  if (idStr === "6") return SCCG_CUSTODIANS.admin_hasnain;
  if (idStr === "10") return SCCG_CUSTODIANS.hasnain;

  const text = `${paidByText || ""} ${gatewayText || ""}`.toLowerCase();
  if (text.includes("rabiul") || text.includes("bkash")) {
    return SCCG_CUSTODIANS.rabiul;
  }
  if (text.includes("admin hasnain") || text.includes("mtokons.onmicrosoft.com")) {
    return SCCG_CUSTODIANS.admin_hasnain;
  }
  return SCCG_CUSTODIANS.hasnain;
}

function parseSpFormattedNum(val: unknown): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (!val) return 0;
  const cleaned = String(val).replace(/[^0-9.-]/g, "");
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

export interface SccgIncomeRecord {
  id: string;
  title: string;
  incomeType: string;
  incomeDate: string;
  details: string;
  amountBdt: number;
  conversionRate: number;
  amountEur: number;
  gateway: "BD Bank Account" | "Paypal" | "Bkash" | string;
  receivedByLookupId: string;
  receivedByTitle: string;
  receivedByEmail: string;
  custodianKey: SccgCustodianKey;
  expertLookupId?: string;
  expertName?: string;
  expertSharePct: number;
  expertIncomeBdt: number;
  sccgIncomeBdt: number;
  expertAmountEur: number;
  sccgIncomeEur: number;
  comments?: string;
  clientId?: string;
  languageBatchNo?: string;
}

export interface SccgExpenseRecord {
  id: string;
  title: string;
  expenseType: string;
  expenseSubCategory?: string;
  expenseDate: string;
  details: string;
  amountEur: number;
  conversionRate: number;
  amountBdt: number;
  paidByText: string;
  paymentByLookupId: string;
  paymentByTitle: string;
  paymentByEmail: string;
  custodianKey: SccgCustodianKey;
  gateway: string;
  comments?: string;
}

export interface SccgLegacyExpertPaymentRecord {
  id: string;
  title: string;
  expertLookupId: string;
  expertName: string;
  serviceType: string;
  sessionId?: string;
  amountBdt: number;
  conversionRate: number;
  amountEur: number;
  paidByLookupId: string;
  paidByTitle: string;
  paidByEmail: string;
  custodianKey: SccgCustodianKey;
  createdAt: string;
}

export async function getExpertPanelLookupMap(): Promise<Map<string, string>> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("Expert Pannel and Career Coach");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(
      `${listUrl}?$expand=fields&$top=300`
    );
    const map = new Map<string, string>();
    for (const item of res.value || []) {
      const name = String(item.fields?.Title || item.fields?.LinkTitle || "").trim();
      if (name) map.set(String(item.id), name);
    }
    return map;
  }, () => new Map<string, string>());
}

export async function getSccgIncomeRecords(expertMap?: Map<string, string>): Promise<SccgIncomeRecord[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const eMap = expertMap || (await getExpertPanelLookupMap());
    const listUrl = await getSiteListUrlAsync("SCCG Income");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(
      `${listUrl}?$expand=fields&$top=999`
    );
    return (res.value || []).map((item) => {
      const f = item.fields || {};
      const amountBdt = parseSpFormattedNum(f.Amount);
      const conversionRate = parseSpFormattedNum(f.ConversionRate) || 125;
      const amountEur = parseSpFormattedNum(f.In_x002d_euro) || (conversionRate > 0 ? amountBdt / conversionRate : 0);
      const expertSharePct = typeof f.Expert_x0025_ === "number" ? f.Expert_x0025_ : parseSpFormattedNum(f.Expert_x0025_);
      const sccgIncomeBdt =
        f.SCCG_x0020_Income_x0020_in_x0020 !== undefined
          ? parseSpFormattedNum(f.SCCG_x0020_Income_x0020_in_x0020)
          : Math.round(amountBdt * (1 - (expertSharePct > 1 ? expertSharePct / 100 : expertSharePct)));
      const expertIncomeBdt =
        f.Expert_x0020_Income_x0020_in_x00 !== undefined
          ? parseSpFormattedNum(f.Expert_x0020_Income_x0020_in_x00)
          : Math.max(0, amountBdt - sccgIncomeBdt);
      const expertAmountEur = parseSpFormattedNum(f.Expert_x0020_Amount) || (conversionRate > 0 ? expertIncomeBdt / conversionRate : 0);
      const sccgIncomeEur = parseSpFormattedNum(f.SCCG_x0020_Income) || (conversionRate > 0 ? sccgIncomeBdt / conversionRate : 0);

      const gatewayRaw = String(f.Getway || "").trim();
      const custodian = resolveCustodianFromLookupOrText(f.ReceivedByLookupId, null, gatewayRaw);
      const gateway = gatewayRaw || (custodian.key === "rabiul" ? "Bkash" : "BD Bank Account");
      const expertLookupId = f.SCCGServiceProviderLookupId ? String(f.SCCGServiceProviderLookupId) : undefined;
      const expertName = expertLookupId ? eMap.get(expertLookupId) || `Expert #${expertLookupId}` : undefined;

      return {
        id: String(item.id),
        title: String(f.Title || f.Details || f.IncomeType || "Income"),
        incomeType: String(f.IncomeType || "Consultation Service"),
        incomeDate: String(f.IncomeDate || f.Created || new Date().toISOString()),
        details: String(f.Details || f.Title || ""),
        amountBdt,
        conversionRate,
        amountEur,
        gateway,
        receivedByLookupId: String(f.ReceivedByLookupId || custodian.siteUserId),
        receivedByTitle: custodian.title,
        receivedByEmail: custodian.email,
        custodianKey: custodian.key,
        expertLookupId,
        expertName,
        expertSharePct: expertSharePct > 1 ? expertSharePct / 100 : expertSharePct,
        expertIncomeBdt,
        sccgIncomeBdt,
        expertAmountEur,
        sccgIncomeEur,
        comments: f.Comments ? String(f.Comments) : undefined,
        clientId: f.ClientIDTemp ? String(f.ClientIDTemp) : f.ClientNameLookupId ? String(f.ClientNameLookupId) : undefined,
      };
    });
  }, () => []);
}

export async function createSccgIncomeRecord(input: {
  title?: string;
  incomeType: string;
  incomeDate: string;
  details: string;
  amountBdt: number;
  conversionRate: number;
  gateway: "BD Bank Account" | "Paypal" | "Bkash" | string;
  custodianKey: SccgCustodianKey;
  expertSharePct?: number;
  expertLookupId?: string;
  comments?: string;
  clientId?: string;
}): Promise<string | null> {
  return runSafe(async () => {
    const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("SCCG Income");
    const custodian = SCCG_CUSTODIANS[input.custodianKey] || SCCG_CUSTODIANS.hasnain;
    const expPct = typeof input.expertSharePct === "number"
      ? (input.expertSharePct > 1 ? input.expertSharePct / 100 : input.expertSharePct)
      : 0;
    const fields: Record<string, unknown> = {
      Title: input.title || input.details || input.incomeType,
      IncomeType: input.incomeType || "Consultation Service",
      IncomeDate: new Date(input.incomeDate || new Date().toISOString()).toISOString(),
      Details: input.details,
      Amount: Number(input.amountBdt) || 0,
      ConversionRate: Number(input.conversionRate) || 125,
      Getway: input.gateway,
      ReceivedByLookupId: Number(custodian.siteUserId),
      Expert_x0025_: expPct,
    };
    if (input.comments) fields.Comments = input.comments;
    if (input.clientId) fields.ClientIDTemp = input.clientId;
    if (input.expertLookupId && /^\d+$/.test(String(input.expertLookupId))) {
      fields.SCCGServiceProviderLookupId = Number(input.expertLookupId);
    }
    try {
      const res = await graphPost<{ id: string }>(listUrl, { fields });
      return String(res.id);
    } catch {
      const { ReceivedByLookupId: _unusedLookup, ...fallbackFields } = fields;
      const res = await graphPost<{ id: string }>(listUrl, { fields: fallbackFields });
      return String(res.id);
    }
  }, () => null);
}

export async function getSccgExpenseRecords(): Promise<SccgExpenseRecord[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("SCCG Expenses");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(
      `${listUrl}?$expand=fields&$top=999`
    );
    return (res.value || []).map((item) => {
      const f = item.fields || {};
      const amountEur = parseSpFormattedNum(f.Amount);
      const conversionRate = parseSpFormattedNum(f.ConversionRate) || 125;
      const amountBdt =
        f.Amount_x0020_In_x0020_BDT !== undefined
          ? parseSpFormattedNum(f.Amount_x0020_In_x0020_BDT)
          : Math.round(amountEur * conversionRate);
      const paidByText = String(f.Paidby || "").trim();
      const custodian = resolveCustodianFromLookupOrText(f.PaymentbyLookupId, paidByText, null);
      const gateway =
        custodian.key === "rabiul"
          ? "Bkash"
          : paidByText.toLowerCase().includes("paypal")
          ? "Paypal"
          : "PayPal / BD Bank";

      return {
        id: String(item.id),
        title: String(f.Title || f.Details || f.ExpenseType || "Expense"),
        expenseType: String(f.ExpenseType || "OPEX"),
        expenseSubCategory: f.ExpensesSubCategory ? String(f.ExpensesSubCategory) : undefined,
        expenseDate: String(f.ExpenseDate || f.Created || new Date().toISOString()),
        details: String(f.Details || f.Title || ""),
        amountEur,
        conversionRate,
        amountBdt,
        paidByText: paidByText || (custodian.key === "rabiul" ? "Rabiul" : "Hasnain"),
        paymentByLookupId: String(f.PaymentbyLookupId || custodian.siteUserId),
        paymentByTitle: custodian.title,
        paymentByEmail: custodian.email,
        custodianKey: custodian.key,
        gateway,
        comments: f.Comments ? String(f.Comments) : undefined,
      };
    });
  }, () => []);
}

export async function createSccgExpenseRecord(input: {
  title: string;
  expenseType: string;
  expenseSubCategory?: string;
  expenseDate: string;
  details: string;
  amountEur: number;
  conversionRate: number;
  custodianKey: SccgCustodianKey;
  comments?: string;
}): Promise<string | null> {
  return runSafe(async () => {
    const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
    const listUrl = await getSiteListUrlAsync("SCCG Expenses");
    const custodian = SCCG_CUSTODIANS[input.custodianKey] || SCCG_CUSTODIANS.hasnain;
    const fields: Record<string, unknown> = {
      Title: input.title || input.details || input.expenseType,
      ExpenseType: input.expenseType || "OPEX",
      ExpenseDate: new Date(input.expenseDate || new Date().toISOString()).toISOString(),
      Details: input.details || input.title,
      Amount: Number(input.amountEur) || 0,
      ConversionRate: Number(input.conversionRate) || 125,
      Paidby: custodian.key === "rabiul" ? "Rabiul" : "Hasnain",
      PaymentbyLookupId: Number(custodian.siteUserId),
    };
    if (input.expenseSubCategory) fields.ExpensesSubCategory = input.expenseSubCategory;
    if (input.comments) fields.Comments = input.comments;
    try {
      const res = await graphPost<{ id: string }>(listUrl, { fields });
      return String(res.id);
    } catch {
      const { PaymentbyLookupId: _unusedLookup, ...fallbackFields } = fields;
      const res = await graphPost<{ id: string }>(listUrl, { fields: fallbackFields });
      return String(res.id);
    }
  }, () => null);
}

export async function getSccgLegacyExpertPaymentRecords(
  expertMap?: Map<string, string>
): Promise<SccgLegacyExpertPaymentRecord[]> {
  return runSafe(async () => {
    const { graphGet, getSiteListUrlAsync } = await import("@/lib/graph");
    const eMap = expertMap || (await getExpertPanelLookupMap());
    const listUrl = await getSiteListUrlAsync("SCCG Expert Payment");
    const res = await graphGet<{ value: Array<{ id: string; fields: Record<string, any> }> }>(
      `${listUrl}?$expand=fields&$top=999`
    );
    return (res.value || []).map((item) => {
      const f = item.fields || {};
      const amountBdt = parseSpFormattedNum(f.SessionAmount);
      const conversionRate = parseSpFormattedNum(f.EuroConvertrate) || 130;
      const amountEur = parseSpFormattedNum(f.In_x0020_Euro) || (conversionRate > 0 ? amountBdt / conversionRate : 0);
      const custodian = resolveCustodianFromLookupOrText(f.PaidByLookupId, null, null);
      const expertLookupId = String(f.ExpertNameLookupId || "");
      const expertName = eMap.get(expertLookupId) || `Expert #${expertLookupId || item.id}`;
      return {
        id: String(item.id),
        title: String(f.Title || f.ServiceType || "Expert Payment"),
        expertLookupId,
        expertName,
        serviceType: String(f.ServiceType || "Consultation"),
        sessionId: f.SessionID ? String(f.SessionID) : undefined,
        amountBdt,
        conversionRate,
        amountEur,
        paidByLookupId: String(f.PaidByLookupId || custodian.siteUserId),
        paidByTitle: custodian.title,
        paidByEmail: custodian.email,
        custodianKey: custodian.key,
        createdAt: String(f.Created || new Date().toISOString()),
      };
    });
  }, () => []);
}

