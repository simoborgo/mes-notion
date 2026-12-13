import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, MAGAZZINO_MATERIALE_ELETTRICO_ROLES } from "@/lib/auth";
import { getInventarioAperto, getRigheByInventario } from "@/lib/inventarioMagazzinoRepository";
import { AMBITO_ELETTRICO_LABEL } from "@/lib/materialeElettricoEtichette";
import NuovoInventarioMaterialeElettricoForm from "@/components/NuovoInventarioMaterialeElettricoForm";

export const dynamic = "force-dynamic";

export default async function InventarioMaterialeElettricoPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!MAGAZZINO_MATERIALE_ELETTRICO_ROLES.includes(session.role)) redirect("/");

  const sessione = await getInventarioAperto("materiale_elettrico");

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
            Inventario Materiale Elettrico
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--color-grey-mid)" }}>
            Conteggio a riconteggio delle scorte
          </p>
        </div>
        <Link href="/magazzino/materiale-elettrico" className="text-xs underline" style={{ color: "var(--color-primary)" }}>
          ← Magazzino
        </Link>
      </div>

      {sessione ? (
        <InventarioAttivoCard inventarioId={sessione.id} apertoDa={sessione.apertoDa} ambito={AMBITO_ELETTRICO_LABEL[sessione.ambito]} />
      ) : (
        <NuovoInventarioMaterialeElettricoForm />
      )}

      <Link href="/magazzino/materiale-elettrico/inventario/storico" className="block text-center text-sm underline" style={{ color: "var(--color-primary)" }}>
        Storico inventari
      </Link>
    </div>
  );
}

async function InventarioAttivoCard({ inventarioId, apertoDa, ambito }: { inventarioId: string; apertoDa: string; ambito: string }) {
  const righe = await getRigheByInventario(inventarioId);
  const contate = righe.filter(r => r.giacenzaContata != null).length;

  return (
    <div className="rounded-xl border-2 p-4 space-y-3" style={{ borderColor: "#FCD34D", background: "#FFFBEB" }}>
      <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "#92400E" }}>Inventario in corso</p>
      <p className="text-sm" style={{ color: "var(--color-black)" }}>{ambito} — aperto da {apertoDa}</p>
      <p className="text-lg font-bold" style={{ color: "var(--color-black)" }}>{contate} / {righe.length} contati</p>
      <Link
        href="/magazzino/materiale-elettrico/scansione"
        className="block text-center w-full py-3 rounded-xl text-sm font-bold text-white"
        style={{ background: "var(--color-primary)" }}
      >
        Scansiona e conta
      </Link>
      <Link
        href={`/magazzino/materiale-elettrico/inventario/${inventarioId}`}
        className="block text-center w-full py-3 rounded-xl text-sm font-bold text-white"
        style={{ background: "#92400E" }}
      >
        Vai al conteggio
      </Link>
    </div>
  );
}
