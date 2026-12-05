import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getArticoloFerramentaById } from "@/lib/articoliFerramentaRepository";
import { getInventarioById, aggiungiRigaInventario } from "@/lib/inventarioFerramentaRepository";
import { getSessionFromRequest, FERRAMENTA_ROLES } from "@/lib/auth";
import { logOperation } from "@/lib/audit";

// Aggiunge UN articolo a un inventario "libero" aperto: negli altri ambiti le righe sono tutte
// decise all'apertura.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionFromRequest(req);
  if (!session || !FERRAMENTA_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Permesso negato" }, { status: 403 });
  }

  const { id } = await params;
  let body: { articoloId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Payload non valido" }, { status: 400 });
  }
  if (!body.articoloId) {
    return NextResponse.json({ error: "articoloId obbligatorio" }, { status: 400 });
  }

  const sessione = await getInventarioById(id);
  if (!sessione || sessione.stato !== "aperto") {
    return NextResponse.json({ error: "Inventario non trovato o già chiuso" }, { status: 404 });
  }
  if (sessione.ambito !== "libero") {
    return NextResponse.json({ error: "Si possono aggiungere righe solo a un inventario libero" }, { status: 400 });
  }

  let articolo;
  try {
    articolo = await getArticoloFerramentaById(body.articoloId);
  } catch {
    return NextResponse.json({ error: "Articolo non trovato" }, { status: 404 });
  }
  if (!articolo.attivo) {
    return NextResponse.json({ error: "Articolo non attivo" }, { status: 400 });
  }

  const riga = await aggiungiRigaInventario(id, {
    articoloId: articolo.id,
    codiceOs1: articolo.codiceOs1 || null,
    descrizione: articolo.descrizione || null,
    giacenzaTeorica: articolo.giacenzaAttuale,
  });

  void logOperation(session.name, "UPDATE", "inventario_ferramenta", id, { azione: "aggiungi_riga", articoloId: articolo.id });
  revalidatePath(`/ferramenta/inventario/${id}`);

  return NextResponse.json({ ok: true, riga });
}
