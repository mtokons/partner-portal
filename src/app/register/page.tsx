"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Zap, ArrowRight, Eye, EyeOff, User, Mail, Phone, Building,
  Shield, Users, UserCheck, CheckCircle2, AlertCircle, Clock,
} from "lucide-react";
import { firebaseAuthAction, syncCustomerCandidateAction } from "@/lib/actions";
import { firebaseRegister, firebaseGoogleLogin, firebaseGoogleSignup, getFirebaseAuth, type FirebaseUserRole } from "@/lib/firebase-auth";

type UserRole = FirebaseUserRole;

const roleOptions: Array<{ value: UserRole; label: string; desc: string; icon: typeof Users; color: string }> = [
  { value: "partner", label: "Partner", desc: "Manage clients, orders & financials", icon: Building, color: "bg-[#0066cc]" },
  { value: "customer", label: "Customer", desc: "Access packages, sessions & invoices", icon: Users, color: "bg-emerald-600" },
  { value: "expert", label: "Expert", desc: "Deliver sessions & track payments", icon: UserCheck, color: "bg-slate-700" },
];

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
    role: "partner" as UserRole,
    company: "",
    specialization: "",
  });
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);

  function update(field: string, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!form.name.trim()) {
      setError("User Error: Full name is required.");
      return;
    }
    if (!form.email.trim() || !/^\S+@\S+\.\S+$/.test(form.email)) {
      setError("Validation Error: A valid email address is required.");
      return;
    }
    if (form.password.length < 6) {
      setError("Password Error: Password must be at least 6 characters.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError("Password Error: Passwords do not match. Please verify both password fields.");
      return;
    }

    setLoading(true);
    try {
      // 1. Firebase Registration (Real Cloud Auth with server fallback)
      const result = await firebaseRegister(
        form.email,
        form.password,
        form.name,
        form.phone,
        form.role,
        { company: form.company || undefined, specialization: form.specialization || undefined }
      );

      if (result.success) {
        // Dispatch welcome email notification to the new user
        fetch("/api/auth/send-registration-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: form.email,
            name: form.name,
            role: form.role,
            company: form.company,
          }),
        }).catch((e) => console.warn("[Register] Could not dispatch welcome email:", e));

        if (form.role === "customer") {
          syncCustomerCandidateAction({
            email: form.email,
            fullName: form.name,
            phone: form.phone,
            partnerId: "SCCG-DIRECT",
            partnerName: "SCCG Direct",
          }).catch(() => {});
        }

        // Automatically create session and redirect for all roles
        let idToken: string | undefined;
        try {
          const fbAuth = getFirebaseAuth();
          idToken = await fbAuth.currentUser?.getIdToken();
        } catch {
          // Non-fatal if client SDK instance is unavailable
        }

        if (idToken) {
          const sessionResult = await firebaseAuthAction(idToken);
          if (sessionResult.success) {
            const redirectPath = 
              form.role === "customer" ? "/customer/dashboard" :
              form.role === "expert" ? "/expert/dashboard" :
              (form.role as string) === "project-partner" || (form.role as string) === "project-partner-admin" ? "/project-partner/dashboard" :
              "/partner/dashboard";
            router.push(redirectPath);
            router.refresh();
            return;
          }
        }
        setSuccess(true);
      } else {
        setError(result.error || "Server Error: Could not complete registration. Please try again.");
      }
    } catch {
      setError("Server Error: An unexpected server error occurred during registration. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  // Success state
  if (success) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f5f5f7] p-6">
        <div className="w-full max-w-md mx-auto">
          <div className="rounded-lg border border-[#e0e0e0] bg-white p-8 text-center shadow-sm sm:p-10">
            <div className={`mx-auto h-16 w-16 rounded-full flex items-center justify-center mb-6 border ${
              form.role === "customer" 
                ? "bg-emerald-50 border-emerald-200"
                : "bg-amber-50 border-amber-200"
            }`}>
              {form.role === "customer" ? (
                <CheckCircle2 className="h-8 w-8 text-emerald-700" />
              ) : (
                <Clock className="h-8 w-8 text-amber-700" />
              )}
            </div>
            <h2 className="text-2xl font-semibold text-[#1d1d1f] mb-2">
              {form.role === "customer" ? "Account Created!" : "Application Received!"}
            </h2>
            <p className="text-[#7a7a7a] text-sm mb-6">
              {form.role === "customer" ? (
                <>
                  A verification email has been sent to <strong className="text-[#1d1d1f]">{form.email}</strong>.
                  Please verify your email before signing in.
                </>
              ) : (
                <>
                  Your request to join as a <strong className="text-[#1d1d1f] capitalize">{form.role}</strong> has been received.
                  Please verify your email first, then wait for an administrator to approve your portal access.
                </>
              )}
            </p>
            {form.role === "customer" ? (
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-full bg-[#0066cc] px-6 py-3 font-medium text-sm text-white transition-colors hover:bg-[#005bb5] group"
              >
                Go to Sign In
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
            ) : (
              <div className="text-xs text-[#7a7a7a] italic">
                You will receive an email once your account is active.
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#f5f5f7] text-[#1d1d1f]">

      {/* Left branding (hidden on mobile) */}
      <div className="hidden lg:flex lg:w-5/12 xl:w-1/2 flex-col justify-between border-r border-[#e0e0e0] bg-white p-14">
        <div className="flex items-center gap-3">
          <img src="/assets/sccg-logo.png" alt="SCCG Logo" className="h-12 w-auto object-contain" />
          <div className="border-l border-[#e0e0e0] pl-3">
            <p className="text-[#1d1d1f] font-semibold text-[15px] leading-none">Partner Portal</p>
            <p className="text-[#7a7a7a] text-[10px] uppercase tracking-widest mt-1">by SCCG</p>
          </div>
        </div>

        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#e0e0e0] bg-[#f5f5f7] px-3 py-1.5 mb-6">
            <span className="h-1.5 w-1.5 rounded-full bg-[#0066cc]" />
            <span className="text-xs text-[#333333] font-medium">Create Your Account</span>
          </div>
          <h1 className="text-5xl xl:text-6xl font-semibold text-[#1d1d1f] leading-[1.05]">
            Join the
            <br />
            <span className="text-[#0066cc]">
              platform.
            </span>
          </h1>
          <p className="mt-6 text-[#7a7a7a] text-lg leading-relaxed max-w-sm">
            Register as a Partner, Customer, or Expert and start collaborating.
          </p>

          {/* Role cards preview */}
          <div className="mt-10 space-y-3">
            {roleOptions.map((r) => (
              <div key={r.value} className="flex items-center gap-4">
                <div className={`h-10 w-10 rounded-lg ${r.color} flex items-center justify-center shrink-0`}>
                  <r.icon className="h-4.5 w-4.5 text-white" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#1d1d1f]">{r.label}</p>
                  <p className="text-xs text-[#7a7a7a]">{r.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="text-[10px] text-[#7a7a7a] space-y-1">
          <p className="font-semibold text-[#333333] uppercase tracking-widest leading-none">SCCG Career Lab UG (Haftungsbeschränkt)</p>
          <p>Julius-Ludowieg-Straße 46, 21073 Hamburg</p>
          <p>© 2026 SCCG. All rights reserved.</p>
        </div>
      </div>

      {/* Right — Registration form */}
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 relative z-10 overflow-y-auto">
        <div className="w-full max-w-[440px] my-8">
          <div className="rounded-lg border border-[#e0e0e0] bg-white p-6 shadow-sm sm:p-8">

            {/* Mobile logo */}
            <div className="flex lg:hidden items-center gap-3 mb-6">
              <img src="/assets/sccg-logo.png" alt="SCCG Logo" className="h-9 w-auto object-contain" />
              <p className="text-[#1d1d1f] font-semibold text-sm border-l border-[#e0e0e0] pl-3">SCCG Partner Portal</p>
            </div>

            <h2 className="text-2xl font-semibold text-[#1d1d1f] tracking-tight">
              Create Account
            </h2>
            <p className="text-[#7a7a7a] text-sm mt-1.5 mb-6">Fill in your details to get started</p>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Role selector */}
              <div>
                <label className="block text-xs font-semibold text-[#7a7a7a] uppercase tracking-wider mb-2">Account Type</label>
                <div className="grid grid-cols-3 gap-2">
                  {roleOptions.map((r) => (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => update("role", r.value)}
                      className={`relative flex flex-col items-center gap-1.5 p-3 rounded-xl border transition-all duration-200 ${
                        form.role === r.value
                          ? "border-[#0066cc] bg-[#0066cc]/5 ring-2 ring-[#0066cc]/15"
                            : "border-[#e0e0e0] bg-white hover:border-[#b8b8bd] hover:bg-[#f5f5f7]"
                      }`}
                    >
                      <div className={`h-8 w-8 rounded-md ${r.color} flex items-center justify-center`}>
                        <r.icon className="h-4 w-4 text-white" />
                      </div>
                      <span className={`text-xs font-semibold ${form.role === r.value ? "text-[#1d1d1f]" : "text-[#7a7a7a]"}`}>
                        {r.label}
                      </span>
                      {form.role === r.value && (
                        <div className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-[#0066cc] flex items-center justify-center">
                          <CheckCircle2 className="h-3 w-3 text-white" />
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Full name */}
              <InputField
                label="Full Name"
                icon={User}
                type="text"
                placeholder="John Doe"
                value={form.name}
                onChange={(v) => update("name", v)}
                focused={focusedField === "name"}
                onFocus={() => setFocusedField("name")}
                onBlur={() => setFocusedField(null)}
                required
              />

              {/* Email */}
              <InputField
                label="Email Address"
                icon={Mail}
                type="email"
                placeholder="you@example.com"
                value={form.email}
                onChange={(v) => update("email", v)}
                focused={focusedField === "email"}
                onFocus={() => setFocusedField("email")}
                onBlur={() => setFocusedField(null)}
                required
              />

              {/* Phone */}
              <InputField
                label="Phone Number"
                icon={Phone}
                type="tel"
                placeholder="+49 170 xxxxxxx"
                value={form.phone}
                onChange={(v) => update("phone", v)}
                focused={focusedField === "phone"}
                onFocus={() => setFocusedField("phone")}
                onBlur={() => setFocusedField(null)}
              />

              {/* Company (for partner/customer) */}
              {(form.role === "partner" || form.role === "customer") && (
                <InputField
                  label="Company"
                  icon={Building}
                  type="text"
                  placeholder="Your company name"
                  value={form.company}
                  onChange={(v) => update("company", v)}
                  focused={focusedField === "company"}
                  onFocus={() => setFocusedField("company")}
                  onBlur={() => setFocusedField(null)}
                />
              )}

              {/* Specialization (for expert) */}
              {form.role === "expert" && (
                <InputField
                  label="Specialization"
                  icon={Shield}
                  type="text"
                  placeholder="e.g., Business Consulting"
                  value={form.specialization}
                  onChange={(v) => update("specialization", v)}
                  focused={focusedField === "specialization"}
                  onFocus={() => setFocusedField("specialization")}
                  onBlur={() => setFocusedField(null)}
                />
              )}

              {/* Password */}
              <div>
                <label className="block text-xs font-semibold text-[#7a7a7a] uppercase tracking-wider mb-2">Password</label>
                <div className={`relative rounded-md transition-all duration-200 ${focusedField === "password" ? "ring-2 ring-[#0071e3]/30" : ""}`}>
                  <input
                    type={showPass ? "text" : "password"}
                    placeholder="Min 6 characters"
                    value={form.password}
                    onChange={(e) => update("password", e.target.value)}
                    onFocus={() => setFocusedField("password")}
                    onBlur={() => setFocusedField(null)}
                    required
                    className="w-full h-11 px-4 pr-12 rounded-md bg-white border border-[#d2d2d7] text-[#1d1d1f] placeholder:text-[#7a7a7a] text-sm outline-none transition-all focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7a7a7a] hover:text-[#1d1d1f] transition-colors"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Confirm Password */}
              <div>
                <label className="block text-xs font-semibold text-[#7a7a7a] uppercase tracking-wider mb-2">Confirm Password</label>
                <div className={`relative rounded-md transition-all duration-200 ${focusedField === "confirm" ? "ring-2 ring-[#0071e3]/30" : ""}`}>
                  <input
                    type={showPass ? "text" : "password"}
                    placeholder="Repeat password"
                    value={form.confirmPassword}
                    onChange={(e) => update("confirmPassword", e.target.value)}
                    onFocus={() => setFocusedField("confirm")}
                    onBlur={() => setFocusedField(null)}
                    required
                    className="w-full h-11 px-4 rounded-md bg-white border border-[#d2d2d7] text-[#1d1d1f] placeholder:text-[#7a7a7a] text-sm outline-none transition-all focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/20"
                  />
                </div>
                {form.confirmPassword && form.password !== form.confirmPassword && (
                  <p className="text-xs text-red-400 mt-1">Passwords do not match</p>
                )}
              </div>

              {/* Error */}
              {error && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/20">
                  <div className="h-4 w-4 rounded-full bg-red-500/30 flex items-center justify-center shrink-0 mt-0.5">
                    <span className="text-red-400 text-[10px] font-bold">!</span>
                  </div>
                  <p className="text-sm text-red-400">{error}</p>
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className="relative w-full h-12 rounded-full bg-[#0066cc] font-medium text-sm text-white transition-colors hover:bg-[#005bb5] disabled:opacity-70"
              >
                <span className="relative z-10 flex items-center justify-center gap-2">
                  {loading ? (
                    <>
                      <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                      Creating account…
                    </>
                  ) : (
                    <>
                      Create Account
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </>
                  )}
                </span>
              </button>

              {/* Divider */}
              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#e0e0e0]" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-white px-2 text-[#7a7a7a]">Or register with</span>
                </div>
              </div>

              {/* Google Button */}
              <button
                type="button"
                onClick={async () => {
                  setError("");
                  setLoading(true);
                  try {
                    const result = await firebaseGoogleSignup(form.role, form.company, form.specialization);
                    if (result.success) {
                      if (form.role === "customer") {
                        const cur = getFirebaseAuth().currentUser;
                        syncCustomerCandidateAction({
                          email: cur?.email || form.email,
                          fullName: cur?.displayName || form.name,
                          phone: cur?.phoneNumber || form.phone,
                          partnerId: "SCCG-DIRECT",
                          partnerName: "SCCG Direct",
                        }).catch(() => {});
                      }
                      try {
                        const idToken = await getFirebaseAuth().currentUser?.getIdToken();
                        if (idToken) await firebaseAuthAction(idToken);
                      } catch { /* session creation may fail, but account exists */ }
                      setSuccess(true);
                      setLoading(false);
                      router.push("/dashboard");
                      router.refresh();
                    } else {
                      setError(result.error || "Google registration error: Could not complete registration.");
                      setLoading(false);
                    }
                  } catch (err: unknown) {
                    const msg = err instanceof Error ? err.message : String(err || "");
                    if (msg.includes("popup-closed") || msg.includes("cancelled")) {
                      setError("Google sign-in cancelled: The authentication popup was closed before completion.");
                    } else if (msg.includes("popup-blocked")) {
                      setError("Browser error: Popup was blocked by your browser. Please allow popups for this site and try again.");
                    } else {
                      setError("Server error: An unexpected error occurred during Google registration.");
                    }
                    setLoading(false);
                  }
                }}
                disabled={loading}
                className="w-full h-12 rounded-full bg-white border border-[#d2d2d7] flex items-center justify-center gap-3 font-medium text-sm text-[#1d1d1f] transition-colors hover:bg-[#f5f5f7] disabled:opacity-50"
              >
                <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" className="w-5 h-5" />
                Register with Google
              </button>
            </form>

            {/* Sign in link */}
            <p className="text-center text-sm text-[#7a7a7a] mt-6">
              Already have an account?{" "}
              <Link href="/login" className="text-[#0066cc] hover:text-[#004f9e] font-medium transition-colors">
                Sign in
              </Link>
            </p>
          </div>
          <p className="mt-4 text-center text-xs text-[#7a7a7a]">
            <Link href="/impressum" className="hover:text-[#1d1d1f] underline underline-offset-4">Impressum</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
// ── Reusable Input Field ──

function InputField({
  label, icon: Icon, type, placeholder, value, onChange, focused, onFocus, onBlur, required,
}: {
  label: string; icon: typeof User; type: string; placeholder: string;
  value: string; onChange: (v: string) => void;
  focused: boolean; onFocus: () => void; onBlur: () => void; required?: boolean;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-[#7a7a7a] uppercase tracking-wider mb-2">{label}</label>
      <div className={`relative rounded-md transition-all duration-200 ${focused ? "ring-2 ring-[#0071e3]/30" : ""}`}>
        <Icon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7a7a7a]" />
        <input
          type={type}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={onFocus}
          onBlur={onBlur}
          required={required}
          className="w-full h-11 pl-10 pr-4 rounded-md bg-white border border-[#d2d2d7] text-[#1d1d1f] placeholder:text-[#7a7a7a] text-sm outline-none transition-all focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/20"
        />
      </div>
    </div>
  );
}

