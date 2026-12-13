import { NextRequest, NextResponse } from "next/server";
import { getArticoloElettricoByCodiceInventario } from "@/lib/materialeElettricoRepository";
import { getInventarioAperto, getRigaInventario, getRigheByInventario } from "@/lib/inventarioMagazzinoRepository";
import { getSessionFromRequest, MAGAZZINO_MATERIALE_ELETTRICO_ROLES } from "@/lib/auth";
import { AMBITO_ELETTRICO_LABEL, nomeArticoloElettrico, dettagliArticoloElettrico } from "@/lib/materialeElettricoEtichette";
import { percorsoArticoloElettrico } from "@/lib/qrMaterialeElettrico";
import type { ArticoloScansione } from "@/lib/scansioneInventario";

// Sola lettura, per la scansione continua: stato dell'inventario aperto e, se si passa ?codice=,
// l'articolo letto con la sua eventuale riga. Le scritture passano dalle API inventario.
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || !MAGAZZINO_MATERIALE_ELETTRICO_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Permesso negato" }, { status: 403 });
  }

  try {
    const codice = req.nextUrl.searchParams.get("codice");
    const aperto = await getInventarioAperto("materiale_elettrico");
    let inventario = null;
    if (aperto) {
      const righe = await getRigheByInventario(aperto.id);
      inventario = {
        id: aperto.id,
        ambito: aperto.ambito,
        titolo: AMBITO_ELETTRICO_LABEL[aperto.ambito],
        totale: righe.length,
        contate: righe.filter((r) => r.giacenzaContata != null).length,
      };
    }
    if (!codice) return NextResponse.json({ inventario });

    const a = await getArticoloElettricoByCodiceInventario(codice);
    if (!a || !a.attivo) return NextResponse.json({ inventario, articolo: null, riga: null });

    const riga = aperto ? await getRigaInventario(aperto.id, a.id) : null;
    const articolo: ArticoloScansione = {
      id: a.id,
      nome: nomeArticoloElettrico(a),
      dettagli: dettagliArticoloElettrico(a),
      unitaMisura: a.unitaMisura ?? "",
      giacenza: a.giacenzaAttuale,
      pagina: percorsoArticoloElettrico(codice),
    };
    return NextResponse.json({ inventario, articolo, riga });
  } catch (e) {
    console.error("[magazzino/materiale-elettrico/scansione]", e);
    return NextResponse.json({ error: "Errore di lettura dati" }, { status: 500 });
  }
}
