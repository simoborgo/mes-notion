import { NextRequest, NextResponse } from "next/server";
import { adattaEtichetta } from "@/lib/pdf/adattaEtichetta";
import puppeteer from "puppeteer";
import QRCode from "qrcode";
import { getVerniceById } from "@/lib/verniciRepository";
import { getSessionFromRequest } from "@/lib/auth";
import { getPublicBaseUrl } from "@/lib/url";

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// "Etichetta Scaffale" — formato grande 76x51mm, pensata per lo scaffale/ripiano di magazzino
// (più dati, testo più leggibile a distanza). Sorella piccola: "Etichetta Vernice" (76x25mm,
// src/app/api/verniciatura/vernici/[id]/etichetta-vernice), da attaccare sul contenitore stesso.
// Stesso motore (Puppeteer + QR) dell'etichetta Ferramenta (src/app/api/ferramenta/articoli/[id]/etichetta) —
// il QR codifica il Codice Inventario (non l'id Postgres, scelta esplicita dell'utente 2026-08-22
// per poter generare le etichette in batch dal software Zebra senza passare dall'app) e punta alla
// pagina di scan Vernici, che sceglie da sola cosa mostrare (carico/scarico normale o conteggio,
// se c'è un inventario aperto che include questa vernice).
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSessionFromRequest(req);
    if (!session) return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });

    const { id } = await params;
    const vernice = await getVerniceById(id);
    if (!vernice.codiceInventario) {
      return NextResponse.json({ error: "Vernice senza Codice Inventario: impossibile generare l'etichetta (il QR ha bisogno di un codice univoco stampabile)." }, { status: 400 });
    }

    const qrTarget = `${getPublicBaseUrl(req)}/verniciatura/magazzino/vernici/${encodeURIComponent(vernice.codiceInventario)}`;
    const qrSvg = await QRCode.toString(qrTarget, {
      type: "svg", width: 200, margin: 1,
      color: { dark: "#1A1918", light: "#ffffff" },
    });

    const html = `<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="UTF-8">
<title>Etichetta ${esc(vernice.codiceInventario || id)}</title>
<link href="https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Jost',sans-serif;background:#fff}
.label{width:76mm;height:51mm;padding:2.5mm 3mm;display:flex;flex-direction:column}
.top{display:flex;align-items:center;gap:3mm;margin-bottom:1mm}
.qrbox{line-height:0;flex-shrink:0}
.qrbox svg{display:block;width:20mm;height:20mm}
.top-info{flex:1;min-width:0}
.header{font-size:calc(13px * var(--s,1));font-weight:800;color:#000;text-transform:uppercase;line-height:1.1;margin-bottom:0.8mm}
.cod-modar-label{font-size:calc(10px * var(--s,1));font-weight:700;color:#000;line-height:1.1}
.cod-modar{font-size:calc(20px * var(--s,1));font-weight:800;color:#000;line-height:1.1;overflow-wrap:anywhere}
.rows{border-top:0.35mm solid #000;padding-top:0.8mm;display:flex;flex-direction:column;gap:0.4mm}
.row{font-size:calc(11.5px * var(--s,1));color:#000;line-height:1.15;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;flex-shrink:0}
.row b{font-weight:700}
@media print{@page{size:76mm 51mm;margin:0}}
</style>
</head>
<body>
<div class="label">
  <div class="top">
    <div class="qrbox">${qrSvg}</div>
    <div class="top-info">
      <div class="header">Magazzino Vernici</div>
      <div class="cod-modar-label">COD. MODAR</div>
      <div class="cod-modar">${esc(vernice.codiceInventario || "—")}</div>
    </div>
  </div>
  <div class="rows">
    <div class="row"><b>DESCRIZIONE:</b> ${esc(vernice.descrizioneColore || "—")}</div>
    <div class="row"><b>COD. COLORE:</b> ${esc(vernice.coloreCodice || "—")}</div>
    <div class="row"><b>COD. TINTOMETRO:</b> ${esc(vernice.codiceTintometro || "—")} - Fornitore: ${esc(vernice.fornitore || "—")}</div>
    <div class="row"><b>TIPO:</b> ${esc(vernice.tipologia || "—")}</div>
    <div class="row"><b>RIF. CLIENTE:</b> ${esc(vernice.clienteRiferimento || "—")}</div>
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
        height: "51mm",
        printBackground: true,
        margin: { top: "0mm", right: "0mm", bottom: "0mm", left: "0mm" },
      });
      return new NextResponse(Buffer.from(pdfBuffer), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="etichetta-scaffale-${(vernice.codiceInventario || id).replace(/\//g, "-")}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    } finally {
      await browser.close();
    }
  } catch (e) {
    console.error("[verniciatura/vernici/etichetta-scaffale]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
