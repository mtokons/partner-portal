"use client";

import { useState, useMemo } from "react";
import {
  Check,
  ChevronDown,
  Mail,
  Phone,
  Search,
  SlidersHorizontal,
  UserCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type { SchoolBatch, SchoolCourse, SchoolEnrollment } from "@/types";
import {
  calculateStudentPaymentAndShares,
  DEFAULT_EUR_TO_BDT_RATE,
  resolveEnrollmentFinancials,
  type ShareAdjustmentMode,
} from "@/lib/school-finance";
import {
  registerStudentAction,
  updateEnrollmentPaymentDetailsAction,
} from "@/app/(portal)/sccg/school/actions";

export interface ExistingClientOption {
  id: string;
  candidateId?: string;
  name: string;
  email: string;
  phone?: string;
  source: "Candidate" | "Client" | "User";
  details?: string;
  paymentStatus?: "paid" | "pending";
}

interface StudentPaymentEnrollmentModalProps {
  mode: "add" | "edit";
  batch: SchoolBatch;
  course?: SchoolCourse | null;
  enrollment?: SchoolEnrollment | null;
  existingClients?: ExistingClientOption[];
  defaultExchangeRate?: number;
  onClose: () => void;
  onSuccess: (result: {
    mode: "add" | "edit";
    enrollment?: SchoolEnrollment;
    updates?: Partial<SchoolEnrollment>;
    message: string;
  }) => void;
}

export default function StudentPaymentEnrollmentModal({
  mode,
  batch,
  course = null,
  enrollment = null,
  existingClients = [],
  defaultExchangeRate = DEFAULT_EUR_TO_BDT_RATE,
  onClose,
  onSuccess,
}: StudentPaymentEnrollmentModalProps) {
  const standardFeeEur = Number(batch.courseFeeEur) || Number(course?.courseFee) || 500;
  const hasCoordinator = Boolean(batch.coordinatorId || batch.coordinatorName);
  const batchTeacherPct = batch.teacherSharePercent !== undefined ? batch.teacherSharePercent : 70;
  const batchCoordPct =
    batch.coordinatorSharePercent !== undefined
      ? batch.coordinatorSharePercent
      : hasCoordinator
      ? 5
      : 0;

  const initialFin = useMemo(() => {
    if (mode === "edit" && enrollment) {
      return resolveEnrollmentFinancials(enrollment, batch, course, defaultExchangeRate);
    }
    const rate = Math.round(defaultExchangeRate || DEFAULT_EUR_TO_BDT_RATE);
    const stdBdt = Math.round(standardFeeEur * rate);
    return calculateStudentPaymentAndShares({
      standardFeeEur,
      exchangeRate: rate,
      paymentCurrency: "BDT",
      agreedFeeInCurrency: stdBdt,
      paidAmountInCurrency: 0,
      paymentStatus: "pending",
      teacherSharePercent: batchTeacherPct,
      coordinatorSharePercent: batchCoordPct,
      shareMode: "proportional",
    });
  }, [
    mode,
    enrollment,
    batch,
    course,
    defaultExchangeRate,
    standardFeeEur,
    batchTeacherPct,
    batchCoordPct,
  ]);

  // Student identity state (for mode === "add")
  const [clientSearch, setClientSearch] = useState("");
  const [selectedClient, setSelectedClient] = useState<ExistingClientOption | null>(null);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [studentName, setStudentName] = useState(enrollment?.studentName || "");
  const [studentEmail, setStudentEmail] = useState(enrollment?.studentEmail || "");
  const [mobileNumber, setMobileNumber] = useState(
    enrollment?.mobileNumber || enrollment?.studentPhone || ""
  );

  // Payment & Share state
  const [currency, setCurrency] = useState<"BDT" | "EUR">(
    mode === "edit" && enrollment?.paymentCurrency ? enrollment.paymentCurrency : "BDT"
  );
  const [exchangeRate, setExchangeRate] = useState<string>(
    String(Math.round(initialFin.exchangeRate || DEFAULT_EUR_TO_BDT_RATE))
  );

  const initialAgreed =
    (mode === "edit" && enrollment?.paymentCurrency ? enrollment.paymentCurrency : "BDT") === "BDT"
      ? initialFin.netFeeBdt
      : initialFin.netFeeEur;
  const initialPaid =
    (mode === "edit" && enrollment?.paymentCurrency ? enrollment.paymentCurrency : "BDT") === "BDT"
      ? initialFin.amountPaidBdt
      : initialFin.amountPaidEur;

  const [agreedFee, setAgreedFee] = useState<string>(String(initialAgreed));
  const [paidAmount, setPaidAmount] = useState<string>(String(initialPaid));
  const [paymentStatus, setPaymentStatus] = useState<
    "paid" | "partial" | "pending" | "unpaid" | "refunded"
  >(initialFin.paymentStatus);
  const [paymentGateway, setPaymentGateway] = useState<string>(enrollment?.paymentGateway || "bKash / BD Bank");
  const [discountReason, setDiscountReason] = useState<string>(enrollment?.discountReason || "");

  const [shareMode, setShareMode] = useState<ShareAdjustmentMode>(initialFin.shareMode || "proportional");
  const [teacherPct, setTeacherPct] = useState<string>(String(initialFin.teacherSharePercent));
  const [coordPct, setCoordPct] = useState<string>(String(initialFin.coordinatorSharePercent));
  const [customTeacherAmount, setCustomTeacherAmount] = useState<string>(
    String(
      (mode === "edit" && enrollment?.paymentCurrency === "EUR"
        ? initialFin.teacherShareEur
        : initialFin.teacherShareBdt) || 0
    )
  );
  const [customCoordAmount, setCustomCoordAmount] = useState<string>(
    String(
      (mode === "edit" && enrollment?.paymentCurrency === "EUR"
        ? initialFin.coordinatorShareEur
        : initialFin.coordinatorShareBdt) || 0
    )
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const numRate = Number(exchangeRate) > 0 ? Number(exchangeRate) : DEFAULT_EUR_TO_BDT_RATE;
  const standardInCurrency =
    currency === "BDT" ? Math.round(standardFeeEur * numRate) : standardFeeEur;

  // Live preview of shares (also previews expected share if pending so user sees what teacher/coordinator will earn once paid)
  const previewPaidForShares = useMemo(() => {
    const p = Number(paidAmount) || 0;
    if (p > 0) return p;
    if (paymentStatus === "paid") return Number(agreedFee) || 0;
    return 0;
  }, [paidAmount, paymentStatus, agreedFee]);

  const liveCalc = useMemo(() => {
    return calculateStudentPaymentAndShares({
      standardFeeEur,
      exchangeRate: numRate,
      paymentCurrency: currency,
      agreedFeeInCurrency: Number(agreedFee) || 0,
      paidAmountInCurrency: previewPaidForShares,
      paymentStatus,
      teacherSharePercent: Number(teacherPct) || 0,
      coordinatorSharePercent: Number(coordPct) || 0,
      shareMode,
      customTeacherShareInCurrency: Number(customTeacherAmount) || 0,
      customCoordinatorShareInCurrency: Number(customCoordAmount) || 0,
    });
  }, [
    standardFeeEur,
    numRate,
    currency,
    agreedFee,
    previewPaidForShares,
    paymentStatus,
    teacherPct,
    coordPct,
    shareMode,
    customTeacherAmount,
    customCoordAmount,
  ]);

  // Projected shares if student hasn't paid yet (so admin can preview the exact split on agreed fee)
  const projectedOnAgreed = useMemo(() => {
    return calculateStudentPaymentAndShares({
      standardFeeEur,
      exchangeRate: numRate,
      paymentCurrency: currency,
      agreedFeeInCurrency: Number(agreedFee) || 0,
      paidAmountInCurrency: Number(agreedFee) || 0,
      paymentStatus: "paid",
      teacherSharePercent: Number(teacherPct) || 0,
      coordinatorSharePercent: Number(coordPct) || 0,
      shareMode,
      customTeacherShareInCurrency: Number(customTeacherAmount) || 0,
      customCoordinatorShareInCurrency: Number(customCoordAmount) || 0,
    });
  }, [
    standardFeeEur,
    numRate,
    currency,
    agreedFee,
    teacherPct,
    coordPct,
    shareMode,
    customTeacherAmount,
    customCoordAmount,
  ]);

  const handleCurrencySwitch = (nextCur: "BDT" | "EUR") => {
    if (nextCur === currency) return;
    const r = numRate;
    const curAgreed = Number(agreedFee) || 0;
    const curPaid = Number(paidAmount) || 0;
    const curCustomT = Number(customTeacherAmount) || 0;
    const curCustomC = Number(customCoordAmount) || 0;

    if (nextCur === "BDT") {
      setAgreedFee(String(Math.round(curAgreed * r)));
      setPaidAmount(String(Math.round(curPaid * r)));
      setCustomTeacherAmount(String(Math.round(curCustomT * r)));
      setCustomCoordAmount(String(Math.round(curCustomC * r)));
    } else {
      setAgreedFee(String(Math.round((curAgreed / r) * 100) / 100));
      setPaidAmount(String(Math.round((curPaid / r) * 100) / 100));
      setCustomTeacherAmount(String(Math.round((curCustomT / r) * 100) / 100));
      setCustomCoordAmount(String(Math.round((curCustomC / r) * 100) / 100));
    }
    setCurrency(nextCur);
  };

  const handleSelectClient = (client: ExistingClientOption) => {
    setSelectedClient(client);
    setStudentName(client.name);
    setStudentEmail(client.email);
    setMobileNumber(client.phone || "");
    if (client.paymentStatus === "paid") {
      setPaymentStatus("paid");
      setPaidAmount(agreedFee);
    }
    setIsDropdownOpen(false);
  };

  const handleClearClient = () => {
    setSelectedClient(null);
    setStudentName("");
    setStudentEmail("");
    setMobileNumber("");
    setPaymentStatus("pending");
    setPaidAmount("0");
    setClientSearch("");
  };

  const filteredClients = existingClients.filter((c) => {
    if (!clientSearch.trim()) return true;
    const term = clientSearch.toLowerCase();
    return (
      (c.name || "").toLowerCase().includes(term) ||
      (c.email || "").toLowerCase().includes(term) ||
      (c.phone || "").toLowerCase().includes(term) ||
      (c.details || "").toLowerCase().includes(term)
    );
  });

  const isPayingLess =
    currency === "BDT"
      ? (Number(agreedFee) || 0) < Math.round(standardFeeEur * numRate) - 50
      : (Number(agreedFee) || 0) < standardFeeEur - 0.5;

  const sym = currency === "BDT" ? "৳" : "€";

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const fd = new FormData();
      fd.set("standardFeeEur", String(standardFeeEur));
      fd.set("paymentCurrency", currency);
      fd.set("exchangeRate", String(numRate));
      fd.set("agreedFee", agreedFee);
      fd.set("paidAmount", paidAmount);
      fd.set("paymentStatus", paymentStatus);
      fd.set("paymentGateway", paymentGateway);
      fd.set("discountReason", discountReason);
      fd.set("shareMode", shareMode);
      fd.set("teacherSharePercent", teacherPct);
      fd.set("coordinatorSharePercent", coordPct);
      if (shareMode === "custom") {
        fd.set("customTeacherShare", customTeacherAmount);
        fd.set("customCoordinatorShare", customCoordAmount);
      }

      if (mode === "add") {
        fd.set("registrationType", "batch");
        fd.set("batchId", batch.id);
        fd.set("desiredLevel", batch.level || course?.level || "A1");
        fd.set("studentName", studentName.trim());
        fd.set("studentEmail", studentEmail.trim());
        fd.set("mobileNumber", mobileNumber.trim());
        fd.set("candidateId", selectedClient?.candidateId || "");

        const res = await registerStudentAction(fd);
        if (!res.success) {
          setError(res.error || "Failed to add student to batch");
          return;
        }
        onSuccess({
          mode: "add",
          enrollment: res.enrollment,
          message: `${studentName} added to ${batch.batchCode} (${
            liveCalc.paymentStatus === "paid"
              ? `Paid ৳${liveCalc.amountPaidBdt.toLocaleString()}`
              : liveCalc.paymentStatus === "partial"
              ? `Partial ৳${liveCalc.amountPaidBdt.toLocaleString()} / ৳${liveCalc.netFeeBdt.toLocaleString()}`
              : `Agreed ৳${liveCalc.netFeeBdt.toLocaleString()}`
          }).`,
        });
      } else if (enrollment) {
        const res = await updateEnrollmentPaymentDetailsAction(enrollment.id, fd);
        if (!res.success) {
          setError("Failed to update payment & share details");
          return;
        }
        onSuccess({
          mode: "edit",
          updates: res.updates,
          message: `Updated payment & share split for ${enrollment.studentName}.`,
        });
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Operation failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-card border border-border rounded-3xl p-6 max-w-2xl w-full shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div>
            <h3 className="text-lg font-black text-foreground flex items-center gap-2">
              {mode === "add" ? (
                <>
                  <Users className="w-5 h-5 text-[#0F4C81]" /> Add Student to {batch.batchCode}
                </>
              ) : (
                <>
                  <SlidersHorizontal className="w-5 h-5 text-[#0F4C81]" /> Adjust Payment & Share Split
                </>
              )}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {batch.batchName} · Standard Fee: €{standardFeeEur} (≈ ৳
              {Math.round(standardFeeEur * numRate).toLocaleString()} @ {numRate} BDT/€)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground text-sm font-bold p-1"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/20 text-xs font-bold text-red-600">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Student Selection / Identity */}
          {mode === "add" ? (
            <div className="space-y-3">
              {existingClients.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-muted-foreground uppercase flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-[#0F4C81]" />
                      <span>Choose Existing Client / Candidate</span>
                    </label>
                    <span className="text-[10px] text-muted-foreground font-semibold">
                      {existingClients.length} registered
                    </span>
                  </div>

                  <div className="relative">
                    <div className="relative flex items-center">
                      <Search className="w-4 h-4 absolute left-3 text-muted-foreground pointer-events-none" />
                      <input
                        type="text"
                        value={clientSearch}
                        onChange={(e) => {
                          setClientSearch(e.target.value);
                          setIsDropdownOpen(true);
                        }}
                        onFocus={() => setIsDropdownOpen(true)}
                        placeholder="Search by client name, email, phone, or ID..."
                        className="w-full h-10 pl-9 pr-8 rounded-xl border bg-background text-xs focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                      />
                      {clientSearch ? (
                        <button
                          type="button"
                          onClick={() => setClientSearch("")}
                          className="absolute right-2.5 text-muted-foreground hover:text-foreground"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <ChevronDown
                          onClick={() => setIsDropdownOpen((o) => !o)}
                          className="w-3.5 h-3.5 absolute right-3 text-muted-foreground cursor-pointer"
                        />
                      )}
                    </div>

                    {isDropdownOpen && (
                      <div className="absolute top-full left-0 right-0 mt-1 max-h-52 overflow-y-auto rounded-xl border border-border bg-card shadow-2xl z-20 divide-y divide-border">
                        {filteredClients.length > 0 ? (
                          filteredClients.slice(0, 50).map((c) => (
                            <button
                              key={`${c.source}-${c.id}`}
                              type="button"
                              onClick={() => handleSelectClient(c)}
                              className="w-full text-left p-2.5 hover:bg-muted/70 transition-colors flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-foreground truncate">{c.name}</span>
                                  <span
                                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                                      c.source === "Candidate"
                                        ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                                        : c.source === "Client"
                                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                        : "bg-purple-500/15 text-purple-700 dark:text-purple-300"
                                    }`}
                                  >
                                    {c.source}
                                  </span>
                                  {c.details && (
                                    <span className="text-[10px] text-muted-foreground truncate">
                                      • {c.details}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-muted-foreground flex items-center gap-3 mt-0.5 truncate">
                                  {c.email && (
                                    <span className="flex items-center gap-1">
                                      <Mail className="w-3 h-3 shrink-0" />
                                      <span className="truncate">{c.email}</span>
                                    </span>
                                  )}
                                  {c.phone && (
                                    <span className="flex items-center gap-1 shrink-0">
                                      <Phone className="w-3 h-3 shrink-0" />
                                      <span>{c.phone}</span>
                                    </span>
                                  )}
                                </div>
                              </div>
                              {selectedClient?.id === c.id ? (
                                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                              ) : (
                                <span className="text-[11px] text-[#0F4C81] font-bold shrink-0">
                                  Select
                                </span>
                              )}
                            </button>
                          ))
                        ) : (
                          <div className="p-3 text-center text-xs text-muted-foreground">
                            No clients found matching &quot;{clientSearch}&quot;
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {selectedClient && (
                    <div className="p-2.5 rounded-xl bg-[#0F4C81]/10 border border-[#0F4C81]/20 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <UserCheck className="w-4 h-4 text-[#0F4C81] shrink-0" />
                        <div className="truncate">
                          <span className="font-bold text-foreground">{selectedClient.name}</span>
                          <span className="text-muted-foreground ml-1.5">
                            ({selectedClient.email || selectedClient.phone})
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleClearClient}
                        className="text-xs text-muted-foreground hover:text-red-600 font-bold p-1"
                        title="Clear selected client"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-muted-foreground uppercase mb-1">
                    Full Name *
                  </label>
                  <input
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Student Name"
                    className="w-full h-9 px-3 rounded-xl border bg-background"
                  />
                </div>
                <div>
                  <label className="block font-bold text-muted-foreground uppercase mb-1">
                    Email Address *
                  </label>
                  <input
                    required
                    type="email"
                    value={studentEmail}
                    onChange={(e) => setStudentEmail(e.target.value)}
                    placeholder="student@example.com"
                    className="w-full h-9 px-3 rounded-xl border bg-background"
                  />
                </div>
                <div>
                  <label className="block font-bold text-muted-foreground uppercase mb-1">
                    Mobile Number
                  </label>
                  <input
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="+880 17..."
                    className="w-full h-9 px-3 rounded-xl border bg-background"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-2xl bg-muted/40 border border-border/60 flex items-center justify-between">
              <div>
                <div className="font-black text-sm text-foreground">{enrollment?.studentName}</div>
                <div className="text-[11px] text-muted-foreground">
                  {enrollment?.studentEmail} · {enrollment?.sccgId || "ENR"}
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-[#0F4C81]/10 text-[#0F4C81]">
                {batch.batchCode}
              </span>
            </div>
          )}

          {/* Section: Student Payment & Less-Payment Adjustment */}
          <div className="rounded-2xl border border-border/80 bg-muted/20 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-black text-foreground flex items-center gap-1.5">
                <Wallet className="w-4 h-4 text-[#0F4C81]" />
                <span>Student Payment & Discount Adjustment</span>
              </div>

              {/* Currency Toggle (Default BDT) */}
              <div className="inline-flex rounded-xl border border-border bg-background p-0.5">
                <button
                  type="button"
                  onClick={() => handleCurrencySwitch("BDT")}
                  className={`px-3 py-1 rounded-lg text-[11px] font-black transition-all ${
                    currency === "BDT"
                      ? "bg-[#0F4C81] text-white shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  ৳ BDT (Default)
                </button>
                <button
                  type="button"
                  onClick={() => handleCurrencySwitch("EUR")}
                  className={`px-3 py-1 rounded-lg text-[11px] font-black transition-all ${
                    currency === "EUR"
                      ? "bg-[#0F4C81] text-white shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  € EUR
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-muted-foreground uppercase mb-1">
                  Standard Fee ({sym})
                </label>
                <div className="h-9 px-3 rounded-xl border bg-muted/60 flex items-center font-bold text-muted-foreground">
                  {sym}
                  {standardInCurrency.toLocaleString()}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-muted-foreground uppercase mb-1">
                  Client Agreed Fee ({sym}) *
                </label>
                <input
                  type="number"
                  min="0"
                  step={currency === "BDT" ? "1" : "0.01"}
                  value={agreedFee}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setAgreedFee(nextVal);
                    if (paymentStatus === "paid") {
                      setPaidAmount(nextVal);
                    }
                  }}
                  className="w-full h-9 px-3 rounded-xl border bg-background font-black text-foreground"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-muted-foreground uppercase mb-1">
                  Paid Now ({sym})
                </label>
                <input
                  type="number"
                  min="0"
                  step={currency === "BDT" ? "1" : "0.01"}
                  value={paidAmount}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPaidAmount(val);
                    const nPaid = Number(val) || 0;
                    const nAgreed = Number(agreedFee) || 0;
                    if (nPaid <= 0) setPaymentStatus("pending");
                    else if (nPaid >= nAgreed && nAgreed > 0) setPaymentStatus("paid");
                    else setPaymentStatus("partial");
                  }}
                  className="w-full h-9 px-3 rounded-xl border bg-background font-black text-emerald-700 dark:text-emerald-400"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-muted-foreground uppercase mb-1">
                  Rate (1 € = ৳ BDT)
                </label>
                <input
                  type="number"
                  min="1"
                  step="0.5"
                  value={exchangeRate}
                  onChange={(e) => setExchangeRate(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border bg-background font-semibold"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-muted-foreground uppercase mb-1">
                  Payment Status
                </label>
                <select
                  value={paymentStatus}
                  onChange={(e) => {
                    const st = e.target.value as typeof paymentStatus;
                    setPaymentStatus(st);
                    if (st === "paid") setPaidAmount(agreedFee);
                    else if (st === "pending" || st === "unpaid") setPaidAmount("0");
                  }}
                  className="w-full h-9 px-2.5 rounded-xl border bg-background font-bold"
                >
                  <option value="pending">⏳ Pending (৳0 Paid)</option>
                  <option value="partial">🌗 Partial / Installment Paid</option>
                  <option value="paid">✅ Paid (Full Agreed Amount)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-muted-foreground uppercase mb-1">
                  Payment Method / Gateway
                </label>
                <select
                  value={paymentGateway}
                  onChange={(e) => setPaymentGateway(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl border bg-background font-medium"
                >
                  <option value="bKash / BD Bank">bKash / BD Bank (BDT)</option>
                  <option value="BD Bank Account">BD Bank Account</option>
                  <option value="bKash">bKash</option>
                  <option value="Nagad">Nagad</option>
                  <option value="Cash (BDT)">Cash (BDT)</option>
                  <option value="SEPA / Wise (EUR)">SEPA / Wise (EUR)</option>
                  <option value="PayPal">PayPal</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-muted-foreground uppercase mb-1">
                  Discount / Adjustment Note
                </label>
                <input
                  value={discountReason}
                  onChange={(e) => setDiscountReason(e.target.value)}
                  placeholder="e.g. Scholarship / Promo / Partner discount"
                  className="w-full h-9 px-3 rounded-xl border bg-background"
                />
              </div>
            </div>

            {/* Summary pill when paying less or partial */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded-lg bg-card border font-semibold">
                  Agreed: ৳{liveCalc.netFeeBdt.toLocaleString()} (€{liveCalc.netFeeEur})
                </span>
                {isPayingLess && (
                  <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/20 font-bold">
                    Less than standard by ৳{liveCalc.discountAmountBdt.toLocaleString()} (€
                    {liveCalc.discountAmountEur})
                  </span>
                )}
              </div>
              <span className="font-bold text-muted-foreground">
                Due Remaining: ৳{liveCalc.amountRemainingBdt.toLocaleString()} (€
                {liveCalc.amountRemainingEur})
              </span>
            </div>
          </div>

          {/* Section: Teacher & Coordinator Perfect Share Adjustment */}
          <div className="rounded-2xl border border-blue-500/25 bg-gradient-to-r from-blue-500/5 via-amber-500/5 to-emerald-500/5 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="font-black text-foreground">
                  Teacher & Coordinator Share Adjustment
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Choose how instructor ({batch.teacherName}) & coordinator (
                  {batch.coordinatorName || "Coordinator"}) shares adjust when client pays less.
                </p>
              </div>
            </div>

            {/* 3 Share Mode Options */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setShareMode("proportional")}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  shareMode === "proportional"
                    ? "border-[#0F4C81] bg-[#0F4C81]/10 ring-1 ring-[#0F4C81]"
                    : "border-border bg-card hover:bg-muted/50"
                }`}
              >
                <div className="font-black text-[11px] text-foreground">
                  1. Proportional Split
                </div>
                <div className="text-[10px] text-muted-foreground mt-0.5">
                  Adjusts {teacherPct}% / {coordPct}% proportionally on actual client payment
                </div>
              </button>

              <button
                type="button"
                onClick={() => setShareMode("full-fee")}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  shareMode === "full-fee"
                    ? "border-[#0F4C81] bg-[#0F4C81]/10 ring-1 ring-[#0F4C81]"
                    : "border-border bg-card hover:bg-muted/50"
                }`}
              >
                <div className="font-black text-[11px] text-foreground">
                  2. Protect Teacher Share
                </div>
                <div className="text-[10px] text-muted-foreground mt-0.5">
                  Pay full standard {teacherPct}% / {coordPct}% (SCCG absorbs client discount)
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (shareMode !== "custom") {
                    const base = liveCalc.amountPaidBdt > 0 ? liveCalc : projectedOnAgreed;
                    setCustomTeacherAmount(
                      String(currency === "BDT" ? base.teacherShareBdt : base.teacherShareEur)
                    );
                    setCustomCoordAmount(
                      String(
                        currency === "BDT" ? base.coordinatorShareBdt : base.coordinatorShareEur
                      )
                    );
                  }
                  setShareMode("custom");
                }}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  shareMode === "custom"
                    ? "border-[#0F4C81] bg-[#0F4C81]/10 ring-1 ring-[#0F4C81]"
                    : "border-border bg-card hover:bg-muted/50"
                }`}
              >
                <div className="font-black text-[11px] text-foreground">
                  3. Custom Exact Share
                </div>
                <div className="text-[10px] text-muted-foreground mt-0.5">
                  Manually set exact {currency} payout for teacher & coordinator
                </div>
              </button>
            </div>

            {/* Percentage or Custom Amount Inputs */}
            {shareMode === "custom" ? (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[10px] font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                    Exact Teacher Share ({sym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step={currency === "BDT" ? "1" : "0.01"}
                    value={customTeacherAmount}
                    onChange={(e) => setCustomTeacherAmount(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl border bg-background font-black text-blue-700 dark:text-blue-300"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase mb-1">
                    Exact Coordinator Share ({sym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step={currency === "BDT" ? "1" : "0.01"}
                    value={customCoordAmount}
                    onChange={(e) => setCustomCoordAmount(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl border bg-background font-black text-amber-700 dark:text-amber-300"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[10px] font-bold text-blue-700 dark:text-blue-300 uppercase mb-1">
                    Instructor Share %
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={teacherPct}
                    onChange={(e) => setTeacherPct(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl border bg-background font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase mb-1">
                    Coordinator Share %
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={coordPct}
                    onChange={(e) => setCoordPct(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl border bg-background font-bold"
                  />
                </div>
              </div>
            )}

            {/* Live Perfect Share Breakdown Cards */}
            {(() => {
              const displayFin = liveCalc.amountPaidBdt > 0 ? liveCalc : projectedOnAgreed;
              const isPreviewingAgreed = liveCalc.amountPaidBdt === 0 && (Number(agreedFee) || 0) > 0;
              return (
                <div className="space-y-1.5 pt-1">
                  {isPreviewingAgreed && (
                    <div className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                      Previewing share distribution once agreed fee (৳
                      {projectedOnAgreed.netFeeBdt.toLocaleString()}) is collected:
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="bg-card/90 border border-blue-500/30 rounded-xl p-2.5">
                      <span className="text-[10px] font-bold text-blue-600 block truncate">
                        👨‍🏫 Teacher ({shareMode === "custom" ? "Custom" : `${teacherPct}%`})
                      </span>
                      <div className="text-sm font-black text-blue-700 dark:text-blue-300 mt-0.5">
                        ৳{displayFin.teacherShareBdt.toLocaleString()}
                      </div>
                      <span className="text-[10px] text-muted-foreground">
                        €{displayFin.teacherShareEur}
                      </span>
                    </div>

                    <div className="bg-card/90 border border-amber-500/30 rounded-xl p-2.5">
                      <span className="text-[10px] font-bold text-amber-600 block truncate">
                        👨‍💼 Coordinator ({shareMode === "custom" ? "Custom" : `${coordPct}%`})
                      </span>
                      <div className="text-sm font-black text-amber-700 dark:text-amber-300 mt-0.5">
                        ৳{displayFin.coordinatorShareBdt.toLocaleString()}
                      </div>
                      <span className="text-[10px] text-muted-foreground">
                        €{displayFin.coordinatorShareEur}
                      </span>
                    </div>

                    <div className="bg-card/90 border border-emerald-500/30 rounded-xl p-2.5">
                      <span className="text-[10px] font-bold text-emerald-600 block truncate">
                        🏢 SCCG Net Share
                      </span>
                      <div
                        className={`text-sm font-black mt-0.5 ${
                          displayFin.sccgShareBdt < 0
                            ? "text-red-600"
                            : "text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        ৳{displayFin.sccgShareBdt.toLocaleString()}
                      </div>
                      <span className="text-[10px] text-muted-foreground">
                        €{displayFin.sccgShareEur}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Actions */}
          <div className="flex gap-2 pt-2 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="w-1/2 h-10 rounded-xl border font-bold text-xs hover:bg-muted transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-1/2 h-10 rounded-xl bg-[#0F4C81] text-white font-bold text-xs hover:bg-[#0D3F6D] transition-colors disabled:opacity-50"
            >
              {submitting
                ? "Saving..."
                : mode === "add"
                ? "Add Student & Save Shares"
                : "Save Payment & Shares"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
