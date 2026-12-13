import { NextRequest, NextResponse } from "next/server";
import { getBordi } from "@/lib/bordiRepository";
import { getSessionFromRequest, MAGAZZINO_BORDI_ROLES } from "@/lib/auth";
import { toCsvRow } from "@/lib/csv";
import { getPublicBaseUrl } from "@/lib/url";
import { percorsoBordo } from "@/lib/qrBordi";

const DELIMITER = ";";

// Articoli attivi, con l'indirizzo del QR già pronto per le etichette in blocco da Zebra Designer.
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || !MAGAZZINO_BORDI_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Permesso negato" }, { status: 403 });
  }

  try {
    const articoli = await getBordi({ soloAttivi: true });
    const baseUrl = getPublicBaseUrl(req);
    const header = toCsvRow(
      ["Codice Inventario", "Descrizione", "Materiale", "Codice Decor", "Nome Decor", "Spessore mm", "Altezza mm", "Finitura", "Unità Misura", "Codice Interno", "Fornitore", "Codice Fornitore", "Cliente Riferimento", "Giacenza Attuale", "URL QR"],
      DELIMITER
    );
    const rows = articoli.map((a) =>
      toCsvRow(
        [
          a.codiceInventario ?? "", a.descrizione ?? "", a.materiale ?? "", a.decorCodice ?? "", a.decorNome ?? "", a.spessoreMm ?? "", a.altezzaMm ?? "", a.finitura ?? "",
          a.unitaMisura ?? "", a.codice ?? "", a.fornitore ?? "", a.codiceFornitore ?? "", a.clienteRiferimento ?? "", a.giacenzaAttuale,
          a.codiceInventario ? `${baseUrl}${percorsoBordo(a.codiceInventario)}` : "",
        ],
        DELIMITER
      )
    );
    return new NextResponse("\uFEFF" + [header, ...rows].join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="bordi-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[bordi/export]", e);
    return NextResponse.json({ error: "Errore di esportazione" }, { status: 500 });
  }
}
