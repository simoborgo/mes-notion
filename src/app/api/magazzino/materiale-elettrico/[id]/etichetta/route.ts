import { NextRequest, NextResponse } from "next/server";
import { adattaEtichetta } from "@/lib/pdf/adattaEtichetta";
import puppeteer from "puppeteer";
import QRCode from "qrcode";
import { getArticoloElettricoById } from "@/lib/materialeElettricoRepository";
import { getSessionFromRequest, MAGAZZINO_MATERIALE_ELETTRICO_ROLES } from "@/lib/auth";
import { getPublicBaseUrl } from "@/lib/url";
import { percorsoArticoloElettrico } from "@/lib/qrMaterialeElettrico";
import { nomeArticoloElettrico } from "@/lib/materialeElettricoEtichette";

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSessionFromRequest(req);
    if (!session || !MAGAZZINO_MATERIALE_ELETTRICO_ROLES.includes(session.role)) {
      return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
    }

    const { id } = await params;
    const articolo = await getArticoloElettricoById(id);
    const codice = articolo.codiceInventario;
    if (!codice) {
      return NextResponse.json({ error: "Articolo senza Codice Inventario: assegnalo da Modifica prima di stampare l'etichetta." }, { status: 400 });
    }

    const qrTarget = `${getPublicBaseUrl(req)}${percorsoArticoloElettrico(codice)}`;
    const qrSvg = await QRCode.toString(qrTarget, {
      type: "svg", width: 200, margin: 1,
      color: { dark: "#1A1918", light: "#ffffff" },
    });

    const html = `<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="UTF-8">
<title>Etichetta ${esc(codice)}</title>
<link href="https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Jost',sans-serif;background:#fff}
.label{width:76mm;height:25mm;padding:1.5mm 2mm;display:flex;align-items:center;gap:2mm}
.qrbox{line-height:0;flex-shrink:0}
.qrbox svg{display:block;width:19mm;height:19mm}
.info{flex:1;min-width:0;display:flex;flex-direction:column;gap:0.3mm;overflow:hidden}
.desc{font-size:calc(13px * var(--s,1));font-weight:700;color:#000;line-height:1.1;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;flex-shrink:0}
.codice{font-size:calc(13px * var(--s,1));font-weight:700;color:#000;line-height:1.15}
.fornitore{font-size:calc(11px * var(--s,1));font-weight:600;color:#000;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.um{font-size:calc(11px * var(--s,1));font-weight:600;color:#000;line-height:1.15}
@media print{@page{size:76mm 25mm;margin:0}}
</style>
</head>
<body>
<div class="label">
  <div class="qrbox">${qrSvg}</div>
  <div class="info">
    <div class="desc">${esc(nomeArticoloElettrico(articolo))}</div>
    <div class="codice">${esc(codice)}</div>
    <div class="fornitore">${esc([articolo.descrizione ? articolo.tipoArticolo : null, articolo.marca, articolo.caratteristiche, articolo.colore].filter(Boolean).join(" · ") || "—")}</div>
    <div class="um">UM: ${esc(articolo.unitaMisura || "—")}</div>
  </div>
</div>
</body>
</html>`;

    const browser = await puppeteer.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
    });
    try {
      const browserPage = await browser.newPage();
      await browserPage.setContent(html, { waitUntil: "load" });
      await browserPage.evaluateHandle("document.fonts.ready");
      await adattaEtichetta(browserPage);
      const pdfBuffer = await browserPage.pdf({
        width: "76mm",
        height: "25mm",
        printBackground: true,
        margin: { top: "0mm", right: "0mm", bottom: "0mm", left: "0mm" },
      });
      return new NextResponse(Buffer.from(pdfBuffer), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="etichetta-elettrico-${codice.replace(/[^\w-]/g, "-")}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    } finally {
      await browser.close();
    }
  } catch (e) {
    console.error("[materiale-elettrico/etichetta]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
