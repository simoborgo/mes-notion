"use client";

import { codiceProfiloDaQr } from "@/lib/qrProfiliMetallici";
import ScansioneInventario, { type ConfigScansione } from "./ScansioneInventario";

const CONFIG: ConfigScansione = {
  nomeMagazzino: "Profili Metallici",
  titoloInventario: "Scansione inventario profili metallici",
  titoloLibera: "Scansione profili metallici",
  apiScansione: "/api/magazzino/profili-metallici/scansione",
  apiInventario: "/api/magazzino/profili-metallici/inventario",
  chiaveAggiungi: "articoloId",
  codiceDaQr: codiceProfiloDaQr,
  hrefHome: "/magazzino/profili-metallici",
  hrefInventario: "/magazzino/profili-metallici/inventario",
  hrefCerca: "/magazzino/profili-metallici/cerca",
  testoQrNonValido: "Non è l'etichetta di un profilo metallico attivo.",
  testoSenzaInventario: "Inquadra un'etichetta: si apre la pagina di carico e scarico dell'articolo.",
  bottoneFuori: "Apri carico/scarico",
};

export default function ScansioneProfiliMetallici() {
  return <ScansioneInventario config={CONFIG} />;
}
