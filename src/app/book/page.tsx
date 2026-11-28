import type { Metadata } from "next";
import "./book.css";
import { BookingWizard } from "./BookingWizard";

export const metadata: Metadata = {
  title: "SCCG Session Booking",
  description: "Book a free 1-on-1 German study & career mentorship session with SCCG, Hamburg.",
};

export default function BookPage() {
  return <BookingWizard sccgWhatsapp={process.env.NEXT_PUBLIC_SCCG_WHATSAPP || ""} />;
}
