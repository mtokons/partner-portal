import { redirect } from "next/navigation";
import { requirePartnerProfile } from "@/lib/partner-account";
import { getEffectiveSession } from "@/lib/effective-user";
import type { SessionUser } from "@/types";
import { getPartnerByEmail } from "@/lib/sharepoint";

import { Settings, Award, Shield, User, KeyRound } from "lucide-react";
import Link from "next/link";
import SettingsForm from "./SettingsForm";
import PartnerDigitalCard from "@/components/partner/PartnerDigitalCard";
import { partnerPassNumber, passValidThru } from "@/lib/partner-card";
import { getPartnerPaymentInfoForSettings } from "./actions";

export default async function PartnerSettingsPage() {
  const session = await getEffectiveSession();
  if (!session?.user) redirect("/login");

  const user = session.user as SessionUser;
  const [partner, paymentInfo] = await Promise.all([
    requirePartnerProfile(user),
    getPartnerPaymentInfoForSettings(),
  ]);

  const tierStatus = partner.tierStatus || "Silver";
  const margin = partner.marginPercentage || 15;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Settings className="w-6 h-6 text-muted-foreground" />
          Account Settings
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Manage your partner profile, company info, and payment details.
        </p>
      </div>

      {/* Account Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-card border rounded-2xl p-5 flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary/10">
            <User className="w-5 h-5 text-primary" />
          </div>
          <div>
            <p className="text-sm font-medium text-foreground">{partner.name}</p>
            <p className="text-xs text-muted-foreground">{user.email}</p>
          </div>
        </div>
        <div className="bg-card border rounded-2xl p-5 flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-yellow-500/10">
            <Award className="w-5 h-5 text-yellow-500" />
          </div>
          <div>
            <p className="text-sm font-medium text-foreground">{tierStatus} Partner</p>
            <p className="text-xs text-muted-foreground">{margin}% commission</p>
          </div>
        </div>
        <div className="bg-card border rounded-2xl p-5 flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-500/10">
            <Shield className="w-5 h-5 text-emerald-500" />
          </div>
          <div>
            <p className="text-sm font-medium text-foreground capitalize">{partner.partnerType || "Individual"}</p>
            <p className="text-xs text-muted-foreground">Code: {partner.partnerCode || "—"}</p>
          </div>
        </div>
      </div>

      {/* SCCG Digital Partner Card */}
      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="h-1 bg-gradient-to-r from-fuchsia-500 via-sky-400 to-emerald-400" />
        <div className="grid grid-cols-1 items-center gap-6 p-5 md:grid-cols-[minmax(0,420px)_1fr] md:p-6">
          <PartnerDigitalCard
            partnerId={partner.id}
            name={partner.name || user.name || "SCCG Partner"}
            company={partner.company}
            partnerCode={partner.partnerCode}
            tier={tierStatus}
            memberSince={partner.createdAt}
          />
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-bold">Your SCCG Partner Card</h2>
              <p className="text-sm text-muted-foreground">
                Your digital membership card. Show it to identify yourself as an official SCCG partner.
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl border bg-muted/30 p-3">
                <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Card number</dt>
                <dd className="font-mono font-semibold">{partnerPassNumber(partner.id || partner.name)}</dd>
              </div>
              <div className="rounded-xl border bg-muted/30 p-3">
                <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Valid thru</dt>
                <dd className="font-mono font-semibold">{passValidThru(partner.createdAt)}</dd>
              </div>
              <div className="rounded-xl border bg-muted/30 p-3">
                <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Partner code</dt>
                <dd className="font-mono font-semibold">{partner.partnerCode || "—"}</dd>
              </div>
              <div className="rounded-xl border bg-muted/30 p-3">
                <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Tier</dt>
                <dd className="font-semibold">{tierStatus}</dd>
              </div>
            </dl>
            <Link
              href="/account/password"
              className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold hover:bg-muted"
            >
              <KeyRound className="h-4 w-4" /> Change password
            </Link>
          </div>
        </div>
      </section>

      {/* Editable Settings Form */}
      <SettingsForm
        initialData={{
          name: partner.name || "",
          email: user.email || "",
          company: partner.company || "",
          phone: partner.phone || "",
          partnerType: partner.partnerType || "individual",
          partnerCode: partner.partnerCode || "",
          preferredCurrency: partner.preferredCurrency || "EUR",
          logoUrl: partner.logoUrl || "",
        }}
        initialPaymentInfo={paymentInfo}
      />
    </div>
  );
}

