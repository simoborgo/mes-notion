import { NextRequest, NextResponse } from "next/server";
import { getArticoloFerramentaById } from "@/lib/articoliFerramentaRepository";
import { getInventarioAperto, getRigaInventario, contaRigheInventario } from "@/lib/inventarioFerramentaRepository";
import { etichettaAmbito } from "@/lib/inventarioFerramentaAmbiti";
import { getSessionFromRequest, FERRAMENTA_ROLES } from "@/lib/auth";
import { articoloDaQr } from "@/lib/qrFerramenta";
import type { ArticoloScansione } from "@/lib/scansioneInventario";

// Sola lettura, per la scansione continua: stato dell'inventario Ferramenta aperto e, se si passa
// ?codice=<id articolo>, l'articolo letto con la sua eventuale riga.
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || !FERRAMENTA_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Permesso negato" }, { status: 403 });
  }

  try {
    const codice = req.nextUrl.searchParams.get("codice");
    const aperto = await getInventarioAperto();
    // Conteggio sul database: il catalogo supera gli 8.000 articoli, non si caricano le righe.
    const inventario = aperto
      ? { id: aperto.id, ambito: aperto.ambito, titolo: etichettaAmbito(aperto), ...(await contaRigheInventario(aperto.id)) }
      : null;
    if (!codice) return NextResponse.json({ inventario });

    const id = articoloDaQr(`/ferramenta/scarico/${codice}`);
    let a = null;
    if (id) {
      try {
        a = await getArticoloFerramentaById(id);
      } catch (e) {
        if (!(e as Error).message.startsWith("Articolo Ferramenta non trovato")) throw e;
      }
    }
    if (!a || !a.attivo) return NextResponse.json({ inventario, articolo: null, riga: null });

    const riga = aperto ? await getRigaInventario(aperto.id, a.id) : null;
    const articolo: ArticoloScansione = {
      id: a.id,
      nome: a.descrizione || a.codiceOs1,
      dettagli: [a.codiceOs1, a.ubicazione, a.codiceFornitore && `Cod. fornitore ${a.codiceFornitore}`].filter(Boolean).join(" · "),
      unitaMisura: a.unitaMisura ?? "",
      giacenza: a.giacenzaAttuale,
      pagina: `/ferramenta/scarico/${a.id}?ritorno=/ferramenta/scansione`,
    };
    return NextResponse.json({ inventario, articolo, riga });
  } catch (e) {
    console.error("[ferramenta/scansione]", e);
    return NextResponse.json({ error: "Errore di lettura dati" }, { status: 500 });
  }
}
