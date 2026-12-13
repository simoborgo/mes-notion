import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getProfiloMetallicoById } from "@/lib/profiliMetalliciRepository";
import { getInventarioById, aggiungiRigaInventario } from "@/lib/inventarioMagazzinoRepository";
import { getSessionFromRequest, MAGAZZINO_PROFILI_METALLICI_ROLES } from "@/lib/auth";
import { rigaInventarioProfilo } from "@/lib/profiliMetalliciEtichette";
import { logOperation } from "@/lib/audit";

// Aggiunge UN articolo a un inventario "libero" aperto: negli altri ambiti le righe sono tutte
// decise all'apertura.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionFromRequest(req);
  if (!session || !MAGAZZINO_PROFILI_METALLICI_ROLES.includes(session.role)) {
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
  if (!sessione || sessione.categoria !== "profili_metallici" || sessione.stato !== "aperto") {
    return NextResponse.json({ error: "Inventario non trovato o già chiuso" }, { status: 404 });
  }
  if (sessione.ambito !== "libero") {
    return NextResponse.json({ error: "Si possono aggiungere righe solo a un inventario libero" }, { status: 400 });
  }

  let articolo;
  try {
    articolo = await getProfiloMetallicoById(body.articoloId);
  } catch {
    return NextResponse.json({ error: "Articolo non trovato" }, { status: 404 });
  }
  if (!articolo.attivo) {
    return NextResponse.json({ error: "Articolo non attivo" }, { status: 400 });
  }

  const riga = await aggiungiRigaInventario(id, rigaInventarioProfilo(articolo));

  void logOperation(session.name, "UPDATE", "inventario_magazzino", id, { categoria: "profili_metallici", azione: "aggiungi_riga", articoloId: articolo.id });
  revalidatePath(`/magazzino/profili-metallici/inventario/${id}`);

  return NextResponse.json({ ok: true, riga });
}
