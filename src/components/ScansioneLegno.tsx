"use client";

import { codiceLegnoDaQr } from "@/lib/qrLegno";
import ScansioneInventario, { type ConfigScansione } from "./ScansioneInventario";

const CONFIG: ConfigScansione = {
  nomeMagazzino: "Legname",
  titoloInventario: "Scansione inventario legname",
  titoloLibera: "Scansione legname",
  apiScansione: "/api/magazzino/legno/scansione",
  apiInventario: "/api/magazzino/legno/inventario",
  chiaveAggiungi: "articoloId",
  codiceDaQr: codiceLegnoDaQr,
  hrefHome: "/magazzino/legno",
  hrefInventario: "/magazzino/legno/inventario",
  hrefCerca: "/magazzino/legno/cerca",
  testoQrNonValido: "Non è l'etichetta di un articolo di legname attivo.",
  testoSenzaInventario: "Inquadra un'etichetta: si apre la pagina di carico e scarico dell'articolo.",
  bottoneFuori: "Apri carico/scarico",
};

export default function ScansioneLegno() {
  return <ScansioneInventario config={CONFIG} />;
}
