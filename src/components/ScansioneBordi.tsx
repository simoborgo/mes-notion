"use client";

import { codiceBordoDaQr } from "@/lib/qrBordi";
import ScansioneInventario, { type ConfigScansione } from "./ScansioneInventario";

const CONFIG: ConfigScansione = {
  nomeMagazzino: "Bordi",
  titoloInventario: "Scansione inventario bordi",
  titoloLibera: "Scansione bordi",
  apiScansione: "/api/magazzino/bordi/scansione",
  apiInventario: "/api/magazzino/bordi/inventario",
  chiaveAggiungi: "articoloId",
  codiceDaQr: codiceBordoDaQr,
  hrefHome: "/magazzino/bordi",
  hrefInventario: "/magazzino/bordi/inventario",
  hrefCerca: "/magazzino/bordi/cerca",
  testoQrNonValido: "Non è l'etichetta di un bordo attivo.",
  testoSenzaInventario: "Inquadra un'etichetta: si apre la pagina di carico e scarico dell'articolo.",
  bottoneFuori: "Apri carico/scarico",
};

export default function ScansioneBordi() {
  return <ScansioneInventario config={CONFIG} />;
}
