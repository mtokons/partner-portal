export type SendStatus = "pending" | "sent" | "failed" | "link-only";

export interface WhatsAppGroupMember {
  id: string;
  name: string;
  email: string;
  country: string;
  profession: string;
  originalPhone: string;
  /** E.164 digits without "+"; empty when it needs manual review */
  phone: string;
  phoneStatus: "ok" | "code-added" | "needs-review";
  phoneNote: string;
  emailStatus: SendStatus;
  whatsappStatus: SendStatus;
  lastNotifiedAt: string;
  joined: boolean;
  createdAt: string;
}

export interface WhatsAppGroupSettings {
  groupName: string;
  inviteLink: string;
}

export interface ImportSummary {
  total: number;
  imported: number;
  codeAdded: number;
  needsReview: number;
  skipped: number;
}

export interface NotifyResult {
  id: string;
  name: string;
  emailStatus?: SendStatus;
  whatsappStatus?: SendStatus;
  waLink?: string;
  error?: string;
}
