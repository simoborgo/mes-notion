import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, VERNICIATURA_ROLES, MAGAZZINO_VERNICI_ROLES } from "@/lib/auth";
import { getVernici } from "@/lib/verniciRepository";
import VerniciaturaSubNav from "@/components/VerniciaturaSubNav";
import MagazzinoVerniciHome from "@/components/MagazzinoVerniciHome";
import ImportaVerniciButton from "@/components/ImportaVerniciButton";

export const dynamic = "force-dynamic";

export default async function MagazzinoVerniciPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!MAGAZZINO_VERNICI_ROLES.includes(session.role)) redirect("/");

  // Attive e obsolete: il filtro "Solo Attive" (default nascoste) è ora client-side in
  // MagazzinoVerniciHome, per poterle mostrare su richiesta senza un secondo giro di query.
  const vernici = await getVernici({ soloAttivi: false });

  return (
    <div className="space-y-4">
      <VerniciaturaSubNav canProduzione={VERNICIATURA_ROLES.includes(session.role)} canMagazzino={true} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>Magazzino Vernici</h1>
          <p className="text-sm mt-1" style={{ color: "var(--color-grey-mid)" }}>
            Giacenze, carico e scarico — nessuna soglia di riordino, solo quantità.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ImportaVerniciButton />
          <a
            href="/api/verniciatura/vernici/export"
            className="text-sm px-4 py-2 rounded-lg font-medium whitespace-nowrap border transition-colors hover:opacity-90"
            style={{ borderColor: "#d1d5db", color: "var(--color-grey-mid)" }}
          >
            Esporta CSV
          </a>
          <Link
            href="/verniciatura/magazzino/scansione"
            className="text-sm px-4 py-2 rounded-lg font-semibold whitespace-nowrap text-white transition-opacity hover:opacity-90"
            style={{ background: "var(--color-primary)" }}
          >
            Scansiona
          </Link>
          <Link
            href="/verniciatura/magazzino/cerca"
            className="text-sm px-4 py-2 rounded-lg font-medium whitespace-nowrap border transition-colors hover:opacity-90"
            style={{ borderColor: "#d1d5db", color: "var(--color-grey-mid)" }}
          >
            Cerca vernice (senza QR)
          </Link>
          <Link
            href="/verniciatura/magazzino/inventario"
            className="text-sm px-4 py-2 rounded-lg font-semibold whitespace-nowrap border"
            style={{ color: "var(--color-primary)", background: "rgba(240,143,37,0.08)", borderColor: "rgba(240,143,37,0.3)" }}
          >
            Inventario →
          </Link>
        </div>
      </div>
      <MagazzinoVerniciHome vernici={vernici} />
    </div>
  );
}
