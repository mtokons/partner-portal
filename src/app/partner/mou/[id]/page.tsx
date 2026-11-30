import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { ArrowLeft, CheckCircle2, Clock, FileSignature, AlertCircle } from "lucide-react";
import { getMouById, toView } from "@/lib/mou/store";
import MouDocument from "@/components/mou/MouDocument";

export const dynamic = "force-dynamic";

export default async function PartnerMouDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.email) {
    redirect("/login");
  }

  const { id } = await params;
  const mou = await getMouById(id);
  if (!mou) {
    notFound();
  }

  const userEmail = session.user.email.toLowerCase().trim();
  const userId = (session.user as { id?: string }).id;
  const isOwner =
    mou.partner.contactEmail.toLowerCase().trim() === userEmail ||
    (userId && mou.partnerId === userId);

  if (!isOwner || mou.status === "void" || !mou.sentAt) {
    notFound();
  }

  const view = toView(mou);
  const canSign = mou.status === "sent" && !mou.partnerSignature && Boolean(mou.reviewToken);
  const verifyUrl = `${process.env.NEXT_PUBLIC_APP_URL || ""}/verify/mou/${mou.verificationCode}`;

  return (
    <div className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f]">
      {/* Top Action Bar */}
      <div className="sticky top-0 z-20 bg-white/80 backdrop-blur-md border-b border-[#d2d2d7]/60 print:hidden">
        <div className="max-w-6xl mx-auto px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link
              href="/partner/mou"
              className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Agreements
            </Link>
            <span className="text-[#d2d2d7]">|</span>
            <span className="text-[13px] font-mono font-medium text-[#1d1d1f]">
              {mou.mouNumber}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {mou.status === "executed" && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium bg-emerald-50 text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                Fully Executed
              </span>
            )}
            {mou.status === "sent" && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium bg-[#0066cc]/10 text-[#0066cc]">
                <Clock className="w-4 h-4" />
                Pending Your Signature
              </span>
            )}
            {mou.status === "changes-requested" && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium bg-amber-50 text-amber-700">
                <AlertCircle className="w-4 h-4" />
                Changes Requested
              </span>
            )}

            {canSign && (
              <Link
                href={`/mou-review/${mou.reviewToken}`}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#0066cc] text-white text-[14px] font-medium hover:bg-[#0055b3] transition-colors"
              >
                <FileSignature className="w-4 h-4" />
                Review &amp; Sign
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Document */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <MouDocument mou={view} verifyUrl={verifyUrl} />
      </div>
    </div>
  );
}
