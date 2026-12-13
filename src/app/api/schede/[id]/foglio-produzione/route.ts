import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { getSchedaById, getSchedeFiglie } from "@/lib/schedeRepository";
import { getOrCreateQrCodice } from "@/lib/schedaQrRepository";
import { getSessionFromRequest } from "@/lib/auth";
import { getPublicBaseUrl } from "@/lib/url";
import { getLogoDataUriByCommessa } from "@/lib/brandRepository";
import { calcolaCompletezza } from "@/lib/completezzaSottoschede";
import { getSchedaById as getSchedaVerniciatura } from "@/lib/schedeVerniciaturaRepository";
import { getVerniceById } from "@/lib/verniciRepository";
import { buildFoglioProduzioneHtml, htmlToPdfA4, type CicloStampa } from "@/lib/pdf/stampaMagazzinoA4";
import type { Scheda, Vernice } from "@/lib/types";

// Foglio A4 per la produzione: stato del set di sottoschede di un arredo (in sede / presso
// fornitore), più il ciclo di verniciatura collegato. Stessa grafica dell'etichetta Ritiri e
// Consegne. Solo lettura.

// Una voce per ogni Scheda di Verniciatura collegata alla scheda o alle sue sottoschede.
async function caricaCicli(schede: Scheda[]): Promise<CicloStampa[]> {
  const odpPerCiclo = new Map<string, string[]>();
  for (const s of schede) {
    if (!s.schedaVerniciaturaId || s.statoProduzione === "Annullata") continue;
    const odp = odpPerCiclo.get(s.schedaVerniciaturaId) ?? [];
    odpPerCiclo.set(s.schedaVerniciaturaId, [...odp, s.numeroScheda || s.odp]);
  }
  return Promise.all([...odpPerCiclo].map(async ([id, odp]) => {
    const verniciatura = await getSchedaVerniciatura(id);
    const ids = [...new Set((verniciatura.fasi ?? []).flatMap((f) => f.prodotti.map((p) => p.verniceId)))];
    const vernici = new Map<string, Vernice>();
    await Promise.all(ids.map(async (vid) => { vernici.set(vid, await getVerniceById(vid)); }));
    return { verniciatura, vernici, odp };
  }));
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSessionFromRequest(req);
    if (!session) return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });

    const { id } = await params;
    const scheda = await getSchedaById(id);
    const figlie = await getSchedeFiglie(scheda.id);
    const cicli = await caricaCicli([scheda, ...figlie]);
    const codice = await getOrCreateQrCodice(scheda.id);
    // Logo del brand della commessa: se manca (o la lettura fallisce) la stampa esce senza
    const brandLogo = scheda.commessaId ? await getLogoDataUriByCommessa(scheda.commessaId).catch(() => null) : null;
    const qrSvg = await QRCode.toString(`${getPublicBaseUrl(req)}/q/${codice}`, {
      type: "svg", width: 120, margin: 1, color: { dark: "#1A1918", light: "#ffffff" },
    });

    const html = buildFoglioProduzioneHtml({
      scheda, figlie, completezza: calcolaCompletezza(figlie), qrSvg, clienteInfo: scheda.clienteInfo || "", brandLogo, cicli,
    });
    const pdf = await htmlToPdfA4(html);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="produzione-${(scheda.odp || scheda.id).replace(/[^\w.-]/g, "-")}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[schede/foglio-produzione]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
