import { NextRequest, NextResponse } from "next/server";
import { getProfiloMetallicoByCodiceInventario } from "@/lib/profiliMetalliciRepository";
import { getInventarioAperto, getRigaInventario, getRigheByInventario } from "@/lib/inventarioMagazzinoRepository";
import { getSessionFromRequest, MAGAZZINO_PROFILI_METALLICI_ROLES } from "@/lib/auth";
import { AMBITO_PROFILI_LABEL, nomeProfilo, dettagliProfilo } from "@/lib/profiliMetalliciEtichette";
import { percorsoProfiloMetallico } from "@/lib/qrProfiliMetallici";
import type { ArticoloScansione } from "@/lib/scansioneInventario";

// Sola lettura, per la scansione continua: stato dell'inventario aperto e, se si passa ?codice=,
// l'articolo letto con la sua eventuale riga. Le scritture passano dalle API inventario.
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || !MAGAZZINO_PROFILI_METALLICI_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Permesso negato" }, { status: 403 });
  }

  try {
    const codice = req.nextUrl.searchParams.get("codice");
    const aperto = await getInventarioAperto("profili_metallici");
    let inventario = null;
    if (aperto) {
      const righe = await getRigheByInventario(aperto.id);
      inventario = {
        id: aperto.id,
        ambito: aperto.ambito,
        titolo: AMBITO_PROFILI_LABEL[aperto.ambito],
        totale: righe.length,
        contate: righe.filter((r) => r.giacenzaContata != null).length,
      };
    }
    if (!codice) return NextResponse.json({ inventario });

    const a = await getProfiloMetallicoByCodiceInventario(codice);
    if (!a || !a.attivo) return NextResponse.json({ inventario, articolo: null, riga: null });

    const riga = aperto ? await getRigaInventario(aperto.id, a.id) : null;
    const articolo: ArticoloScansione = {
      id: a.id,
      nome: nomeProfilo(a),
      dettagli: dettagliProfilo(a),
      unitaMisura: a.unitaMisura ?? "",
      giacenza: a.giacenzaAttuale,
      pagina: percorsoProfiloMetallico(codice),
    };
    return NextResponse.json({ inventario, articolo, riga });
  } catch (e) {
    console.error("[magazzino/profili-metallici/scansione]", e);
    return NextResponse.json({ error: "Errore di lettura dati" }, { status: 500 });
  }
}
