"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, PenLine, Send, Undo2, Ban, Printer,
  CheckCircle2, Clock, AlertTriangle, FileX, X,
  FileSignature, User, Building2, Calendar, Percent,
  History, ChevronDown, ChevronUp, Loader2, Shield,
} from "lucide-react";
import type { PartnerMouView } from "@/lib/mou/types";
import MouDocument from "@/components/mou/MouDocument";
import SignaturePad, { type SignatureValue } from "@/components/mou/SignaturePad";
import { formatLongDate, SCCG_COMPANY } from "@/lib/mou/templates";
import {
  signMouAsSccgAction,
  sendMouToPartnerAction,
  recallMouAction,
  voidMouAction,
  deleteMouAction,
} from "../actions";

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  draft:               { label: "Draft",              color: "text-gray-700",   bg: "bg-gray-100",    icon: <Clock className="w-3.5 h-3.5" /> },
  sent:                { label: "Sent for Review",    color: "text-blue-700",   bg: "bg-blue-50",     icon: <Send className="w-3.5 h-3.5" /> },
  "changes-requested": { label: "Changes Requested",  color: "text-amber-700",  bg: "bg-amber-50",    icon: <AlertTriangle className="w-3.5 h-3.5" /> },
  executed:            { label: "Fully Executed",      color: "text-emerald-700",bg: "bg-emerald-50",  icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  void:                { label: "Void",                color: "text-red-700",    bg: "bg-red-50",      icon: <FileX className="w-3.5 h-3.5" /> },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.draft;
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-bold ${cfg.bg} ${cfg.color}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#f0f0f0]">
          <h3 className="text-[17px] font-bold text-[#1d1d1f]">{title}</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-[#f5f5f7]">
            <X className="w-5 h-5 text-[#6e6e73]" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

function InfoCard({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-[#e0e0e0] p-4">
      <div className="text-[11px] font-bold text-[#6e6e73] uppercase tracking-wider mb-2">{label}</div>
      {children}
    </div>
  );
}

export default function MouDetailClient({ mou }: { mou: PartnerMouView }) {
  const router = useRouter();
  const [signModal, setSignModal] = useState(false);
  const [sendModal, setSendModal] = useState(false);
  const [voidModal, setVoidModal] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Signing state
  const [sigName, setSigName] = useState("");
  const [sigTitle, setSigTitle] = useState("Managing Director");
  const [sigValue, setSigValue] = useState<SignatureValue | null>(null);

  // Send state
  const [sendMessage, setSendMessage] = useState("");

  // Void state
  const [voidReason, setVoidReason] = useState("");

  const [verifyUrl, setVerifyUrl] = useState("");
  useEffect(() => {
    if (typeof window !== "undefined" && mou.verificationCode) {
      setVerifyUrl(`${window.location.origin}/verify/mou/${mou.verificationCode}`);
    }
  }, [mou.verificationCode]);

  const canEdit = mou.status === "draft" || mou.status === "changes-requested";
  const canSign = (mou.status === "draft" || mou.status === "sent") && !mou.sccgSignature;
  const canSend = mou.status === "draft" && !!mou.sccgSignature;
  const canRecall = mou.status === "sent";
  const canVoid = mou.status !== "executed" && mou.status !== "void";

  const doAction = async (name: string, fn: () => Promise<{ success: boolean; error?: string }>) => {
    setError(null);
    setLoading(name);
    try {
      const r = await fn();
      if (!r.success) {
        setError(r.error || "Action failed.");
        setLoading(null);
        return;
      }
      setSignModal(false);
      setSendModal(false);
      setVoidModal(false);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    }
    setLoading(null);
  };

  const handleSign = () => {
    if (!sigValue || !sigName.trim()) return;
    doAction("sign", () =>
      signMouAsSccgAction(mou.id, {
        name: sigName.trim(),
        title: sigTitle.trim(),
        signatureImage: sigValue.signatureImage,
        stampImage: sigValue.stampImage,
        method: sigValue.method,
      }, mou.documentHash)
    );
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-20">
      {/* Top Bar */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Link href="/admin/partner-mou" className="text-[#6e6e73] hover:text-[#1d1d1f]">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-[21px] font-bold tracking-tight text-[#1d1d1f]">{mou.mouNumber}</h1>
              <StatusBadge status={mou.status} />
            </div>
            <p className="text-[14px] text-[#6e6e73] mt-0.5 truncate">{mou.title}</p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Link
              href={`/admin/partner-mou/create`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#e0e0e0] text-[13px] font-semibold text-[#1d1d1f] hover:bg-[#f5f5f7] transition-colors"
            >
              <PenLine className="w-3.5 h-3.5" /> Edit Draft
            </Link>
          )}
          {canSign && (
            <button
              onClick={() => setSignModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0066cc] text-white text-[13px] font-semibold hover:bg-[#0071e3] transition-colors active:scale-95"
            >
              <FileSignature className="w-3.5 h-3.5" /> Sign as SCCG
            </button>
          )}
          {canSend && (
            <button
              onClick={() => setSendModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-600 text-white text-[13px] font-semibold hover:bg-emerald-700 transition-colors active:scale-95"
            >
              <Send className="w-3.5 h-3.5" /> Send to Partner
            </button>
          )}
          {canRecall && (
            <button
              onClick={() => doAction("recall", () => recallMouAction(mou.id))}
              disabled={loading === "recall"}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-amber-300 text-[13px] font-semibold text-amber-700 hover:bg-amber-50 transition-colors"
            >
              {loading === "recall" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Undo2 className="w-3.5 h-3.5" />} Recall to Draft
            </button>
          )}
          {canVoid && (
            <button
              onClick={() => setVoidModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-red-200 text-[13px] font-semibold text-red-600 hover:bg-red-50 transition-colors"
            >
              <Ban className="w-3.5 h-3.5" /> Void
            </button>
          )}
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#e0e0e0] text-[13px] font-semibold text-[#6e6e73] hover:bg-[#f5f5f7] transition-colors"
          >
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-[14px] text-red-700 font-semibold">
            {error}
          </div>
        )}
      </div>

      {/* Main Content: Sidebar + Document */}
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Sidebar */}
        <div className="w-full lg:w-80 flex-shrink-0 space-y-4">
          <InfoCard label="Partner">
            <div className="text-[15px] font-bold text-[#1d1d1f]">{mou.partner.legalName}</div>
            <div className="text-[13px] text-[#6e6e73] mt-1 space-y-0.5">
              {mou.partner.country && <div className="flex items-center gap-1.5"><Building2 className="w-3 h-3" /> {mou.partner.country}</div>}
              <div className="flex items-center gap-1.5"><User className="w-3 h-3" /> {mou.partner.contactEmail}</div>
            </div>
          </InfoCard>

          <InfoCard label="Terms">
            <div className="space-y-2 text-[13px]">
              <div className="flex justify-between">
                <span className="text-[#6e6e73]">Tier</span>
                <span className="font-semibold text-[#1d1d1f]">{mou.terms.partnershipTier}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6e6e73]">Commission</span>
                <span className="font-bold text-[#0066cc] text-[15px]">{mou.terms.commissionPercent}%</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6e6e73]">Effective</span>
                <span className="font-semibold text-[#1d1d1f]">{formatLongDate(mou.terms.effectiveDate)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6e6e73]">Term</span>
                <span className="font-semibold text-[#1d1d1f]">{mou.terms.termYears} year{mou.terms.termYears !== 1 ? "s" : ""}</span>
              </div>
            </div>
          </InfoCard>

          <InfoCard label="Signatures">
            <div className="space-y-3 text-[13px]">
              <div className="flex items-center gap-2">
                {mou.sccgSignature ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                ) : (
                  <Clock className="w-4 h-4 text-[#d2d2d7]" />
                )}
                <div>
                  <div className="font-semibold text-[#1d1d1f]">SCCG</div>
                  <div className="text-[#6e6e73]">
                    {mou.sccgSignature
                      ? `Signed by ${mou.sccgSignature.name}`
                      : "Awaiting signature"}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {mou.partnerSignature ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                ) : (
                  <Clock className="w-4 h-4 text-[#d2d2d7]" />
                )}
                <div>
                  <div className="font-semibold text-[#1d1d1f]">{mou.partner.shortName || "Partner"}</div>
                  <div className="text-[#6e6e73]">
                    {mou.partnerSignature
                      ? `Signed by ${mou.partnerSignature.name}`
                      : "Awaiting signature"}
                  </div>
                </div>
              </div>
            </div>
          </InfoCard>

          {/* Revision Requests */}
          {mou.revisionRequests && mou.revisionRequests.length > 0 && (
            <InfoCard label="Revision Requests">
              <div className="space-y-3">
                {mou.revisionRequests.map((r, i) => (
                  <div key={i} className={`rounded-lg p-3 ${r.resolvedAt ? "bg-[#f5f5f7]" : "bg-amber-50 border border-amber-200"}`}>
                    <div className="text-[12px] text-[#6e6e73]">
                      {new Date(r.at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                      {r.resolvedAt && <span className="ml-2 text-emerald-600 font-semibold">Resolved</span>}
                    </div>
                    <div className="text-[13px] text-[#1d1d1f] mt-1">{r.comment}</div>
                  </div>
                ))}
              </div>
            </InfoCard>
          )}

          {/* History */}
          <div className="rounded-xl border border-[#e0e0e0] p-4">
            <button
              onClick={() => setHistoryOpen(!historyOpen)}
              className="flex items-center justify-between w-full"
            >
              <span className="text-[11px] font-bold text-[#6e6e73] uppercase tracking-wider">History</span>
              {historyOpen ? <ChevronUp className="w-4 h-4 text-[#6e6e73]" /> : <ChevronDown className="w-4 h-4 text-[#6e6e73]" />}
            </button>
            {historyOpen && mou.history && (
              <div className="mt-3 space-y-3">
                {[...mou.history].reverse().map((h, i) => (
                  <div key={i} className="flex gap-2.5 text-[12px]">
                    <div className="w-5 h-5 rounded-full bg-[#f0f0f0] flex items-center justify-center flex-shrink-0 mt-0.5">
                      <History className="w-3 h-3 text-[#6e6e73]" />
                    </div>
                    <div>
                      <div className="font-semibold text-[#1d1d1f]">{h.action}</div>
                      <div className="text-[#6e6e73]">
                        {h.by} · {new Date(h.at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                      </div>
                      {h.note && <div className="text-[#a1a1a6] mt-0.5">{h.note}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Document Preview */}
        <div className="flex-1 min-w-0 print:m-0">
          <div className="rounded-2xl border border-[#e0e0e0] bg-[#f5f5f7] p-4 sm:p-6 overflow-auto print:p-0 print:border-0 print:bg-transparent">
            <MouDocument
              mou={{
                partner: mou.partner,
                terms: mou.terms,
                sections: mou.sections,
                sccgSignatoryName: mou.sccgSignatoryName,
                sccgSignatoryTitle: mou.sccgSignatoryTitle,
                version: mou.version,
                mouNumber: mou.mouNumber,
                verificationCode: mou.verificationCode,
                documentHash: mou.documentHash,
                sccgSignature: mou.sccgSignature,
                partnerSignature: mou.partnerSignature,
                status: mou.status,
                executedAt: mou.executedAt,
              }}
              verifyUrl={verifyUrl}
            />
          </div>
        </div>
      </div>

      {/* ── Sign Modal ── */}
      <Modal open={signModal} onClose={() => setSignModal(false)} title="Sign as SCCG">
        <div className="space-y-4">
          <p className="text-[14px] text-[#6e6e73]">
            Sign this MoU on behalf of <strong>{SCCG_COMPANY.displayName}</strong>.
            Your digital signature will be recorded with a timestamp and document hash.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-[13px] font-bold text-[#1d1d1f]">Your Name *</label>
              <input
                value={sigName}
                onChange={(e) => setSigName(e.target.value)}
                placeholder="Full name"
                className="mt-1 w-full h-10 px-3 rounded-xl border border-[#e0e0e0] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#0066cc]/30 focus:border-[#0066cc]"
              />
            </div>
            <div>
              <label className="text-[13px] font-bold text-[#1d1d1f]">Your Title</label>
              <input
                value={sigTitle}
                onChange={(e) => setSigTitle(e.target.value)}
                placeholder="e.g. Managing Director"
                className="mt-1 w-full h-10 px-3 rounded-xl border border-[#e0e0e0] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#0066cc]/30 focus:border-[#0066cc]"
              />
            </div>
          </div>
          <SignaturePad signerName={sigName} onChange={setSigValue} />
          {error && <div className="text-[13px] text-red-600 font-semibold">{error}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setSignModal(false)}
              className="px-4 py-2 rounded-full border border-[#e0e0e0] text-[13px] font-semibold text-[#6e6e73] hover:bg-[#f5f5f7]"
            >
              Cancel
            </button>
            <button
              onClick={handleSign}
              disabled={!sigValue || !sigName.trim() || loading === "sign"}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#0066cc] text-white text-[13px] font-semibold hover:bg-[#0071e3] disabled:opacity-40 active:scale-95"
            >
              {loading === "sign" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Shield className="w-3.5 h-3.5" />}
              Confirm Signature
            </button>
          </div>
        </div>
      </Modal>

      {/* ── Send Modal ── */}
      <Modal open={sendModal} onClose={() => setSendModal(false)} title="Send MoU to Partner">
        <div className="space-y-4">
          <p className="text-[14px] text-[#6e6e73]">
            This will email a secure review link to <strong>{mou.partner.contactEmail}</strong>.
            The partner can read the full MoU, request changes, or sign it digitally.
          </p>
          <div>
            <label className="text-[13px] font-bold text-[#1d1d1f]">Personal Message (optional)</label>
            <textarea
              value={sendMessage}
              onChange={(e) => setSendMessage(e.target.value)}
              rows={3}
              placeholder="Add a note to the partner…"
              className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#e0e0e0] text-[14px] resize-none focus:outline-none focus:ring-2 focus:ring-[#0066cc]/30 focus:border-[#0066cc]"
            />
          </div>
          {error && <div className="text-[13px] text-red-600 font-semibold">{error}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setSendModal(false)}
              className="px-4 py-2 rounded-full border border-[#e0e0e0] text-[13px] font-semibold text-[#6e6e73] hover:bg-[#f5f5f7]"
            >
              Cancel
            </button>
            <button
              onClick={() => doAction("send", () => sendMouToPartnerAction(mou.id, sendMessage || undefined))}
              disabled={loading === "send"}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-emerald-600 text-white text-[13px] font-semibold hover:bg-emerald-700 disabled:opacity-40 active:scale-95"
            >
              {loading === "send" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Send to Partner
            </button>
          </div>
        </div>
      </Modal>

      {/* ── Void Modal ── */}
      <Modal open={voidModal} onClose={() => setVoidModal(false)} title="Void this MoU">
        <div className="space-y-4">
          <div className="rounded-xl bg-red-50 border border-red-200 p-4">
            <p className="text-[14px] text-red-700 font-semibold">
              This action cannot be undone. The MoU will be marked as void and no longer valid.
            </p>
          </div>
          <div>
            <label className="text-[13px] font-bold text-[#1d1d1f]">Reason for voiding</label>
            <textarea
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              rows={3}
              placeholder="Explain why this MoU is being voided…"
              className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#e0e0e0] text-[14px] resize-none focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500"
            />
          </div>
          {error && <div className="text-[13px] text-red-600 font-semibold">{error}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setVoidModal(false)}
              className="px-4 py-2 rounded-full border border-[#e0e0e0] text-[13px] font-semibold text-[#6e6e73] hover:bg-[#f5f5f7]"
            >
              Cancel
            </button>
            <button
              onClick={() => doAction("void", () => voidMouAction(mou.id, voidReason))}
              disabled={loading === "void"}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-red-600 text-white text-[13px] font-semibold hover:bg-red-700 disabled:opacity-40 active:scale-95"
            >
              {loading === "void" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Ban className="w-3.5 h-3.5" />}
              Void MoU
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
