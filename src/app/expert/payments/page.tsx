import { getEffectiveSession } from "@/lib/effective-user";
import { redirect } from "next/navigation";
import type { Expert, ExpertPayment, SessionUser } from "@/types";
import { getExpertPayments, getExpertById, getExpertByEmail, getSessionsByExpert, createExpert, DEFAULT_SESSION_RATE_BDT } from "@/lib/sharepoint";
import { getWithdrawalRequests } from "@/lib/withdrawals";
import { loadRate } from "@/lib/serverCurrency";
import { getAdminFirestore } from "@/lib/firebase-admin";
import PaymentsClient from "./PaymentsClient";

export const dynamic = "force-dynamic";

export default async function ExpertPaymentsPage() {
  const session = await getEffectiveSession();
  if (!session?.user) redirect("/expert-login");
  const user = session.user as SessionUser;

  // 1. Resolve expert profile, sessions, payments, withdrawal requests, and user preferences
  let [expert, sessions, rate, dbProfile] = await Promise.all([
    getExpertById(user.expertId || user.id),
    getSessionsByExpert(user.expertId || user.id, user.email, user.name),
    loadRate(),
    getAdminFirestore().collection("users").doc(user.id).get().then((s) => s.data()).catch(() => ({})),
  ]);

  if (!expert && user.email) {
    expert = await getExpertByEmail(user.email).catch(() => null);
  }

  if (!expert) {
    const fallbackExpert: Expert = {
      id: user.expertId || user.id,
      name: dbProfile?.displayName || user.name || "Expert",
      email: dbProfile?.email || user.email || "",
      phone: dbProfile?.phone || "",
      specialization: dbProfile?.specialization || "General",
      bio: "",
      status: "active",
      rating: 5,
      totalSessionsCompleted: 0,
      ratePerSession: 0,
      createdAt: new Date().toISOString(),
    };
    try {
      expert = await createExpert(fallbackExpert);
    } catch {
      expert = fallbackExpert;
    }
  }

  const HONORARIUM_PER_SESSION_BDT = expert.sessionRateBdt || DEFAULT_SESSION_RATE_BDT;

  const candidateIds = Array.from(new Set([user.id, user.expertId, expert.id].filter(Boolean) as string[]));

  const [paymentLists, withdrawalRequests] = await Promise.all([
    Promise.all(candidateIds.map((eid) => getExpertPayments(eid).catch(() => [] as ExpertPayment[]))),
    getWithdrawalRequests(candidateIds).catch(() => []),
  ]);

  const paymentMap = new Map<string, ExpertPayment>();
  for (const list of paymentLists) {
    for (const p of list) {
      paymentMap.set(p.id, p);
    }
  }

  // Synthesize honorarium records (at the expert's current rate) for completed sessions without an ExpertPayments record
  const recordedSessionIds = new Set(Array.from(paymentMap.values()).map((p) => String(p.sessionId)));
  const completedSessions = sessions.filter((s) => s.status === "completed");

  for (const s of completedSessions) {
    if (!recordedSessionIds.has(String(s.id))) {
      const completedDate = s.completedAt || s.scheduledAt || s.createdAt || new Date().toISOString();
      paymentMap.set(`session_hon_${s.id}`, {
        id: `session_hon_${s.id}`,
        expertId: expert.id,
        expertName: expert.name,
        sessionId: String(s.id),
        customerId: s.customerId || s.customerPackageId || "",
        customerName: s.customerName || "Candidate",
        partnerId: s.partnerId || "",
        amount: HONORARIUM_PER_SESSION_BDT,
        currency: "BDT",
        status: "approved",
        eligibleAt: completedDate,
        approvedAt: completedDate,
        notes: s.sessionTitle || `Session #${s.sessionNumber} Honorarium`,
        createdAt: completedDate,
      });
    }
  }

  // Fall back to the expert's rate when a recorded payment has no amount
  const allPayments = Array.from(paymentMap.values())
    .map((p) => ({
      ...p,
      amount: p.amount > 0 ? p.amount : HONORARIUM_PER_SESSION_BDT,
      currency: p.currency || "BDT",
    }))
    .sort((a, b) => {
      const timeA = new Date(a.eligibleAt || a.createdAt || 0).getTime();
      const timeB = new Date(b.eligibleAt || b.createdAt || 0).getTime();
      return timeB - timeA;
    });

  return (
    <PaymentsClient
      expert={expert}
      dbProfile={{
        paymentMethodType: dbProfile?.paymentMethodType || "",
        paymentMethodDetails: dbProfile?.paymentMethodDetails || "",
      }}
      payments={allPayments}
      completedSessions={completedSessions}
      allSessions={sessions}
      withdrawalRequests={withdrawalRequests}
      rate={rate || 1}
      honorariumRateBdt={HONORARIUM_PER_SESSION_BDT}
    />
  );
}
