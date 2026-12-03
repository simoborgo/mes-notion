import { NextRequest, NextResponse } from "next/server";
import { createOperatorePage, getOperatoriOmonimi } from "@/lib/operatoriRepository";
import { getSessionFromRequest, PARAMETRI_REPARTO_ROLES } from "@/lib/auth";
import { logOperation } from "@/lib/audit";

export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || !PARAMETRI_REPARTO_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 403 });
  }
  const body = await req.json().catch(() => ({}));
  const cognome = typeof body.cognome === "string" ? body.cognome.trim() : "";
  if (!cognome) {
    return NextResponse.json({ error: "Cognome obbligatorio" }, { status: 400 });
  }

  const nome = typeof body.nome === "string" ? body.nome.trim() : "";

  try {
    // Omonimi già presenti (anche non in forza): 409 finché il client non conferma esplicitamente,
    // così un duplicato non nasce mai per distrazione o doppio invio.
    if (body.confermaDuplicato !== true) {
      const omonimi = await getOperatoriOmonimi(cognome, nome);
      if (omonimi.length > 0) {
        return NextResponse.json({ error: "Operatore già presente", omonimi }, { status: 409 });
      }
    }

    const operatore = await createOperatorePage({
      cognome,
      nome,
      reparto: typeof body.reparto === "string" ? body.reparto.trim() : "",
      tipo: typeof body.tipo === "string" ? body.tipo.trim() : "",
      azienda: typeof body.azienda === "string" ? body.azienda.trim() : "",
      inForza: body.inForza ?? true,
      dataEvento: typeof body.dataEvento === "string" ? body.dataEvento : undefined,
    });
    void logOperation(session.name, "CREATE", "operatore", operatore.id, body as Record<string, unknown>);
    return NextResponse.json(operatore);
  } catch (e) {
    console.error("[admin/operatori POST]", e);
    return NextResponse.json({ error: "Errore creazione operatore" }, { status: 500 });
  }
}
