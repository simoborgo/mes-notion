import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession, MAGAZZINO_MATERIALE_ELETTRICO_ROLES } from "@/lib/auth";
import { getInventarioById, getRigheByInventario } from "@/lib/inventarioMagazzinoRepository";
import { getMaterialeElettrico } from "@/lib/materialeElettricoRepository";
import { AMBITO_ELETTRICO_LABEL } from "@/lib/materialeElettricoEtichette";
import CercaArticoloElettricoForm from "@/components/CercaArticoloElettricoForm";
import InventarioMaterialeElettricoDettaglio from "@/components/InventarioMaterialeElettricoDettaglio";

export const dynamic = "force-dynamic";

function fmt(d: string) {
  return new Date(d).toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default async function InventarioMaterialeElettricoDettaglioPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!MAGAZZINO_MATERIALE_ELETTRICO_ROLES.includes(session.role)) redirect("/");

  const { id } = await params;
  const sessione = await getInventarioById(id);
  if (!sessione || sessione.categoria !== "materiale_elettrico") notFound();

  const righe = await getRigheByInventario(id);
  const contate = righe.filter(r => r.giacenzaContata != null).length;

  const mostraAggiungi = sessione.ambito === "libero" && sessione.stato === "aperto";
  const articoli = mostraAggiungi ? await getMaterialeElettrico({ soloAttivi: true }) : [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
          Inventario Materiale Elettrico — {AMBITO_ELETTRICO_LABEL[sessione.ambito]}
        </h1>
        <p className="text-sm mt-1" style={{ color: "var(--color-grey-mid)" }}>
          Aperto da {sessione.apertoDa} il {fmt(sessione.apertoIl)}
          {sessione.stato === "chiuso" && sessione.chiusoIl && ` · Chiuso da ${sessione.chiusoDa} il ${fmt(sessione.chiusoIl)}`}
          {" · "}{contate} / {righe.length} contati
        </p>
      </div>
      {sessione.stato === "aperto" && (
        <Link
          href="/magazzino/materiale-elettrico/scansione"
          className="block sm:inline-block text-center px-6 py-3 rounded-xl text-sm font-bold text-white"
          style={{ background: "var(--color-primary)" }}
        >
          Scansiona e conta
        </Link>
      )}
      {mostraAggiungi && <CercaArticoloElettricoForm articoli={articoli} inventarioId={id} />}
      <InventarioMaterialeElettricoDettaglio inventarioId={id} stato={sessione.stato} righe={righe} puoChiudere={MAGAZZINO_MATERIALE_ELETTRICO_ROLES.includes(session.role)} />
    </div>
  );
}
