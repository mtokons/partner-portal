"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/permissions";
import { isAdminEquivalent } from "@/lib/admin-guard";
import {
  getCandidates,
  getCandidateById,
  getPartnerById,
  getPartnerByEmail,
  createCandidate,
  createCandidateService,
  createCandidateTask,
  updateCandidate,
  advanceCandidateStatus,
  getCandidateServices,
  updateCandidateServiceStatus,
  updateCandidateService,
  deleteCandidateServiceById,
  deleteCandidate,
} from "@/lib/sharepoint";
import { canTransitionTo, formatStatusLabel } from "@/lib/engine/candidate-workflow";
import { calculateFinancialSplit } from "@/lib/engine/financial-split";
import { autoInsertCandidateTasks } from "@/lib/engine/candidate-tasks";
import { generatePartnerCandidateId } from "@/lib/sccg-id";
import { triggerFlow } from "@/lib/powerautomate";
import { sendEmailViaGraph } from "@/lib/email";
import type { Candidate, CandidateService, WorkflowCategory, PartnerMargin, CandidatePaymentStatus } from "@/types";
import crypto from "crypto";

export async function deleteCandidateAction(
  candidateId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requirePermission("candidate.create");
    const candidate = await getCandidateById(candidateId);
    if (!candidate) return { success: false, error: "Candidate not found" };

    const roles = (user.roles || [user.role]) as string[];
    if (!isAdminEquivalent(roles)) {
      const partner = await getPartnerByEmail(user.email!);
      if (!partner || candidate.partnerId !== partner.id) {
        return { success: false, error: "Unauthorized" };
      }
    }

    await deleteCandidate(candidateId);

    revalidatePath("/partner/candidates");
    revalidatePath("/sccg/candidates");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to delete candidate" };
  }
}

export async function getPartnerCandidatesAction(): Promise<Candidate[]> {
  const user = await requirePermission("candidate.view.own");
  const partner = await getPartnerByEmail(user.email!);
  if (!partner) return [];
  return getCandidates(partner.id);
}

export async function updateCandidateAction(
  candidateId: string,
  data: Partial<Candidate>
): Promise<{ success: boolean } | { error: string }> {
  try {
    const user = await requirePermission("candidate.create");
    const partner = await getPartnerByEmail(user.email!);
    if (!partner) return { error: "Partner not found" };

    const cand = await getCandidateById(candidateId);
    if (!cand || cand.partnerId !== partner.id) {
      return { error: "Candidate not found or unauthorized" };
    }

    await updateCandidate(candidateId, data);
    revalidatePath("/partner/candidates");
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Update failed" };
  }
}

export async function searchCandidatesAction(
  query: string
): Promise<Candidate[]> {
  const user = await requirePermission("candidate.view.own");
  const partner = await getPartnerByEmail(user.email!);
  if (!partner) return [];
  if (!query.trim()) return [];
  const all = await getCandidates(partner.id);
  const q = query.toLowerCase();
  return all
    .filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        (c.sccgId && c.sccgId.toLowerCase().includes(q)) ||
        c.email.toLowerCase().includes(q)
    )
    .slice(0, 10);
}

/**
 * Check for duplicate candidates across ALL partners (global check).
 * Returns matches by email, name+DOB combo, or passport/nationalId.
 * Does NOT reveal which partner owns the candidate.
 */
export async function checkDuplicateCandidateAction(data: {
  fullName: string;
  email: string;
  dateOfBirth: string;
  passportNumber?: string;
  nationalId?: string;
}): Promise<{
  hasDuplicates: boolean;
  matches: Array<{
    id: string;
    sccgId: string;
    fullName: string;
    matchReason: string;
    isOwnCandidate: boolean;
    workflowCategory: string;
  }>;
}> {
  const user = await requirePermission("candidate.view.own");
  const partner = await getPartnerByEmail(user.email!);
  if (!partner) return { hasDuplicates: false, matches: [] };

  // Fetch ALL candidates globally (no partner filter)
  const allCandidates = await getCandidates();
  const matches: Array<{
    id: string;
    sccgId: string;
    fullName: string;
    matchReason: string;
    isOwnCandidate: boolean;
    workflowCategory: string;
  }> = [];

  const seen = new Set<string>();
  const emailLower = data.email.toLowerCase().trim();
  const nameLower = data.fullName.toLowerCase().trim();

  for (const c of allCandidates) {
    if (seen.has(c.id)) continue;
    const reasons: string[] = [];

    // Email match
    if (emailLower && c.email.toLowerCase().trim() === emailLower) {
      reasons.push("Same email address");
    }

    // Name + DOB match
    if (
      nameLower &&
      data.dateOfBirth &&
      c.fullName.toLowerCase().trim() === nameLower &&
      c.dateOfBirth === data.dateOfBirth
    ) {
      reasons.push("Same name and date of birth");
    }

    // Passport match
    if (
      data.passportNumber &&
      c.passportNumber &&
      c.passportNumber.toLowerCase() === data.passportNumber.toLowerCase()
    ) {
      reasons.push("Same passport number");
    }

    // National ID match
    if (
      data.nationalId &&
      c.nationalId &&
      c.nationalId.toLowerCase() === data.nationalId.toLowerCase()
    ) {
      reasons.push("Same national ID");
    }

    if (reasons.length > 0) {
      seen.add(c.id);
      matches.push({
        id: c.id,
        sccgId: c.sccgId,
        fullName: c.fullName,
        matchReason: reasons.join("; "),
        isOwnCandidate: c.partnerId === partner.id,
        workflowCategory: c.workflowCategory,
      });
    }
  }

  return { hasDuplicates: matches.length > 0, matches };
}

/**
 * Check for institutional duplicate — checks if an institution name
 * already exists as a candidate across all partners globally.
 * Returns sanitized result (no partner info revealed).
 */
export async function checkInstitutionalDuplicateAction(
  institutionName: string
): Promise<{
  isDuplicate: boolean;
  message?: string;
}> {
  const user = await requirePermission("candidate.view.own");
  if (!institutionName.trim()) return { isDuplicate: false };

  const allCandidates = await getCandidates();
  const nameLower = institutionName.toLowerCase().trim();

  const match = allCandidates.find(
    (c) => c.fullName.toLowerCase().trim() === nameLower
  );

  if (match) {
    const partner = await getPartnerByEmail(user.email!);
    if (match.partnerId === partner?.id) {
      return {
        isDuplicate: true,
        message: `"${match.fullName}" is already registered under your account (${match.sccgId}).`,
      };
    }
    return {
      isDuplicate: true,
      message: `"${match.fullName}" is already a valued member of Global SCCG. Please contact support if you need assistance.`,
    };
  }

  return { isDuplicate: false };
}

/**
 * Get candidate services with transaction/payment details for a candidate.
 */
export async function getCandidateOrdersAction(candidateId: string): Promise<{
  services: CandidateService[];
  candidate: Candidate | null;
}> {
  const user = await requirePermission("candidate.view.own");
  const partner = await getPartnerByEmail(user.email!);
  if (!partner) return { services: [], candidate: null };

  const candidate = await getCandidateById(candidateId);
  if (!candidate) return { services: [], candidate: null };

  // Partner isolation
  const roles = (user.roles || [user.role]) as string[];
  if (!isAdminEquivalent(roles) && candidate.partnerId !== partner.id) {
    return { services: [], candidate: null };
  }

  const services = await getCandidateServices(candidateId);
  return { services, candidate };
}

export interface WizardCandidateInput {
  partnerId?: string;
  selectedPartnerId?: string;
  workflowCategory?: WorkflowCategory;
  candidateType?: string;
  fullName?: string;
  firstName?: string;
  lastName?: string;
  dateOfBirth?: string;
  email?: string;
  phone?: string;
  address?: string;
  passportNumber?: string;
  nationalId?: string;
  nationality?: string;
  country?: string;
  germanLevel?: string;
  profession?: string;
  cvFileUrl?: string;
  personalInfo?: {
    fullName: string;
    dateOfBirth: string;
    email: string;
    phone: string;
    address?: string;
    passportNumber?: string;
    nationalId?: string;
    nationality: string;
    country: string;
    candidateType?: string;
    workflowCategory: WorkflowCategory;
  };
  uploadedDocuments?: Array<{ documentType: string; fileUrl: string; fileName: string }>;
  selectedServices?: {
    servicePricingId: string;
    serviceName: string;
    packageType?: "all-inclusive" | "premium-bundle" | "add-on";
    basePrice: number;
    quantity: number;
    initialPaymentAmount?: number;
    workflowCategory?: string;
  }[];
  services?: {
    servicePricingId: string;
    serviceName: string;
    packageType?: "all-inclusive" | "premium-bundle" | "add-on";
    basePrice: number;
    quantity: number;
    initialPaymentAmount?: number;
    workflowCategory?: string;
  }[];
  partnerMarginPercentage?: PartnerMargin;
  discountType?: "percent" | "fixed";
  discountValue?: number;
  paymentOption: "pay-now" | "pay-later";
  paymentPlan?: "full" | "deposit" | "custom";
  paidAmount?: number;
  paymentNote?: string;
  paymentMethod?: string;
  paymentReference?: string;
  paymentDate?: string;
}

export async function finalizeRegistrationAction(
  state: WizardCandidateInput
): Promise<{
  success?: boolean;
  candidateId?: string;
  submissionId?: string;
  serviceOrderId?: string;
  paymentStatus?: string;
  error?: string;
}> {
  try {
    const user = await requirePermission("candidate.create");
    const roles = (user.roles || [user.role]) as string[];
    const isPrivileged = isAdminEquivalent(roles);
    let partner = null;
    let partnerId: string;

    const requestedPartnerId = state.selectedPartnerId || state.partnerId || "SCCG-DIRECT";

    if (isPrivileged) {
      partnerId = requestedPartnerId;
      if (partnerId !== "SCCG-DIRECT") {
        partner = await getPartnerById(partnerId);
        if (!partner || partner.status !== "active") {
          return { success: false, error: "Selected partner is not active or does not exist" };
        }
      }
    } else {
      partner = await getPartnerByEmail(user.email!);
      if (!partner || partner.status !== "active") {
        return { success: false, error: "Active partner account not found" };
      }
      partnerId = partner.id;
    }

    const pInfo = state.personalInfo;
    const workflowCategory = pInfo?.workflowCategory || state.workflowCategory || "Training & Language";
    const fullName =
      pInfo?.fullName ||
      state.fullName ||
      `${state.firstName || ""} ${state.lastName || ""}`.trim();
    const dateOfBirth = pInfo?.dateOfBirth || state.dateOfBirth || "";
    const email = pInfo?.email || state.email || "";
    const phone = pInfo?.phone || state.phone || "";
    const address = pInfo?.address || state.address;
    const passportNumber = pInfo?.passportNumber || state.passportNumber;
    const nationalId = pInfo?.nationalId || state.nationalId;
    const nationality = pInfo?.nationality || state.nationality || "";
    const country = pInfo?.country || state.country || nationality;
    const candidateType = pInfo?.candidateType || state.candidateType || state.profession;

    const isDirectSale = partnerId === "SCCG-DIRECT";
    const partnerCode = isDirectSale ? "SCCG" : (partner?.partnerCode || "PART");
    const marginPercentage: PartnerMargin = isDirectSale
      ? (0 as unknown as PartnerMargin)
      : (partner?.marginPercentage ??
          state.partnerMarginPercentage ??
          15);

    const servicesList = state.services || state.selectedServices || [];

    const split = calculateFinancialSplit({
      services: servicesList.map((s) => ({
        servicePricingId: s.servicePricingId,
        serviceName: s.serviceName,
        basePrice: s.basePrice,
        quantity: s.quantity,
        initialPaymentAmount: s.initialPaymentAmount,
      })),
      partnerMarginPercentage: marginPercentage,
      discountType: state.discountType,
      discountValue: state.discountValue,
    });

    const sccgId = await generatePartnerCandidateId(partnerCode, workflowCategory);
    const submissionId = crypto.randomUUID();

    const effectivePaidEur =
      state.paymentOption === "pay-now"
        ? state.paidAmount !== undefined
          ? state.paidAmount
          : split.depositAmount
        : 0;

    const paymentStatus: CandidatePaymentStatus =
      state.paymentOption === "pay-now" && effectivePaidEur > 0
        ? effectivePaidEur >= split.totalServiceFee && split.totalServiceFee > 0
          ? "fully-paid"
          : "deposit-paid"
        : "pending";

    // Build structured notes JSON with discount & payment ledger entry
    const notesPayload: Record<string, any> = {
      subtotalEur: split.subtotal,
      discountType: split.discountType,
      discountValue: split.discountValue,
      discountAmountEur: split.discountAmount,
      paidAmountEur: effectivePaidEur,
      payments:
        state.paymentOption === "pay-now" && effectivePaidEur > 0
          ? [
              {
                id: `PAY-${Date.now()}`,
                amountEur: effectivePaidEur,
                method: state.paymentMethod || "Bank Transfer",
                reference: state.paymentReference || "",
                plan: state.paymentPlan || "deposit",
                note: state.paymentNote || "",
                recordedAt: new Date().toISOString(),
                recordedBy: user.email || user.id,
              },
            ]
          : [],
    };

    const candidate = await createCandidate({
      sccgId,
      submissionId,
      partnerId,
      partnerName: isDirectSale ? "SCCG Direct" : (partner?.company || partner?.name),
      workflowCategory,
      candidateType,
      currentStatus: "REGISTERED",
      fullName,
      dateOfBirth,
      email,
      phone,
      address,
      passportNumber,
      nationalId,
      nationality,
      country,
      totalServiceFee: split.totalServiceFee,
      sccgShare: split.sccgShare,
      partnerShare: split.partnerShare,
      depositAmount:
        state.paymentOption === "pay-now" && effectivePaidEur > 0
          ? effectivePaidEur
          : split.depositAmount,
      marginPercentage,
      paymentStatus,
      paymentMethod: state.paymentMethod,
      paymentReference: state.paymentReference,
      notes: JSON.stringify(notesPayload),
      createdBy: user.id,
      createdAt: new Date().toISOString(),
      submittedAt: new Date().toISOString(),
    });

    // Distribute discount proportionally across line items if discount was applied
    const discountRatio = split.subtotal > 0 ? split.totalServiceFee / split.subtotal : 1;

    // Create services
    for (const svc of servicesList) {
      const discountedUnit = Math.round(svc.basePrice * discountRatio * 100) / 100;
      const discountedTotal = Math.round(svc.basePrice * svc.quantity * discountRatio * 100) / 100;
      await createCandidateService({
        candidateId: candidate.id,
        servicePricingId: svc.servicePricingId,
        serviceName: svc.serviceName,
        packageType: svc.packageType || "all-inclusive",
        workflowCategory: (svc.workflowCategory as WorkflowCategory) || workflowCategory,
        basePrice: discountedUnit,
        quantity: svc.quantity,
        totalPrice: discountedTotal,
        createdAt: new Date().toISOString(),
      });
    }

    // Auto-insert tasks for REGISTERED status
    await autoInsertCandidateTasks(candidate, user.id, createCandidateTask);

    // Auto-create user account for candidate (deduplication by email)
    let tempPassword: string | undefined;
    try {
      if (email) {
        const { ensureCandidateUserAccount } = await import("@/lib/candidate-user");
        const partnerDisplayName = isDirectSale ? "SCCG Career Lab Germany" : (partner?.company || partner?.name || "SCCG Partner");
        const accountResult = await ensureCandidateUserAccount({
          email,
          fullName,
          phone,
          partnerId,
          partnerName: partnerDisplayName,
          sccgId,
        });
        if (accountResult.tempPassword) {
          tempPassword = accountResult.tempPassword;
        }
      }
    } catch {
      // User account creation is non-blocking
    }

    // Send welcome email with portal login credentials to candidate
    try {
      if (email) {
        const { sendEmailViaGraph, buildCandidateLoginEmail } = await import("@/lib/email");
        const partnerDisplayName = isDirectSale ? "SCCG Career Lab Germany" : (partner?.company || partner?.name || "SCCG Partner");
        const rawPortalUrl = process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_APP_URL;
        const portalUrl =
          rawPortalUrl && !rawPortalUrl.includes("localhost") && !rawPortalUrl.includes("127.0.0.1")
            ? rawPortalUrl.replace(/\/$/, "")
            : "https://portal.mysccg.de";
        const emailData = buildCandidateLoginEmail({
          candidateName: fullName,
          sccgId,
          email,
          tempPassword,
          partnerName: partnerDisplayName,
          workflowCategory,
          loginUrl: `${portalUrl}/login`,
          totalServiceFee: split.totalServiceFee,
        });
        await sendEmailViaGraph({
          to: email,
          toName: fullName,
          subject: emailData.subject,
          htmlBody: emailData.htmlBody,
          cc: [{ email: "info@mysccg.de", name: "SCCG" }],
          bcc: [{ email: "admin@mysccg.de" }, { email: "portal@mysccg.de" }],
        });
      }
    } catch {
      // Email sending is non-blocking — don't fail registration
    }

    // Fire webhook
    await triggerFlow("candidate-registered", {
      candidateId: candidate.id,
      sccgId,
      fullName,
      partnerId,
      workflowCategory,
    });

    revalidatePath("/partner/candidates");
    revalidatePath("/admin/candidates");
    revalidatePath("/sccg/candidates");

    return {
      success: true,
      candidateId: candidate.id,
      submissionId,
      serviceOrderId: submissionId,
      paymentStatus,
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Registration failed" };
  }
}

export async function advanceCandidateStatusAction(
  candidateId: string,
  nextStatus: string,
  comment?: string
): Promise<{ error: string } | undefined> {
  try {
    const user = await requirePermission("candidate.status.advance");
    const candidate = await getCandidateById(candidateId);
    if (!candidate) return { error: "Candidate not found" };

    // Partner ownership check (admins bypass)
    const roles = (user.roles || [user.role]) as string[];
    if (!isAdminEquivalent(roles)) {
      const partner = await getPartnerByEmail(user.email!);
      if (!partner || candidate.partnerId !== partner.id) {
        return { error: "Unauthorized: candidate belongs to another partner" };
      }
    }

    if (
      !canTransitionTo(
        candidate.workflowCategory,
        candidate.currentStatus as string,
        nextStatus
      )
    ) {
      return {
        error: `Cannot transition from ${candidate.currentStatus} to ${nextStatus}`,
      };
    }

    // Payment gate: cannot complete final steps without full payment
    const completionStatuses = ["COMPLETED", "TRAINING_FINISHED", "VISA_GRANTED", "CARD_ISSUED"];
    if (completionStatuses.includes(nextStatus) && !candidate.serviceUnlocked) {
      if (candidate.paymentStatus !== "fully-paid") {
        return {
          error: "Cannot complete this step: full payment is required. Current payment status: " +
            (candidate.paymentStatus || "pending"),
        };
      }
    }

    await advanceCandidateStatus(candidateId, nextStatus as Candidate["currentStatus"]);

    const updated = { ...candidate, currentStatus: nextStatus as Candidate["currentStatus"] };
    await autoInsertCandidateTasks(updated, user.id, createCandidateTask);

    await triggerFlow("candidate-status-changed", {
      candidateId,
      from: candidate.currentStatus,
      to: nextStatus,
      workflowCategory: candidate.workflowCategory,
    });

    // Send email notifications to candidate and partner
    const fromLabel = formatStatusLabel(candidate.currentStatus as string);
    const toLabel = formatStatusLabel(nextStatus);
    const statusEmailHtml = buildStatusChangeEmailHtml({
      candidateName: candidate.fullName,
      sccgId: candidate.sccgId,
      workflowCategory: candidate.workflowCategory,
      fromStatus: fromLabel,
      toStatus: toLabel,
      comment,
    });

    // Email to candidate
    if (candidate.email) {
      sendEmailViaGraph({
        to: candidate.email,
        toName: candidate.fullName,
        subject: `SCCG — Status Update: ${toLabel}`,
        htmlBody: statusEmailHtml,
        cc: [{ email: "info@mysccg.de", name: "SCCG" }],
        bcc: [{ email: "admin@mysccg.de" }, { email: "portal@mysccg.de" }],
      }).catch(() => {/* best-effort */});
    }

    // Email to the acting user (partner/admin/staff)
    if (user.email) {
      sendEmailViaGraph({
        to: user.email,
        toName: user.name || user.email,
        subject: `SCCG — Candidate ${candidate.fullName} moved to: ${toLabel}`,
        htmlBody: statusEmailHtml,
      }).catch(() => {/* best-effort */});
    }

    // Always notify the candidate's owning partner (e.g. when admin/staff advances the status)
    if (candidate.partnerId) {
      try {
        const owningPartner = await getPartnerById(candidate.partnerId);
        if (owningPartner?.email && owningPartner.email !== user.email) {
          sendEmailViaGraph({
            to: owningPartner.email,
            toName: owningPartner.name || owningPartner.email,
            subject: `SCCG — Candidate ${candidate.fullName} moved to: ${toLabel}`,
            htmlBody: statusEmailHtml,
          }).catch(() => {/* best-effort */});
        }
      } catch {/* best-effort */}
    }

    revalidatePath(`/partner/candidates/${candidateId}`);
    revalidatePath("/partner/candidates");
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Status advance failed" };
  }
}

/**
 * Advance the status of an individual candidate service (per-service workflow).
 */
export async function advanceServiceStatusAction(
  serviceId: string,
  candidateId: string,
  workflowCategory: string,
  currentStatus: string,
  nextStatus: string,
  comment?: string
): Promise<{ error: string } | undefined> {
  try {
    const user = await requirePermission("candidate.status.advance");
    const candidate = await getCandidateById(candidateId);
    if (!candidate) return { error: "Candidate not found" };

    // Partner ownership check (admins bypass)
    const roles = (user.roles || [user.role]) as string[];
    if (!isAdminEquivalent(roles)) {
      const partner = await getPartnerByEmail(user.email!);
      if (!partner || candidate.partnerId !== partner.id) {
        return { error: "Unauthorized: candidate belongs to another partner" };
      }
    }

    if (!canTransitionTo(workflowCategory as WorkflowCategory, currentStatus, nextStatus)) {
      return { error: `Cannot transition from ${currentStatus} to ${nextStatus}` };
    }

    await updateCandidateServiceStatus(serviceId, nextStatus);

    // Send email notifications
    const fromLabel = formatStatusLabel(currentStatus);
    const toLabel = formatStatusLabel(nextStatus);
    const statusEmailHtml = buildStatusChangeEmailHtml({
      candidateName: candidate.fullName,
      sccgId: candidate.sccgId,
      workflowCategory: workflowCategory as WorkflowCategory,
      fromStatus: fromLabel,
      toStatus: toLabel,
      comment,
    });

    if (candidate.email) {
      sendEmailViaGraph({
        to: candidate.email,
        toName: candidate.fullName,
        subject: `SCCG — Service Status Update: ${toLabel}`,
        htmlBody: statusEmailHtml,
        cc: [{ email: "info@mysccg.de", name: "SCCG" }],
        bcc: [{ email: "admin@mysccg.de" }, { email: "faria@mysccg.de" }, { email: "portal@mysccg.de" }],
      }).catch(() => {/* best-effort */});
    }

    // Email to the acting user (partner/admin/staff)
    if (user.email) {
      sendEmailViaGraph({
        to: user.email,
        toName: user.name || user.email,
        subject: `SCCG — Candidate ${candidate.fullName} service moved to: ${toLabel}`,
        htmlBody: statusEmailHtml,
      }).catch(() => {/* best-effort */});
    }

    // Always notify the candidate's owning partner
    if (candidate.partnerId) {
      try {
        const owningPartner = await getPartnerById(candidate.partnerId);
        if (owningPartner?.email && owningPartner.email !== user.email) {
          sendEmailViaGraph({
            to: owningPartner.email,
            toName: owningPartner.name || owningPartner.email,
            subject: `SCCG — Candidate ${candidate.fullName} service moved to: ${toLabel}`,
            htmlBody: statusEmailHtml,
          }).catch(() => {/* best-effort */});
        }
      } catch {/* best-effort */}
    }

    revalidatePath(`/partner/candidates/${candidateId}`);
    revalidatePath("/partner/candidates");
    revalidatePath(`/admin/candidates/${candidateId}`);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Service status advance failed" };
  }
}

export async function rerunFinancialSplitAction(
  candidateId: string,
  newServices: {
    servicePricingId: string;
    serviceName: string;
    packageType: "all-inclusive" | "premium-bundle" | "add-on";
    basePrice: number;
    quantity: number;
  }[],
  partnerMarginPercentage: PartnerMargin
): Promise<{ error: string } | undefined> {
  try {
    const user = await requirePermission("candidate.create");
    const candidate = await getCandidateById(candidateId);
    if (!candidate) return { error: "Candidate not found" };

    const roles = (user.roles || [user.role]) as string[];
    let effectiveMargin = partnerMarginPercentage;
    if (!isAdminEquivalent(roles)) {
      const partner = await getPartnerByEmail(user.email!);
      if (!partner || partner.status !== "active" || candidate.partnerId !== partner.id) {
        return { error: "Unauthorized: candidate belongs to another partner" };
      }
      effectiveMargin = partner.marginPercentage || partnerMarginPercentage;
    }

    const { deleteCandidateServices } = await import("@/lib/sharepoint");

    const split = calculateFinancialSplit({
      services: newServices.map((s) => ({
        servicePricingId: s.servicePricingId,
        serviceName: s.serviceName,
        basePrice: s.basePrice,
        quantity: s.quantity,
      })),
      partnerMarginPercentage: effectiveMargin,
    });

    await deleteCandidateServices(candidateId);
    for (const svc of newServices) {
      await createCandidateService({
        candidateId,
        servicePricingId: svc.servicePricingId,
        serviceName: svc.serviceName,
        packageType: svc.packageType,
        basePrice: svc.basePrice,
        quantity: svc.quantity,
        totalPrice: svc.basePrice * svc.quantity,
        createdAt: new Date().toISOString(),
      });
    }

    await updateCandidate(candidateId, {
      totalServiceFee: split.totalServiceFee,
      sccgShare: split.sccgShare,
      partnerShare: split.partnerShare,
      depositAmount: split.depositAmount,
      marginPercentage: effectiveMargin,
    });

    revalidatePath(`/partner/candidates/${candidateId}`);
    revalidatePath(`/sccg/candidates/${candidateId}`);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Recalculation failed" };
  }
}

export async function buyAdditionalServicesAction(
  candidateId: string,
  services: {
    servicePricingId: string;
    serviceName: string;
    packageType: "all-inclusive" | "premium-bundle" | "add-on";
    basePrice: number;
    quantity: number;
  }[]
): Promise<{ success: boolean; orderId?: string; error?: string }> {
  try {
    const user = await requirePermission("candidate.create");
    const roles = (user.roles || [user.role]) as string[];
    
    const candidate = await getCandidateById(candidateId);
    if (!candidate) {
      return { success: false, error: "Candidate not found" };
    }

    let partner = null;
    const partnerId = candidate.partnerId;
    const isDirectSale = partnerId === "SCCG-DIRECT";

    if (!isAdminEquivalent(roles)) {
      const currentPartner = await getPartnerByEmail(user.email!);
      if (!currentPartner || candidate.partnerId !== currentPartner.id) {
        return { success: false, error: "Candidate not found or unauthorized" };
      }
      partner = currentPartner;
    } else {
      if (!isDirectSale) {
        partner = await getPartnerById(partnerId);
        if (!partner) return { success: false, error: "Candidate's partner not found" };
      }
    }

    // Get existing services
    const existingServices = await getCandidateServices(candidateId);

    // Create the new candidate service records
    for (const svc of services) {
      await createCandidateService({
        candidateId,
        servicePricingId: svc.servicePricingId,
        serviceName: svc.serviceName,
        packageType: svc.packageType,
        basePrice: svc.basePrice,
        quantity: svc.quantity,
        totalPrice: svc.basePrice * svc.quantity,
        createdAt: new Date().toISOString(),
      });
    }

    // Calculate financial split strictly for the NEW services using the PARTNER's current margin
    const margin = isDirectSale ? 0 : (partner?.marginPercentage || 15);
    const split = calculateFinancialSplit({
      services: services.map((s) => ({
        servicePricingId: s.servicePricingId,
        serviceName: s.serviceName,
        basePrice: s.basePrice,
        quantity: s.quantity,
      })),
      partnerMarginPercentage: margin as any,
    });

    // Update candidate details by adding the new splits to the existing totals
    await updateCandidate(candidateId, {
      totalServiceFee: (candidate.totalServiceFee || 0) + split.totalServiceFee,
      sccgShare: (candidate.sccgShare || 0) + split.sccgShare,
      partnerShare: (candidate.partnerShare || 0) + split.partnerShare,
      depositAmount: (candidate.depositAmount || 0) + split.depositAmount,
    });

    // Create a new Sales Order
    const { createSalesOrder, createSalesOrderItem } = await import("@/lib/sharepoint");
    const timestamp = Date.now().toString().slice(-6);
    const orderNumber = `SO-${candidate.sccgId || candidate.id}-${timestamp}`;

    // Total sales amount for the newly bought services (basePrice * quantity)
    // The price is inclusive of partner commission, so we do NOT add the margin on top.
    const newlyBoughtTotal = services.reduce((acc, s) => {
      return acc + (s.basePrice * s.quantity);
    }, 0);

    const salesOrder = await createSalesOrder({
      orderNumber,
      salesOfferId: "direct",
      offerNumber: "direct",
      partnerId: isDirectSale ? "SCCG-DIRECT" : partner!.id,
      partnerName: isDirectSale ? "SCCG Direct" : partner!.name,
      clientId: candidate.sccgId || candidate.id,
      clientName: candidate.fullName,
      clientEmail: candidate.email,
      status: "pending",
      totalAmount: newlyBoughtTotal,
      notes: `Additional services purchased for candidate ${candidate.fullName} (${candidate.sccgId})`,
      createdBy: user.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // Create Sales Order Items
    for (const svc of services) {
      await createSalesOrderItem({
        salesOrderId: salesOrder.id,
        productId: svc.servicePricingId,
        productName: svc.serviceName,
        quantity: svc.quantity,
        unitPrice: svc.basePrice,
        totalPrice: svc.basePrice * svc.quantity,
      });
    }

    // Send confirmation email to client if they are buying directly from SCCG
    if (isDirectSale && candidate.email) {
      const { sendEmailViaGraph } = await import("@/lib/email");
      const serviceListHtml = services.map(s => `<li>${s.quantity}x <strong>${s.serviceName}</strong> — €${(s.basePrice * s.quantity).toFixed(2)}</li>`).join("");
      const htmlBody = `
        <div style="font-family: sans-serif; color: #333;">
          <h2 style="color: #0F4C81;">Order Confirmation</h2>
          <p>Dear ${candidate.fullName},</p>
          <p>Thank you for your purchase. We have successfully processed your order for the following services:</p>
          <ul>${serviceListHtml}</ul>
          <p><strong>Total Amount:</strong> €${newlyBoughtTotal.toFixed(2)}</p>
          <p>Your order number is <strong>${orderNumber}</strong>.</p>
          <p>If you have any questions, please contact our support team.</p>
          <br/>
          <p>Best regards,<br/>SCCG Team</p>
        </div>
      `;

      await sendEmailViaGraph({
        to: candidate.email,
        toName: candidate.fullName,
        subject: `SCCG — Order Confirmation ${orderNumber}`,
        htmlBody,
        cc: [{ email: "info@mysccg.de", name: "SCCG" }]
      }).catch(console.error); // Best effort email sending
    }

    revalidatePath(`/partner/candidates/${candidateId}`);
    revalidatePath("/partner/finance");

    return { success: true, orderId: salesOrder.id };
  } catch (err: any) {
    console.error("buyAdditionalServicesAction error:", err);
    return { success: false, error: err.message || "Failed to buy services" };
  }
}

export async function getCandidateDocumentsAction(
  candidateId: string,
  candidateName: string
): Promise<{ success: boolean; data?: any[]; error?: string }> {
  try {
    await requirePermission("candidate.view.own");
    const { listCandidateDocuments } = await import("@/lib/candidate-documents");
    const items = await listCandidateDocuments(candidateId, candidateName);
    return { success: true, data: items };
  } catch (err: any) {
    console.error("getCandidateDocumentsAction error:", err);
    return { success: false, error: err.message || "Failed to load documents" };
  }
}

export async function setCandidateSpecialApprovalAction(
  candidateId: string,
  unlocked: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requirePermission("candidate.create");
    const roles = (user.roles || [user.role]) as string[];
    if (!isAdminEquivalent(roles)) {
      return { success: false, error: "Only admin/staff can grant Special Approval" };
    }
    const candidate = await getCandidateById(candidateId);
    if (!candidate) return { success: false, error: "Candidate not found" };

    await updateCandidate(candidateId, { serviceUnlocked: unlocked });

    try {
      const { writeAuditLog } = await import("@/lib/audit-log");
      await writeAuditLog({
        action: unlocked ? "candidate.special_approval.grant" : "candidate.special_approval.revoke",
        actorId: user.id,
        actorEmail: user.email || "",
        targetId: candidateId,
        targetType: "candidate",
        after: { serviceUnlocked: unlocked, sccgId: candidate.sccgId },
      });
    } catch {/* audit is best-effort */}

    revalidatePath(`/partner/candidates/${candidateId}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to update approval" };
  }
}

export async function deleteCandidateDocumentAction(
  candidateId: string,
  candidateName: string,
  driveItemId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await requirePermission("candidate.create");
    const { getGraphClient, resolveSiteId } = await import("@/lib/graph");
    const client = await getGraphClient();
    const siteId = await resolveSiteId();

    const url = `/sites/${siteId}/drive/items/${driveItemId}`;
    await client.api(url).delete();

    revalidatePath(`/partner/candidates/${candidateId}`);

    return { success: true };
  } catch (err: any) {
    console.error("deleteCandidateDocumentAction error:", err);
    return { success: false, error: err.message || "Failed to delete document" };
  }
}

export async function updateCandidateFinanceAction(
  candidateId: string,
  financialData: {
    totalServiceFee?: number;
    depositAmount?: number;
    partnerShare?: number;
    sccgShare?: number;
    dueDate?: string;
    payoutStatus?: string;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requirePermission("candidate.create");
    const partner = await getPartnerByEmail(user.email!);
    if (!partner) return { success: false, error: "Partner not found" };

    const candidate = await getCandidateById(candidateId);
    if (!candidate || candidate.partnerId !== partner.id) {
      return { success: false, error: "Candidate not found or unauthorized" };
    }

    const updates: Partial<Candidate> = {};
    if (financialData.totalServiceFee !== undefined) {
      updates.totalServiceFee = financialData.totalServiceFee;
    }
    if (financialData.depositAmount !== undefined) {
      updates.depositAmount = financialData.depositAmount;
    }
    if (financialData.partnerShare !== undefined) {
      updates.partnerShare = financialData.partnerShare;
    }
    if (financialData.sccgShare !== undefined) {
      updates.sccgShare = financialData.sccgShare;
    }

    const total = financialData.totalServiceFee !== undefined ? financialData.totalServiceFee : candidate.totalServiceFee;
    const deposit = financialData.depositAmount !== undefined ? financialData.depositAmount : candidate.depositAmount;

    if (deposit >= total && total > 0) {
      updates.paymentStatus = "fully-paid";
    } else if (deposit > 0) {
      updates.paymentStatus = "deposit-paid";
    } else {
      updates.paymentStatus = "pending";
    }

    // Load existing notes to safely append/update due date & payout status
    let notesObj: Record<string, any> = {};
    try {
      if (candidate.notes && candidate.notes.trim().startsWith("{")) {
        notesObj = JSON.parse(candidate.notes);
      } else {
        notesObj = { customNotes: candidate.notes || "" };
      }
    } catch {
      notesObj = { customNotes: candidate.notes || "" };
    }

    if (financialData.dueDate !== undefined) {
      notesObj.dueDate = financialData.dueDate;
    }
    if (financialData.payoutStatus !== undefined) {
      notesObj.payoutStatus = financialData.payoutStatus;
    }

    updates.notes = JSON.stringify(notesObj);

    await updateCandidate(candidateId, updates);

    revalidatePath(`/partner/candidates/${candidateId}`);
    revalidatePath("/partner/finance");

    return { success: true };
  } catch (err: any) {
    console.error("updateCandidateFinanceAction error:", err);
    return { success: false, error: err.message || "Failed to update financial ledger" };
  }
}

/**
 * Add a new service order to an EXISTING candidate (no duplicate candidate creation).
 * This is the "Register a Service" flow for existing candidates.
 */
export interface AddServiceOrderPayload {
  candidateId?: string;
  workflowCategory: WorkflowCategory;
  selectedServices?: {
    servicePricingId: string;
    serviceName: string;
    packageType?: "all-inclusive" | "premium-bundle" | "add-on";
    basePrice: number;
    quantity: number;
    initialPaymentAmount?: number;
    workflowCategory?: string;
  }[];
  services?: {
    servicePricingId: string;
    serviceName: string;
    packageType?: "all-inclusive" | "premium-bundle" | "add-on";
    basePrice: number;
    quantity: number;
    initialPaymentAmount?: number;
    workflowCategory?: string;
  }[];
  partnerMarginPercentage?: PartnerMargin;
  discountType?: "percent" | "fixed";
  discountValue?: number;
  paymentOption: "pay-now" | "pay-later";
  paymentPlan?: "full" | "deposit" | "custom";
  paidAmount?: number;
  paymentNote?: string;
  paymentMethod?: string;
  paymentReference?: string;
  paymentDate?: string;
  selectedPartnerId?: string;
  personalInfoUpdates?: Partial<{
    fullName: string;
    email: string;
    phone: string;
    address: string;
    nationality: string;
    country: string;
    passportNumber: string;
    nationalId: string;
  }>;
}

export async function addServiceOrderAction(
  candidateIdOrInput: string | AddServiceOrderPayload,
  maybeInput?: AddServiceOrderPayload
): Promise<{
  success?: boolean;
  candidateId?: string;
  submissionId?: string;
  serviceOrderId?: string;
  paymentStatus?: string;
  error?: string;
}> {
  try {
    const candidateId =
      typeof candidateIdOrInput === "string"
        ? candidateIdOrInput
        : candidateIdOrInput.candidateId || "";
    const input: AddServiceOrderPayload =
      typeof candidateIdOrInput === "string"
        ? (maybeInput as AddServiceOrderPayload)
        : candidateIdOrInput;

    if (!candidateId) {
      return { success: false, error: "Candidate ID is required" };
    }

    const user = await requirePermission("candidate.create");
    const roles = (user.roles || [user.role]) as string[];
    const isPrivileged = isAdminEquivalent(roles);

    const candidate = await getCandidateById(candidateId);
    if (!candidate) return { success: false, error: "Candidate not found" };

    let partner = null;
    if (!isPrivileged) {
      partner = await getPartnerByEmail(user.email!);
      if (!partner) return { success: false, error: "Partner not found" };
      if (candidate.partnerId !== partner.id) {
        return { success: false, error: "Unauthorized" };
      }
    } else {
      const targetPartnerId = input.selectedPartnerId || candidate.partnerId;
      if (targetPartnerId && targetPartnerId !== "SCCG-DIRECT") {
        partner = await getPartnerById(targetPartnerId);
      }
    }

    // Optionally update personal info if changed
    if (input.personalInfoUpdates && Object.keys(input.personalInfoUpdates).length > 0) {
      await updateCandidate(candidateId, input.personalInfoUpdates);
    }

    const isDirectSale =
      input.selectedPartnerId === "SCCG-DIRECT" ||
      (!partner && candidate.partnerId === "SCCG-DIRECT");

    const effectiveMargin: PartnerMargin = isDirectSale
      ? (0 as unknown as PartnerMargin)
      : (partner?.marginPercentage ??
          input.partnerMarginPercentage ??
          candidate.marginPercentage ??
          15);

    const servicesList = input.services || input.selectedServices || [];

    const split = calculateFinancialSplit({
      services: servicesList.map((s) => ({
        servicePricingId: s.servicePricingId,
        serviceName: s.serviceName,
        basePrice: s.basePrice,
        quantity: s.quantity,
        initialPaymentAmount: s.initialPaymentAmount,
      })),
      partnerMarginPercentage: effectiveMargin,
      discountType: input.discountType,
      discountValue: input.discountValue,
    });

    const submissionId = crypto.randomUUID();
    const discountRatio = split.subtotal > 0 ? split.totalServiceFee / split.subtotal : 1;

    // Create new service records with workflowCategory and discounted price
    for (const svc of servicesList) {
      const discountedUnit = Math.round(svc.basePrice * discountRatio * 100) / 100;
      const discountedTotal = Math.round(svc.basePrice * svc.quantity * discountRatio * 100) / 100;
      await createCandidateService({
        candidateId,
        servicePricingId: svc.servicePricingId,
        serviceName: svc.serviceName,
        packageType: svc.packageType || "all-inclusive",
        workflowCategory: (svc.workflowCategory as WorkflowCategory) || input.workflowCategory,
        basePrice: discountedUnit,
        quantity: svc.quantity,
        totalPrice: discountedTotal,
        createdAt: new Date().toISOString(),
      });
    }

    const newTotalFee = Math.round(((candidate.totalServiceFee || 0) + split.totalServiceFee) * 100) / 100;
    const newSccgShare = Math.round(((candidate.sccgShare || 0) + split.sccgShare) * 100) / 100;
    const newPartnerShare = Math.round(((candidate.partnerShare || 0) + split.partnerShare) * 100) / 100;

    const effectivePaidNow =
      input.paymentOption === "pay-now"
        ? input.paidAmount !== undefined
          ? input.paidAmount
          : split.depositAmount
        : 0;

    const newDepositAmount =
      input.paymentOption === "pay-now" && effectivePaidNow > 0
        ? Math.round(((candidate.depositAmount || 0) + effectivePaidNow) * 100) / 100
        : Math.round(((candidate.depositAmount || 0) + split.depositAmount) * 100) / 100;

    // Update notes JSON with discount and payment history
    let notesObj: Record<string, any> = {};
    try {
      if (candidate.notes && candidate.notes.trim().startsWith("{")) {
        notesObj = JSON.parse(candidate.notes);
      } else if (candidate.notes) {
        notesObj = { customNotes: candidate.notes };
      }
    } catch {
      notesObj = { customNotes: candidate.notes || "" };
    }

    const prevPaid = Number(notesObj.paidAmountEur ?? 0);
    const cumulativePaid = Math.round((prevPaid + effectivePaidNow) * 100) / 100;
    notesObj.paidAmountEur = cumulativePaid;

    if (split.discountAmount > 0) {
      notesObj.discountAmountEur = Math.round(((Number(notesObj.discountAmountEur) || 0) + split.discountAmount) * 100) / 100;
      notesObj.lastDiscount = {
        type: split.discountType,
        value: split.discountValue,
        amountEur: split.discountAmount,
        appliedAt: new Date().toISOString(),
      };
    }

    if (input.paymentOption === "pay-now" && effectivePaidNow > 0) {
      const existingPayments = Array.isArray(notesObj.payments) ? notesObj.payments : [];
      existingPayments.push({
        id: `PAY-${Date.now()}`,
        amountEur: effectivePaidNow,
        method: input.paymentMethod || "Bank Transfer",
        reference: input.paymentReference || "",
        plan: input.paymentPlan || "deposit",
        note: input.paymentNote || "",
        recordedAt: new Date().toISOString(),
        recordedBy: user.email || user.id,
      });
      notesObj.payments = existingPayments;
    }

    let nextPaymentStatus: CandidatePaymentStatus = candidate.paymentStatus || "pending";
    if (input.paymentOption === "pay-now" && effectivePaidNow > 0) {
      nextPaymentStatus =
        cumulativePaid >= newTotalFee && newTotalFee > 0 ? "fully-paid" : "deposit-paid";
    }

    // Update candidate totals and payment fields
    await updateCandidate(candidateId, {
      totalServiceFee: newTotalFee,
      sccgShare: newSccgShare,
      partnerShare: newPartnerShare,
      depositAmount: newDepositAmount,
      paymentStatus: nextPaymentStatus,
      ...(input.paymentOption === "pay-now" && input.paymentMethod
        ? {
            paymentMethod: input.paymentMethod,
            paymentReference: input.paymentReference,
          }
        : {}),
      notes: JSON.stringify(notesObj),
    });

    // Fire webhook
    await triggerFlow("candidate-registered", {
      candidateId,
      sccgId: candidate.sccgId,
      fullName: candidate.fullName,
      partnerId: partner?.id || candidate.partnerId || "SCCG-DIRECT",
      workflowCategory: input.workflowCategory,
      newServicesCount: servicesList.length,
    });

    // Notify the candidate by email that new service(s) were added
    try {
      const candidateEmail = input.personalInfoUpdates?.email || candidate.email;
      if (candidateEmail) {
        const { sendEmailViaGraph, buildServiceAddedEmail } = await import("@/lib/email");
        const rawPortalUrl = process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_APP_URL;
        const portalUrl =
          rawPortalUrl && !rawPortalUrl.includes("localhost") && !rawPortalUrl.includes("127.0.0.1")
            ? rawPortalUrl.replace(/\/$/, "")
            : "https://portal.mysccg.de";
        const partnerDisplayName =
          partner?.company || partner?.name || candidate.partnerName || "SCCG Career Lab Germany";
        const emailData = buildServiceAddedEmail({
          candidateName: input.personalInfoUpdates?.fullName || candidate.fullName,
          sccgId: candidate.sccgId,
          partnerName: partnerDisplayName,
          services: servicesList.map((s) => ({
            serviceName: s.serviceName,
            quantity: s.quantity,
            totalPrice: Math.round(s.basePrice * s.quantity * discountRatio * 100) / 100,
          })),
          addedAmount: split.totalServiceFee,
          newTotal: newTotalFee,
          loginUrl: `${portalUrl}/login`,
        });
        await sendEmailViaGraph({
          to: candidateEmail,
          toName: input.personalInfoUpdates?.fullName || candidate.fullName,
          subject: emailData.subject,
          htmlBody: emailData.htmlBody,
        });
      }
    } catch {
      // Email sending is non-blocking — don't fail the service order
    }

    revalidatePath(`/partner/candidates/${candidateId}`);
    revalidatePath(`/sccg/candidates/${candidateId}`);
    revalidatePath("/partner/candidates");
    revalidatePath("/sccg/candidates");

    return {
      success: true,
      candidateId,
      submissionId,
      serviceOrderId: submissionId,
      paymentStatus: nextPaymentStatus,
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to add service order" };
  }
}

// ── Email Template for Status Change ──

function buildStatusChangeEmailHtml(data: {
  candidateName: string;
  sccgId: string;
  workflowCategory: string;
  fromStatus: string;
  toStatus: string;
  comment?: string;
}): string {
  const commentBlock = data.comment
    ? `<div style="margin: 20px 0; padding: 16px; background: #f8fafc; border-left: 4px solid #2563eb; border-radius: 0 8px 8px 0;">
        <p style="margin: 0 0 6px; font-size: 12px; font-weight: 600; color: #2563eb; text-transform: uppercase; letter-spacing: 0.05em;">Notes from your advisor</p>
        <p style="margin: 0; color: #334155; font-style: italic;">&ldquo;${data.comment}&rdquo;</p>
      </div>`
    : "";
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <div style="background: linear-gradient(135deg, #0a1628, #1a2a4a); padding: 32px; border-radius: 12px 12px 0 0;">
        <h1 style="color: #ffffff; margin: 0; font-size: 24px;">Workflow Status Update</h1>
        <p style="color: #94a3b8; margin: 8px 0 0;">SCCG Partner Portal</p>
      </div>
      <div style="background: #ffffff; padding: 32px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 12px 12px;">
        <p>Dear <strong>${data.candidateName}</strong>,</p>
        <p>Your application status has been updated:</p>
        <table style="width: 100%; margin: 20px 0; border-collapse: collapse;">
          <tr><td style="padding: 8px 0; color: #64748b;">Candidate ID</td><td style="padding: 8px 0; font-weight: bold;">${data.sccgId}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748b;">Workflow</td><td style="padding: 8px 0;">${data.workflowCategory}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748b;">Previous Status</td><td style="padding: 8px 0;">${data.fromStatus}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748b;">New Status</td><td style="padding: 8px 0; font-weight: bold; color: #2563eb;">${data.toStatus}</td></tr>
        </table>
        ${commentBlock}
        <div style="text-align: center; margin: 24px 0;">
          <a href="https://portal.mysccg.de/login" style="display: inline-block; background: linear-gradient(135deg, #2563eb, #1d4ed8); color: #ffffff; padding: 12px 28px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 14px;">Open SCCG Portal →</a>
          <p style="font-size: 12px; color: #64748b; margin-top: 8px;">Direct link: <a href="https://portal.mysccg.de/login" style="color: #2563eb;">https://portal.mysccg.de/login</a></p>
        </div>
        <p>If you have any questions, please contact your partner or reach us at <a href="mailto:info@mysccg.de">info@mysccg.de</a>.</p>
        <p style="color: #64748b; font-size: 13px; margin-top: 24px;">— SCCG Portal Team</p>
      </div>
    </div>
  `;
}

/**
 * Record a payment received for a candidate.
 * Stores payment history in the candidate's notes JSON and updates paymentStatus.
 * The depositAmount field on the candidate remains as the REQUIRED deposit (unchanged).
 * The "paid so far" amount is stored in notes.paidAmountEur.
 */
export async function recordPaymentAction(data: {
  candidateId: string;
  serviceId?: string;
  amountEur: number;
  isInitialPayment: boolean;
  paymentMethod?: string;
  paymentNote?: string;
}): Promise<
  | { newPaidAmount: number; newPaymentStatus: CandidatePaymentStatus }
  | { error: string }
> {
  try {
    const user = await requirePermission("candidate.create");
    const candidate = await getCandidateById(data.candidateId);
    if (!candidate) return { error: "Candidate not found" };

    const roles = (user.roles || [user.role]) as string[];
    if (!isAdminEquivalent(roles)) {
      const partner = await getPartnerByEmail(user.email!);
      if (!partner || candidate.partnerId !== partner.id) {
        return { error: "Unauthorized" };
      }
    }

    if (data.amountEur <= 0) return { error: "Amount must be greater than 0" };

    // Parse existing notes to get payment history
    let notesObj: Record<string, unknown> = {};
    try {
      if (candidate.notes?.trim().startsWith("{")) {
        notesObj = JSON.parse(candidate.notes);
      } else {
        notesObj = { customNotes: candidate.notes || "" };
      }
    } catch {
      notesObj = { customNotes: candidate.notes || "" };
    }

    const existingPaid = (notesObj.paidAmountEur as number) || 0;
    const newPaidAmount = Math.round((existingPaid + data.amountEur) * 100) / 100;

    const payments = (notesObj.payments as Array<unknown>) || [];
    payments.push({
      amount: data.amountEur,
      date: new Date().toISOString(),
      method: data.paymentMethod || "Bank Transfer",
      note: data.paymentNote || (data.isInitialPayment ? "Initial payment" : "Payment"),
      recordedBy: user.email || user.id,
      serviceId: data.serviceId,
    });

    notesObj.paidAmountEur = newPaidAmount;
    notesObj.payments = payments;

    // Determine payment status based on cumulative paid vs thresholds
    let newPaymentStatus: CandidatePaymentStatus;
    if (newPaidAmount >= candidate.totalServiceFee) {
      newPaymentStatus = "fully-paid";
    } else if (newPaidAmount >= candidate.depositAmount) {
      newPaymentStatus = "deposit-paid";
    } else if (newPaidAmount > 0) {
      // Any payment recorded unlocks the workflow (deposit-paid semantics)
      newPaymentStatus = "deposit-paid";
    } else {
      newPaymentStatus = "pending";
    }

    await updateCandidate(data.candidateId, {
      paymentStatus: newPaymentStatus,
      notes: JSON.stringify(notesObj),
    });

    revalidatePath(`/partner/candidates/${data.candidateId}`);
    revalidatePath(`/sccg/candidates/${data.candidateId}`);
    revalidatePath("/partner/candidates");
    revalidatePath("/sccg/candidates");

    return { newPaidAmount, newPaymentStatus };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Payment recording failed" };
  }
}

async function recalculateCandidateFinancialsFromServices(candidateId: string, candidate: Candidate) {
  const remainingServices = await getCandidateServices(candidateId);
  const effectiveMargin = (candidate.marginPercentage || 15) as PartnerMargin;

  // Use each service's totalPrice directly so any service-level discounts/custom edits are preserved
  const totalServiceFee =
    Math.round(remainingServices.reduce((sum, s) => sum + (Number(s.totalPrice) || 0), 0) * 100) / 100;
  const partnerShare = Math.round(totalServiceFee * (effectiveMargin / 100) * 100) / 100;
  const sccgShare = Math.round((totalServiceFee - partnerShare) * 100) / 100;
  const depositAmount = Math.round(totalServiceFee * 0.5 * 100) / 100;

  let paidAmountEur = 0;
  try {
    if (candidate.notes?.trim().startsWith("{")) {
      const notesObj = JSON.parse(candidate.notes);
      paidAmountEur = Number(notesObj.paidAmountEur) || 0;
    }
  } catch {
    // ignore
  }

  let paymentStatus: CandidatePaymentStatus = "pending";
  if (totalServiceFee > 0 && paidAmountEur >= totalServiceFee) {
    paymentStatus = "fully-paid";
  } else if (paidAmountEur > 0) {
    paymentStatus = "deposit-paid";
  }

  await updateCandidate(candidateId, {
    totalServiceFee,
    partnerShare,
    sccgShare,
    depositAmount,
    paymentStatus,
  });

  revalidatePath(`/partner/candidates/${candidateId}`);
  revalidatePath(`/sccg/candidates/${candidateId}`);
  revalidatePath(`/admin/candidates/${candidateId}`);
  revalidatePath("/partner/candidates");
  revalidatePath("/sccg/candidates");
}

export async function updateRegisteredServiceAction(data: {
  candidateId: string;
  serviceId: string;
  serviceName: string;
  packageType: "all-inclusive" | "premium-bundle" | "add-on";
  workflowCategory?: WorkflowCategory;
  quantity: number;
  basePrice: number;
  totalPrice?: number;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requirePermission("candidate.create");
    const candidate = await getCandidateById(data.candidateId);
    if (!candidate) return { success: false, error: "Candidate not found" };

    const roles = (user.roles || [user.role]) as string[];
    if (!isAdminEquivalent(roles)) {
      const partner = await getPartnerByEmail(user.email!);
      if (!partner || candidate.partnerId !== partner.id) {
        return { success: false, error: "Unauthorized" };
      }
    }

    const qty = Math.max(1, Number(data.quantity) || 1);
    const base = Math.max(0, Number(data.basePrice) || 0);
    const total =
      data.totalPrice !== undefined && !isNaN(Number(data.totalPrice))
        ? Math.max(0, Math.round(Number(data.totalPrice) * 100) / 100)
        : Math.round(base * qty * 100) / 100;

    await updateCandidateService(data.serviceId, {
      serviceName: data.serviceName.trim(),
      packageType: data.packageType,
      workflowCategory: data.workflowCategory,
      quantity: qty,
      basePrice: base,
      totalPrice: total,
    });

    await recalculateCandidateFinancialsFromServices(data.candidateId, candidate);
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to update service",
    };
  }
}

export async function deleteRegisteredServiceAction(
  candidateId: string,
  serviceId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requirePermission("candidate.create");
    const candidate = await getCandidateById(candidateId);
    if (!candidate) return { success: false, error: "Candidate not found" };

    const roles = (user.roles || [user.role]) as string[];
    if (!isAdminEquivalent(roles)) {
      const partner = await getPartnerByEmail(user.email!);
      if (!partner || candidate.partnerId !== partner.id) {
        return { success: false, error: "Unauthorized" };
      }
    }

    await deleteCandidateServiceById(serviceId);
    await recalculateCandidateFinancialsFromServices(candidateId, candidate);
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to delete service",
    };
  }
}
