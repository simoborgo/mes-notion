"use client";

import { codiceElettricoDaQr } from "@/lib/qrMaterialeElettrico";
import ScansioneInventario, { type ConfigScansione } from "./ScansioneInventario";

const CONFIG: ConfigScansione = {
  nomeMagazzino: "Materiale Elettrico",
  titoloInventario: "Scansione inventario materiale elettrico",
  titoloLibera: "Scansione materiale elettrico",
  apiScansione: "/api/magazzino/materiale-elettrico/scansione",
  apiInventario: "/api/magazzino/materiale-elettrico/inventario",
  chiaveAggiungi: "articoloId",
  codiceDaQr: codiceElettricoDaQr,
  hrefHome: "/magazzino/materiale-elettrico",
  hrefInventario: "/magazzino/materiale-elettrico/inventario",
  hrefCerca: "/magazzino/materiale-elettrico/cerca",
  testoQrNonValido: "Non è l'etichetta di un articolo elettrico attivo.",
  testoSenzaInventario: "Inquadra un'etichetta: si apre la pagina di carico e scarico dell'articolo.",
  bottoneFuori: "Apri carico/scarico",
};

export default function ScansioneMaterialeElettrico() {
  return <ScansioneInventario config={CONFIG} />;
}
