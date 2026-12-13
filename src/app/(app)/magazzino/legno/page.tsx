import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, MAGAZZINO_LEGNO_ROLES } from "@/lib/auth";
import { getLegni } from "@/lib/legnoRepository";
import MagazzinoLegnoHome from "@/components/MagazzinoLegnoHome";

export const dynamic = "force-dynamic";

export default async function MagazzinoLegnoPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!MAGAZZINO_LEGNO_ROLES.includes(session.role)) redirect("/");

  const legni = await getLegni({ soloAttivi: false });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>Magazzino Legname</h1>
          <p className="text-sm mt-1" style={{ color: "var(--color-grey-mid)" }}>
            Anagrafica, giacenze, carico e scarico — nessuna soglia di riordino, solo quantità.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/magazzino/legno/export"
            download
            className="text-sm px-4 py-2 rounded-lg font-medium whitespace-nowrap border transition-colors hover:opacity-90"
            style={{ borderColor: "#d1d5db", color: "var(--color-grey-mid)" }}
          >
            Esporta CSV
          </a>
          <Link
            href="/magazzino/legno/scansione"
            className="text-sm px-4 py-2 rounded-lg font-semibold whitespace-nowrap text-white transition-opacity hover:opacity-90"
            style={{ background: "var(--color-primary)" }}
          >
            Scansiona
          </Link>
          <Link
            href="/magazzino/legno/cerca"
            className="text-sm px-4 py-2 rounded-lg font-medium whitespace-nowrap border transition-colors hover:opacity-90"
            style={{ borderColor: "#d1d5db", color: "var(--color-grey-mid)" }}
          >
            Cerca articolo (senza QR)
          </Link>
          <Link
            href="/magazzino/legno/inventario"
            className="text-sm px-4 py-2 rounded-lg font-semibold whitespace-nowrap border"
            style={{ color: "var(--color-primary)", background: "rgba(240,143,37,0.08)", borderColor: "rgba(240,143,37,0.3)" }}
          >
            Inventario →
          </Link>
        </div>
      </div>
      <MagazzinoLegnoHome legni={legni} />
    </div>
  );
}
