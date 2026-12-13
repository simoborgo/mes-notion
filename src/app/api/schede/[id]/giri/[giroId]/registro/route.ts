import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getSessionFromRequest, MODIFICA_SCHEDA_ROLES, WRITE_ROLES } from "@/lib/auth";
import { getGiroById } from "@/lib/giriRepository";
import { registraPassaggio, PassaggioNonAmmesso } from "@/lib/giriRegistroRepository";
import { appendFotoToGiro } from "@/lib/giriFotoRepository";
import { leggiPassaggio } from "@/lib/passaggioInput";
import { logOperation } from "@/lib/audit";
import { notificaRientroGiro } from "@/lib/notificheGiri";
import { getPublicBaseUrl } from "@/lib/url";

// Registra un'uscita o un rientro (parziale o a saldo) di un giro, con parole e foto. Vale per chi
// muove il giro dalla scheda e per chi gestisce Ritiri e Consegne.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; giroId: string }> }) {
  const session = await getSessionFromRequest(req);
  if (!session || !(MODIFICA_SCHEDA_ROLES.includes(session.role) || WRITE_ROLES.includes(session.role))) {
    return NextResponse.json({ error: "Permesso negato" }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  if (body?.tipo !== "uscita" && body?.tipo !== "rientro") return NextResponse.json({ error: "Payload non valido" }, { status: 400 });
  const letto = leggiPassaggio(body);
  if ("errore" in letto) return NextResponse.json({ error: letto.errore }, { status: 400 });
  const movimentoId = typeof body.movimentoId === "string" && /^[0-9a-f-]{36}$/i.test(body.movimentoId) ? body.movimentoId : null;

  try {
    const { id, giroId } = await params;
    const giro = await getGiroById(giroId).catch(() => null);
    if (!giro || giro.schedaId !== id) return NextResponse.json({ error: "Giro non trovato" }, { status: 404 });
    const dati = { tipo: body.tipo as "uscita" | "rientro", ...letto.dati };
    const registroId = await registraPassaggio(giroId, dati, session.name, movimentoId);

    // Il passaggio è già registrato: se le foto falliscono non va ripetuto, si avvisa soltanto.
    let avviso: string | undefined;
    try {
      await appendFotoToGiro(giroId, letto.foto, registroId);
    } catch (e) {
      console.error("[POST registro giro] foto:", e);
      avviso = "Passaggio registrato, ma le foto non sono state caricate.";
    }
    revalidatePath("/schede");
    revalidatePath("/ritiri");
    if (dati.tipo === "rientro" && dati.saldo) {
      void notificaRientroGiro(giroId, { autore: session.name, origine: "Scheda", baseUrl: getPublicBaseUrl(req) });
    }
    void logOperation(session.name, "CREATE", "scheda_giro", giroId, { registroId, schedaId: id, ...dati, foto: letto.foto.length });
    return NextResponse.json({ ...(await getGiroById(giroId)), avviso }, { status: 201 });
  } catch (e) {
    if (e instanceof PassaggioNonAmmesso) return NextResponse.json({ error: e.message }, { status: 409 });
    console.error("[POST registro giro]", e);
    return NextResponse.json({ error: "Errore registrazione" }, { status: 500 });
  }
}
