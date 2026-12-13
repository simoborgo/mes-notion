import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getLegnoById, segnalaMovimentoLegno } from "@/lib/legnoRepository";
import { registraMovimento } from "@/lib/magazzinoRepository";
import { getSessionFromRequest, MAGAZZINO_LEGNO_ROLES } from "@/lib/auth";
import { logOperation } from "@/lib/audit";

// Movimento "leggero": l'operatore dichiara di aver usato l'articolo senza ripesarla/contarla
// (niente carico/scarico preciso). Non tocca la giacenza — segna solo l'articolo come "da
// verificare al prossimo inventario" (legno.segnalata_uso_il), stessa logica di un vero
// carico/scarico ma senza richiedere una quantità.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionFromRequest(req);
  if (!session || !MAGAZZINO_LEGNO_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Permesso negato" }, { status: 403 });
  }

  const { id } = await params;
  // Nessun campo è obbligatorio qui (a differenza di carico/scarico): il bottone "Ho usato
  // questo articolo" non manda alcun body, quindi un payload assente/vuoto è legittimo, non un
  // errore — a differenza delle altre route di questo modulo che richiedono sempre un JSON.
  const body: Record<string, unknown> = await req.json().catch(() => ({}));
  const note = typeof body.note === "string" && body.note ? body.note : null;

  const articolo = await getLegnoById(id);
  if (!articolo.attivo) {
    return NextResponse.json({ error: "Articolo non attivo" }, { status: 400 });
  }

  await registraMovimento({
    categoria: "legno",
    entitaId: id,
    codice: articolo.essenza,
    tipo: "segnalazione",
    quantita: 0,
    giacenzaPrecedente: articolo.giacenzaAttuale,
    giacenzaRisultante: articolo.giacenzaAttuale,
    operatore: session.name,
    note,
  });
  await segnalaMovimentoLegno(id);

  void logOperation(session.name, "UPDATE", "movimento_magazzino", id, { categoria: "legno", tipo: "segnalazione", note });

  revalidatePath("/magazzino/legno");

  return NextResponse.json({ ok: true });
}
