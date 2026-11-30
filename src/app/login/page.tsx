"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { firebaseAuthAction, loginAction } from "@/lib/actions";
import { firebaseLogin, firebaseGoogleLogin, firebaseLogout, getFirebaseAuth, isFirebaseConfigured } from "@/lib/firebase-auth";
import { Eye, EyeOff, Zap, ArrowRight, Shield, BarChart3, Globe } from "lucide-react";

const features = [
  { icon: BarChart3, label: "Real-time analytics", desc: "Live financial dashboards" },
  { icon: Shield, label: "Secure access", desc: "Enterprise-grade security" },
  { icon: Globe, label: "Multi-currency", desc: "BDT & EUR support" },
];

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const approved = searchParams.get("approved");
  const portalHint = searchParams.get("portal") || undefined;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!email.trim()) {
      setError("User error: Email address is required.");
      return;
    }
    if (!password) {
      setError("Password error: Password is required.");
      return;
    }

    setLoading(true);
    
    try {
      // 0. Clean old Firebase client state before authenticating new user (if configured)
      if (isFirebaseConfigured()) {
        await firebaseLogout().catch(() => {});
      }

      let fbError: { message: string; code?: string; category?: string } | null = null;

      // 1. Attempt Firebase Login first (only if client Firebase API keys are configured)
      if (isFirebaseConfigured()) {
        const result = await firebaseLogin(email, password);
        
        if (result.success) {
          // 2. Get ID Token for NextAuth session
          const auth = getFirebaseAuth();
          const idToken = await auth.currentUser?.getIdToken();
          
          if (idToken) {
            const sessionResult = await firebaseAuthAction(idToken);
            if (sessionResult.success) {
              // Central dispatcher (/dashboard) honors any admin-pinned dashboard
              // override first, then routes by role.
              router.push("/dashboard");
              router.refresh();
              return;
            }
            setError(sessionResult.error || "User Error: Your account is inactive. Please contact SCCG support.");
            setLoading(false);
            return;
          }
        } else {
          fbError = {
            message: result.error || "Authentication failed",
            code: result.errorCode,
            category: result.errorCategory,
          };

          // If this is an API configuration issue, Server issue, or Security rate limit, report it immediately!
          if (result.errorCategory === "api" || result.errorCategory === "server" || result.errorCategory === "security") {
            setError(result.error || "Authentication failed.");
            setLoading(false);
            return;
          }
        }
      }

      // 3. Fallback for non-Firebase users (SharePoint partners, experts, customers, local credentials)
      const legacyResult = await loginAction(email, password, portalHint);
      if (legacyResult.success) {
        if (portalHint === "customer") {
          router.push("/customer/dashboard");
        } else if (portalHint === "expert") {
          router.push("/expert/dashboard");
        } else {
          router.push("/dashboard");
        }
        router.refresh();
        return;
      }

      // 4. Both authentication engines failed — deliver specific failure reason
      if (fbError) {
        setError(fbError.message);
      } else {
        setError("User Error: No registered account found or incorrect credentials. Please check your email and password.");
      }
    } catch {
      setError("Server Error: An unexpected connection error occurred during authentication. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex bg-[#f5f5f7] text-[#1d1d1f]">

      {/* ── Ambient background ── */}
      {/* ── Left panel — branding (hidden on mobile) ── */}
      <div className="hidden lg:flex lg:w-5/12 xl:w-1/2 flex-col justify-between border-r border-[#e0e0e0] bg-white p-14">
        {/* Logo */}
        <div className="flex items-center gap-3">
          <img src="/assets/sccg-logo.png" alt="SCCG Logo" className="h-12 w-auto object-contain" />
          <div className="border-l border-[#e0e0e0] pl-3">
            <p className="text-[#1d1d1f] font-semibold text-[15px] leading-none">Partner Portal</p>
            <p className="text-[#7a7a7a] text-[10px] uppercase tracking-widest mt-1">by SCCG</p>
          </div>
        </div>

        {/* Headline */}
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#e0e0e0] bg-[#f5f5f7] px-3 py-1.5 mb-6">
            <span className="h-1.5 w-1.5 rounded-full bg-[#0066cc]" />
            <span className="text-xs text-[#333333] font-medium">Enterprise B2B Platform</span>
          </div>

          <h1 className="text-5xl xl:text-6xl font-semibold text-[#1d1d1f] leading-[1.05]">
            Your business,
            <br />
            <span className="text-[#0066cc]">
              crystal clear.
            </span>
          </h1>

          <p className="mt-6 text-[#7a7a7a] text-lg leading-relaxed max-w-sm">
            Access orders, financials, clients and performance insights — all in one place.
          </p>

          {/* Feature list */}
          <div className="mt-10 space-y-4">
            {features.map((f) => (
              <div key={f.label} className="flex items-center gap-4">
                <div className="h-10 w-10 rounded-lg bg-[#f5f5f7] border border-[#e0e0e0] flex items-center justify-center shrink-0">
                  <f.icon className="h-4.5 w-4.5 text-[#0066cc]" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#1d1d1f]">{f.label}</p>
                  <p className="text-xs text-[#7a7a7a]">{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom */}
        <div className="text-[10px] text-[#7a7a7a] space-y-1">
          <p className="font-semibold text-[#333333] uppercase tracking-widest">SCCG Career Lab UG (Haftungsbeschränkt)</p>
          <p>Julius-Ludowieg-Straße 46, 21073 Hamburg</p>
          <p>© 2026 SCCG. All rights reserved.</p>
        </div>
      </div>

      {/* ── Right panel — login form ── */}
      <div className="flex-1 flex items-center justify-center p-6 relative z-10">
        <div className="w-full max-w-[400px] rounded-lg border border-[#e0e0e0] bg-white p-6 shadow-sm sm:p-8">

          {/* Card */}
          <div>

            {/* Mobile logo */}
            <div className="flex lg:hidden items-center gap-3 mb-8">
              <img src="/assets/sccg-logo.png" alt="SCCG Logo" className="h-10 w-auto object-contain" />
              <p className="text-[#1d1d1f] font-semibold text-sm border-l border-[#e0e0e0] pl-3">SCCG Partner Portal</p>
            </div>

            <h2 className="text-2xl font-semibold text-[#1d1d1f] tracking-tight">
              Welcome back
            </h2>
            <p className="text-[#7a7a7a] text-sm mt-1.5 mb-8">Sign in to your account to continue</p>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Email */}
              <div>
                <label className="block text-xs font-semibold text-[#7a7a7a] uppercase tracking-wider mb-2">
                  Email Address
                </label>
                <div className={`relative rounded-md transition-all duration-200 ${focusedField === "email" ? "ring-2 ring-[#0071e3]/30" : ""}`}>
                  <input
                    id="email"
                    type="email"
                    placeholder="you@partner.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onFocus={() => setFocusedField("email")}
                    onBlur={() => setFocusedField(null)}
                    required
                    className="w-full h-12 px-4 rounded-md bg-white border border-[#d2d2d7] text-[#1d1d1f] placeholder:text-[#7a7a7a] text-sm outline-none transition-all focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/20"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label className="block text-xs font-semibold text-[#7a7a7a] uppercase tracking-wider mb-2">
                  Password
                </label>
                <div className={`relative rounded-md transition-all duration-200 ${focusedField === "password" ? "ring-2 ring-[#0071e3]/30" : ""}`}>
                  <input
                    id="password"
                    type={showPass ? "text" : "password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onFocus={() => setFocusedField("password")}
                    onBlur={() => setFocusedField(null)}
                    required
                    className="w-full h-12 px-4 pr-12 rounded-md bg-white border border-[#d2d2d7] text-[#1d1d1f] placeholder:text-[#7a7a7a] text-sm outline-none transition-all focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7a7a7a] hover:text-[#1d1d1f] transition-colors"
                  >
                    {showPass ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
                  </button>
                </div>
              </div>

              {/* Account Activated Success Banner */}
              {approved === "true" && !error && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                  <div className="h-4 w-4 rounded-full bg-emerald-500/30 flex items-center justify-center shrink-0 mt-0.5">
                    <span className="text-emerald-400 text-[10px] font-bold">✓</span>
                  </div>
                  <p className="text-sm text-emerald-400">
                    Account activated successfully! Please sign in to launch your partner console.
                  </p>
                </div>
              )}

              {/* Error */}
              {error && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/20">
                  <div className="h-4 w-4 rounded-full bg-red-500/30 flex items-center justify-center shrink-0 mt-0.5">
                    <span className="text-red-400 text-[10px] font-bold">!</span>
                  </div>
                  <p className="text-sm text-red-400">{error}</p>
                </div>
              )}

              {/* Forgot password */}
              <div className="flex justify-end">
                <a href="/forgot-password" className="text-xs text-[#0066cc] hover:text-[#004f9e] font-medium transition-colors">
                  Forgot password?
                </a>
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className="relative w-full h-12 rounded-full bg-[#0066cc] font-medium text-sm text-white transition-colors hover:bg-[#005bb5] mt-2 disabled:opacity-70"
              >
                <span className="relative z-10 flex items-center justify-center gap-2">
                  {loading ? (
                    <>
                      <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                      Signing in…
                    </>
                  ) : (
                    <>
                      Sign In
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
                  <span className="bg-white px-2 text-[#7a7a7a]">Or continue with</span>
                </div>
              </div>

              {/* Google Button */}
              <button
                type="button"
                onClick={async () => {
                  setError("");
                  setLoading(true);
                  try {
                    const result = await firebaseGoogleLogin();
                    if (result.success) {
                      const idToken = await getFirebaseAuth().currentUser?.getIdToken();
                      if (idToken) {
                        const authResult = await firebaseAuthAction(idToken);
                        if (!authResult.success) {
                          setError(authResult.error || "Failed to synchronize session.");
                          setLoading(false);
                          return;
                        }
                      }
                      // Central dispatcher (/dashboard) honors any admin-pinned
                      // dashboard override first, then routes by role.
                      router.push("/dashboard");
                      router.refresh();
                    } else {
                      setError(result.error || "Google login error: Could not complete sign in.");
                      setLoading(false);
                    }
                  } catch (err: unknown) {
                    const msg = err instanceof Error ? err.message : String(err || "");
                    if (msg.includes("popup-closed") || msg.includes("cancelled")) {
                      setError("Google sign-in cancelled: The authentication popup was closed before completion.");
                    } else if (msg.includes("popup-blocked")) {
                      setError("Browser error: Popup was blocked by your browser. Please allow popups for this site and try again.");
                    } else {
                      setError("Server error: An unexpected error occurred during Google sign in.");
                    }
                    setLoading(false);
                  }
                }}
                disabled={loading}
                className="w-full h-12 rounded-full bg-white border border-[#d2d2d7] flex items-center justify-center gap-3 font-medium text-sm text-[#1d1d1f] transition-colors hover:bg-[#f5f5f7] disabled:opacity-50"
              >
                <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" className="w-5 h-5 font-[family-name:var(--font-outfit)]" />
                Sign in with Google
              </button>
            </form>


            {/* Create account link */}
            <p className="text-center text-sm text-[#7a7a7a] mt-8">
              Don&apos;t have an account?{" "}
              <a href="/register" className="text-[#0066cc] hover:text-[#004f9e] font-medium transition-colors">
                Create account
              </a>
            </p>
          </div>
          <p className="mt-4 text-center text-xs text-[#7a7a7a]">
            <a href="/impressum" className="hover:text-[#1d1d1f] underline underline-offset-4">Impressum</a>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-[#f5f5f7] p-6">
        <div className="animate-pulse flex flex-col items-center gap-3">
          <div className="h-10 w-10 rounded-full border-2 border-[#d2d2d7] border-t-[#0066cc] animate-spin" />
          <p className="text-[#7a7a7a] text-xs tracking-widest uppercase font-medium">Loading secure sign in...</p>
        </div>
      </div>
    }>
      <LoginContent />
    </Suspense>
  );
}
