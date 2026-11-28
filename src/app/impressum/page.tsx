import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Impressum",
  description: "Impressum der SCCG Career Lab UG (haftungsbeschränkt).",
};

export default function ImpressumPage() {
  return (
    <main className="min-h-screen bg-[#F3F4F6] px-4 py-10 text-slate-900 sm:py-16">
      <article className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white px-6 py-8 shadow-sm sm:px-10 sm:py-10">
        <Link href="/marketplace" className="text-sm font-semibold text-[#14306B] hover:underline">
          Zurück zum Portal
        </Link>
        <h1 className="mt-6 text-3xl font-bold tracking-tight text-[#14306B]">Impressum</h1>

        <section className="mt-8 space-y-2">
          <h2 className="text-lg font-bold">Angaben gemäß § 5 DDG</h2>
          <p className="font-semibold">SCCG Career Lab UG (haftungsbeschränkt)</p>
          <address className="not-italic leading-7 text-slate-700">
            Julius-Ludowieg-Straße 46<br />
            c/o Ridoy<br />
            21073 Hamburg<br />
            Deutschland
          </address>
        </section>

        <section className="mt-7 space-y-2">
          <h2 className="text-lg font-bold">Vertreten durch</h2>
          <p>Geschäftsführerin: Jannatul Ferdush Ridoy</p>
        </section>

        <section className="mt-7 space-y-2">
          <h2 className="text-lg font-bold">Kontakt</h2>
          <p>Telefon: <a className="text-[#14306B] hover:underline" href="tel:+4916096887026">+49 (0) 160 96887026</a></p>
          <p>E-Mail: <a className="text-[#14306B] hover:underline" href="mailto:mysccg@gmail.com">mysccg@gmail.com</a></p>
          <p>Website: <a className="text-[#14306B] hover:underline" href="https://www.mysccg.de">www.mysccg.de</a></p>
          <p>Portal: <a className="text-[#14306B] hover:underline" href="https://portal.mysccg.de">portal.mysccg.de</a></p>
        </section>

        <section className="mt-7 space-y-2">
          <h2 className="text-lg font-bold">Registereintrag</h2>
          <p>Eingetragen im Handelsregister.</p>
          <p>Registergericht: Amtsgericht Hamburg</p>
          <p>Registernummer: HRB 194679</p>
        </section>

        <section className="mt-7 space-y-2">
          <h2 className="text-lg font-bold">Steuernummer</h2>
          <p>22/470/75601448 (Finanzamt Hamburg-Harburg)</p>
        </section>

        <section className="mt-7 space-y-2">
          <h2 className="text-lg font-bold">Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV</h2>
          <p>Jannatul Ferdush Ridoy</p>
          <address className="not-italic leading-7 text-slate-700">
            Julius-Ludowieg-Straße 46<br />
            21073 Hamburg
          </address>
        </section>

        <section className="mt-7 space-y-2">
          <h2 className="text-lg font-bold">Verbraucherstreitbeilegung</h2>
          <p>
            Die frühere Europäische Online-Streitbeilegungsplattform (OS-Plattform) wurde zum 20. Juli 2025 eingestellt.
          </p>
          <p>
            Wir sind nicht bereit oder verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.
          </p>
        </section>
      </article>
    </main>
  );
}