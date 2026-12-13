import { notFound, redirect } from "next/navigation";
import { getSession, MAGAZZINO_MATERIALE_ELETTRICO_ROLES } from "@/lib/auth";
import { getArticoloElettricoByCodiceInventario } from "@/lib/materialeElettricoRepository";
import { getInventarioAperto, getRigaInventario } from "@/lib/inventarioMagazzinoRepository";
import ArticoloElettricoScaricoCard from "@/components/ArticoloElettricoScaricoCard";
import InventarioConteggioElettricoCard from "@/components/InventarioConteggioElettricoCard";
import AggiungiElettricoLiberoCard from "@/components/AggiungiElettricoLiberoCard";

export const dynamic = "force-dynamic";

// Destinazione del QR delle etichette (il percorso è quello già stampato: non rinominarlo).
// Con un inventario aperto che include l'articolo mostra il conteggio, altrimenti carico/scarico.
export default async function ArticoloElettricoDaQrPage({ params }: { params: Promise<{ codiceInventario: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!MAGAZZINO_MATERIALE_ELETTRICO_ROLES.includes(session.role)) redirect("/");

  const { codiceInventario } = await params;
  // Il segmento dinamico può arrivare ancora codificato (spazi, barre): si decodifica una volta.
  let codice = codiceInventario;
  try { codice = decodeURIComponent(codiceInventario); } catch { /* resta com'è */ }

  const articolo = await getArticoloElettricoByCodiceInventario(codice);
  if (!articolo || !articolo.attivo) notFound();

  const sessione = await getInventarioAperto("materiale_elettrico");
  const riga = sessione ? await getRigaInventario(sessione.id, articolo.id) : null;
  const daAggiungere = !!sessione && sessione.ambito === "libero" && !riga;

  return (
    <div className="max-w-md mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
          {riga ? "Conteggio Inventario" : daAggiungere ? "Inventario Libero" : "Magazzino Materiale Elettrico"}
        </h1>
        <p className="text-sm mt-1" style={{ color: "var(--color-grey-mid)" }}>
          {riga
            ? "Inserisci la quantità reale contata per questo articolo."
            : daAggiungere
              ? "Conferma per aggiungerlo alla lista in corso."
              : "Carico o scarico per questo articolo."}
        </p>
      </div>

      {riga && sessione ? (
        <InventarioConteggioElettricoCard articolo={articolo} riga={riga} sessioneId={sessione.id} />
      ) : daAggiungere && sessione ? (
        <AggiungiElettricoLiberoCard articolo={articolo} sessioneId={sessione.id} />
      ) : (
        <ArticoloElettricoScaricoCard articolo={articolo} />
      )}
    </div>
  );
}
