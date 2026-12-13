import { NextRequest, NextResponse } from "next/server";
import { getMaterialeElettrico } from "@/lib/materialeElettricoRepository";
import { getSessionFromRequest, MAGAZZINO_MATERIALE_ELETTRICO_ROLES } from "@/lib/auth";
import { toCsvRow } from "@/lib/csv";
import { getPublicBaseUrl } from "@/lib/url";
import { percorsoArticoloElettrico } from "@/lib/qrMaterialeElettrico";

const DELIMITER = ";";

// Articoli attivi, con l'indirizzo del QR già pronto per le etichette in blocco da Zebra Designer.
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || !MAGAZZINO_MATERIALE_ELETTRICO_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Permesso negato" }, { status: 403 });
  }

  try {
    const articoli = await getMaterialeElettrico({ soloAttivi: true });
    const baseUrl = getPublicBaseUrl(req);
    const header = toCsvRow(
      ["Codice Inventario", "Tipo Articolo", "Descrizione", "Marca", "Caratteristiche", "Colore", "Unità Misura", "Codice Interno", "Fornitore", "Codice Fornitore", "Cliente Riferimento", "Giacenza Attuale", "URL QR"],
      DELIMITER
    );
    const rows = articoli.map((a) =>
      toCsvRow(
        [
          a.codiceInventario ?? "", a.tipoArticolo ?? "", a.descrizione ?? "", a.marca ?? "", a.caratteristiche ?? "", a.colore ?? "",
          a.unitaMisura ?? "", a.codice ?? "", a.fornitore ?? "", a.codiceFornitore ?? "", a.clienteRiferimento ?? "", a.giacenzaAttuale,
          a.codiceInventario ? `${baseUrl}${percorsoArticoloElettrico(a.codiceInventario)}` : "",
        ],
        DELIMITER
      )
    );
    return new NextResponse("\uFEFF" + [header, ...rows].join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="materiale-elettrico-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[materiale-elettrico/export]", e);
    return NextResponse.json({ error: "Errore di esportazione" }, { status: 500 });
  }
}
