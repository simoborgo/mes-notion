import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession, FERRAMENTA_ROLES } from "@/lib/auth";
import { getInventarioById, getRigheByInventario } from "@/lib/inventarioFerramentaRepository";
import InventarioDettaglio from "@/components/InventarioDettaglio";
import { etichettaAmbito } from "@/lib/inventarioFerramentaAmbiti";

export const dynamic = "force-dynamic";

function fmt(d: string) {
  return new Date(d).toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default async function InventarioDettaglioPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!FERRAMENTA_ROLES.includes(session.role)) redirect("/");

  const { id } = await params;
  const sessione = await getInventarioById(id);
  if (!sessione) notFound();

  const righe = await getRigheByInventario(id);
  const contate = righe.filter(r => r.giacenzaContata != null).length;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
          Inventario — {etichettaAmbito(sessione)}
        </h1>
        <p className="text-sm mt-1" style={{ color: "var(--color-grey-mid)" }}>
          Aperto da {sessione.apertoDa} il {fmt(sessione.apertoIl)}
          {sessione.stato === "chiuso" && sessione.chiusoIl && ` · Chiuso da ${sessione.chiusoDa} il ${fmt(sessione.chiusoIl)}`}
          {" · "}{contate} / {righe.length} contati
        </p>
      </div>
      {sessione.stato === "aperto" && (
        <Link
          href="/ferramenta/scansione"
          className="block sm:inline-block text-center px-6 py-3 rounded-xl text-sm font-bold text-white"
          style={{ background: "var(--color-primary)" }}
        >
          Scansiona e conta
        </Link>
      )}
      <InventarioDettaglio libero={sessione.ambito === "libero"} inventarioId={id} stato={sessione.stato} righe={righe} puoChiudere={FERRAMENTA_ROLES.includes(session.role)} />
    </div>
  );
}
