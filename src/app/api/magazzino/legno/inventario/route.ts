import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getLegni } from "@/lib/legnoRepository";
import { apriInventario, type AmbitoMagazzinoVernici } from "@/lib/inventarioMagazzinoRepository";
import { rigaInventarioLegno } from "@/lib/legnoEtichette";
import type { Legno } from "@/lib/types";
import { getSessionFromRequest, MAGAZZINO_LEGNO_ROLES } from "@/lib/auth";
import { logOperation } from "@/lib/audit";

const AMBITI: AmbitoMagazzinoVernici[] = ["tutto", "movimentate", "libero"];

export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || !MAGAZZINO_LEGNO_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Permesso negato" }, { status: 403 });
  }

  const body: { ambito?: string } = await req.json().catch(() => ({}));
  const ambito = (body.ambito ?? "tutto") as AmbitoMagazzinoVernici;
  if (!AMBITI.includes(ambito)) {
    return NextResponse.json({ error: "Ambito non valido" }, { status: 400 });
  }

  // "libero" parte vuoto: le righe si aggiungono una a una dopo l'apertura (POST .../righe).
  let inScope: Legno[] = [];
  if (ambito !== "libero") {
    const tutti = await getLegni({ soloAttivi: true });
    inScope = ambito === "movimentate" ? tutti.filter(p => p.segnalataUsoIl != null) : tutti;
    if (inScope.length === 0) {
      const msg = ambito === "movimentate" ? "Nessun articolo movimentato: niente da verificare" : "Nessun articolo attivo da inventariare";
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  try {
    const sessione = await apriInventario({
      categoria: "legno",
      ambito,
      ambitoValore: null,
      operatore: session.name,
      righe: inScope.map(rigaInventarioLegno),
    });
    void logOperation(session.name, "CREATE", "inventario_magazzino", sessione.id, { categoria: "legno", ambito, articoli: inScope.length });
    revalidatePath("/magazzino/legno/inventario");
    return NextResponse.json(sessione);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
