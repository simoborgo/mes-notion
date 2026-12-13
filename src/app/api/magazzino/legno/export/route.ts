import { NextRequest, NextResponse } from "next/server";
import { getLegni } from "@/lib/legnoRepository";
import { getSessionFromRequest, MAGAZZINO_LEGNO_ROLES } from "@/lib/auth";
import { toCsvRow } from "@/lib/csv";
import { getPublicBaseUrl } from "@/lib/url";
import { percorsoLegno } from "@/lib/qrLegno";

const DELIMITER = ";";

// Articoli attivi, con l'indirizzo del QR già pronto per le etichette in blocco da Zebra Designer.
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || !MAGAZZINO_LEGNO_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Permesso negato" }, { status: 403 });
  }

  try {
    const articoli = await getLegni({ soloAttivi: true });
    const baseUrl = getPublicBaseUrl(req);
    const header = toCsvRow(
      ["Codice Inventario", "Descrizione", "Essenza", "Qualità", "Spessore mm", "Larghezza mm", "Lunghezza mm", "Unità Misura", "Codice Interno", "Fornitore", "Codice Fornitore", "Cliente Riferimento", "Giacenza Attuale", "URL QR"],
      DELIMITER
    );
    const rows = articoli.map((a) =>
      toCsvRow(
        [
          a.codiceInventario ?? "", a.descrizione ?? "", a.essenza ?? "", a.qualita ?? "", a.spessoreMm ?? "", a.larghezzaMm ?? "", a.lunghezzaMm ?? "",
          a.unitaMisura ?? "", a.codice ?? "", a.fornitore ?? "", a.codiceFornitore ?? "", a.clienteRiferimento ?? "", a.giacenzaAttuale,
          a.codiceInventario ? `${baseUrl}${percorsoLegno(a.codiceInventario)}` : "",
        ],
        DELIMITER
      )
    );
    return new NextResponse("\uFEFF" + [header, ...rows].join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="legno-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[legno/export]", e);
    return NextResponse.json({ error: "Errore di esportazione" }, { status: 500 });
  }
}
