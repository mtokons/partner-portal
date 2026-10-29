import { getAdminFirestore } from "@/lib/firebase-admin";
import type { WithdrawalRequest, WithdrawalStatus } from "@/types";

export async function getWithdrawalRequests(expertId?: string | string[]): Promise<WithdrawalRequest[]> {
  const db = getAdminFirestore();
  let query: FirebaseFirestore.Query = db.collection("withdrawalRequests");

  if (Array.isArray(expertId)) {
    const cleanIds = Array.from(new Set(expertId.map((id) => String(id || "").trim()).filter(Boolean)));
    if (cleanIds.length === 1) {
      query = query.where("expertId", "==", cleanIds[0]);
    } else if (cleanIds.length > 1) {
      query = query.where("expertId", "in", cleanIds.slice(0, 10));
    }
  } else if (expertId) {
    query = query.where("expertId", "==", expertId);
  }

  const snap = await query.get();

  const requests = snap.docs.map(doc => {
    const data = doc.data();
    const toIso = (val: any) => {
      if (!val) return undefined;
      if (typeof val === "string") return val;
      if (typeof val?.toDate === "function") return val.toDate().toISOString();
      if (typeof val?._seconds === "number") return new Date(val._seconds * 1000).toISOString();
      return String(val);
    };
    return {
      id: doc.id,
      expertId: String(data.expertId || ""),
      expertName: String(data.expertName || ""),
      amount: Number(data.amount || 0),
      currency: String(data.currency || "BDT") as "BDT" | "EUR",
      status: data.status,
      paymentMethodType: String(data.paymentMethodType || "bank_transfer") as "bank_transfer" | "ewallet",
      paymentMethodDetails: String(data.paymentMethodDetails || ""),
      notes: data.notes ? String(data.notes) : undefined,
      adminComment: data.adminComment ? String(data.adminComment) : undefined,
      paymentReference: data.paymentReference ? String(data.paymentReference) : undefined,
      processedBy: data.processedBy ? String(data.processedBy) : undefined,
      requestedAt: toIso(data.requestedAt) || new Date().toISOString(),
      processedAt: toIso(data.processedAt),
    } as WithdrawalRequest;
  });

  // Sort in memory to avoid requiring a composite index in Firestore
  return requests.sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime());
}

export async function createWithdrawalRequest(data: Omit<WithdrawalRequest, "id">): Promise<WithdrawalRequest> {
  const db = getAdminFirestore();
  const docRef = db.collection("withdrawalRequests").doc();
  
  const payload = {
    ...data,
    id: docRef.id,
  };

  await docRef.set(payload);
  
  return payload as WithdrawalRequest;
}

export async function updateWithdrawalRequestStatus(
  id: string,
  status: WithdrawalStatus,
  options?: {
    notes?: string;
    adminComment?: string;
    paymentReference?: string;
    amount?: number;
    currency?: "BDT" | "EUR";
    paymentMethodType?: "bank_transfer" | "ewallet";
    paymentMethodDetails?: string;
    processedBy?: string;
  }
): Promise<WithdrawalRequest> {
  const db = getAdminFirestore();
  const docRef = db.collection("withdrawalRequests").doc(id);
  const now = new Date().toISOString();

  const updates: Record<string, any> = {
    status,
    processedAt: now,
    updatedAt: now,
  };

  if (options?.notes !== undefined) updates.notes = options.notes;
  if (options?.adminComment !== undefined) updates.adminComment = options.adminComment;
  if (options?.paymentReference !== undefined) updates.paymentReference = options.paymentReference;
  if (options?.amount !== undefined && Number.isFinite(options.amount)) updates.amount = Number(options.amount);
  if (options?.currency !== undefined) updates.currency = options.currency;
  if (options?.paymentMethodType !== undefined) updates.paymentMethodType = options.paymentMethodType;
  if (options?.paymentMethodDetails !== undefined) updates.paymentMethodDetails = options.paymentMethodDetails;
  if (options?.processedBy !== undefined) updates.processedBy = options.processedBy;

  await docRef.update(updates);
  const updatedSnap = await docRef.get();
  const data = updatedSnap.data() || {};
  return {
    id: docRef.id,
    expertId: String(data.expertId || ""),
    expertName: String(data.expertName || ""),
    amount: Number(data.amount || 0),
    currency: String(data.currency || "BDT") as "BDT" | "EUR",
    status: data.status,
    paymentMethodType: String(data.paymentMethodType || "bank_transfer") as "bank_transfer" | "ewallet",
    paymentMethodDetails: String(data.paymentMethodDetails || ""),
    notes: data.notes ? String(data.notes) : undefined,
    adminComment: data.adminComment ? String(data.adminComment) : undefined,
    paymentReference: data.paymentReference ? String(data.paymentReference) : undefined,
    processedBy: data.processedBy ? String(data.processedBy) : undefined,
    requestedAt: String(data.requestedAt || now),
    processedAt: String(data.processedAt || now),
  } as WithdrawalRequest;
}

export async function updateExpertPaymentPreferences(expertId: string, methodType: string, methodDetails: string): Promise<void> {
  const db = getAdminFirestore();
  const userRef = db.collection("users").doc(expertId);
  
  await userRef.set({
    paymentMethodType: methodType,
    paymentMethodDetails: methodDetails,
    updatedAt: new Date().toISOString()
  }, { merge: true });
}
