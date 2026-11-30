// Marketplace package layout (source: "SCCG_All Package details for Marketplace_Final.pdf").
// Plans resolve to live SharePoint products by SKU; the first available SKU wins.

export type PathId = "career" | "study" | "ausbildung" | "opportunity" | "german";

export type StepIcon =
  | "user-check" | "languages" | "file-text" | "briefcase" | "messages" | "file-signature"
  | "id-card" | "plane-landing" | "list-checks" | "school" | "settings" | "mail-open"
  | "badge-check" | "user-round" | "stamp" | "handshake" | "clipboard-check";

export type PlanIcon = "clipboard" | "search" | "plane" | "crown";

export interface JourneyStep {
  label: string;
  icon: StepIcon;
  color: string;
}

export interface PlanDef {
  key: string;
  skus: string[];
  title: string;
  description: string;
  features: string[];
  sessionNote?: string;
  fallbackPriceEur?: number;
  icon: PlanIcon;
  popular?: boolean;
  popularLabel?: string;
  eyebrow?: string;
  cta: string;
  /** No price: CTA links to the free consultation booking page. */
  consultationOnly?: boolean;
}

export interface PathDef {
  id: PathId;
  label: string;
  title: string;
  tagline: string;
  journeyTitle: string;
  steps: JourneyStep[];
  plans: PlanDef[];
}

const C = {
  red: "#E53935",
  orange: "#F57C00",
  amber: "#E0A100",
  green: "#2E9E4F",
  blue: "#1E88E5",
  purple: "#8E44AD",
  pink: "#D81B60",
  teal: "#16A085",
  navy: "#14306B",
};

export const PATHS: PathDef[] = [
  {
    id: "career",
    label: "Career & Job Opportunities",
    title: "CAREER OPPORTUNITIES & JOBS",
    tagline: "From CV to Career Success",
    journeyTitle: "Your Journey",
    steps: [
      { label: "Assessment", icon: "clipboard-check", color: C.red },
      { label: "CV", icon: "file-text", color: C.orange },
      { label: "Applications", icon: "briefcase", color: C.amber },
      { label: "Interview", icon: "messages", color: C.navy },
      { label: "Offer letter", icon: "handshake", color: C.teal },
    ],
    plans: [
      {
        key: "career-assessment",
        skus: ["SCCG-TR-ELG"],
        eyebrow: "Plan for beginners",
        title: "Profile assessment",
        description: "",
        features: [
          "Profile evaluation",
          "Basic Feedback on CV",
          "Guidance on Future Career Opportunities in Germany",
          "Personalized Career Advancement Plan",
        ],
        sessionNote: "One Personalized Professional Session",
        fallbackPriceEur: 35,
        icon: "clipboard",
        cta: "Enroll Now",
      },
      {
        key: "career-job-search",
        skus: ["SCCG-TL-JAT", "SCCG-TR-COACH"],
        title: "Professional Job Search Program",
        description: "",
        features: [
          "Personalized Job Search Strategy",
          "German-style CV & Cover letter preparation",
          "Professional Job Application Training",
          "Interview coaching",
          "Advanced application strategies",
        ],
        sessionNote: "Five Personalized Professional Session",
        fallbackPriceEur: 190,
        icon: "crown",
        popular: true,
        popularLabel: "MOST CHOSEN PROGRAM",
        cta: "Enroll Now",
      },
      {
        key: "career-placement",
        skus: [],
        eyebrow: "Our Premium Plan",
        title: "Direct Job Placement in Germany",
        description:
          "Exclusively designed for qualified professionals in Engineering, IT, Healthcare, Medicine, Business, and other high-demand specialist fields.",
        features: [
          "Premium Profile Evaluation",
          "Direct Job Offer Through Our German Partner Network",
          "Visa & Relocation Support",
        ],
        icon: "crown",
        cta: "Start your Journey",
        consultationOnly: true,
      },
    ],
  },
  {
    id: "study",
    label: "Study in Germany",
    title: "STUDY IN GERMANY",
    tagline: "A Degree That Opens Doors Worldwide",
    journeyTitle: "Your Study Journey",
    steps: [
      { label: "Profile Assessment", icon: "user-check", color: C.red },
      { label: "Program Selection", icon: "list-checks", color: C.orange },
      { label: "University Shortlisting", icon: "school", color: C.amber },
      { label: "Documents Preparation", icon: "file-signature", color: C.green },
      { label: "Application", icon: "settings", color: C.blue },
      { label: "Offer Letter", icon: "mail-open", color: C.purple },
      { label: "Visa Preparation", icon: "id-card", color: C.pink },
      { label: "Arrival in Germany", icon: "plane-landing", color: C.teal },
    ],
    plans: [
      {
        key: "study-assessment",
        skus: ["SCCG-TR-START", "SCCG-TR-ELG"],
        title: "Profile Assessment",
        description: "Your starting point: a personalized review of your academic profile.",
        features: [
          "Academic profile evaluation",
          "Eligibility Assessment",
          "Career pathway consultation",
          "University & course suggestion",
        ],
        sessionNote: "One Personalized Professional Session",
        fallbackPriceEur: 35,
        icon: "clipboard",
        cta: "Enroll Now",
      },
      {
        key: "study-application",
        skus: ["SCCG-TR-STAND"],
        title: "Student Application Service (Bachelor’s, Master’s, PhD)",
        description: "Focused training and support to help you find and study opportunities in Germany.",
        features: [
          "Profile Assessment",
          "Course and University shortlisting",
          "Application document preparation",
          "Uni-Assist application assistance",
          "Guidance on Internship, student Job and Scholarship",
        ],
        sessionNote: "Five Personalized Professional Session",
        fallbackPriceEur: 190,
        icon: "search",
        cta: "Enroll Now",
      },
      {
        key: "study-visa",
        skus: ["SCCG-TR-PREM"],
        title: "Application + Visa Support Program",
        description:
          "Looking for expert support with your university application and visa process? This plan covers every step.",
        features: [
          "Profile Assessment",
          "Course and University shortlisting",
          "Application document preparation",
          "Uni-Assist application assistance",
          "Document Preparation for visa",
          "Visa Interview Preparation Guidance",
          "Visa File Assessment",
        ],
        fallbackPriceEur: 285,
        icon: "plane",
        cta: "Enroll Now",
      },
      {
        key: "study-all-inclusive",
        skus: ["SCCG-AIO-STUD"],
        title: "Study in Germany All Inclusive Support Program",
        description: "Complete support from preparation to University placement and visa guidance.",
        features: [
          "Profile assessment",
          "Course and University Shortlisting",
          "Application document preparation",
          "End to End Application support",
          "Uni-Assist or Application fee support",
          "Offer letter from German University",
          "Visa File Preparation & Assessment",
          "Interview preparation",
          "Pre-departure guidance",
        ],
        fallbackPriceEur: 1390,
        icon: "crown",
        popular: true,
        cta: "Start My Complete Journey",
      },
    ],
  },
  {
    id: "ausbildung",
    label: "Ausbildung and Dual Studies",
    title: "AUSBILDUNG",
    tagline: "Earn. Learn. Build Your Future",
    journeyTitle: "Your Ausbildung Journey",
    steps: [
      { label: "Profile Assessment", icon: "user-check", color: C.red },
      { label: "Language Preparation", icon: "languages", color: C.orange },
      { label: "Document Verification", icon: "file-text", color: C.amber },
      { label: "Application", icon: "briefcase", color: C.green },
      { label: "Interview Preparation", icon: "messages", color: C.blue },
      { label: "Receive Offer Letter", icon: "file-signature", color: C.purple },
      { label: "Visa Preparation", icon: "id-card", color: C.pink },
      { label: "Arrival in Germany", icon: "plane-landing", color: C.teal },
    ],
    plans: [
      {
        key: "ausb-assessment",
        skus: ["SCCG-TR-ELG"],
        title: "Profile Assessment",
        description:
          "Your starting point: a personalised review of your academic profile and the pathway that suits you best.",
        features: [
          "Eligibility Assessment",
          "Academic Profile Evaluation",
          "Personalized Career Consultation",
          "Professional CV & Cover Letter Review",
        ],
        sessionNote: "One Personalized Professional Session",
        fallbackPriceEur: 35,
        icon: "clipboard",
        cta: "Enroll Now",
      },
      {
        key: "ausb-application",
        skus: ["SCCG-TR-AUSB1"],
        title: "Ausbildung Application Program",
        description: "Focused training and support to help you find and secure Ausbildung opportunities in Germany.",
        features: [
          "Job search strategy",
          "German-style CV preparation",
          "Application training",
          "Interview coaching",
          "Employer search support",
        ],
        sessionNote: "Five Personalized Professional Session",
        fallbackPriceEur: 190,
        icon: "search",
        cta: "Enroll Now",
      },
      {
        key: "ausb-visa",
        skus: ["SCCG-TR-AUSB2"],
        title: "Ausbildung Application + Visa Support",
        description:
          "Need professional training for your Ausbildung search along with visa preparation? This plan is designed for you.",
        features: [
          "Profile Assessment",
          "Application Preparation",
          "Advanced Job Application Training",
          "Document Preparation for visa",
          "Visa Interview Preparation Guidance",
          "Visa File Assessment",
        ],
        fallbackPriceEur: 285,
        icon: "plane",
        cta: "Enroll Now",
      },
      {
        key: "ausb-e2e",
        skus: ["SCCG-AIO-AUSB"],
        title: "Ausbildung End-to-End Program (Complete Package)",
        description: "Complete support from preparation to Ausbildung placement and visa guidance.",
        features: [
          "Profile assessment",
          "German language preparation (A1-B1)",
          "Academic Certificate verification",
          "Professional profile & document preparation",
          "Ausbildung search",
          "Interview preparation",
          "Offer letter from German Company",
          "Visa guidance & documentation support",
          "Pre-departure guidance",
        ],
        fallbackPriceEur: 1998,
        icon: "crown",
        popular: true,
        cta: "Start My Complete Journey",
      },
    ],
  },
  {
    id: "opportunity",
    label: "Opportunity Card",
    title: "OPPORTUNITY CARD",
    tagline: "Your Gateway to Germany",
    journeyTitle: "Your Opportunity Card Journey",
    steps: [
      { label: "Eligibility Check", icon: "user-check", color: C.red },
      { label: "Profile Assessment", icon: "user-round", color: C.orange },
      { label: "Certificate Recognition (ZAB)", icon: "badge-check", color: C.amber },
      { label: "Application Preparation", icon: "briefcase", color: C.green },
      { label: "Visa", icon: "stamp", color: C.pink },
      { label: "Arrival in Germany", icon: "plane-landing", color: C.teal },
    ],
    plans: [
      {
        key: "opp-assessment",
        skus: ["SCCG-TR-ELG"],
        title: "Eligibility and Profile Assessment",
        description:
          "Your starting point: a personalised review of your academic profile and the pathway that suits you best.",
        features: [
          "Academic profile evaluation",
          "Eligibility Assessment",
          "Career pathway consultation",
          "Job Sector & Opportunity Card Consultation",
        ],
        sessionNote: "One Personalized Professional Session",
        fallbackPriceEur: 35,
        icon: "clipboard",
        cta: "Enroll Now",
      },
      {
        key: "opp-job-search",
        skus: ["SCCG-OC-JAT"],
        title: "Opportunity Card Job Search Program",
        description: "Focused training and support to help you find and secure Job opportunities in Germany.",
        features: [
          "Personalized Job Search Strategy",
          "German-style CV & Cover letter preparation",
          "Professional Job Application Training",
          "Interview coaching",
          "Advanced application strategies",
        ],
        sessionNote: "Five Personalized Professional Session",
        fallbackPriceEur: 190,
        icon: "search",
        cta: "Enroll Now",
      },
      {
        key: "opp-visa",
        skus: ["SCCG-TR-OPP2"],
        title: "Opportunity Card Visa Support Program",
        description: "Specially designed for busy Professionals who need Opportunity card application preparation.",
        features: [
          "Profile Assessment & Career Pathway Planning",
          "Certificate Verification (ZAB)",
          "Opportunity Card Document Checklist",
          "Visa Application Support",
          "Document Preparation & Visa File Assessment",
          "Visa Interview Preparation",
        ],
        fallbackPriceEur: 428,
        icon: "plane",
        cta: "Enroll Now",
      },
      {
        key: "opp-e2e",
        skus: ["SCCG-AIO-OPP"],
        title: "Opportunity Card End-to-End Support Program",
        description: "Complete support from preparation to Job and visa guidance.",
        features: [
          "Profile assessment & career consultation",
          "German language course (A1)",
          "Recognition of Qualifications (ZAB) including payment",
          "Advanced Job Application Training",
          "End to End Visa Application Support",
          "Professional profile & document preparation",
          "Application submission",
          "Visa guidance & documentation support",
          "Pre-departure guidance",
        ],
        fallbackPriceEur: 1460,
        icon: "crown",
        popular: true,
        cta: "Start My Complete Journey",
      },
    ],
  },
  {
    id: "german",
    label: "German Language Course",
    title: "GERMAN LANGUAGE LEARNING",
    tagline: "Learn German. Unlock Opportunities",
    journeyTitle: "",
    steps: [],
    plans: [
      { key: "de-a1", skus: ["SCCG-LAN-A1"], title: "Beginner", eyebrow: "A1", description: "Level A1", features: [], fallbackPriceEur: 140, icon: "clipboard", cta: "Enroll Now" },
      { key: "de-a2", skus: ["SCCG-LAN-A2"], title: "Elementary", eyebrow: "A2", description: "Level A2", features: [], fallbackPriceEur: 150, icon: "clipboard", cta: "Enroll Now" },
      { key: "de-b1", skus: ["SCCG-LAN-B1"], title: "Intermediate", eyebrow: "B1", description: "Level B1", features: [], fallbackPriceEur: 180, icon: "clipboard", cta: "Enroll Now" },
      { key: "de-b2", skus: ["SCCG-LAN-B2"], title: "Upper Intermediate", eyebrow: "B2", description: "Level B2", features: [], fallbackPriceEur: 200, icon: "clipboard", cta: "Enroll Now" },
      { key: "de-c1", skus: ["SCCG-LAN-C1"], title: "Advanced", eyebrow: "C1", description: "Level C1", features: [], fallbackPriceEur: 250, icon: "clipboard", cta: "Enroll Now" },
      {
        key: "de-intensive",
        skus: ["SCCG-LAN-IB1"],
        title: "A1–B1 Intensive Programme",
        eyebrow: "INTENSIVE COURSE",
        description: "A1, A2 and B1 in one accelerated programme. Save €40 compared with booking the three levels separately.",
        features: [],
        fallbackPriceEur: 430,
        icon: "crown",
        popular: true,
        cta: "Enroll Now",
      },
    ],
  },
];

export const SCCG_JOURNEY = ["Enrolment", "Confirmation Email", "Payment", "Your First Consultation", "Start Your Programme"];

export const WHY_SCCG = [
  "Germany-Focused Education & Career Specialists",
  "Personalized One-to-One Expert Consultation",
  "Study, Ausbildung, Opportunity Card & Career Solutions in One Place",
  "Transparent Service Packages & Flexible Payment Options",
  "Free Initial Consultation Before You Decide",
];

export const WHY_LEARN_GERMAN = [
  "Qualified German Teachers (TELC Certified)",
  "Live Online Classes",
  "Exam Preparation",
  "Speaking Practice",
  "Model Tests",
];

export function isPathId(v: string | null | undefined): v is PathId {
  return !!v && PATHS.some((p) => p.id === v);
}
