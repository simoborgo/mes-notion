import { NextRequest, NextResponse } from "next/server";
import { getVerniceByCodiceInventario } from "@/lib/verniciRepository";
import { getInventarioAperto, getRigaInventario, getRigheByInventario, AMBITO_VERNICI_LABEL } from "@/lib/inventarioMagazzinoRepository";
import { getSessionFromRequest, MAGAZZINO_VERNICI_ROLES } from "@/lib/auth";
import type { ArticoloScansione } from "@/lib/scansioneInventario";

// Sola lettura, per la scansione continua: stato dell'inventario Vernici aperto e, se si passa
// ?codice=, la vernice letta con la sua eventuale riga. Le scritture passano dalle API inventario.
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || !MAGAZZINO_VERNICI_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Permesso negato" }, { status: 403 });
  }

  try {
    const codice = req.nextUrl.searchParams.get("codice");
    const aperto = await getInventarioAperto("vernici");
    let inventario = null;
    if (aperto) {
      const righe = await getRigheByInventario(aperto.id);
      inventario = {
        id: aperto.id,
        ambito: aperto.ambito,
        titolo: `${AMBITO_VERNICI_LABEL[aperto.ambito]}${aperto.ambitoValore ? `: ${aperto.ambitoValore}` : ""}`,
        totale: righe.length,
        contate: righe.filter((r) => r.giacenzaContata != null).length,
      };
    }
    if (!codice) return NextResponse.json({ inventario });

    let vernice;
    try {
      vernice = await getVerniceByCodiceInventario(codice);
    } catch (e) {
      if (!(e as Error).message.startsWith("Vernice non trovata")) throw e;
      return NextResponse.json({ inventario, articolo: null, riga: null });
    }
    if (!vernice.attivo) return NextResponse.json({ inventario, articolo: null, riga: null });

    const riga = aperto ? await getRigaInventario(aperto.id, vernice.id) : null;
    const articolo: ArticoloScansione = {
      id: vernice.id,
      nome: vernice.descrizioneColore || vernice.coloreCodice || vernice.tipologia,
      dettagli: [vernice.tipologia, vernice.codiceInventario && `Cod. Modar ${vernice.codiceInventario}`, vernice.codiceTintometro && `Tintometro ${vernice.codiceTintometro}`].filter(Boolean).join(" · "),
      unitaMisura: vernice.unitaMisura ?? "",
      giacenza: vernice.giacenzaAttuale,
      pagina: `/verniciatura/magazzino/vernici/${encodeURIComponent(vernice.codiceInventario ?? "")}`,
    };
    return NextResponse.json({ inventario, articolo, riga });
  } catch (e) {
    console.error("[verniciatura/magazzino/scansione]", e);
    return NextResponse.json({ error: "Errore di lettura dati" }, { status: 500 });
  }
}
