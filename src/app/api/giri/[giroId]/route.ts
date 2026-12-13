import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { getGiroById } from "@/lib/giriRepository";

// Un giro dal solo id: Ritiri e Consegne conosce il giro del movimento, non la sua scheda.
export async function GET(req: NextRequest, { params }: { params: Promise<{ giroId: string }> }) {
  if (!(await getSessionFromRequest(req))) return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  const { giroId } = await params;
  const giro = await getGiroById(giroId).catch(() => null);
  return giro ? NextResponse.json(giro) : NextResponse.json({ error: "Giro non trovato" }, { status: 404 });
}
