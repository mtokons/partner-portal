"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Product, SessionUser, CartItem } from "@/types";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  CalendarCheck,
  Check,
  CircleHelp,
  ClipboardCheck,
  CreditCard,
  Crown,
  FileSignature,
  FileText,
  Factory,
  GraduationCap,
  Handshake,
  IdCard,
  Languages,
  ListChecks,
  Mail,
  MailOpen,
  MessagesSquare,
  Pause,
  Phone,
  Plane,
  Play,
  PlaneLanding,
  Rocket,
  School,
  Search,
  Settings,
  Stamp,
  Star,
  UserCheck,
  UserRound,
  Users,
  Wallet,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  PATHS,
  SCCG_JOURNEY,
  WHY_LEARN_GERMAN,
  WHY_SCCG,
  isPathId,
  type PathDef,
  type PathId,
  type PlanDef,
  type PlanIcon,
  type StepIcon,
} from "./catalog";
import { getPackagePricing, type PackagePricing } from "@/lib/package-pricing";

const NAVY = "#14306B";
const ORANGE = "#F28C28";

const STEP_ICONS: Record<StepIcon, LucideIcon> = {
  "user-check": UserCheck,
  languages: Languages,
  "file-text": FileText,
  briefcase: BriefcaseBusiness,
  messages: MessagesSquare,
  "file-signature": FileSignature,
  "id-card": IdCard,
  "plane-landing": PlaneLanding,
  "list-checks": ListChecks,
  school: School,
  settings: Settings,
  "mail-open": MailOpen,
  "badge-check": BadgeCheck,
  "user-round": UserRound,
  stamp: Stamp,
  handshake: Handshake,
  "clipboard-check": ClipboardCheck,
};

const PLAN_ICONS: Record<PlanIcon, LucideIcon> = {
  clipboard: ClipboardCheck,
  search: Search,
  plane: Plane,
  crown: Crown,
};

const PATH_ICONS: Record<PathId, { icon: LucideIcon; color: string }> = {
  career: { icon: BriefcaseBusiness, color: NAVY },
  study: { icon: GraduationCap, color: NAVY },
  ausbildung: { icon: Factory, color: NAVY },
  opportunity: { icon: IdCard, color: NAVY },
  german: { icon: Languages, color: NAVY },
};

const JOURNEY_ICONS: LucideIcon[] = [UserRound, Mail, CreditCard, MessagesSquare, Rocket];
const WHY_ICONS: LucideIcon[] = [GraduationCap, Handshake, Star, Wallet, Phone];

interface ShopClientProps {
  products: Product[];
  user?: SessionUser | null;
}

function priceOf(p: Product): number {
  return Number(p.retailPriceEur || p.price || 0);
}

function formatEur(n: number): string {
  return `€${n.toLocaleString("de-DE", { maximumFractionDigits: 2 })}`;
}

export default function ShopClient({ products, user }: ShopClientProps) {
  const router = useRouter();
  const [path, setPath] = useState<PathId | null>(null);
  const [buying, setBuying] = useState<string | null>(null);

  const bySku = useMemo(() => {
    const m = new Map<string, Product>();
    for (const p of products) {
      if (p.isAvailable === false || !p.sku) continue;
      m.set(p.sku.trim().toUpperCase(), p);
    }
    return m;
  }, [products]);

  const resolve = useCallback(
    (plan: PlanDef): Product | undefined => {
      for (const sku of plan.skus) {
        const hit = bySku.get(sku.toUpperCase());
        if (hit) return hit;
      }
      return undefined;
    },
    [bySku]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref") || params.get("promo") || params.get("code");
    if (ref) localStorage.setItem("sccg_referral_code", ref.trim().toUpperCase());

    const sync = () => {
      const p = new URLSearchParams(window.location.search).get("path");
      setPath(isPathId(p) ? p : null);
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  function openPath(next: PathId | null) {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("path", next);
    else url.searchParams.delete("path");
    window.history.pushState({}, "", url.toString());
    setPath(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function buy(product: Product) {
    setBuying(product.id);
    const item: CartItem = { product, quantity: 1, effectivePrice: priceOf(product) };
    const cart = [item];
    localStorage.setItem("marketplace_cart", JSON.stringify(cart));
    window.dispatchEvent(new CustomEvent("sccg_cart_updated", { detail: cart }));
    router.push("/marketplace/checkout");
  }

  const active = path ? PATHS.find((p) => p.id === path) : undefined;

  return (
    <div className="pb-16 page-enter">
      {active ? (
        <PathView
          def={active}
          resolve={resolve}
          onBuy={buy}
          buying={buying}
          onBack={() => openPath(null)}
        />
      ) : (
        <HomeView onSelect={openPath} user={user} />
      )}
    </div>
  );
}

/* ─────────────────────────────── Home ─────────────────────────────── */

function HomeView({ onSelect, user }: { onSelect: (id: PathId) => void; user?: SessionUser | null }) {
  return (
    <div className="space-y-10">
      <section className="relative overflow-hidden bg-[#f5f5f7] px-6 pb-14 pt-16 text-center text-[#1d1d1f] sm:pb-20 sm:pt-24">

        <div className="relative mx-auto max-w-3xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#0066cc] sm:text-xs">
            Germany-Focused Education &amp; Career Specialists
          </p>
          <h1 className="mt-5 font-semibold leading-[1.1]">
            <span className="block text-xl font-medium text-[#7a7a7a] sm:text-2xl">Welcome to</span>
            <span className="mt-1 block text-4xl font-semibold sm:text-6xl">SCCG Career Lab Germany</span>
          </h1>
          <div className="mx-auto mt-6 flex items-center justify-center gap-3" aria-hidden="true">
            <span className="h-px w-12 bg-[#d2d2d7]" />
            <span className="h-1.5 w-1.5 rotate-45 bg-[#0066cc]" />
            <span className="h-px w-12 bg-[#d2d2d7]" />
          </div>
          <p className="mt-5 text-base text-[#333333] sm:text-lg">Empowering Your Future in Germany</p>
          {user && (
            <p className="mt-2 text-xs text-[#7a7a7a]">
              Signed in as <strong className="text-[#1d1d1f]">{user.name || user.email}</strong>
            </p>
          )}
          <a
            href="#paths"
            className="mt-8 inline-flex items-center justify-center gap-2 rounded-full bg-[#0066cc] px-8 py-3.5 text-sm font-medium text-white transition-colors hover:bg-[#005bb5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071e3] focus-visible:ring-offset-2 motion-reduce:transition-none"
          >
            Start Your Journey Here <ArrowRight className="h-4 w-4" />
          </a>

          <ul className="mt-10 flex flex-wrap items-center justify-center gap-2.5">
            {[
              { icon: Handshake, text: "Personalized one-to-one consultation" },
              { icon: CalendarCheck, text: "Free initial consultation" },
              { icon: GraduationCap, text: "Study, Ausbildung & career in one place" },
            ].map(({ icon: ChipIcon, text }) => (
              <li key={text} className="inline-flex items-center gap-2 rounded-full border border-[#e0e0e0] bg-white px-3.5 py-1.5 text-xs text-[#333333]">
                <ChipIcon className="h-3.5 w-3.5 text-[#0066cc]" /> {text}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="paths" className="scroll-mt-24 space-y-8">
        <div className="text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#0066cc]">Choose your path</p>
          <h2 className="mx-auto mt-2 max-w-2xl text-2xl font-semibold leading-snug sm:text-3xl" style={{ color: NAVY }}>
            Select the option that best aligns with your goals
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
          {PATHS.map((p, i) => {
            const { icon: Icon } = PATH_ICONS[p.id];
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelect(p.id)}
                className={`group relative flex min-h-32 items-center gap-4 overflow-hidden rounded-lg border border-[#e0e0e0] bg-white px-5 py-6 text-left transition-colors duration-200 hover:border-[#0066cc] hover:bg-[#fafafc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071e3] focus-visible:ring-offset-2 motion-reduce:transition-none lg:col-span-2 ${
                  i === 3 ? "lg:col-start-2" : ""
                }`}
              >
                <span
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-[#0066cc]/10 text-[#0066cc] transition-colors duration-200 group-hover:bg-[#0066cc] group-hover:text-white"
                >
                  <Icon className="h-7 w-7" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold leading-snug sm:text-xl" style={{ color: NAVY }}>
                    {p.label}
                  </span>
                  <span className="mt-1 block text-xs leading-snug text-slate-500 sm:text-[13px]">{p.tagline}</span>
                </span>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#e0e0e0] text-[#0066cc] transition-colors duration-200 group-hover:border-[#0066cc] group-hover:bg-[#0066cc] group-hover:text-white">
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                </span>
              </button>
            );
          })}
        </div>

        <div className="mx-auto flex max-w-3xl flex-col items-center gap-4 rounded-lg border border-[#e0e0e0] bg-[#fafafc] px-6 py-6 text-center sm:flex-row sm:text-left">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-white" style={{ backgroundColor: NAVY }}>
            <CircleHelp className="h-7 w-7" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-xl font-semibold leading-snug" style={{ color: NAVY }}>
              Not Sure Which Path Is Right for You?
            </h3>
            <p className="mt-1 text-sm text-slate-600">Talk to an SCCG advisor. Your initial consultation is free, before you decide.</p>
          </div>
          <Link
            href="/book"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#0066cc] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-[#005bb5] motion-reduce:transition-none"
          >
            <CalendarCheck className="h-4 w-4" /> Book Your Free Consultation
          </Link>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
        <h2 className="text-xl font-semibold sm:text-2xl" style={{ color: NAVY }}>
          Why Choose SCCG Career Lab?
        </h2>
        <div className="mt-2 h-0.5 w-12 bg-[#0066cc]" aria-hidden="true" />
        <ul className="mt-5 grid grid-cols-1 gap-x-8 gap-y-3.5 sm:grid-cols-2">
          {WHY_SCCG.map((line, i) => {
            const Icon = WHY_ICONS[i % WHY_ICONS.length];
            return (
              <li key={line} className="flex items-center gap-3 text-sm text-slate-700">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0066cc]/10 text-[#0066cc]">
                  <Icon className="h-4 w-4" />
                </span>
                {line}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/* ─────────────────────────────── Path ─────────────────────────────── */

interface PathViewProps {
  def: PathDef;
  resolve: (plan: PlanDef) => Product | undefined;
  onBuy: (p: Product) => void;
  buying: string | null;
  onBack: () => void;
}

function PathView({ def, resolve, onBuy, buying, onBack }: PathViewProps) {
  const { icon: Icon } = PATH_ICONS[def.id];
  const [hoverKey, setHoverKey] = useState<string | null>(null);

  return (
    <div className="space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-[#14306B]"
      >
        <ArrowLeft className="h-4 w-4" /> All programmes
      </button>

      <section
        className={`relative overflow-hidden border-y border-[#e0e0e0] bg-[#f5f5f7] px-6 text-center text-[#1d1d1f] ${
          def.steps.length > 0 ? "pb-24 pt-12" : "py-12"
        }`}
      >
        <div className="relative">
          <div className="inline-flex items-center gap-3">
            {def.id === "german" ? (
              <span className="rounded-md bg-[#0066cc]/10 px-2.5 py-1 text-sm font-semibold text-[#0066cc]">DE</span>
            ) : (
              <Icon className="h-9 w-9 text-[#0066cc] sm:h-11 sm:w-11" />
            )}
            <h1 className="text-2xl font-semibold sm:text-4xl">{def.title}</h1>
          </div>
          <p className="mt-3 text-base text-[#7a7a7a] sm:text-xl">{def.tagline}</p>
        </div>
      </section>

      {def.steps.length > 0 && <JourneyStrip def={def} />}

      {def.id === "german" ? (
        <GermanPlans def={def} resolve={resolve} onBuy={onBuy} buying={buying} />
      ) : (
        <>
          <div className="text-center">
            <h2 className="text-2xl sm:text-3xl font-semibold" style={{ color: NAVY }}>
              Choose Your Support Level
            </h2>
            {def.id !== "career" && (
              <p className="mt-1 text-sm text-slate-600">
                We understand that every candidate has different needs. Select the program that fits your current stage.
              </p>
            )}
          </div>

          <PriceLadder plans={def.plans} resolve={resolve} hoverKey={hoverKey} onHover={setHoverKey} />

          <div
            className={`grid grid-cols-1 gap-x-5 gap-y-12 pt-8 sm:grid-cols-2 ${
              def.plans.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4"
            }`}
          >
            {def.plans.map((plan) => (
              <PlanCard
                key={plan.key}
                plan={plan}
                product={resolve(plan)}
                onBuy={onBuy}
                buying={buying}
                highlighted={hoverKey === plan.key}
                onHover={setHoverKey}
              />
            ))}
          </div>

          <SccgJourney />
        </>
      )}
    </div>
  );
}

function useLoopIndex(length: number, intervalMs: number, hold: boolean) {
  const [index, setIndex] = useState(0);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (hold || reduced || length < 2) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % length), intervalMs);
    return () => clearInterval(id);
  }, [hold, reduced, length, intervalMs]);

  return { index, setIndex };
}

function useCountUp(target: number, durationMs = 700): number {
  const [value, setValue] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = target;
      setValue(target);
      return;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(origin + (target - origin) * eased);
      from.current = next;
      setValue(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);

  return value;
}

function JourneyStrip({ def }: { def: PathDef }) {
  const count = def.steps.length;
  const [hover, setHover] = useState(false);
  const [manualPause, setManualPause] = useState(false);
  const { index, setIndex } = useLoopIndex(count, 1900, hover || manualPause);
  const scroller = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);
  const progress = count > 1 ? (index / (count - 1)) * 100 : 0;

  // On narrow screens the strip scrolls; keep the active step centred inside it.
  useEffect(() => {
    const box = scroller.current;
    const el = itemRefs.current[index];
    if (!box || !el || box.scrollWidth <= box.clientWidth + 2) return;
    box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
  }, [index]);

  return (
    <section
      className="relative z-10 -mt-20 mx-2 sm:mx-6 rounded-2xl border border-slate-200 bg-white px-3 py-4 shadow-sm sm:px-5"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div className="flex items-center justify-between gap-3 px-1">
        <h3 className="min-w-0 text-lg font-semibold" style={{ color: NAVY }}>
          {def.journeyTitle}
        </h3>
        <button
          type="button"
          onClick={() => setManualPause((p) => !p)}
          aria-label={manualPause ? "Play journey animation" : "Pause journey animation"}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50"
        >
          {manualPause ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
        </button>
      </div>

      <div ref={scroller} className="mt-3 overflow-x-auto overflow-y-hidden px-1 pb-1 pt-3 [scrollbar-width:thin]">
        <div className="relative" style={{ minWidth: count * 84 }}>
          <div
            className="pointer-events-none absolute top-[26px] h-1 rounded-full bg-slate-200"
            style={{ left: `${50 / count}%`, right: `${50 / count}%` }}
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#14306B] to-[#F28C28] transition-all duration-700 ease-out"
              style={{ width: `${progress}%` }}
            />
            <span
              className="absolute -top-1 h-3 w-3 rounded-full bg-[#F28C28] ring-2 ring-white transition-all duration-700 ease-out"
              style={{ left: `calc(${progress}% - 6px)` }}
            />
          </div>

          <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
            {def.steps.map((s, i) => {
              const Icon = STEP_ICONS[s.icon];
              const active = i === index;
              return (
                <li key={s.label} ref={(el) => { itemRefs.current[i] = el; }} className="flex justify-center px-1">
                  <button
                    type="button"
                    onClick={() => setIndex(i)}
                    onMouseEnter={() => setIndex(i)}
                    onFocus={() => setIndex(i)}
                    aria-current={active ? "step" : undefined}
                    className="group flex w-full flex-col items-center text-center focus-visible:outline-none"
                  >
                    <span className="relative">
                      {active && (
                        <span
                          className="absolute -inset-1 animate-pulse rounded-full opacity-40"
                          style={{ backgroundColor: s.color }}
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className={`relative flex h-12 w-12 items-center justify-center rounded-full text-white shadow transition-all duration-500 sm:h-14 sm:w-14 ${
                          active ? "scale-110 shadow-lg" : "opacity-75 group-hover:opacity-100"
                        }`}
                        style={{ backgroundColor: s.color }}
                      >
                        <Icon className="h-6 w-6" />
                      </span>
                      <span
                        className={`absolute -left-1 -top-1 z-10 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ring-2 ring-white transition-colors ${
                          active ? "bg-[#F28C28] text-white" : "text-white"
                        }`}
                        style={active ? undefined : { backgroundColor: NAVY }}
                      >
                        {i + 1}
                      </span>
                    </span>
                    <span
                      className={`mt-2 w-full break-words px-0.5 text-[11px] leading-tight transition-colors ${
                        active ? "font-bold text-[#14306B]" : "font-semibold text-slate-700"
                      }`}
                    >
                      {s.label}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      <p className="mt-2 text-center text-xs text-slate-500">
        Step {index + 1} of {count}: <strong className="text-[#14306B]">{def.steps[index]?.label}</strong>
      </p>
    </section>
  );
}

function PriceLadder({
  plans,
  resolve,
  hoverKey,
  onHover,
}: {
  plans: PlanDef[];
  resolve: (plan: PlanDef) => Product | undefined;
  hoverKey: string | null;
  onHover: (key: string | null) => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const rows = plans
    .filter((p) => !p.consultationOnly)
    .map((plan) => ({ plan, price: getPackagePricing(resolve(plan), plan.fallbackPriceEur).totalEur }))
    .filter((r) => r.price > 0);
  if (rows.length < 2) return null;
  const max = Math.max(...rows.map((r) => r.price));

  return (
    <section aria-label="Compare package prices" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <h3 className="text-base font-semibold" style={{ color: NAVY }}>
          Compare packages at a glance
        </h3>
        <p className="text-[11px] text-slate-500">Bar length shows relative price. Hover or tap a row to jump to that package.</p>
      </div>
      <ul className="mt-3 space-y-2">
        {rows.map(({ plan, price }) => {
          const active = hoverKey === plan.key;
          return (
            <li key={plan.key}>
              <button
                type="button"
                onMouseEnter={() => onHover(plan.key)}
                onMouseLeave={() => onHover(null)}
                onFocus={() => onHover(plan.key)}
                onBlur={() => onHover(null)}
                onClick={() => document.getElementById(`plan-${plan.key}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                className="grid w-full grid-cols-[minmax(0,7.5rem)_1fr_auto] items-center gap-3 rounded-lg px-1 py-1 text-left hover:bg-slate-50 sm:grid-cols-[minmax(0,15rem)_1fr_auto]"
              >
                <span className={`truncate text-xs ${active ? "font-bold text-[#14306B]" : "font-semibold text-slate-700"}`}>{plan.title}</span>
                <span className="h-3 overflow-hidden rounded-full bg-slate-100">
                  <span
                    className="block h-full rounded-full transition-all duration-700 ease-out"
                    style={{
                      width: mounted ? `${Math.max(4, (price / max) * 100)}%` : "0%",
                      backgroundColor: active ? ORANGE : NAVY,
                    }}
                  />
                </span>
                <span className="text-xs font-extrabold tabular-nums" style={{ color: NAVY }}>
                  {formatEur(price)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PriceBlock({ pricing }: { pricing: PackagePricing }) {
  const [mode, setMode] = useState<"full" | "installment">("full");
  const canInstall = pricing.hasInstallment && pricing.depositEur < pricing.totalEur;
  const installments = canInstall && mode === "installment";
  const remaining = Math.max(0, pricing.totalEur - pricing.depositEur);
  const shown = useCountUp(installments ? pricing.depositEur : pricing.totalEur);

  return (
    <div className="border-t border-slate-200 pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-slate-500">{installments ? "Pay today" : "Your Investment"}</p>
        {canInstall && (
          <div className="inline-flex rounded-full bg-slate-100 p-0.5 text-[10px] font-bold" role="group" aria-label="Payment option">
            {(["full", "installment"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                aria-pressed={mode === m}
                className={`rounded-full px-2.5 py-1 transition-colors ${mode === m ? "text-white" : "text-slate-600 hover:text-slate-900"}`}
                style={mode === m ? { backgroundColor: NAVY } : undefined}
              >
                {m === "full" ? "Full" : "Installments"}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-3xl font-semibold tabular-nums" style={{ color: NAVY }}>
          {formatEur(shown)}
        </span>
        <span className="text-[10px] font-medium text-slate-500">INC. VAT</span>
      </div>

      {installments && (
        <div className="mt-2 space-y-1.5 animate-in fade-in duration-300">
          <div
            className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full"
            role="img"
            aria-label={`${formatEur(pricing.depositEur)} today, then ${pricing.installmentCount} installments of up to ${formatEur(pricing.perInstallmentEur)}`}
          >
            <span className="rounded-l-full" style={{ flex: Math.max(pricing.depositEur, 1), backgroundColor: NAVY }} title={`Today: ${formatEur(pricing.depositEur)}`} />
            {Array.from({ length: pricing.installmentCount }).map((_, i) => (
              <span key={i} style={{ flex: remaining / pricing.installmentCount, backgroundColor: ORANGE }} title={`Installment ${i + 1}`} />
            ))}
          </div>
          <p className="text-[11px] leading-snug text-slate-600">
            then <strong>{pricing.installmentCount} × up to {formatEur(pricing.perInstallmentEur)}</strong> · total {formatEur(pricing.totalEur)}
          </p>
        </div>
      )}

      <div className="mt-2 flex flex-wrap gap-1.5">
        {pricing.perSessionEur !== null && (
          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#14306B]">
            ≈ {formatEur(pricing.perSessionEur)} per session
          </span>
        )}
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-[#9A6A13]">Reserve now, pay later</span>
      </div>
    </div>
  );
}

interface PlanCardProps {
  plan: PlanDef;
  product?: Product;
  onBuy: (p: Product) => void;
  buying: string | null;
  highlighted?: boolean;
  onHover?: (key: string | null) => void;
}

const SESSION_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, ten: 10 };

// Session count as published in the package text, e.g. "Five Personalized Professional Session".
function sessionsFromNote(note?: string): number {
  const first = (note || "").trim().split(/\s+/)[0]?.toLowerCase() || "";
  return SESSION_WORDS[first] ?? (/^\d+$/.test(first) ? Number(first) : 0);
}

function PlanCard({ plan, product, onBuy, buying, highlighted, onHover }: PlanCardProps) {
  const Icon = PLAN_ICONS[plan.icon];
  const pricing = getPackagePricing(product, plan.fallbackPriceEur, sessionsFromNote(plan.sessionNote));

  if (plan.consultationOnly) {
    return (
      <div className="flex flex-col overflow-hidden rounded-2xl border-2 border-[#14306B]/30 bg-[#A9C1E0] shadow-sm">
        <div className="border-b border-[#14306B]/30 bg-[#4F7BB5] px-5 py-2.5 text-center text-base font-bold text-white">
          {plan.eyebrow}
        </div>
        <div className="flex flex-1 flex-col p-6">
          <h3 className="flex items-center gap-2 text-2xl font-extrabold leading-tight text-slate-900">
            <Crown className="h-6 w-6 text-amber-500" /> {plan.title}
          </h3>
          <p className="mt-3 text-sm text-slate-900">{plan.description}</p>
          <ul className="mt-4 space-y-2">
            {plan.features.map((f) => (
              <li key={f} className="flex items-start gap-2 text-sm font-medium text-slate-900">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-sm bg-emerald-500 text-white">
                  <Check className="h-3 w-3" />
                </span>
                {f}
              </li>
            ))}
          </ul>
          <Link
            href="/book"
            className="mt-auto flex items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#3B78C9] to-[#1F5AA6] px-6 py-3 text-sm font-bold text-white shadow-md hover:from-[#326BB5] hover:to-[#1A4F93]"
          >
            {plan.cta} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      id={`plan-${plan.key}`}
      className="relative flex flex-col scroll-mt-24"
      onMouseEnter={() => onHover?.(plan.key)}
      onMouseLeave={() => onHover?.(null)}
    >
      {plan.popular && (
        <div
          className="absolute -top-8 left-0 right-0 flex h-10 items-start justify-center rounded-t-2xl pt-2 text-xs font-bold tracking-wide text-white"
          style={{ backgroundColor: ORANGE }}
        >
          ★ {plan.popularLabel || "MOST POPULAR"}
        </div>
      )}
      <div
        className={`relative flex flex-1 flex-col rounded-2xl bg-white p-5 transition-all duration-300 ${
          plan.popular ? "border-2" : "border border-slate-200"
        } ${highlighted ? "-translate-y-1 shadow-xl ring-2 ring-[#F28C28]/50" : "shadow-sm"}`}
        style={plan.popular ? { borderColor: ORANGE } : undefined}
      >
        {plan.eyebrow && <p className="mb-1 text-xs font-semibold text-slate-500">{plan.eyebrow}</p>}
        <div className="flex items-center gap-3">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
              plan.popular ? "bg-orange-50 text-orange-500" : "bg-blue-50 text-[#14306B]"
            }`}
          >
            <Icon className="h-5 w-5" />
          </span>
          <h3 className="text-base font-semibold leading-snug" style={{ color: NAVY }}>
            {plan.title}
          </h3>
        </div>
        {plan.description && <p className="mt-3 text-xs leading-relaxed text-slate-600">{plan.description}</p>}

        <ul className="mt-4 space-y-1.5">
          {plan.features.map((f) => (
            <li key={f} className="flex items-start gap-2 text-xs text-slate-700">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-800" />
              {f}
            </li>
          ))}
        </ul>

        <div className="mt-auto pt-6">
          {plan.sessionNote && <p className="mb-2 text-[11px] text-slate-500">- {plan.sessionNote}</p>}
          <PriceBlock key={`${plan.key}-${pricing.totalEur}`} pricing={pricing} />
          <BuyButton plan={plan} product={product} onBuy={onBuy} buying={buying} filled={plan.popular} />
        </div>
      </div>
    </div>
  );
}

function BuyButton({
  plan,
  product,
  onBuy,
  buying,
  filled,
}: {
  plan: PlanDef;
  product?: Product;
  onBuy: (p: Product) => void;
  buying: string | null;
  filled?: boolean;
}) {
  const cls = `mt-3 flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-bold transition-colors ${
    filled ? "text-white hover:opacity-90" : "border-2 text-[#14306B] hover:bg-blue-50"
  }`;
  const style = filled ? { backgroundColor: NAVY } : { borderColor: NAVY };

  if (!product) {
    return (
      <Link href="/book" className={cls} style={style}>
        Book Free Consultation <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    );
  }
  return (
    <button type="button" onClick={() => onBuy(product)} disabled={buying !== null} className={cls} style={style}>
      {buying === product.id ? "Redirecting…" : plan.cta} <ArrowRight className="h-3.5 w-3.5" />
    </button>
  );
}

function SccgJourney() {
  const [hover, setHover] = useState(false);
  const { index, setIndex } = useLoopIndex(SCCG_JOURNEY.length, 1700, hover);

  return (
    <section
      className="flex flex-col items-stretch gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:flex-row md:items-center"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div className="shrink-0 rounded-lg bg-gradient-to-b from-[#FFE8CC] to-[#FFD199] px-5 py-3 text-center text-base font-bold text-slate-900 md:w-56">
        Your SCCG Journey →
      </div>
      <ol className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5 md:gap-2">
        {SCCG_JOURNEY.map((label, i) => {
          const Icon = JOURNEY_ICONS[i];
          const active = i === index;
          return (
            <li key={label} className="min-w-0">
              <button
                type="button"
                onClick={() => setIndex(i)}
                onMouseEnter={() => setIndex(i)}
                aria-current={active ? "step" : undefined}
                className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-all duration-500 ${active ? "bg-amber-50 shadow-sm" : "hover:bg-slate-50"}`}
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white transition-all duration-500 ${active ? "scale-110" : ""}`}
                  style={{ backgroundColor: active ? ORANGE : NAVY }}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className={`min-w-0 break-words text-xs leading-tight ${active ? "font-bold text-[#14306B]" : "font-semibold text-slate-800"}`}>
                  {i + 1}. {label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/* ─────────────────────────── German language ─────────────────────────── */

function GermanPlans({
  def,
  resolve,
  onBuy,
  buying,
}: {
  def: PathDef;
  resolve: (plan: PlanDef) => Product | undefined;
  onBuy: (p: Product) => void;
  buying: string | null;
}) {
  const levels = def.plans.filter((p) => !p.popular);
  const intensive = def.plans.find((p) => p.popular);
  const intensiveProduct = intensive ? resolve(intensive) : undefined;
  const intensivePrice = intensiveProduct ? priceOf(intensiveProduct) : intensive?.fallbackPriceEur;

  return (
    <div className="space-y-8">
      <div className="text-center">
        <h2 className="text-2xl sm:text-3xl font-semibold" style={{ color: NAVY }}>
          Choose Your Course Level
        </h2>
        <p className="mt-1 text-sm text-slate-600">Select the level that matches your current German proficiency.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {levels.map((plan) => {
          const product = resolve(plan);
          const price = product ? priceOf(product) : plan.fallbackPriceEur;
          return (
            <div key={plan.key} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <span
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-lg font-semibold text-white"
                  style={{ backgroundColor: NAVY }}
                >
                  {plan.eyebrow}
                </span>
                <div>
                  <p className="text-sm font-semibold leading-tight" style={{ color: NAVY }}>
                    {plan.title}
                  </p>
                  <p className="text-[11px] text-slate-500">{plan.description}</p>
                </div>
              </div>
              <div className="mt-4 border-t border-slate-200 pt-3">
                <p className="text-[11px] text-slate-500">Course Fee</p>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-semibold" style={{ color: NAVY }}>
                    {price != null ? formatEur(price) : "—"}
                  </span>
                  <span className="text-[10px] text-slate-500">INC. VAT</span>
                </div>
              </div>
              <div className="mt-auto">
                <BuyButton plan={plan} product={product} onBuy={onBuy} buying={buying} />
              </div>
            </div>
          );
        })}
      </div>

      {intensive && (
        <div className="relative rounded-2xl border-2 bg-[#FFF8EF] p-6 pt-8 shadow-sm" style={{ borderColor: ORANGE }}>
          <span
            className="absolute -top-3.5 left-6 rounded-md px-4 py-1 text-xs font-bold text-white"
            style={{ backgroundColor: ORANGE }}
          >
            ★ {intensive.eyebrow}
          </span>
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
            <div className="flex flex-1 items-start gap-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-orange-100 text-orange-500">
                <Zap className="h-6 w-6" />
              </span>
              <div>
                <h3 className="text-xl font-semibold" style={{ color: NAVY }}>
                  {intensive.title}
                </h3>
                <p className="mt-1 text-sm text-slate-600">{intensive.description}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {["A1", "A2", "B1"].map((lvl, i) => (
                <span key={lvl} className="flex items-center gap-2">
                  <span className="rounded-full px-5 py-2 text-sm font-bold text-white" style={{ backgroundColor: NAVY }}>
                    {lvl}
                  </span>
                  {i < 2 && <ArrowRight className="h-4 w-4 text-slate-400" />}
                </span>
              ))}
            </div>
            <div className="lg:w-56 lg:border-l lg:border-slate-200 lg:pl-6">
              <p className="text-[11px] text-slate-500">Course Fee</p>
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-semibold" style={{ color: ORANGE }}>
                  {intensivePrice != null ? formatEur(intensivePrice) : "—"}
                </span>
                <span className="text-[10px] text-slate-500">INC. VAT</span>
              </div>
              <BuyButton plan={intensive} product={intensiveProduct} onBuy={onBuy} buying={buying} filled />
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-2xl p-6 text-white lg:col-span-2" style={{ backgroundColor: NAVY }}>
          <h3 className="text-xl font-bold">
            <span className="text-[#F5C38B]">Why Learn with SCCG</span>?
          </h3>
          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {WHY_LEARN_GERMAN.map((line) => (
              <li key={line} className="flex items-center gap-3 text-sm">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F28C28]">
                  <Check className="h-3.5 w-3.5" />
                </span>
                {line}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-[#14306B]">
              <Users className="h-5 w-5" />
            </span>
            <h3 className="text-lg font-semibold" style={{ color: NAVY }}>
              Private Batch Available
            </h3>
          </div>
          <p className="mt-3 text-sm text-slate-600">
            We also provide personalized private batches. Please book a free consultation for details.
          </p>
          <Link
            href="/book"
            className="mt-auto flex items-center justify-center gap-2 rounded-full px-5 py-2.5 pt-2.5 text-sm font-bold text-white hover:opacity-90"
            style={{ backgroundColor: NAVY }}
          >
            Book Free Consultation <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}
