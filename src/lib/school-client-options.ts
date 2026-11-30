import { getSchoolStudents } from "@/lib/firestore-services";
import { getCandidates, getClients } from "@/lib/sharepoint";
import type { ExistingClientOption } from "@/components/school/StudentPaymentEnrollmentModal";

export async function loadSchoolExistingClients(): Promise<ExistingClientOption[]> {
  const [candidates, clients, students] = await Promise.all([
    getCandidates().catch(() => []),
    getClients().catch(() => []),
    getSchoolStudents().catch(() => []),
  ]);

  const existingClientsMap = new Map<string, ExistingClientOption>();

  for (const c of candidates) {
    const email = (c.email || "").trim().toLowerCase();
    const name = (c.fullName || "").trim();
    if (!name && !email) continue;
    const key = email || c.id;
    const rawStatus = String(c.paymentStatus || "");
    const isPaid =
      rawStatus === "deposit-paid" ||
      rawStatus === "fully-paid" ||
      rawStatus === "paid";
    existingClientsMap.set(key, {
      id: c.id,
      candidateId: c.id,
      name: name || email,
      email: c.email || "",
      phone: c.phone || "",
      source: "Candidate",
      paymentStatus: isPaid ? "paid" : "pending",
      details: c.sccgId
        ? `ID: ${c.sccgId} · ${isPaid ? "Paid" : "Pending"}`
        : isPaid
        ? "Paid in Candidate Gallery"
        : c.currentStatus || "Candidate",
    });
  }

  for (const cl of clients) {
    const email = (cl.email || "").trim().toLowerCase();
    const name = (cl.name || "").trim();
    if (!name && !email) continue;
    const key = email || cl.id;
    if (!existingClientsMap.has(key)) {
      existingClientsMap.set(key, {
        id: cl.id,
        name: name || email,
        email: cl.email || "",
        phone: cl.phone || "",
        source: "Client",
        details: cl.company ? `Company: ${cl.company}` : "Client",
      });
    }
  }

  for (const st of students) {
    const email = (st.email || "").trim().toLowerCase();
    const name = (st.fullName || st.name || "").trim();
    if (!name && !email) continue;
    const key = email || st.id;
    if (!existingClientsMap.has(key)) {
      existingClientsMap.set(key, {
        id: st.id,
        name: name || email,
        email: st.email || "",
        phone: (st.phone as string) || (st.mobileNumber as string) || "",
        source: "User",
        details: st.sccgId ? `ID: ${st.sccgId}` : "Portal User",
      });
    }
  }

  return Array.from(existingClientsMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
}
