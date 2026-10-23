import "server-only";
import type { JobFairStakeholder, StakeholderSegment, StakeholderStatus } from "@/types";

const LIST = "JobFairStakeholders";

interface SpItem<T> { id: string; fields: T }

function mapStakeholder(item: SpItem<Record<string, string>>): JobFairStakeholder {
  const f = item.fields;
  let sectors: string[] = [];
  try { sectors = f.SectorsJson ? JSON.parse(f.SectorsJson) : []; } catch { sectors = []; }
  return {
    id: item.id,
    segment: (f.Segment as StakeholderSegment) || "job",
    sectors: Array.isArray(sectors) ? sectors : [],
    companyName: f.CompanyName || "",
    contactPersonName: f.ContactPersonName || "",
    contactEmail: f.ContactEmail || "",
    contactPhone: f.ContactPhone || "",
    designation: f.Designation || undefined,
    address: f.Address || undefined,
    city: f.City || undefined,
    website: f.Website || undefined,
    eventName: f.EventName || undefined,
    eventDate: f.EventDate || undefined,
    sourcePhotoPath: f.SourcePhotoPath || undefined,
    rawOcrText: f.RawOcrText || undefined,
    status: (f.Status as StakeholderStatus) || "new",
    notes: f.Notes || undefined,
    createdBy: f.CreatedBy || "",
    createdAt: f.CreatedAt || "",
    updatedAt: f.UpdatedAt || undefined,
  };
}

export async function createStakeholder(
  d: Omit<JobFairStakeholder, "id" | "createdAt" | "updatedAt" | "status"> & { status?: StakeholderStatus }
): Promise<JobFairStakeholder> {
  const { graphPost, getSiteListUrlAsync } = await import("@/lib/graph");
  const now = new Date().toISOString();
  const status = d.status || "new";
  const res = await graphPost<{ id: string }>(await getSiteListUrlAsync(LIST), {
    fields: {
      Title: (d.companyName || "Untitled company").slice(0, 250),
      Segment: d.segment,
      SectorsJson: JSON.stringify(d.sectors || []).slice(0, 4000),
      CompanyName: d.companyName,
      ContactPersonName: d.contactPersonName,
      ContactEmail: d.contactEmail,
      ContactPhone: d.contactPhone,
      Designation: d.designation || "",
      Address: d.address || "",
      City: d.city || "",
      Website: d.website || "",
      EventName: d.eventName || "",
      EventDate: d.eventDate || "",
      SourcePhotoPath: d.sourcePhotoPath || "",
      RawOcrText: (d.rawOcrText || "").slice(0, 30000),
      Status: status,
      Notes: d.notes || "",
      CreatedBy: d.createdBy,
      CreatedAt: now,
    },
  });
  return { ...d, id: res.id, status, createdAt: now };
}

export async function getStakeholders(filter?: {
  segment?: StakeholderSegment;
  status?: StakeholderStatus;
}): Promise<JobFairStakeholder[]> {
  const { graphGetSafe, getSiteListUrlAsync, escapeOData } = await import("@/lib/graph");
  const base = await getSiteListUrlAsync(LIST);
  const clauses: string[] = [];
  // A "both" segment stakeholder is relevant to either the Job or Ausbildung directory.
  if (filter?.segment === "job" || filter?.segment === "ausbildung") {
    clauses.push(`(fields/Segment eq '${escapeOData(filter.segment)}' or fields/Segment eq 'both')`);
  } else if (filter?.segment) {
    clauses.push(`fields/Segment eq '${escapeOData(filter.segment)}'`);
  }
  if (filter?.status) clauses.push(`fields/Status eq '${escapeOData(filter.status)}'`);
  const filterQuery = clauses.length ? `&$filter=${clauses.join(" and ")}` : "";
  const res = await graphGetSafe<{ value: SpItem<Record<string, string>>[] }>(
    `${base}?$expand=fields&$top=1000${filterQuery}`
  );
  return (res?.value || []).map(mapStakeholder).sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
}

export async function getStakeholderById(id: string): Promise<JobFairStakeholder | null> {
  const { graphGetSafe, getSiteListUrlAsync } = await import("@/lib/graph");
  const base = await getSiteListUrlAsync(LIST);
  const item = await graphGetSafe<SpItem<Record<string, string>>>(`${base}/${id}?$expand=fields`);
  return item ? mapStakeholder(item) : null;
}

export async function updateStakeholder(id: string, patch: Partial<JobFairStakeholder>): Promise<void> {
  const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
  const base = await getSiteListUrlAsync(LIST);
  const fields: Record<string, string> = { UpdatedAt: new Date().toISOString() };
  if (patch.companyName !== undefined) { fields.CompanyName = patch.companyName; fields.Title = patch.companyName.slice(0, 250); }
  if (patch.segment !== undefined) fields.Segment = patch.segment;
  if (patch.sectors !== undefined) fields.SectorsJson = JSON.stringify(patch.sectors).slice(0, 4000);
  if (patch.contactPersonName !== undefined) fields.ContactPersonName = patch.contactPersonName;
  if (patch.contactEmail !== undefined) fields.ContactEmail = patch.contactEmail;
  if (patch.contactPhone !== undefined) fields.ContactPhone = patch.contactPhone;
  if (patch.designation !== undefined) fields.Designation = patch.designation;
  if (patch.address !== undefined) fields.Address = patch.address;
  if (patch.city !== undefined) fields.City = patch.city;
  if (patch.website !== undefined) fields.Website = patch.website;
  if (patch.eventName !== undefined) fields.EventName = patch.eventName;
  if (patch.eventDate !== undefined) fields.EventDate = patch.eventDate;
  if (patch.status !== undefined) fields.Status = patch.status;
  if (patch.notes !== undefined) fields.Notes = patch.notes;
  await graphPatch(`${base}/${id}/fields`, fields);
}

export async function deleteStakeholder(id: string): Promise<void> {
  const { graphDelete, getSiteListUrlAsync } = await import("@/lib/graph");
  const base = await getSiteListUrlAsync(LIST);
  await graphDelete(`${base}/${id}`);
}
