import { NextRequest, NextResponse } from "next/server";
import { getBordoByCodiceInventario } from "@/lib/bordiRepository";
import { getInventarioAperto, getRigaInventario, getRigheByInventario } from "@/lib/inventarioMagazzinoRepository";
import { getSessionFromRequest, MAGAZZINO_BORDI_ROLES } from "@/lib/auth";
import { AMBITO_BORDI_LABEL, nomeBordo, dettagliBordo } from "@/lib/bordiEtichette";
import { percorsoBordo } from "@/lib/qrBordi";
import type { ArticoloScansione } from "@/lib/scansioneInventario";

// Sola lettura, per la scansione continua: stato dell'inventario aperto e, se si passa ?codice=,
// l'articolo letto con la sua eventuale riga. Le scritture passano dalle API inventario.
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || !MAGAZZINO_BORDI_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Permesso negato" }, { status: 403 });
  }

  try {
    const codice = req.nextUrl.searchParams.get("codice");
    const aperto = await getInventarioAperto("bordi");
    let inventario = null;
    if (aperto) {
      const righe = await getRigheByInventario(aperto.id);
      inventario = {
        id: aperto.id,
        ambito: aperto.ambito,
        titolo: AMBITO_BORDI_LABEL[aperto.ambito],
        totale: righe.length,
        contate: righe.filter((r) => r.giacenzaContata != null).length,
      };
    }
    if (!codice) return NextResponse.json({ inventario });

    const a = await getBordoByCodiceInventario(codice);
    if (!a || !a.attivo) return NextResponse.json({ inventario, articolo: null, riga: null });

    const riga = aperto ? await getRigaInventario(aperto.id, a.id) : null;
    const articolo: ArticoloScansione = {
      id: a.id,
      nome: nomeBordo(a),
      dettagli: dettagliBordo(a),
      unitaMisura: a.unitaMisura ?? "",
      giacenza: a.giacenzaAttuale,
      pagina: percorsoBordo(codice),
    };
    return NextResponse.json({ inventario, articolo, riga });
  } catch (e) {
    console.error("[magazzino/bordi/scansione]", e);
    return NextResponse.json({ error: "Errore di lettura dati" }, { status: 500 });
  }
}
