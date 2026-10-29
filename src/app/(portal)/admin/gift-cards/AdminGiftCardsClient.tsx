"use client";

import React, { useState } from "react";
import { SccgCard, SccgCardDesign } from "@/types";
import SCCGCard from "@/components/ui/SCCGCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  issueGiftCardAdminAction,
  issueBatchQuizGiftCardsAction,
  sendGiftCardEmailAdminAction,
  updateGiftCardStatusAdminAction,
} from "./actions";
import {
  Gift,
  Award,
  Download,
  Mail,
  Copy,
  Check,
  Plus,
  Sparkles,
  Search,
  Eye,
  ShieldCheck,
  Ban,
  CheckCircle2,
  Loader2,
  Users,
  CreditCard,
  FileText,
} from "lucide-react";

interface Props {
  initialCards: SccgCard[];
}

export function AdminGiftCardsClient({ initialCards }: Props) {
  const [cards, setCards] = useState<SccgCard[]>(initialCards);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCard, setSelectedCard] = useState<SccgCard | null>(initialCards[0] || null);
  const [activeMode, setActiveMode] = useState<"quiz" | "single">("quiz");

  // Quiz Winner Batch Form State (2 participants @ €25 default)
  const [quizParticipants, setQuizParticipants] = useState<Array<{ name: string; email: string }>>([
    { name: "", email: "" },
    { name: "", email: "" },
  ]);
  const [quizAmount, setQuizAmount] = useState<number>(25);
  const [quizOccasion, setQuizOccasion] = useState<string>("SCCG Quiz Winner Award — €25 Gift Card");
  const [quizSendEmail, setQuizSendEmail] = useState<boolean>(true);
  const [issuingQuiz, setIssuingQuiz] = useState(false);

  // Single Card Form State
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [amount, setAmount] = useState<number>(25);
  const [tier, setTier] = useState<"standard" | "premium" | "platinum">("premium");
  const [designTemplate, setDesignTemplate] = useState<SccgCardDesign>("premium");
  const [notes, setNotes] = useState("SCCG Gift Card Voucher");
  const [customPin, setCustomPin] = useState("");
  const [sendEmailSingle, setSendEmailSingle] = useState(true);
  const [issuingSingle, setIssuingSingle] = useState(false);

  // Per-card action loading states
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = (text: string, key: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.success(`${label} copied to clipboard`);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleIssueQuizBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const valid = quizParticipants.filter((p) => p.name.trim().length > 0);
    if (valid.length === 0) {
      toast.error("Please enter at least one quiz winner's name.");
      return;
    }

    setIssuingQuiz(true);
    try {
      const res = await issueBatchQuizGiftCardsAction(
        valid,
        quizAmount,
        quizOccasion,
        quizSendEmail
      );
      const newCards = res.results.map((r) => r.card);
      setCards((prev) => [...newCards, ...prev]);
      if (newCards[0]) setSelectedCard(newCards[0]);

      toast.success(
        `Successfully issued ${res.issuedCount} × €${quizAmount} Gift Card(s)! You can now download their PDFs below.`
      );
      setQuizParticipants([
        { name: "", email: "" },
        { name: "", email: "" },
      ]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to issue quiz gift cards");
    } finally {
      setIssuingQuiz(false);
    }
  };

  const handleIssueSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientName.trim()) {
      toast.error("Please enter the recipient's name.");
      return;
    }

    setIssuingSingle(true);
    try {
      const res = await issueGiftCardAdminAction({
        recipientName: recipientName.trim(),
        recipientEmail: recipientEmail.trim() || undefined,
        amount,
        currency: "EUR",
        tier,
        designTemplate,
        notes,
        customPin: customPin.trim() || undefined,
        sendEmail: sendEmailSingle,
      });

      setCards((prev) => [res.card, ...prev]);
      setSelectedCard(res.card);
      toast.success(
        res.emailSent
          ? `Gift Card ${res.card.cardNumber} issued & emailed to ${recipientEmail}!`
          : `Gift Card ${res.card.cardNumber} issued! Ready for PDF download.`
      );
      setRecipientName("");
      setRecipientEmail("");
      setCustomPin("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to issue gift card");
    } finally {
      setIssuingSingle(false);
    }
  };

  const handleSendEmail = async (card: SccgCard) => {
    let targetEmail = card.issuedToEmail || card.clientEmail || "";
    if (!targetEmail) {
      const prompted = window.prompt(
        `Enter recipient email address for ${card.issuedToName || card.cardNumber}:`
      );
      if (!prompted || !prompted.trim()) return;
      targetEmail = prompted.trim();
    }

    setSendingEmailId(card.id);
    try {
      const res = await sendGiftCardEmailAdminAction(card.id, targetEmail);
      setCards((prev) =>
        prev.map((c) => (c.id === card.id ? { ...c, issuedToEmail: res.sentTo } : c))
      );
      toast.success(`Gift Card PDF & visual voucher emailed to ${res.sentTo}!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send email");
    } finally {
      setSendingEmailId(null);
    }
  };

  const handleToggleStatus = async (card: SccgCard) => {
    const nextStatus = card.status === "active" ? "frozen" : "active";
    try {
      await updateGiftCardStatusAdminAction(card.id, nextStatus);
      setCards((prev) =>
        prev.map((c) => (c.id === card.id ? { ...c, status: nextStatus } : c))
      );
      if (selectedCard?.id === card.id) {
        setSelectedCard({ ...selectedCard, status: nextStatus });
      }
      toast.success(`Card ${card.cardNumber} is now ${nextStatus.toUpperCase()}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update status");
    }
  };

  const filteredCards = cards.filter((c) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      (c.cardNumber || "").toLowerCase().includes(q) ||
      (c.issuedToName || c.clientName || "").toLowerCase().includes(q) ||
      (c.issuedToEmail || c.clientEmail || "").toLowerCase().includes(q) ||
      (c.notes || "").toLowerCase().includes(q)
    );
  });

  const activeCount = cards.filter((c) => c.status === "active").length;
  const totalOutstandingEur = cards
    .filter((c) => c.status === "active")
    .reduce((sum, c) => sum + (c.currentBalance ?? c.balance ?? 0), 0);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-8">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0F4C81] via-[#16213e] to-[#0f3460] text-white p-7 shadow-xl flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-sky-300 text-xs font-bold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            SCCG Gift Cards &amp; Quiz Voucher Studio
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            Issue Digital Gift Cards &amp; Printable PDF Certificates
          </h1>
          <p className="text-sm text-slate-200 max-w-2xl">
            Award €25 Quiz Winner vouchers or custom Gift Cards. Each card includes a unique{" "}
            <span className="font-mono font-bold text-amber-300">SCCG-GC-XXXX</span> number and{" "}
            <span className="font-mono font-bold text-amber-300">4-digit PIN</span> that recipients can
            apply directly at Marketplace Checkout or redeem into their SCCG Wallet.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 shrink-0">
          <div className="bg-white/10 backdrop-blur rounded-xl p-3.5 border border-white/10 text-center">
            <div className="text-xs text-slate-300 font-semibold">Total Cards</div>
            <div className="text-2xl font-black mt-0.5">{cards.length}</div>
          </div>
          <div className="bg-emerald-500/20 backdrop-blur rounded-xl p-3.5 border border-emerald-400/30 text-center">
            <div className="text-xs text-emerald-200 font-semibold">Active</div>
            <div className="text-2xl font-black text-emerald-300 mt-0.5">{activeCount}</div>
          </div>
          <div className="bg-amber-500/20 backdrop-blur rounded-xl p-3.5 border border-amber-400/30 text-center">
            <div className="text-xs text-amber-200 font-semibold">Active Value</div>
            <div className="text-2xl font-black text-amber-300 mt-0.5">€{totalOutstandingEur}</div>
          </div>
        </div>
      </div>

      {/* Top Section: Issuer Form + Live Visual Card & PDF Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Issuer Form (7 cols) */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Mode Switch Tabs */}
          <div className="flex border-b border-slate-200 bg-slate-50/70">
            <button
              type="button"
              onClick={() => setActiveMode("quiz")}
              className={`flex-1 py-4 px-5 text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
                activeMode === "quiz"
                  ? "bg-white text-[#0F4C81] border-b-2 border-[#0F4C81] shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Award className="w-4 h-4 text-amber-500" />
              Quiz Winner Award (€25 × 2 Participants)
            </button>
            <button
              type="button"
              onClick={() => setActiveMode("single")}
              className={`flex-1 py-4 px-5 text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
                activeMode === "single"
                  ? "bg-white text-[#0F4C81] border-b-2 border-[#0F4C81] shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Gift className="w-4 h-4 text-sky-600" />
              Single Custom Gift Card
            </button>
          </div>

          {activeMode === "quiz" ? (
            <form onSubmit={handleIssueQuizBatch} className="p-6 space-y-5">
              <div className="flex items-start justify-between gap-4 bg-amber-50/80 border border-amber-200/80 rounded-xl p-4">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-amber-950 flex items-center gap-2">
                    <Award className="w-4 h-4 text-amber-600" />
                    Quick Quiz Winner Gift Card Generator
                  </h3>
                  <p className="text-xs text-amber-800">
                    Enter your 2 quiz winners below. This generates two independent{" "}
                    <strong>€{quizAmount} EUR</strong> SCCG Gift Cards with unique Card Numbers, 4-digit
                    PINs, and downloadable A4 PDF certificates.
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                {quizParticipants.map((participant, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-[#0F4C81] flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5" />
                        Quiz Winner #{idx + 1}
                      </span>
                      <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 font-bold">
                        €{quizAmount} EUR Gift Card
                      </Badge>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">
                          Participant Full Name *
                        </Label>
                        <Input
                          placeholder={`e.g. Winner ${idx + 1} Name`}
                          value={participant.name}
                          onChange={(e) => {
                            const updated = [...quizParticipants];
                            updated[idx] = { ...updated[idx], name: e.target.value };
                            setQuizParticipants(updated);
                          }}
                          className="bg-white"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">
                          Participant Email (Optional — for auto PDF email)
                        </Label>
                        <Input
                          type="email"
                          placeholder="winner@example.com"
                          value={participant.email}
                          onChange={(e) => {
                            const updated = [...quizParticipants];
                            updated[idx] = { ...updated[idx], email: e.target.value };
                            setQuizParticipants(updated);
                          }}
                          className="bg-white"
                        />
                      </div>
                    </div>
                  </div>
                ))}

                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setQuizParticipants((prev) => [...prev, { name: "", email: "" }])
                    }
                    className="text-xs"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add Another Winner
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Award Value per Card (EUR)
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    step={1}
                    value={quizAmount}
                    onChange={(e) => setQuizAmount(Number(e.target.value) || 25)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Certificate Occasion / Award Title
                  </Label>
                  <Input
                    value={quizOccasion}
                    onChange={(e) => setQuizOccasion(e.target.value)}
                    placeholder="SCCG Quiz Winner Award — €25 Gift Card"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={quizSendEmail}
                  onChange={(e) => setQuizSendEmail(e.target.checked)}
                  className="rounded border-slate-300 text-[#0F4C81] focus:ring-[#0F4C81]"
                />
                Automatically email each winner their visual Gift Card + attached PDF Certificate (if email is provided)
              </label>

              <Button
                type="submit"
                disabled={issuingQuiz}
                className="w-full h-11 bg-[#0F4C81] hover:bg-[#0c3d69] text-white font-bold shadow-md"
              >
                {issuingQuiz ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Generating Gift Cards &amp; PDFs...
                  </>
                ) : (
                  <>
                    <Award className="w-4 h-4 mr-2" />
                    Issue Quiz Winner Gift Cards (€{quizAmount} EUR Each)
                  </>
                )}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleIssueSingle} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Recipient Full Name *
                  </Label>
                  <Input
                    required
                    placeholder="e.g. Md. Rahim Uddin"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Recipient Email (Optional)
                  </Label>
                  <Input
                    type="email"
                    placeholder="recipient@example.com"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Amount (EUR) *</Label>
                  <div className="flex gap-1.5">
                    <Input
                      type="number"
                      min={1}
                      required
                      value={amount}
                      onChange={(e) => setAmount(Number(e.target.value) || 25)}
                    />
                  </div>
                  <div className="flex gap-1 pt-1">
                    {[25, 50, 100].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAmount(preset)}
                        className={`px-2 py-0.5 text-[11px] font-bold rounded border ${
                          amount === preset
                            ? "bg-[#0F4C81] text-white border-[#0F4C81]"
                            : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        €{preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Card Design</Label>
                  <select
                    value={designTemplate}
                    onChange={(e) => {
                      const val = e.target.value as SccgCardDesign;
                      setDesignTemplate(val);
                      if (val === "corporate") setTier("platinum");
                      else if (val === "premium") setTier("premium");
                      else setTier("standard");
                    }}
                    className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                  >
                    <option value="premium">Premium</option>
                    <option value="corporate">Corporate / Platinum</option>
                    <option value="standard">Standard</option>
                    <option value="birthday">Celebration</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Custom 4-Digit PIN (Optional)
                  </Label>
                  <Input
                    maxLength={6}
                    placeholder="Auto-generate"
                    value={customPin}
                    onChange={(e) => setCustomPin(e.target.value.replace(/\D/g, ""))}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Occasion / Message on Certificate
                </Label>
                <Input
                  placeholder="e.g. SCCG Quiz Winner €25 Gift Card"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={sendEmailSingle}
                  onChange={(e) => setSendEmailSingle(e.target.checked)}
                  className="rounded border-slate-300 text-[#0F4C81] focus:ring-[#0F4C81]"
                />
                Send Gift Card + PDF Certificate via email immediately
              </label>

              <Button
                type="submit"
                disabled={issuingSingle}
                className="w-full h-11 bg-[#0F4C81] hover:bg-[#0c3d69] text-white font-bold shadow-md"
              >
                {issuingSingle ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Issuing Gift Card...
                  </>
                ) : (
                  <>
                    <Gift className="w-4 h-4 mr-2" />
                    Issue €{amount} EUR Gift Card
                  </>
                )}
              </Button>
            </form>
          )}
        </div>

        {/* Right: Visual Card Preview + Instant PDF & Credential Actions (5 cols) */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#0F4C81]" />
                {selectedCard ? "Selected Gift Card & PDF" : "Live Card Preview"}
              </h2>
              <p className="text-xs text-slate-500">
                {selectedCard
                  ? `Issued to ${selectedCard.issuedToName || selectedCard.clientName}`
                  : "Issue or click any card below to inspect & download its PDF."}
              </p>
            </div>
            {selectedCard && (
              <Badge
                className={
                  selectedCard.status === "active"
                    ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                    : "bg-slate-100 text-slate-700 border-slate-200"
                }
              >
                {selectedCard.status.toUpperCase()}
              </Badge>
            )}
          </div>

          {/* Visual SCCG Card Component */}
          <div className="flex justify-center">
            <SCCGCard
              cardNumber={selectedCard?.cardNumber || "SCCG-GC-2026-QUIZ"}
              cardholder={(
                selectedCard?.issuedToName ||
                selectedCard?.clientName ||
                (activeMode === "quiz"
                  ? quizParticipants[0]?.name || "QUIZ WINNER"
                  : recipientName || "PARTICIPANT NAME")
              ).toUpperCase()}
              balance={
                selectedCard
                  ? selectedCard.currentBalance ?? selectedCard.balance ?? 25
                  : activeMode === "quiz"
                  ? quizAmount
                  : amount
              }
              currency="EUR"
              tier={selectedCard?.tier || tier}
              expiry={
                selectedCard?.expiresAt
                  ? new Date(selectedCard.expiresAt).toLocaleDateString("en-GB", { month: "2-digit", year: "2-digit" })
                  : undefined
              }
            />
          </div>

          {selectedCard && (
            <div className="space-y-4 pt-2 border-t border-slate-100">
              {/* Credentials Box (Card Number + PIN) */}
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Card Number
                  </span>
                  <div className="flex items-center justify-between gap-1 mt-0.5">
                    <span className="font-mono text-xs font-black text-slate-900 truncate">
                      {selectedCard.cardNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(selectedCard.cardNumber, `num-${selectedCard.id}`, "Card Number")
                      }
                      className="text-slate-400 hover:text-[#0F4C81] p-1"
                      title="Copy Card Number"
                    >
                      {copiedKey === `num-${selectedCard.id}` ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Security PIN (Checkout)
                  </span>
                  <div className="flex items-center justify-between gap-1 mt-0.5">
                    <span className="font-mono text-sm font-black text-amber-700 bg-amber-100 px-2 py-0.5 rounded">
                      {selectedCard.qrCodeData || "****"}
                    </span>
                    {selectedCard.qrCodeData && (
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            selectedCard.qrCodeData!,
                            `pin-${selectedCard.id}`,
                            "Security PIN"
                          )
                        }
                        className="text-slate-400 hover:text-[#0F4C81] p-1"
                        title="Copy PIN"
                      >
                        {copiedKey === `pin-${selectedCard.id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {selectedCard.notes && (
                <div className="text-xs text-slate-600 bg-sky-50/70 border border-sky-100 rounded-lg px-3 py-2">
                  <span className="font-bold text-sky-900">Occasion Note: </span>
                  {selectedCard.notes}
                </div>
              )}

              {/* Primary Delivery Actions: Download PDF & Send Email */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <a
                  href={`/api/gift-card-pdf?id=${encodeURIComponent(selectedCard.id)}${
                    selectedCard.qrCodeData
                      ? `&pin=${encodeURIComponent(selectedCard.qrCodeData)}`
                      : ""
                  }`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-[#0F4C81] hover:bg-[#0c3d69] text-white text-xs font-bold shadow-sm transition-colors"
                >
                  <Download className="w-4 h-4" />
                  Download Certificate PDF
                </a>

                <Button
                  type="button"
                  variant="outline"
                  disabled={sendingEmailId === selectedCard.id}
                  onClick={() => handleSendEmail(selectedCard)}
                  className="h-10 rounded-xl border-slate-300 text-xs font-bold"
                >
                  {sendingEmailId === selectedCard.id ? (
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  ) : (
                    <Mail className="w-4 h-4 mr-1.5 text-sky-600" />
                  )}
                  Email Card + PDF
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Section: All Issued Gift Cards Directory */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#0F4C81]" />
              Issued Gift Cards &amp; Quiz Vouchers ({filteredCards.length})
            </h2>
            <p className="text-xs text-slate-500">
              Click any card to preview it above, copy its Card Number + PIN, or download the A4 PDF
              certificate to send via WhatsApp or Email.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Search name, email, or card #..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>
        </div>

        {filteredCards.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Gift className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">No gift cards found</p>
            <p className="text-xs text-slate-500">
              Use the Quiz Winner Award form above to issue your first €25 Gift Cards.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Card Number &amp; PIN</th>
                  <th className="py-3.5 px-4">Recipient</th>
                  <th className="py-3.5 px-4">Occasion / Note</th>
                  <th className="py-3.5 px-4">Balance</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Issued</th>
                  <th className="py-3.5 px-4 text-right">Deliver (Card &amp; PDF)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredCards.map((card) => {
                  const isSelected = selectedCard?.id === card.id;
                  const remBalance = card.currentBalance ?? card.balance ?? 0;
                  const initBalance = card.initialBalance || card.balance || remBalance;
                  return (
                    <tr
                      key={card.id}
                      onClick={() => setSelectedCard(card)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? "bg-sky-50/70" : "hover:bg-slate-50/80"
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-mono text-xs font-black text-slate-900 flex items-center gap-1.5">
                          {card.cardNumber}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopy(card.cardNumber, `row-num-${card.id}`, "Card Number");
                            }}
                            className="text-slate-400 hover:text-[#0F4C81]"
                            title="Copy Card Number"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                          <span>PIN:</span>
                          <span className="font-mono font-bold text-amber-800 bg-amber-100/80 px-1.5 py-0.2 rounded">
                            {card.qrCodeData || "****"}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900 text-xs">
                          {card.issuedToName || card.clientName || "Open Voucher"}
                        </div>
                        {(card.issuedToEmail || card.clientEmail) && (
                          <div className="text-[11px] text-slate-500">
                            {card.issuedToEmail || card.clientEmail}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 max-w-[200px]">
                        <div className="text-xs text-slate-600 truncate" title={card.notes}>
                          {card.notes || "SCCG Gift Card"}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-black text-slate-900 text-sm">
                          €{remBalance.toFixed(2)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          of €{initBalance.toFixed(2)} {card.currency || "EUR"}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <Badge
                          className={
                            card.status === "active"
                              ? "bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px]"
                              : card.status === "depleted"
                              ? "bg-blue-100 text-blue-800 border-blue-200 text-[10px]"
                              : "bg-amber-100 text-amber-800 border-amber-200 text-[10px]"
                          }
                        >
                          {card.status.toUpperCase()}
                        </Badge>
                      </td>

                      <td className="py-3.5 px-4 text-xs text-slate-500">
                        {card.issuedAt
                          ? new Date(card.issuedAt).toLocaleDateString("en-GB", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })
                          : "—"}
                      </td>

                      <td
                        className="py-3.5 px-4 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={`/api/gift-card-pdf?id=${encodeURIComponent(card.id)}${
                              card.qrCodeData
                                ? `&pin=${encodeURIComponent(card.qrCodeData)}`
                                : ""
                            }`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F4C81] hover:bg-[#0c3d69] text-white text-xs font-bold transition-colors"
                            title="Download Printable Gift Card PDF"
                          >
                            <Download className="w-3.5 h-3.5" />
                            PDF
                          </a>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={sendingEmailId === card.id}
                            onClick={() => handleSendEmail(card)}
                            className="h-7 px-2.5 text-xs font-bold"
                            title="Email Card + PDF to Recipient"
                          >
                            {sendingEmailId === card.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Mail className="w-3.5 h-3.5 text-sky-600" />
                            )}
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleToggleStatus(card)}
                            className="h-7 px-2 text-xs text-slate-500 hover:text-slate-900"
                            title={card.status === "active" ? "Freeze Card" : "Activate Card"}
                          >
                            {card.status === "active" ? (
                              <Ban className="w-3.5 h-3.5 text-rose-500" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            )}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
