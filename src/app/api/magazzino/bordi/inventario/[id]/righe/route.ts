import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getBordoById } from "@/lib/bordiRepository";
import { getInventarioById, aggiungiRigaInventario } from "@/lib/inventarioMagazzinoRepository";
import { getSessionFromRequest, MAGAZZINO_BORDI_ROLES } from "@/lib/auth";
import { rigaInventarioBordo } from "@/lib/bordiEtichette";
import { logOperation } from "@/lib/audit";

// Aggiunge UN articolo a un inventario "libero" aperto: negli altri ambiti le righe sono tutte
// decise all'apertura.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionFromRequest(req);
  if (!session || !MAGAZZINO_BORDI_ROLES.includes(session.role)) {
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
  if (!sessione || sessione.categoria !== "bordi" || sessione.stato !== "aperto") {
    return NextResponse.json({ error: "Inventario non trovato o già chiuso" }, { status: 404 });
  }
  if (sessione.ambito !== "libero") {
    return NextResponse.json({ error: "Si possono aggiungere righe solo a un inventario libero" }, { status: 400 });
  }

  let articolo;
  try {
    articolo = await getBordoById(body.articoloId);
  } catch {
    return NextResponse.json({ error: "Articolo non trovato" }, { status: 404 });
  }
  if (!articolo.attivo) {
    return NextResponse.json({ error: "Articolo non attivo" }, { status: 400 });
  }

  const riga = await aggiungiRigaInventario(id, rigaInventarioBordo(articolo));

  void logOperation(session.name, "UPDATE", "inventario_magazzino", id, { categoria: "bordi", azione: "aggiungi_riga", articoloId: articolo.id });
  revalidatePath(`/magazzino/bordi/inventario/${id}`);

  return NextResponse.json({ ok: true, riga });
}
