import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { getMancanti } from "@/lib/giriRegistroRepository";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Materiale ancora mancante, letto prima di chiudere una scheda o un giro.
export async function GET(req: NextRequest) {
  if (!(await getSessionFromRequest(req))) return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  const q = req.nextUrl.searchParams;
  const ids = (k: string) => (q.get(k) ?? "").split(",").filter((x) => UUID.test(x));
  try {
    return NextResponse.json(await getMancanti({ schedaIds: ids("schedaIds"), ritiroIds: ids("ritiroIds"), figlie: q.get("figlie") === "1" }));
  } catch (e) {
    console.error("[GET /api/parziali]", e);
    return NextResponse.json({ error: "Errore lettura materiale mancante" }, { status: 500 });
  }
}
