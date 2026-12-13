import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getSessionFromRequest, MODIFICA_SCHEDA_ROLES, WRITE_ROLES } from "@/lib/auth";
import { getGiroById } from "@/lib/giriRepository";
import { modificaPassaggio, eliminaPassaggio, PassaggioNonAmmesso } from "@/lib/giriRegistroRepository";
import { appendFotoToGiro } from "@/lib/giriFotoRepository";
import { leggiPassaggio } from "@/lib/passaggioInput";
import { logOperation } from "@/lib/audit";

type Ctx = { params: Promise<{ id: string; giroId: string; rigaId: string }> };

async function autorizzato(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  return session && (MODIFICA_SCHEDA_ROLES.includes(session.role) || WRITE_ROLES.includes(session.role)) ? session : null;
}

async function giroDellaScheda(schedaId: string, giroId: string) {
  const giro = await getGiroById(giroId).catch(() => null);
  return giro && giro.schedaId === schedaId ? giro : null;
}

function errore(e: unknown, dove: string) {
  if (e instanceof PassaggioNonAmmesso) return NextResponse.json({ error: e.message }, { status: 409 });
  console.error(dove, e);
  return NextResponse.json({ error: "Operazione non riuscita" }, { status: 500 });
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const session = await autorizzato(req);
  if (!session) return NextResponse.json({ error: "Permesso negato" }, { status: 403 });
  const body = await req.json().catch(() => null);
  const letto = leggiPassaggio(body);
  if ("errore" in letto) return NextResponse.json({ error: letto.errore }, { status: 400 });
  const fotoDaEliminare = (Array.isArray(body.fotoDaEliminare) ? body.fotoDaEliminare : [])
    .filter((x: unknown): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x));

  try {
    const { id, giroId, rigaId } = await params;
    if (!(await giroDellaScheda(id, giroId))) return NextResponse.json({ error: "Giro non trovato" }, { status: 404 });
    await modificaPassaggio(giroId, rigaId, { ...letto.dati, fotoDaEliminare });
    let avviso: string | undefined;
    try {
      await appendFotoToGiro(giroId, letto.foto, rigaId);
    } catch (e) {
      console.error("[PATCH registro giro] foto:", e);
      avviso = "Riga aggiornata, ma le nuove foto non sono state caricate.";
    }
    revalidatePath("/schede");
    revalidatePath("/ritiri");
    void logOperation(session.name, "UPDATE", "scheda_giro", giroId, { registroId: rigaId, schedaId: id, ...letto.dati });
    return NextResponse.json({ ...(await getGiroById(giroId)), avviso });
  } catch (e) {
    return errore(e, "[PATCH registro giro]");
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const session = await autorizzato(req);
  if (!session) return NextResponse.json({ error: "Permesso negato" }, { status: 403 });
  try {
    const { id, giroId, rigaId } = await params;
    if (!(await giroDellaScheda(id, giroId))) return NextResponse.json({ error: "Giro non trovato" }, { status: 404 });
    await eliminaPassaggio(giroId, rigaId);
    revalidatePath("/schede");
    revalidatePath("/ritiri");
    void logOperation(session.name, "DELETE", "scheda_giro", giroId, { registroId: rigaId, schedaId: id });
    return NextResponse.json(await getGiroById(giroId));
  } catch (e) {
    return errore(e, "[DELETE registro giro]");
  }
}
