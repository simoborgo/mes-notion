import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, MAGAZZINO_LEGNO_ROLES } from "@/lib/auth";
import { getLegni } from "@/lib/legnoRepository";
import CercaLegnoForm from "@/components/CercaLegnoForm";

export const dynamic = "force-dynamic";

export default async function CercaLegnoPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!MAGAZZINO_LEGNO_ROLES.includes(session.role)) redirect("/");

  const articoli = await getLegni({ soloAttivi: true });

  return (
    <div className="max-w-md mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>Cerca articolo</h1>
        <p className="text-sm mt-1" style={{ color: "var(--color-grey-mid)" }}>
          Senza QR sotto mano: cerca l&apos;articolo per carico, scarico o conteggio.
        </p>
        <Link href="/magazzino/legno" className="text-xs underline" style={{ color: "var(--color-primary)" }}>← Magazzino</Link>
      </div>
      <CercaLegnoForm articoli={articoli} />
    </div>
  );
}
