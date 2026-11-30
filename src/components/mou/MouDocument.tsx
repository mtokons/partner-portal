import { QRCodeSVG } from "qrcode.react";
import { formatLongDate, numberToWords, SCCG_COMPANY } from "@/lib/mou/templates";
import type { MouBlock, MouSignature, PartnerMouView } from "@/lib/mou/types";

export type MouDocumentData = Pick<
  PartnerMouView,
  "partner" | "terms" | "sections" | "sccgSignatoryName" | "sccgSignatoryTitle" | "version"
> &
  Partial<Pick<PartnerMouView, "mouNumber" | "verificationCode" | "documentHash" | "sccgSignature" | "partnerSignature" | "status" | "executedAt">>;

interface MouDocumentProps {
  mou: MouDocumentData;
  verifyUrl?: string;
  id?: string;
}

const NAVY = "#0F4C81";
const TITLE_BLUE = "#1F5AA6";

const PRINT_CSS = `
.mou-doc { font-family: "Segoe UI", Calibri, "Helvetica Neue", Arial, sans-serif; color: #1f2937; }
.mou-sheet { width: 210mm; min-height: 297mm; background: #fff; margin: 0 auto 24px; position: relative; box-shadow: 0 10px 30px rgba(15,23,42,.12); overflow: hidden; }
.mou-content-table { width: 100%; border-collapse: collapse; }
.mou-content-table > thead > tr > td, .mou-content-table > tfoot > tr > td { padding: 0; }
.mou-body { padding: 4mm 22mm 6mm 24mm; font-size: 10.5pt; line-height: 1.6; }
.mou-body p { text-align: justify; margin: 0 0 3.2mm; }
.mou-keep { break-inside: avoid; page-break-inside: avoid; }
.mou-h { break-after: avoid; page-break-after: avoid; }
@media print {
  @page { size: A4; margin: 0; }
  html, body { background: #fff !important; }
  .mou-sheet { box-shadow: none !important; margin: 0 !important; width: 210mm; }
  .mou-sheet.mou-break { break-after: page; page-break-after: always; min-height: 296mm; }
  .mou-sheet.mou-flow { min-height: auto; overflow: visible; }
  .mou-no-print { display: none !important; }
  * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
}
`;

function Logo({ height = 34 }: { height?: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/assets/sccg-logo.png" alt="SCCG" style={{ height, objectFit: "contain" }} />
      <span style={{ fontSize: 6.5, color: "#475569", marginTop: 1, letterSpacing: 0.2 }}>Connecting Talents Empowering Career</span>
    </div>
  );
}

function TopBand() {
  return (
    <div style={{ height: 9, display: "flex" }}>
      <div style={{ flex: "0 0 19%", background: "#D7262E", clipPath: "polygon(0 0, 100% 0, 88% 100%, 0 100%)" }} />
      <div style={{ flex: "0 0 4%", background: "#F7E7A1", marginLeft: -10, clipPath: "polygon(30% 0, 100% 0, 70% 100%, 0 100%)" }} />
      <div style={{ flex: 1, background: "linear-gradient(90deg,#0b2b22 0%,#0a3d2c 55%,#0E7C4A 100%)" }} />
    </div>
  );
}

function BottomBand() {
  return (
    <div style={{ height: 9, display: "flex" }}>
      <div style={{ flex: 1, background: "linear-gradient(90deg,#0E7C4A 0%,#0a3d2c 60%,#0b2b22 100%)" }} />
      <div style={{ flex: "0 0 4%", background: "#F7E7A1", marginRight: -10, clipPath: "polygon(30% 0, 100% 0, 70% 100%, 0 100%)" }} />
      <div style={{ flex: "0 0 19%", background: "#D7262E", clipPath: "polygon(12% 0, 100% 0, 100% 100%, 0 100%)" }} />
    </div>
  );
}

function PageHeader() {
  return (
    <div>
      <TopBand />
      <div style={{ padding: "5mm 22mm 3mm 22mm", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <Logo height={30} />
        <span style={{ fontSize: 7.5, color: "#94a3b8", letterSpacing: 1.6, textTransform: "uppercase" }}>Memorandum of Understanding</span>
      </div>
    </div>
  );
}

function PageFooter({ reference }: { reference?: string }) {
  return (
    <div style={{ paddingTop: "3mm" }}>
      <div style={{ margin: "0 12mm", borderTop: "1.5px solid #334155", paddingTop: "2mm", display: "flex", justifyContent: "space-between", alignItems: "flex-end", fontSize: 7.6, color: "#1f2937", fontFamily: "Arial, sans-serif" }}>
        <div style={{ lineHeight: 1.45 }}>
          {SCCG_COMPANY.displayName} | HRB 194679 | Tax ID: {SCCG_COMPANY.taxId} | {SCCG_COMPANY.website}
          <br />
          Julius-Ludowieg-Straße 46, 21073 Hamburg | {SCCG_COMPANY.phone} | {SCCG_COMPANY.email}
        </div>
        {reference && <div style={{ color: "#64748b", textAlign: "right" }}>{reference}</div>}
      </div>
      <div style={{ marginTop: "2.5mm" }}>
        <BottomBand />
      </div>
    </div>
  );
}

function Watermark({ text }: { text: string }) {
  return (
    <div
      aria-hidden
      style={{
        position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center",
        pointerEvents: "none", zIndex: 5,
      }}
    >
      <span style={{ transform: "rotate(-32deg)", fontSize: 96, fontWeight: 900, letterSpacing: 12, color: "rgba(15,76,129,0.06)", whiteSpace: "nowrap" }}>
        {text}
      </span>
    </div>
  );
}

function DigitalSeal({ label, color = NAVY }: { label: string; color?: string }) {
  return (
    <svg width="74" height="74" viewBox="0 0 120 120" aria-hidden>
      <defs>
        <path id={`seal-${label}`} d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0" />
      </defs>
      <circle cx="60" cy="60" r="56" fill="none" stroke={color} strokeWidth="3" opacity="0.85" />
      <circle cx="60" cy="60" r="36" fill="none" stroke={color} strokeWidth="1.5" opacity="0.6" />
      <text fontSize="10.5" fontWeight="700" fill={color} letterSpacing="2">
        <textPath href={`#seal-${label}`}>{`DIGITALLY SIGNED • ${label} • VERIFIED •`}</textPath>
      </text>
      <path d="M44 61 l11 11 l22 -24" stroke={color} strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SignatureBlock({
  heading,
  party,
  signature,
  fallbackName,
  fallbackTitle,
  sealLabel,
  compact,
}: {
  heading: string;
  party: string;
  signature?: MouSignature | null;
  fallbackName?: string;
  fallbackTitle?: string;
  sealLabel: string;
  compact?: boolean;
}) {
  const signedAt = signature?.signedAt ? new Date(signature.signedAt) : null;
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 7.5, letterSpacing: 1.8, textTransform: "uppercase", color: "#64748b", fontWeight: 700 }}>{heading}</div>
      <div style={{ fontSize: compact ? 10 : 11, fontWeight: 800, color: "#0f172a", marginTop: 1 }}>{party}</div>
      <div style={{ position: "relative", height: compact ? 62 : 72, marginTop: 6, display: "flex", alignItems: "flex-end" }}>
        {signature ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={signature.signatureImage} alt={`Signature of ${signature.name}`} style={{ maxHeight: compact ? 58 : 68, maxWidth: "78%", objectFit: "contain" }} />
            <div style={{ position: "absolute", right: 0, bottom: -6, opacity: 0.9 }}>
              {signature.stampImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={signature.stampImage} alt="Company stamp" style={{ height: 66, width: 66, objectFit: "contain", opacity: 0.85 }} />
              ) : (
                <DigitalSeal label={sealLabel} />
              )}
            </div>
          </>
        ) : (
          <span style={{ fontSize: 9, color: "#94a3b8", fontStyle: "italic", paddingBottom: 6 }}>Awaiting digital signature</span>
        )}
      </div>
      <div style={{ borderTop: "1px solid #334155", marginTop: 4, paddingTop: 4, fontSize: 9, lineHeight: 1.55 }}>
        <div><strong>Name:</strong> {signature?.name || fallbackName || "________________________"}</div>
        <div><strong>Title:</strong> {signature?.title || fallbackTitle || "________________________"}</div>
        <div>
          <strong>Date:</strong>{" "}
          {signedAt
            ? `${formatLongDate(signature!.signedAt)} · ${signedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC`
            : "________________________"}
        </div>
      </div>
    </div>
  );
}

function renderInline(text: string) {
  return text;
}

function Block({ block }: { block: MouBlock }) {
  switch (block.type) {
    case "heading":
      return (
        <h2 className="mou-h" style={{ fontSize: "15pt", fontWeight: 800, margin: "7mm 0 3mm", color: "#111827", letterSpacing: 0.2, textTransform: "uppercase" }}>
          {block.number ? `${block.number}. ` : ""}
          {block.text}
        </h2>
      );
    case "subheading":
      return (
        <h3 className="mou-h" style={{ fontSize: "12pt", fontWeight: 700, margin: "4.5mm 0 2mm", color: "#111827" }}>
          {block.number ? `${block.number} ` : ""}
          {block.text}
        </h3>
      );
    case "minorheading":
      return (
        <h4 className="mou-h" style={{ fontSize: "10.5pt", fontWeight: 700, margin: "3.5mm 0 1.5mm", color: "#111827" }}>
          {block.text}
        </h4>
      );
    case "paragraph":
      return <p>{renderInline(block.text)}</p>;
    case "divider":
      return <hr style={{ border: 0, borderTop: "1px solid #cbd5e1", margin: "5mm 0" }} />;
    case "bullets": {
      const style = block.style || "dot";
      return (
        <ul style={{ listStyle: "none", padding: 0, margin: "0 0 3.5mm 7mm" }}>
          {block.items.map((item, i) => {
            const marker =
              style === "check" ? "✓" : style === "letter" ? `${String.fromCharCode(97 + i)})` : style === "number" ? `${i + 1}.` : "•";
            return (
              <li key={i} className="mou-keep" style={{ display: "flex", gap: "3mm", marginBottom: "1.8mm" }}>
                <span style={{ flex: "0 0 auto", minWidth: style === "dot" ? "3mm" : "5mm", color: style === "check" ? "#0E7C4A" : "#111827", fontWeight: style === "dot" ? 400 : 600 }}>
                  {marker}
                </span>
                <span style={{ textAlign: "justify" }}>
                  {typeof item === "string" ? (
                    item
                  ) : (
                    <>
                      <strong>{item.title}</strong>
                      <br />
                      {item.text}
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      );
    }
    case "table":
      return (
        <div className="mou-keep" style={{ margin: "4mm 0 5mm" }}>
          {block.caption && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: "10.5pt", marginBottom: "2mm" }}>
              <span style={{ background: "#16a34a", color: "#fff", borderRadius: 3, width: 15, height: 15, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 10 }}>✓</span>
              {block.caption}
            </div>
          )}
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "9.5pt" }}>
            <thead>
              <tr>
                {block.headers.map((h, i) => (
                  <th key={i} style={{ border: "1px solid #94a3b8", padding: "1.6mm 2.4mm", textAlign: i === 0 ? "left" : "center", background: "#eef3f9", fontWeight: 700, width: i === 0 ? undefined : "18%" }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => {
                    const isCheck = block.checkColumns?.includes(c);
                    return (
                      <td key={c} style={{ border: "1px solid #cbd5e1", padding: "1.3mm 2.4mm", textAlign: c === 0 ? "left" : "center" }}>
                        {isCheck ? (
                          <span style={{ display: "inline-flex", width: 12, height: 12, border: "1.2px solid #334155", alignItems: "center", justifyContent: "center", fontSize: 10, lineHeight: 1, fontWeight: 700 }}>
                            {cell ? "✓" : ""}
                          </span>
                        ) : (
                          cell
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return null;
  }
}

function PartyAddress({ name, lines, registration, referredAs }: { name: string; lines: string; registration?: string; referredAs: string }) {
  return (
    <div style={{ textAlign: "center" }}>
      <div style={{ fontSize: "15pt", fontWeight: 700, color: "#111827" }}>{name || "Partner Legal Name"}</div>
      <div style={{ fontSize: "10.5pt", color: "#334155", lineHeight: 1.65, marginTop: "4mm", whiteSpace: "pre-line" }}>
        {lines || "Registered address"}
        {registration ? `\n${registration}` : ""}
      </div>
      <div style={{ fontSize: "10.5pt", marginTop: "4mm" }}>
        (Hereinafter referred to as <strong>&quot;{referredAs}&quot;</strong>)
      </div>
    </div>
  );
}

export default function MouDocument({ mou, verifyUrl, id = "mou-document" }: MouDocumentProps) {
  const P = mou.partner.shortName || mou.partner.legalName || "Partner";
  const partnerRegistration = mou.partner.registrationNumber
    ? `${mou.partner.registrationLabel || "Registration No."} ${mou.partner.registrationNumber}`
    : "";
  const isExecuted = mou.status === "executed";
  const watermark = mou.status === "void" ? "VOID" : isExecuted ? "" : "DRAFT";
  const ref = mou.mouNumber ? `${mou.mouNumber} · v${mou.version}` : "Draft preview";
  const partnerHeading = `${mou.partner.legalName || "Partner"}${mou.partner.country ? ` (${mou.partner.country})` : ""}`;

  return (
    <div id={id} className="mou-doc">
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />

      {/* ── Page 1: Partnership Execution Certificate ── */}
      <section className="mou-sheet mou-break" style={{ display: "flex", flexDirection: "column" }}>
        {watermark && <Watermark text={watermark} />}
        <TopBand />
        <div style={{ flex: 1, padding: "8mm 12mm 6mm", display: "flex" }}>
          <div
            style={{
              flex: 1, position: "relative", border: `2px solid ${NAVY}`, outline: "1px solid #C9A227", outlineOffset: "-6px",
              padding: "10mm 13mm 8mm", display: "flex", flexDirection: "column",
              background: "radial-gradient(circle at 50% 0%, rgba(15,76,129,0.05), transparent 55%), radial-gradient(circle at 50% 100%, rgba(201,162,39,0.07), transparent 50%)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <Logo height={40} />
              <div style={{ textAlign: "right", fontSize: 8.5, color: "#475569", lineHeight: 1.5 }}>
                <div style={{ fontWeight: 700, color: NAVY, letterSpacing: 1.2 }}>{mou.mouNumber || "DRAFT REFERENCE"}</div>
                <div>Version {mou.version}</div>
              </div>
            </div>

            <div style={{ textAlign: "center", marginTop: "7mm" }}>
              <div style={{ fontSize: 9, letterSpacing: 5, color: "#C9A227", fontWeight: 800, textTransform: "uppercase" }}>Partnership Execution Certificate</div>
              <div style={{ fontSize: "25pt", fontWeight: 800, fontStyle: "italic", color: TITLE_BLUE, marginTop: "2.5mm", letterSpacing: 0.3 }}>
                Memorandum of Understanding
              </div>
              <div style={{ width: 90, height: 3, background: "linear-gradient(90deg,#D7262E,#C9A227,#0E7C4A)", margin: "4mm auto 0", borderRadius: 2 }} />
              <p style={{ fontSize: "10pt", color: "#334155", maxWidth: "140mm", margin: "5mm auto 0", lineHeight: 1.6 }}>
                This certifies that the Parties named below have entered into a Memorandum of Understanding under the
                SCCG Global Partnership Network, effective <strong>{formatLongDate(mou.terms.effectiveDate)}</strong>.
              </p>
            </div>

            <div style={{ display: "flex", gap: "6mm", marginTop: "7mm", alignItems: "stretch" }}>
              {[
                { label: "Party One", name: SCCG_COMPANY.legalName, lines: SCCG_COMPANY.addressLines, reg: SCCG_COMPANY.registration },
                { label: "Party Two", name: mou.partner.legalName || "Partner Legal Name", lines: mou.partner.addressLines, reg: partnerRegistration },
              ].map((p) => (
                <div key={p.label} style={{ flex: 1, border: "1px solid #dbe3ee", borderRadius: 10, padding: "4mm 5mm", background: "rgba(255,255,255,0.85)" }}>
                  <div style={{ fontSize: 7.5, letterSpacing: 2, color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>{p.label}</div>
                  <div style={{ fontSize: "11pt", fontWeight: 800, color: "#0f172a", marginTop: 2 }}>{p.name}</div>
                  <div style={{ fontSize: "8.5pt", color: "#475569", whiteSpace: "pre-line", lineHeight: 1.5, marginTop: 3 }}>
                    {p.lines}
                    {p.reg ? `\n${p.reg}` : ""}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ marginTop: "6mm", textAlign: "center" }}>
              <div
                style={{
                  display: "inline-flex", alignItems: "center", gap: 10, padding: "3mm 7mm", borderRadius: 999,
                  background: "linear-gradient(90deg,#0F4C81,#1A5F9E)", color: "#fff", boxShadow: "0 4px 14px rgba(15,76,129,.25)",
                }}
              >
                <span style={{ fontSize: 16 }}>★</span>
                <span style={{ fontSize: "10.5pt", fontWeight: 700 }}>
                  {mou.partner.legalName || "Partner"} — {mou.terms.designation || `Official ${mou.terms.partnershipTier}`}
                </span>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "3mm", marginTop: "6mm" }}>
              {[
                ["Partnership Status", mou.terms.partnershipTier],
                ["Revenue Share", `${mou.terms.commissionPercent}% of Gross Revenue`],
                ["Initial Term", `${mou.terms.termYears} year${mou.terms.termYears === 1 ? "" : "s"} (${numberToWords(mou.terms.termYears)})`],
                ["Effective Date", formatLongDate(mou.terms.effectiveDate)],
              ].map(([k, v]) => (
                <div key={k} style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: "2.5mm 3mm", textAlign: "center", background: "#f8fafc" }}>
                  <div style={{ fontSize: 7, letterSpacing: 1.4, color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>{k}</div>
                  <div style={{ fontSize: "9pt", fontWeight: 700, color: "#0f172a", marginTop: 1 }}>{v}</div>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", gap: "10mm", marginTop: "9mm" }}>
              <SignatureBlock
                heading="For and on behalf of"
                party={`${SCCG_COMPANY.displayName} (Germany)`}
                signature={mou.sccgSignature}
                fallbackName={mou.sccgSignatoryName}
                fallbackTitle={mou.sccgSignatoryTitle}
                sealLabel="SCCG"
              />
              <SignatureBlock
                heading="For and on behalf of"
                party={partnerHeading}
                signature={mou.partnerSignature}
                fallbackName={mou.partner.signatoryName}
                fallbackTitle={mou.partner.signatoryTitle}
                sealLabel={P.toUpperCase().slice(0, 14)}
              />
            </div>

            <div style={{ flex: 1 }} />

            <div style={{ display: "flex", alignItems: "center", gap: "5mm", marginTop: "7mm", paddingTop: "4mm", borderTop: "1px dashed #cbd5e1" }}>
              {verifyUrl ? (
                <div style={{ background: "#fff", padding: 3, border: "1px solid #e2e8f0", borderRadius: 6 }}>
                  <QRCodeSVG value={verifyUrl} size={64} level="M" />
                </div>
              ) : null}
              <div style={{ fontSize: 7.8, color: "#475569", lineHeight: 1.55, flex: 1, minWidth: 0 }}>
                <div>
                  <strong style={{ color: "#0f172a" }}>Status:</strong>{" "}
                  <span style={{ color: isExecuted ? "#0E7C4A" : "#b45309", fontWeight: 700 }}>
                    {isExecuted ? `FULLY EXECUTED${mou.executedAt ? ` · ${formatLongDate(mou.executedAt)}` : ""}` : mou.status === "void" ? "VOID" : "PENDING EXECUTION"}
                  </span>
                </div>
                {mou.verificationCode && (
                  <div>
                    <strong style={{ color: "#0f172a" }}>Verification Code:</strong> {mou.verificationCode}
                    {verifyUrl ? ` · ${verifyUrl.replace(/^https?:\/\//, "")}` : ""}
                  </div>
                )}
                {mou.documentHash && (
                  <div style={{ wordBreak: "break-all" }}>
                    <strong style={{ color: "#0f172a" }}>Document Fingerprint (SHA-256):</strong> {mou.documentHash}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        <BottomBand />
      </section>

      {/* ── Page 2: Cover ── */}
      <section className="mou-sheet mou-break" style={{ display: "flex", flexDirection: "column" }}>
        {watermark && <Watermark text={watermark} />}
        <PageHeader />
        <div style={{ flex: 1, padding: "14mm 24mm 8mm", display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{ fontSize: "22pt", fontWeight: 800, fontStyle: "italic", color: TITLE_BLUE, textAlign: "center", marginTop: "8mm" }}>
            MEMORANDUM OF UNDERSTANDING (MoU)
          </div>
          <div style={{ fontSize: "18pt", fontWeight: 700, marginTop: "22mm" }}>Between</div>
          <div style={{ marginTop: "5mm" }}>
            <PartyAddress name={SCCG_COMPANY.legalName} lines={SCCG_COMPANY.addressLines} registration={SCCG_COMPANY.registration} referredAs="SCCG" />
          </div>
          <div style={{ fontSize: "14pt", fontWeight: 700, margin: "7mm 0 5mm" }}>And</div>
          <PartyAddress name={mou.partner.legalName} lines={mou.partner.addressLines} registration={partnerRegistration} referredAs={P} />
          <div style={{ fontSize: "10.5pt", marginTop: "5mm" }}>
            Collectively referred to as the <strong>&quot;Parties&quot;</strong>.
          </div>
          <div style={{ width: "100%", borderTop: "2px solid #9ca3af", margin: "10mm 0 6mm" }} />
          <div style={{ fontSize: "12pt", fontWeight: 700 }}>Effective Date: {formatLongDate(mou.terms.effectiveDate)}</div>
        </div>
        <PageFooter reference={ref} />
      </section>

      {/* ── Pages 3+: Clauses ── */}
      <section className="mou-sheet mou-flow">
        {watermark && <Watermark text={watermark} />}
        <table className="mou-content-table">
          <thead>
            <tr>
              <td>
                <PageHeader />
              </td>
            </tr>
          </thead>
          <tfoot>
            <tr>
              <td>
                <PageFooter reference={ref} />
              </td>
            </tr>
          </tfoot>
          <tbody>
            <tr>
              <td>
                <div className="mou-body">
                  {mou.sections.map((section, i) => (
                    <div key={section.id}>
                      {i > 0 && <hr style={{ border: 0, borderTop: "1px solid #cbd5e1", margin: "5mm 0 0" }} />}
                      {section.blocks.map((b, j) => (
                        <Block key={j} block={b} />
                      ))}
                    </div>
                  ))}

                  {/* Signatures */}
                  <div className="mou-keep" style={{ marginTop: "8mm" }}>
                    <h2 style={{ textAlign: "center", fontSize: "16pt", fontWeight: 800, margin: "0 0 4mm" }}>SIGNATURES</h2>
                    <p style={{ fontWeight: 700 }}>
                      The Parties hereby confirm their acceptance of the terms and conditions contained in this Memorandum of
                      Understanding and execute this agreement on the dates indicated below.
                    </p>
                    <div style={{ display: "flex", border: "1px solid #334155", marginTop: "3mm" }}>
                      <div style={{ flex: 1, borderRight: "1px solid #334155" }}>
                        <div style={{ textAlign: "center", fontWeight: 700, padding: "2mm", borderBottom: "1px solid #334155" }}>
                          {SCCG_COMPANY.displayName} (Germany)
                        </div>
                        <div style={{ padding: "3mm 4mm" }}>
                          <SignatureBlock heading="Authorized Signatory" party={SCCG_COMPANY.shortName} signature={mou.sccgSignature} fallbackName={mou.sccgSignatoryName} fallbackTitle={mou.sccgSignatoryTitle} sealLabel="SCCG" compact />
                        </div>
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ textAlign: "center", fontWeight: 700, padding: "2mm", borderBottom: "1px solid #334155" }}>{partnerHeading}</div>
                        <div style={{ padding: "3mm 4mm" }}>
                          <SignatureBlock heading="Authorized Signatory" party={P} signature={mou.partnerSignature} fallbackName={mou.partner.signatoryName} fallbackTitle={mou.partner.signatoryTitle} sealLabel={P.toUpperCase().slice(0, 14)} compact />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  );
}
