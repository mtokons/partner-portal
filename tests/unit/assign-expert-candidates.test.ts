import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/permissions", () => ({ requirePermission: vi.fn() }));
vi.mock("@/lib/repository", () => ({ Repository: { experts: { getAll: vi.fn() } } }));
vi.mock("@/lib/email", () => ({ sendEmailViaGraph: vi.fn() }));
vi.mock("@/lib/audit-log", () => ({ writeAuditLog: vi.fn() }));
vi.mock("@/lib/sharepoint", () => ({
  getCandidates: vi.fn(),
  getCandidateServices: vi.fn(),
  createNotification: vi.fn(),
}));

import { fetchAssignExpertDataAction } from "@/app/(portal)/sccg/assign-expert/actions";
import { requirePermission } from "@/lib/permissions";
import { Repository } from "@/lib/repository";
import { getCandidates, getCandidateServices } from "@/lib/sharepoint";

describe("assignment candidate options", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(Repository.experts.getAll).mockResolvedValue([]);
  });

  it("includes every gallery candidate once regardless of registered services", async () => {
    vi.mocked(getCandidates).mockResolvedValue([
      { id: "no-service", fullName: "New Candidate" },
      { id: "training", fullName: "Training Candidate" },
      { id: "multiple", fullName: "Multiple Services" },
    ] as Awaited<ReturnType<typeof getCandidates>>);
    vi.mocked(getCandidateServices).mockImplementation(async (candidateId) => {
      if (candidateId === "no-service") return [];
      return (candidateId === "training"
        ? [{ serviceName: "Language Training", servicePricingId: "training", totalPrice: 100 }]
        : [
            { serviceName: "Student Visa", servicePricingId: "visa", totalPrice: 200 },
            { serviceName: "CV Review", servicePricingId: "cv", totalPrice: 50 },
          ]) as Awaited<ReturnType<typeof getCandidateServices>>;
    });

    const result = await fetchAssignExpertDataAction();

    expect(result.success).toBe(true);
    expect(requirePermission).toHaveBeenCalledWith("expert.assign");
    expect(result.data?.packages.map((candidate) => candidate.id)).toEqual([
      "no-service", "training", "multiple",
    ]);
    expect(result.data?.packages[0]).toMatchObject({ customerName: "New Candidate", packageName: "No registered service", totalAmount: 0 });
    expect(result.data?.packages[1]).toMatchObject({ packageName: "Language Training" });
    expect(result.data?.packages[2]).toMatchObject({ packageName: "Student Visa, CV Review", totalAmount: 250 });
  });

  it("does not load candidates when permission is denied", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new Error("Forbidden"));
    expect(await fetchAssignExpertDataAction()).toEqual({ success: false, error: "Forbidden" });
    expect(getCandidates).not.toHaveBeenCalled();
  });
});