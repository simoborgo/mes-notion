import { NextRequest, NextResponse } from "next/server";
import { getPresentiPerData } from "@/lib/oreRepository";
import { getOrariTurno, calcolaOreStandard } from "@/lib/parametriGeneraliRepository";
import { giornoSettimanaDataStr } from "@/lib/oraLocale";
import { isGiornoChiuso } from "@/lib/giorniChiusiRepository";
import { getSessionFromRequest, RILEVAMENTO_ORE_ROLES } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || !RILEVAMENTO_ORE_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const data = searchParams.get("data");
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    return NextResponse.json({ error: "Parametro data mancante o non valido (YYYY-MM-DD)" }, { status: 400 });
  }

  try {
    const [{ presenti, warningPermessi }, giornoChiuso, orariTurno] = await Promise.all([
      getPresentiPerData(data),
      isGiornoChiuso(data),
      getOrariTurno(data),
    ]);
    // Ore di una giornata piena secondo gli orari validi in quella data (domenica: 0).
    const { oreFeriale, oreSabato } = calcolaOreStandard(orariTurno);
    const weekday = giornoSettimanaDataStr(data);
    const oreStandard = weekday === 0 ? 0 : weekday === 6 ? oreSabato : oreFeriale;
    return NextResponse.json({ presenti, warningPermessi, giornoChiuso, oreStandard });
  } catch (e) {
    console.error("[ore/presenti]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
