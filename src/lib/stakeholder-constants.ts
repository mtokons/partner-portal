/** Shared (non server-only) constants for the Job & Ausbildung stakeholder segment. */

export const SECTOR_VOCABULARY = [
  "IT", "Nursing/Healthcare", "Elderly Care", "Mechatronics/Engineering",
  "Hospitality/Gastronomy", "Construction", "Logistics", "Retail", "Automotive", "Other",
] as const;

export const STAKEHOLDER_STATUS_OPTIONS = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "requirement-received", label: "Requirement Received" },
  { value: "matched", label: "Matched" },
  { value: "onboarded", label: "Onboarded" },
  { value: "not-interested", label: "Not Interested" },
] as const;

export const STAKEHOLDER_SEGMENT_OPTIONS = [
  { value: "job", label: "Job" },
  { value: "ausbildung", label: "Ausbildung" },
  { value: "both", label: "Job & Ausbildung" },
] as const;
