import type {
  MouBlock,
  MouFormData,
  MouOptions,
  MouSection,
  MouTerms,
} from "./types";

export const SCCG_COMPANY = {
  legalName: "SCCG Career LAB UG (haftungsbeschränkt)",
  displayName: "SCCG Career LAB UG",
  shortName: "SCCG",
  addressLines: "Julius-Ludowieg Str. 46\n21073 Hamburg, Germany",
  registration: "Registration Number: HRB 194679",
  taxId: "4775601448",
  country: "Germany",
  website: "www.mysccg.de",
  phone: "+49 159 05840718",
  email: "service@mysccg.de",
} as const;

// ── Formatting helpers ──────────────────────────────────────────────

const ONES = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function below1000(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} hundred`);
    n %= 100;
    if (n) parts.push("and");
  }
  if (n >= 20) {
    parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ""));
  } else if (n > 0 || parts.length === 0) {
    parts.push(ONES[n]);
  }
  return parts.join(" ");
}

export function numberToWords(value: number): string {
  const n = Math.floor(Math.abs(Number(value) || 0));
  if (n < 1000) return below1000(n);
  if (n < 1_000_000) {
    const thousands = Math.floor(n / 1000);
    const rest = n % 1000;
    return `${below1000(thousands)} thousand${rest ? (rest < 100 ? " and " : " ") + below1000(rest) : ""}`;
  }
  return n.toLocaleString("en-US");
}

const capitalize = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

/** "twenty percent (20%)" */
export function percentWords(p: number): string {
  const rounded = Math.round(Number(p) * 100) / 100;
  if (!Number.isInteger(rounded)) return `${rounded} percent (${rounded}%)`;
  return `${numberToWords(rounded)} percent (${rounded}%)`;
}

/** "fourteen (14)" */
export function countWords(n: number): string {
  return `${numberToWords(n)} (${n})`;
}

export function formatEur(n: number): string {
  return `EUR ${Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

function ordinal(day: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = day % 100;
  return `${day}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

/** "13th November 2026" */
export function formatLongDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${ordinal(d.getDate())} ${d.toLocaleDateString("en-GB", { month: "long" })} ${d.getFullYear()}`;
}

// ── Defaults ────────────────────────────────────────────────────────

export const PARTNERSHIP_TIERS = [
  "Strategic Platinum Partner",
  "Strategic Gold Partner",
  "Strategic Silver Partner",
  "Authorized Partner",
  "Referral Partner",
] as const;

export const DEFAULT_TERMS: MouTerms = {
  partnershipTier: "Strategic Gold Partner",
  designation: "Official Strategic Gold Partner for International Market Development",
  territories: "the partner's home market and other mutually approved international markets",
  commissionPercent: 20,
  effectiveDate: new Date().toISOString().slice(0, 10),
  termYears: 4,
  renewalYears: 4,
  noticeDays: 60,
  paymentDueDay: 10,
  deferralPercent: 25,
  disputeWindowDays: 14,
  feedbackWorkingDays: "7-10",
  nonCircumventionMonths: 12,
  governingCourt: "Hamburg, Germany",
};

export const DEFAULT_OPTIONS: MouOptions = {
  strategicInitiatives: true,
  strategicMarkets: "Bangladesh and other mutually agreed markets",
  responsibilityTable: true,
  partnerBenefits: true,
  offerLetterFees: true,
  latePaymentCharge: true,
  latePaymentPercent: 3,
  commitmentDeposit: false,
  depositAmountEur: 2000,
  depositInstallments: 2,
  depositIntervalDays: 30,
  visaRefusalPolicy: true,
  brandReview: true,
  brandReviewMonths: 12,
  kpiReview: true,
  gdprClause: true,
};

export interface OptionalClauseMeta {
  key: keyof MouOptions;
  label: string;
  description: string;
}

export const OPTIONAL_CLAUSES: OptionalClauseMeta[] = [
  { key: "strategicInitiatives", label: "Strategic Educational Development Initiatives", description: "Joint exploration of language schools, exam centres and hybrid learning ventures in named markets." },
  { key: "responsibilityTable", label: "Responsibility Allocation Table", description: "Task-by-task matrix showing which party owns each responsibility." },
  { key: "partnerBenefits", label: "Partner Tier Benefits", description: "Recognition, marketing, training, systems access and priority opportunities for the tier." },
  { key: "offerLetterFees", label: "Offer Letter Fee Terms", description: "Offer letter fees payable only upon successful issuance, settled in the next billing cycle." },
  { key: "latePaymentCharge", label: "Late Payment Charge", description: "Monthly charge on overdue balances after the third payment cycle." },
  { key: "commitmentDeposit", label: "Strategic Partnership Commitment Deposit", description: "Refundable security deposit paid in installments after signing." },
  { key: "visaRefusalPolicy", label: "Visa Refusal Policy", description: "One supported re-application without additional service fees." },
  { key: "brandReview", label: "Initial Brand Communication Review", description: "Partner seeks SCCG review of key communications during the first months." },
  { key: "kpiReview", label: "Annual KPI & Growth Review", description: "Annual review of performance against agreed KPIs and growth targets." },
  { key: "gdprClause", label: "GDPR Data Protection Clause", description: "Explicit EU GDPR (Regulation (EU) 2016/679) compliance obligations." },
];

// ── Template registry ───────────────────────────────────────────────

export interface MouTemplateDefinition {
  id: string;
  name: string;
  description: string;
  reference: string;
  accent: string;
  defaults: {
    terms?: Partial<MouTerms>;
    options?: Partial<MouOptions>;
  };
}

export const MOU_TEMPLATES: MouTemplateDefinition[] = [
  {
    id: "strategic-partner",
    name: "Strategic Partner MoU",
    description:
      "Comprehensive Memorandum of Understanding for strategic market-development partners: revenue sharing, payment governance, branding rights, responsibility matrix and optional commitment deposit.",
    reference: "Based on the SCCG × Octavon Global Advisory MoU (13 Nov 2026)",
    accent: "#0F4C81",
    defaults: {},
  },
  {
    id: "associate-partner",
    name: "Associate / Referral Partner MoU",
    description:
      "Lighter version of the strategic MoU for referral and associate partners — same generalized terms with a shorter term and without deposit or strategic ventures.",
    reference: "Derived from the Strategic Partner MoU",
    accent: "#0E7C66",
    defaults: {
      terms: {
        partnershipTier: "Referral Partner",
        designation: "Official Referral Partner",
        commissionPercent: 10,
        termYears: 2,
        renewalYears: 2,
        noticeDays: 30,
      },
      options: {
        strategicInitiatives: false,
        responsibilityTable: false,
        partnerBenefits: false,
        commitmentDeposit: false,
        brandReview: false,
        kpiReview: false,
      },
    },
  },
];

export function getMouTemplate(id: string): MouTemplateDefinition {
  return MOU_TEMPLATES.find((t) => t.id === id) || MOU_TEMPLATES[0];
}

export function createDefaultFormData(templateId = "strategic-partner"): MouFormData {
  const tpl = getMouTemplate(templateId);
  return {
    templateId: tpl.id,
    partnerId: "",
    partner: {
      legalName: "",
      shortName: "",
      addressLines: "",
      registrationLabel: "License No.",
      registrationNumber: "",
      country: "",
      signatoryName: "",
      signatoryTitle: "Managing Director",
      contactEmail: "",
      contactPhone: "",
    },
    sccgSignatoryName: "",
    sccgSignatoryTitle: "Managing Director",
    terms: { ...DEFAULT_TERMS, ...tpl.defaults.terms },
    options: { ...DEFAULT_OPTIONS, ...tpl.defaults.options },
    customClauses: [],
  };
}

export function buildMouTitle(data: MouFormData): string {
  return `Memorandum of Understanding — ${SCCG_COMPANY.shortName} × ${data.partner.legalName || "Partner"}`;
}

// ── Section builder ────────────────────────────────────────────────

export function buildMouSections(data: MouFormData): MouSection[] {
  const t = data.terms;
  const o = data.options;
  const P = (data.partner.shortName || data.partner.legalName || "the Partner").trim();
  const legal = (data.partner.legalName || P).trim();
  const tier = t.partnershipTier || "Strategic Partner";
  const commission = Number(t.commissionPercent) || 0;
  const sccgShare = Math.max(0, 100 - commission);

  const sections: MouSection[] = [];
  let sectionNo = 0;
  const add = (id: string, title: string, blocks: MouBlock[]) => {
    sectionNo += 1;
    sections.push({ id, blocks: [{ type: "heading", number: String(sectionNo), text: title }, ...blocks] });
    return sectionNo;
  };

  // 1. Preamble
  add("preamble", "Preamble", [
    { type: "paragraph", text: `This Memorandum of Understanding ("MoU") is entered into by and between SCCG and ${P} with the shared vision of creating meaningful educational, professional, and career-development opportunities for students and professionals seeking education, vocational training, employment, language training, and career pathways in Germany.` },
    { type: "paragraph", text: "The Parties enter this MoU in the spirit of mutual trust, long-term cooperation, sustainable growth, innovation, and international partnership. Through this collaboration, both Parties seek to strengthen Germany-focused educational pathways, career mobility opportunities, language training initiatives, workforce development programs, and related professional services while maintaining the highest standards of professionalism, transparency, and service quality." },
    { type: "paragraph", text: "The Parties acknowledge that activities under this MoU may be implemented through their respective affiliated companies, subsidiaries, representative offices, branch offices, strategic partners, and approved group entities, provided that all such activities remain aligned with the agreed quality standards, compliance requirements, and brand values of the Parties." },
  ]);

  // 2. Definitions
  {
    const n = sectionNo + 1;
    add("definitions", "Definitions", [
      { type: "subheading", number: `${n}.1`, text: "Candidate" },
      { type: "paragraph", text: "Any individual receiving services under this MoU." },
      { type: "subheading", number: `${n}.2`, text: "Services" },
      { type: "paragraph", text: "Germany-focused education, vocational training, employment, language training, career development, mobility programs, and other SCCG-approved services and initiatives." },
      { type: "subheading", number: `${n}.3`, text: "Gross Revenue" },
      { type: "paragraph", text: "The total service fees received for SCCG-approved services, excluding third-party fees payable to external organizations, authorities, educational institutions, examination bodies, employers, or similar entities." },
    ]);
  }

  // 3. Purpose & scope
  {
    const n = sectionNo + 1;
    const blocks: MouBlock[] = [
      { type: "paragraph", text: "The Parties agree to collaborate in the promotion, development, delivery, and expansion of Germany-focused:" },
      {
        type: "bullets",
        items: [
          "Education and academic pathways",
          "Vocational training and workforce development programs",
          "Language training and examination preparation services",
          "Employment, career mobility, and migration-related services",
          "Employer engagement and international recruitment initiatives",
          "Professional development and business growth opportunities",
          "Other mutually approved programs and strategic initiatives",
        ],
      },
    ];
    if (o.strategicInitiatives) {
      blocks.push(
        { type: "subheading", number: `${n}.1`, text: "Strategic Educational Development Initiatives" },
        { type: "paragraph", text: `SCCG and ${P} may jointly explore and develop German language schools, hybrid learning solutions, examination preparation programs, examination centers, teacher development initiatives, and related educational ventures in ${o.strategicMarkets || "mutually agreed markets"}.` },
        { type: "paragraph", text: "Any investment, ownership structure, governance model, operational responsibility, or financial arrangement relating to such initiatives shall be governed by separate written agreements and shall not form part of this MoU." },
      );
    }
    add("scope", "Purpose and Scope of Cooperation", blocks);
  }

  // 4. Roles & responsibilities
  {
    const n = sectionNo + 1;
    const blocks: MouBlock[] = [
      { type: "subheading", number: `${n}.1`, text: "SCCG Responsibilities" },
      {
        type: "bullets",
        items: [
          { title: "Strategic Expertise & Advisory", text: "Provide professional expertise, guidance, and market intelligence relating to German education, vocational training, employment, migration, and business opportunities." },
          { title: "Processing & Service Delivery", text: "Manage candidate assessment, application processing, documentation review, and the delivery of agreed services and programs." },
          { title: "Partnership & Stakeholder Management", text: "Establish and maintain relationships with educational institutions, employers, industry partners, and relevant stakeholders to support successful outcomes." },
          { title: "Compliance & Quality Assurance", text: "Ensure that services are delivered in accordance with applicable legal, regulatory, operational, and quality standards." },
          { title: "Training & Business Support", text: "Provide program updates, operational support, training, and strategic collaboration to strengthen partnership performance and growth." },
        ],
      },
      { type: "subheading", number: `${n}.2`, text: `${P} Responsibilities` },
      {
        type: "bullets",
        items: [
          { title: "Market Development & Representation", text: "Represent SCCG and support market expansion activities within the designated territories." },
          { title: "Marketing & Promotion", text: "Promote SCCG-approved services and opportunities in accordance with agreed branding and communication standards." },
          { title: "Lead Generation & Client Acquisition", text: "Identify, engage, and onboard prospective clients, candidates, partners, and business opportunities." },
          { title: "Candidate Support & Coordination", text: "Conduct initial counselling, screening, document collection, and client communication throughout the onboarding process." },
          { title: "Reporting & Financial Administration", text: "Maintain accurate records, provide required reports, and ensure timely financial reconciliation and payments." },
        ],
      },
    ];
    if (o.responsibilityTable) {
      const Y = "✓";
      const rows: Array<[string, boolean, boolean]> = [
        ["Academic profiling, document assessment & process guidance", true, false],
        ["Qualification / verification support (ZAB, Uni-Assist)", true, false],
        ["Offer letter facilitation with German institutions / companies (if applicable)", true, false],
        ["German labour market research & insights", true, false],
        ["Industry trends & regulatory updates communication", true, false],
        ["Business partnership development in Germany", true, false],
        ["Language learning infrastructure provision", true, false],
        ["Training, compliance & quality assurance support", true, false],
        ["Transparent operational communication (to Partner)", true, false],
        ["Transparent operational communication (to Candidate)", false, true],
        ["Primary candidate communication & support", false, true],
        ["Initial consultation, counselling, screening & document collection", false, true],
        ["Visa information (informative only)", false, true],
        ["Ethical & transparent communication with candidates", false, true],
        ["Candidate-side financial handling & payments", false, true],
        ["Marketing, seminars & outreach activities", false, true],
        ["Branding & communication compliance", true, true],
        ["Candidate data protection", true, true],
        ["Local market research & demand analysis", false, true],
        ["Feedback on service improvement", false, true],
      ];
      blocks.push({
        type: "table",
        caption: "Responsibility Allocation Table",
        headers: ["Task / Responsibility", "SCCG", P],
        rows: rows.map(([task, s, p]) => [task, s ? Y : "", p ? Y : ""]),
        checkColumns: [1, 2],
      });
    }
    add("roles", "Roles and Responsibilities", blocks);
  }

  // 5. Price structure
  add("pricing", "Price Structure", [
    { type: "paragraph", text: "All pricing, service fees, training fees, and commercial structures shall be governed by SCCG's official pricing framework and its mutually approved future revisions." },
    { type: "paragraph", text: "All revenue-sharing plans/products, fee categories, and segment structures are governed exclusively by the referenced SCCG Price List (attached as annex) or any future mutually approved version." },
  ]);

  // 6. Partner status & revenue sharing
  {
    const n = sectionNo + 1;
    let sub = 0;
    const s = () => `${n}.${++sub}`;
    const blocks: MouBlock[] = [
      { type: "subheading", number: s(), text: `Official ${tier} Appointment` },
      { type: "paragraph", text: `SCCG hereby appoints ${legal} as its ${t.designation || `Official ${tier}`} under the SCCG Global Partnership Network.` },
      { type: "paragraph", text: `This designation recognizes ${P}'s role in supporting the promotion, representation, market development, and expansion of SCCG services across ${t.territories || "the agreed territories"}.` },
      { type: "paragraph", text: `This partnership is non-exclusive in nature. SCCG reserves the right to appoint additional partners while maintaining ${P}'s ${tier} status and associated benefits under this MoU.` },
      { type: "subheading", number: s(), text: "Revenue Sharing" },
      { type: "paragraph", text: `As an Official ${tier}, ${P} shall be entitled to ${percentWords(commission)} of the Gross Revenue generated through business introduced, sourced, or managed by ${P} under this MoU. SCCG's applicable share shall accordingly be ${percentWords(sccgShare)} of such Gross Revenue.` },
    ];

    if (o.partnerBenefits) {
      blocks.push(
        { type: "subheading", number: s(), text: `${tier} Benefits` },
        { type: "paragraph", text: `As an Official ${tier}, ${P} shall additionally be entitled to:` },
        {
          type: "bullets",
          items: [
            { title: "Official Recognition", text: `Recognition as an Official ${tier} within the SCCG Global Partnership Network.` },
            { title: "Marketing & Business Development Support", text: "Participation in jointly approved marketing, branding, awareness, and business development initiatives." },
            { title: "Training & Operational Support", text: "Access to approved SCCG services, training resources, operational guidance, and partner support materials." },
            { title: "Systems & Resource Access", text: "Access to approved SCCG systems, digital platforms, partner resources, and operational support tools." },
            { title: "Priority Opportunities", text: "Priority consideration for selected strategic projects, pilot initiatives, new product launches, and growth opportunities within the SCCG ecosystem." },
            { title: "Strategic Collaboration", text: "Participation in jointly approved educational, language training, career development, recruitment, and international market development initiatives." },
          ],
        },
      );
    }

    blocks.push(
      { type: "subheading", number: s(), text: "Partnership Review & Advancement" },
      { type: "paragraph", text: "Partnership status and associated benefits may be reviewed periodically by SCCG based on factors including revenue contribution, business growth, operational performance, compliance standards, service quality, strategic contribution, market development activities, and long-term partnership commitment." },
      { type: "paragraph", text: "Based on such reviews, SCCG may offer enhanced partnership status, additional commercial benefits, or expanded growth opportunities. Any changes shall be communicated in writing and become effective on the date specified by SCCG." },
      { type: "subheading", number: s(), text: "Payment Terms" },
      { type: "paragraph", text: `While ${P} shall retain the flexibility to determine its own candidate fee-collection structure, the Parties acknowledge that SCCG must receive the minimum fees set out below before the commencement of the respective services to cover operational and service delivery costs.` },
      { type: "minorheading", text: "A. Language Training Fees" },
      { type: "paragraph", text: "The full (100%) language training fee shall be collected and paid prior to the commencement of the respective course or program." },
      { type: "minorheading", text: "B. Verification and Application Fees" },
      { type: "paragraph", text: "Any mandatory third-party fees, including but not limited to ZAB, Uni-Assist, certification verification, application processing, and similar charges, shall be collected in full (100%) before the relevant process is initiated." },
      { type: "minorheading", text: "C. Preparation, Training and Administrative Fees" },
      { type: "paragraph", text: `The SCCG-designated portion of any preparation, training, administrative, or package-related fees shall be paid prior to the commencement of services. Any remaining balance may be collected during the ongoing processing phase in accordance with ${P}'s internal commercial policy.` },
    );
    if (o.offerLetterFees) {
      blocks.push(
        { type: "minorheading", text: "D. Offer Letter Fees" },
        {
          type: "bullets",
          style: "letter",
          items: [
            "Offer Letter Fees shall become payable only upon the successful issuance of an offer letter.",
            `${P} shall transfer SCCG's applicable share of the Offer Letter Fee within the next monthly billing cycle.`,
            "SCCG shall not require any advance payment, deposit, or pre-issuance fee in relation to offer letter services.",
            "Both Parties shall ensure transparency, accuracy, and timely settlement of all offer letter-related payments.",
          ],
        },
      );
    }

    blocks.push(
      { type: "subheading", number: s(), text: "Currency" },
      { type: "paragraph", text: "All payments collected in currencies other than Euro (such as BDT, AED, USD, etc.) shall be aligned with the Euro baseline defined in the Price List. Euro is the official currency of SCCG Career LAB UG. Currency conversion shall follow the market rate on the day the candidate makes payment." },
      { type: "subheading", number: s(), text: "Payment Collection Responsibility" },
      { type: "paragraph", text: `${P} is fully responsible for collecting candidate payments. SCCG shall not receive payments directly from candidates introduced by ${P} within its territories or internationally.` },
    );

    const timelineNo = s();
    const timelineItems: Array<{ title: string; text: string }> = [
      { title: "A. Temporary Payment Flexibility", text: `Where there is a justified and communicated reason for delay, up to ${percentWords(t.deferralPercent)} of the amount due may be deferred and added to the next monthly payment cycle.` },
      { title: "B. First Resolution Step – Written Reminder", text: "If any outstanding balance remains unpaid after the subsequent payment cycle, SCCG shall issue a written payment reminder." },
    ];
    if (o.latePaymentCharge) {
      timelineItems.push({ title: "C. Second Resolution Step – Late Payment Charge", text: `If the outstanding balance remains unpaid by the end of the third payment cycle following the original due date, SCCG may apply a late payment charge of ${percentWords(o.latePaymentPercent)} per month on the overdue amount until full payment has been received.` });
    }
    blocks.push(
      { type: "subheading", number: timelineNo, text: "Payment Timeline" },
      { type: "paragraph", text: `${P} shall transfer SCCG's applicable share from the candidate payments collected.` },
      { type: "minorheading", text: `${timelineNo}.1 Payment Schedule` },
      { type: "paragraph", text: `${P} shall pay the full SCCG share of the revenue generated through customer acquisition and services delivered within the first ${countWords(t.paymentDueDay)} calendar days of the following month.` },
      { type: "bullets", items: timelineItems },
      { type: "minorheading", text: `${timelineNo}.2 Monthly Reports` },
      { type: "paragraph", text: `Each month, together with the payment, ${P} shall submit a report covering:` },
      {
        type: "bullets",
        style: "check",
        items: [
          "Onboarded candidate list along with service plans",
          "Total payments received",
          `SCCG's transferred payable share (${sccgShare}%) of the Gross Revenue`,
          "Outstanding amounts (if any)",
        ],
      },
      { type: "subheading", number: s(), text: "Dispute Window & Monthly Closing" },
      { type: "paragraph", text: `Upon SCCG's receipt of the Monthly Reconciliation Report and the corresponding bank transfer, both Parties shall have ${countWords(t.disputeWindowDays)} calendar days to review the records and raise any discrepancies or disputes.` },
      {
        type: "bullets",
        style: "number",
        items: [
          `If no dispute is raised within this ${t.disputeWindowDays}-day period, the financial records for that month shall be considered closed and finalized.`,
          "If a financial discrepancy is identified after the monthly closing, the matter shall be formally escalated to the formal point of contact, senior management, or a representative of senior management for appropriate review, in accordance with the governance procedures set out in this MoU.",
        ],
      },
      { type: "subheading", number: s(), text: "Taxation" },
      { type: "paragraph", text: "Each Party shall remain responsible for its own taxation and VAT obligations in its respective jurisdiction." },
    );

    if (o.commitmentDeposit) {
      const count = Math.max(1, Math.round(Number(o.depositInstallments) || 1));
      const total = Number(o.depositAmountEur) || 0;
      const per = Math.round((total / count) * 100) / 100;
      const interval = Math.max(1, Number(o.depositIntervalDays) || 30);
      const labels = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth"];
      blocks.push(
        { type: "subheading", number: s(), text: "Strategic Partnership Commitment Deposit" },
        { type: "paragraph", text: `To demonstrate long-term commitment and support the successful onboarding, market development, training, and operational setup of the partnership, ${P} shall provide SCCG with a Strategic Partnership Commitment Deposit of ${formatEur(total)} (${capitalize(numberToWords(total))} Euros).` },
        {
          type: "table",
          headers: ["Installment", "Amount", "Due Date"],
          rows: Array.from({ length: count }, (_, i) => [
            `${labels[i] || `#${i + 1}`} Installment`,
            formatEur(i === count - 1 ? Math.round((total - per * (count - 1)) * 100) / 100 : per),
            `Within ${interval * (i + 1)} days of signing`,
          ]),
        },
        { type: "paragraph", text: "The Strategic Partnership Commitment Deposit shall serve exclusively as a partnership commitment and security mechanism and shall not be treated as operational revenue, service fees, or non-refundable income." },
        { type: "paragraph", text: `Provided that no documented and unresolved contractual breaches, outstanding liabilities, unpaid obligations, or legal disputes exist at the end of this MoU, SCCG shall return the full Strategic Partnership Commitment Deposit to ${P} within thirty (30) calendar days following the expiry or termination of this agreement.` },
        { type: "paragraph", text: "The Parties may mutually agree in writing to apply all or part of the deposit toward future strategic initiatives, educational projects, business development activities, renewed cooperation arrangements, or jointly approved investments." },
      );
    }

    add("revenue", "Partner Status & Revenue Sharing", blocks);
  }

  // 7. Service timelines
  {
    const n = sectionNo + 1;
    add("timelines", "Service Timelines", [
      { type: "subheading", number: `${n}.1`, text: "Operational Timeline" },
      {
        type: "bullets",
        style: "letter",
        items: [
          `SCCG shall provide first feedback within ${t.feedbackWorkingDays || "7-10"} working days after receiving complete documents and the required payment.`,
          "The Parties shall collaborate in the promotion, onboarding, processing, and delivery of mutually agreed services and initiatives under this MoU.",
          "Each Party shall perform its respective responsibilities in a professional, ethical, and timely manner and shall cooperate in good faith to ensure efficient service delivery and client satisfaction.",
          "Service procedures, expected timelines, pricing structures, and program-specific requirements may be communicated and updated from time to time by mutual agreement or in accordance with applicable program and regulatory requirements.",
        ],
      },
    ]);
  }

  // 8. Visa refusal (optional)
  if (o.visaRefusalPolicy) {
    add("visa", "Visa Refusal Policy", [
      { type: "paragraph", text: "In the event of visa refusal for the candidate:" },
      {
        type: "bullets",
        items: [
          "Both Parties shall support re-application efforts subject to eligibility and program requirements; both Parties may support one re-application attempt.",
          "No additional service fee shall apply for re-processing.",
          "Only mandatory government and third-party fees may apply.",
        ],
      },
      { type: "paragraph", text: `${P} shall ensure transparent communication of this policy to candidates.` },
    ]);
  }

  // 9. Branding & IP
  {
    const items: string[] = [
      `${legal} shall be recognized as SCCG's ${t.designation || `Official ${tier}`} throughout the term of this MoU.`,
      "Both Parties may jointly promote approved services, programs, and initiatives and may use the other Party's name, logo, and approved branding solely for purposes related to this partnership and in accordance with the respective brand guidelines.",
      `${P} may use the designation "Official ${tier} of SCCG" in its business development, marketing, corporate communications, affiliated entities, and branch operations during the validity of this MoU.`,
      `SCCG operates under a global multi-tier partnership framework. Accordingly, this MoU does not grant exclusivity rights. As an ${tier}, ${P} shall enjoy Priority Partner Status and may receive preferential access to selected growth initiatives, collaborative projects, and market development opportunities within the SCCG Partner Network.`,
    ];
    let protection = "Both Parties shall protect the reputation, goodwill, and intellectual property of the other Party.";
    if (o.brandReview) {
      protection += ` During the first ${countWords(o.brandReviewMonths)} months of this partnership, ${P} shall, where reasonably appropriate, seek SCCG's review of key communications relating to SCCG services to ensure accuracy, brand consistency, and alignment with SCCG standards.`;
    }
    protection += " All intellectual property, trademarks, logos, content, methodologies, and proprietary materials shall remain the exclusive property of their respective owners.";
    items.push(protection);
    add("branding", "Branding, Promotion & Intellectual Property", [{ type: "bullets", items }]);
  }

  // 10. Governance
  {
    const items: Array<{ title: string; text: string }> = [
      { title: "Communication & Coordination", text: "Maintain regular communication through designated points of contact and ensure timely exchange of relevant information." },
      { title: "Quarterly Operational Review", text: "Conduct quarterly review meetings to discuss operational performance, service quality, progress, challenges, and ongoing initiatives." },
      { title: "Strategic Development & Continuous Improvement", text: "Work collaboratively to improve processes, enhance client experience, address challenges, and explore new business and growth opportunities." },
    ];
    if (o.kpiReview) {
      items.push({ title: "Annual KPI & Growth Review", text: "Conduct an annual review of partnership performance against agreed KPIs, business objectives, and growth targets. Indicative KPIs may include qualified leads generated, successful candidate outcomes, revenue generated, service delivery timelines, client satisfaction, client retention, compliance standards, and overall business growth." });
    }
    add("governance", "Governance, Performance & Growth Review", [{ type: "bullets", items }]);
  }

  // 11. Term
  add("term", "Term, Renewal & Termination", [
    { type: "minorheading", text: "Initial Term" },
    { type: "paragraph", text: `${capitalize(numberToWords(t.termYears))} (${t.termYears}) year${t.termYears === 1 ? "" : "s"} from the Effective Date.` },
    { type: "minorheading", text: "Renewal" },
    { type: "paragraph", text: `After the initial ${t.termYears}-year term, this MoU is renewable for additional ${t.renewalYears}-year terms unless terminated by either Party through ${countWords(t.noticeDays)} days' written notice. A written confirmation will be issued by SCCG for the extension.` },
    { type: "minorheading", text: "Immediate Termination" },
    { type: "paragraph", text: "Either Party may terminate this agreement immediately in cases of:" },
    { type: "bullets", items: ["Fraud", "Material breach of contract", "Illegal activities", "Serious compliance violations", "Data protection violations"] },
    { type: "paragraph", text: "Outstanding financial obligations shall remain payable following termination." },
  ]);

  // 12. Confidentiality
  {
    const blocks: MouBlock[] = [
      { type: "paragraph", text: "Both Parties shall keep confidential all business, operational, financial, commercial, candidate-related, and other non-public information obtained during this partnership and shall not disclose such information to any third party without prior written consent of the other Party, unless required by applicable law." },
    ];
    if (o.gdprClause) {
      blocks.push({ type: "paragraph", text: "Where personal data is collected, processed, stored, or transferred under this Agreement, both Parties shall comply with all applicable data protection laws, including the European Union General Data Protection Regulation (GDPR) (Regulation (EU) 2016/679) and any applicable national data protection legislation. Each Party shall implement appropriate technical and organizational measures to protect personal data against unauthorized access, loss, misuse, or disclosure." });
    }
    add("confidentiality", "Confidentiality", blocks);
  }

  // 13. Governing law
  add("law", "Governing Law & Dispute Resolution", [
    { type: "paragraph", text: "The Parties are committed to maintaining a professional, respectful, and long-term partnership. In the event of any dispute, disagreement, or claim arising from this MoU, the Parties shall first seek to resolve the matter amicably through good-faith discussions between their founders, directors, senior management, or other authorized high-level representatives." },
    { type: "paragraph", text: `If the matter cannot be resolved through such discussions, either Party may refer the dispute to the competent courts of ${t.governingCourt || "Hamburg, Germany"}, which shall have exclusive jurisdiction.` },
    { type: "paragraph", text: "Both Parties agree that open communication, mutual respect, and constructive dialogue shall remain the preferred approach throughout the partnership." },
  ]);

  // 14. Compliance
  {
    const n = sectionNo + 1;
    add("compliance", "Compliance, Liability & Business Protection", [
      { type: "subheading", number: `${n}.1`, text: "Compliance & Business Ethics" },
      { type: "paragraph", text: "Each Party shall comply with all applicable laws, regulations, anti-corruption, anti-bribery, sanctions, trade compliance, and data protection requirements." },
      { type: "subheading", number: `${n}.2`, text: "Non-Circumvention" },
      { type: "paragraph", text: `During the term of this MoU and for ${countWords(t.nonCircumventionMonths)} months thereafter, neither Party shall knowingly bypass the other Party in relation to candidates, clients, partners, or opportunities introduced through this partnership for the purpose of avoiding agreed commercial arrangements.` },
      { type: "subheading", number: `${n}.3`, text: "Limitation of Liability" },
      { type: "paragraph", text: "Neither Party shall be liable for indirect, consequential, special, or loss-of-profit damages arising from this MoU, except in cases of fraud, willful misconduct, or gross negligence." },
      { type: "subheading", number: `${n}.4`, text: "Force Majeure" },
      { type: "paragraph", text: "Neither Party shall be liable for delays or failures caused by events beyond its reasonable control, including regulatory changes, governmental restrictions, war, civil unrest, pandemics, natural disasters, labour disputes, or major service disruptions." },
    ]);
  }

  // 15. Additional terms (custom)
  const custom = (data.customClauses || []).filter((c) => c.title.trim() || c.body.trim());
  if (custom.length) {
    const n = sectionNo + 1;
    const blocks: MouBlock[] = [];
    custom.forEach((c, i) => {
      blocks.push({ type: "subheading", number: `${n}.${i + 1}`, text: c.title.trim() || `Additional Term ${i + 1}` });
      c.body
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
        .forEach((p) => blocks.push({ type: "paragraph", text: p }));
    });
    add("additional", "Additional Terms & Conditions", blocks);
  }

  // General provisions
  add("general", "General Provisions", [
    { type: "paragraph", text: "Any amendment to this MoU must be made in writing and signed by both Parties." },
    { type: "paragraph", text: "If any provision of this MoU is determined to be invalid or unenforceable, the remaining provisions shall remain in full force and effect." },
    { type: "paragraph", text: "This MoU represents the entire understanding between the Parties concerning the subject matter contained herein." },
    { type: "paragraph", text: "This MoU may be executed by electronic signature. Each electronically signed counterpart shall be deemed an original, and all counterparts together shall constitute one and the same instrument. The document fingerprint (SHA-256) recorded on the Execution Certificate identifies the exact version signed by the Parties." },
  ]);

  return sections;
}
