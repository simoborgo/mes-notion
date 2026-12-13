import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, MAGAZZINO_PROFILI_METALLICI_ROLES } from "@/lib/auth";
import { getProfiliMetallici } from "@/lib/profiliMetalliciRepository";
import CercaProfiloMetallicoForm from "@/components/CercaProfiloMetallicoForm";

export const dynamic = "force-dynamic";

export default async function CercaProfiloMetallicoPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!MAGAZZINO_PROFILI_METALLICI_ROLES.includes(session.role)) redirect("/");

  const articoli = await getProfiliMetallici({ soloAttivi: true });

  return (
    <div className="max-w-md mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>Cerca articolo</h1>
        <p className="text-sm mt-1" style={{ color: "var(--color-grey-mid)" }}>
          Senza QR sotto mano: cerca l&apos;articolo per carico, scarico o conteggio.
        </p>
        <Link href="/magazzino/profili-metallici" className="text-xs underline" style={{ color: "var(--color-primary)" }}>← Magazzino</Link>
      </div>
      <CercaProfiloMetallicoForm articoli={articoli} />
    </div>
  );
}
