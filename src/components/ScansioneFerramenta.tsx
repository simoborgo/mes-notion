"use client";

import { articoloDaQr } from "@/lib/qrFerramenta";
import ScansioneInventario, { type ConfigScansione } from "./ScansioneInventario";

const CONFIG: ConfigScansione = {
  nomeMagazzino: "Ferramenta",
  titoloInventario: "Scansione inventario ferramenta",
  titoloLibera: "Scansione ferramenta",
  apiScansione: "/api/ferramenta/scansione",
  apiInventario: "/api/ferramenta/inventario",
  chiaveAggiungi: "articoloId",
  codiceDaQr: articoloDaQr,
  hrefHome: "/ferramenta",
  hrefInventario: "/ferramenta/inventario",
  hrefCerca: "/ferramenta",
  testoQrNonValido: "Non è l'etichetta di un articolo Ferramenta attivo.",
  testoSenzaInventario: "Inquadra un'etichetta: si apre la pagina di scarico dell'articolo.",
  bottoneFuori: "Apri scarico",
};

export default function ScansioneFerramenta() {
  return <ScansioneInventario config={CONFIG} />;
}
