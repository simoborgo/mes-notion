import { NextRequest, NextResponse } from "next/server";
import { adattaEtichetta } from "@/lib/pdf/adattaEtichetta";
import puppeteer from "puppeteer";
import QRCode from "qrcode";
import { getArticoloFerramentaById } from "@/lib/articoliFerramentaRepository";
import { getSessionFromRequest, FERRAMENTA_ROLES } from "@/lib/auth";
import { getPublicBaseUrl } from "@/lib/url";
import { nomeFornitore } from "@/lib/ferramentaCodici";

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSessionFromRequest(req);
    if (!session || !FERRAMENTA_ROLES.includes(session.role)) {
      return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
    }

    const { id } = await params;
    const articolo = await getArticoloFerramentaById(id);

    if (articolo.metodoGestione !== "Kanban") {
      return NextResponse.json(
        { error: "Articolo non gestito a Kanban: nessuna quantità di riordino da stampare" },
        { status: 400 }
      );
    }

    const qrTarget = `${getPublicBaseUrl(req)}/riordino/${id}`;
    const qrSvg = await QRCode.toString(qrTarget, {
      type: "svg", width: 200, margin: 1,
      color: { dark: "#1A1918", light: "#ffffff" },
    });

    const stampatoIl = new Date().toLocaleString("it-IT", {
      timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
    });

    const html = `<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="UTF-8">
<title>Etichetta riordino ${esc(articolo.codiceOs1)}</title>
<link href="https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Jost',sans-serif;background:#fff}
.label{width:100mm;height:60mm;padding:4mm;display:flex;flex-direction:column;justify-content:space-between}
.hd{font-size:calc(11px * var(--s,1));font-weight:700;letter-spacing:.08em;color:#000;text-transform:uppercase}
.desc{font-size:calc(22px * var(--s,1));font-weight:700;color:#000;line-height:1.1;margin-top:1mm;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;flex-shrink:0}
.codice{font-size:calc(19px * var(--s,1));font-weight:700;color:#000;line-height:1.15;margin-top:0.5mm}
.body{display:flex;align-items:center;gap:4mm}
.qrbox{line-height:0;flex-shrink:0}
.qrbox svg{display:block;width:90px;height:90px}
.info{min-width:0;font-size:calc(14px * var(--s,1));font-weight:600;color:#000;line-height:1.2}
.info div{margin-bottom:0.5mm}
.qty{font-size:calc(20px * var(--s,1));font-weight:700;color:#000}
.ft{font-size:calc(10px * var(--s,1));font-weight:600;color:#000;text-align:right}
@media print{@page{size:100mm 60mm;margin:0}}
</style>
</head>
<body>
<div class="label">
  <div>
    <div class="hd">Riordino Kanban &middot; Ferramenta MES Modar</div>
    <div class="desc">${esc(articolo.descrizione || "—")}</div>
    <div class="codice">${esc(articolo.codiceOs1 || "—")}</div>
  </div>
  <div class="body">
    <div class="qrbox">${qrSvg}</div>
    <div class="info">
      <div>Fornitore: ${esc(nomeFornitore(articolo) || "—")}</div>
      <div>Cod. Fornitore: ${esc(articolo.codiceFornitore || "—")}</div>
      <div class="qty">Qtà da riordinare: ${articolo.quantitaStandardVaschetta ?? "—"}</div>
      <div>Scansiona per la scheda di riordino</div>
    </div>
  </div>
  <div class="ft">Stampato il ${esc(stampatoIl)}</div>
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
        width: "100mm",
        height: "60mm",
        printBackground: true,
        margin: { top: "0mm", right: "0mm", bottom: "0mm", left: "0mm" },
      });
      return new NextResponse(Buffer.from(pdfBuffer), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="etichetta-riordino-${(articolo.codiceOs1 || id).replace(/\//g, "-")}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    } finally {
      await browser.close();
    }
  } catch (e) {
    console.error("[ferramenta/etichetta-riordino]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
