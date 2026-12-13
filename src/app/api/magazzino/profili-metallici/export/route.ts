import { NextRequest, NextResponse } from "next/server";
import { getProfiliMetallici } from "@/lib/profiliMetalliciRepository";
import { getSessionFromRequest, MAGAZZINO_PROFILI_METALLICI_ROLES } from "@/lib/auth";
import { toCsvRow } from "@/lib/csv";
import { getPublicBaseUrl } from "@/lib/url";
import { percorsoProfiloMetallico } from "@/lib/qrProfiliMetallici";

const DELIMITER = ";";

// Articoli attivi, con l'indirizzo del QR già pronto per le etichette in blocco da Zebra Designer.
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || !MAGAZZINO_PROFILI_METALLICI_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Permesso negato" }, { status: 403 });
  }

  try {
    const articoli = await getProfiliMetallici({ soloAttivi: true });
    const baseUrl = getPublicBaseUrl(req);
    const header = toCsvRow(
      ["Codice Inventario", "Tipo Profilo", "Descrizione", "Materiale", "Sezione", "Lunghezza mm", "Finitura", "Colore", "Unità Misura", "Codice Interno", "Fornitore", "Codice Fornitore", "Cliente Riferimento", "Giacenza Attuale", "URL QR"],
      DELIMITER
    );
    const rows = articoli.map((a) =>
      toCsvRow(
        [
          a.codiceInventario ?? "", a.tipoProfilo ?? "", a.descrizione ?? "", a.materiale ?? "", a.sezione ?? "", a.lunghezzaMm ?? "", a.finitura ?? "", a.colore ?? "",
          a.unitaMisura ?? "", a.codice ?? "", a.fornitore ?? "", a.codiceFornitore ?? "", a.clienteRiferimento ?? "", a.giacenzaAttuale,
          a.codiceInventario ? `${baseUrl}${percorsoProfiloMetallico(a.codiceInventario)}` : "",
        ],
        DELIMITER
      )
    );
    return new NextResponse("\uFEFF" + [header, ...rows].join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="profili-metallici-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[profili-metallici/export]", e);
    return NextResponse.json({ error: "Errore di esportazione" }, { status: 500 });
  }
}
