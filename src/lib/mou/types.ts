export type MouStatus =
  | "draft"
  | "sent"
  | "changes-requested"
  | "executed"
  | "void";

export type MouBlock =
  | { type: "heading"; number?: string; text: string }
  | { type: "subheading"; number?: string; text: string }
  | { type: "minorheading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "bullets"; items: Array<string | { title: string; text: string }>; style?: "dot" | "check" | "letter" | "number" }
  | { type: "table"; headers: string[]; rows: string[][]; caption?: string; checkColumns?: number[] }
  | { type: "divider" };

export interface MouSection {
  id: string;
  blocks: MouBlock[];
}

export interface MouPartyDetails {
  legalName: string;
  shortName: string;
  addressLines: string;
  registrationLabel: string;
  registrationNumber: string;
  country: string;
  signatoryName: string;
  signatoryTitle: string;
  contactEmail: string;
  contactPhone?: string;
}

export interface MouCustomClause {
  title: string;
  body: string;
}

export interface MouTerms {
  partnershipTier: string;
  designation: string;
  territories: string;
  commissionPercent: number;
  effectiveDate: string;
  termYears: number;
  renewalYears: number;
  noticeDays: number;
  paymentDueDay: number;
  deferralPercent: number;
  disputeWindowDays: number;
  feedbackWorkingDays: string;
  nonCircumventionMonths: number;
  governingCourt: string;
}

export interface MouOptions {
  strategicInitiatives: boolean;
  strategicMarkets: string;
  responsibilityTable: boolean;
  partnerBenefits: boolean;
  offerLetterFees: boolean;
  latePaymentCharge: boolean;
  latePaymentPercent: number;
  commitmentDeposit: boolean;
  depositAmountEur: number;
  depositInstallments: number;
  depositIntervalDays: number;
  visaRefusalPolicy: boolean;
  brandReview: boolean;
  brandReviewMonths: number;
  kpiReview: boolean;
  gdprClause: boolean;
}

export interface MouFormData {
  templateId: string;
  partnerId?: string;
  partner: MouPartyDetails;
  sccgSignatoryName: string;
  sccgSignatoryTitle: string;
  terms: MouTerms;
  options: MouOptions;
  customClauses: MouCustomClause[];
}

export interface MouSignature {
  name: string;
  title: string;
  email?: string;
  signatureImage: string;
  stampImage?: string;
  method: "drawn" | "typed";
  signedAt: string;
  ip?: string;
  userAgent?: string;
  userId?: string;
  documentHash: string;
}

export interface MouHistoryEntry {
  at: string;
  by: string;
  action: string;
  note?: string;
}

export interface MouRevisionRequest {
  at: string;
  by: string;
  comment: string;
  version: number;
  resolvedAt?: string;
}

export interface PartnerMou extends MouFormData {
  id: string;
  mouNumber: string;
  verificationCode: string;
  reviewToken: string;
  templateName: string;
  title: string;
  status: MouStatus;
  version: number;
  sections: MouSection[];
  documentHash: string;
  sccgSignature?: MouSignature | null;
  partnerSignature?: MouSignature | null;
  revisionRequests: MouRevisionRequest[];
  history: MouHistoryEntry[];
  sentAt?: string;
  executedAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/** Client-safe MoU (review token stripped). */
export type PartnerMouView = Omit<PartnerMou, "reviewToken">;

export interface MouSignatureInput {
  name: string;
  title: string;
  signatureImage: string;
  stampImage?: string;
  method: "drawn" | "typed";
}
