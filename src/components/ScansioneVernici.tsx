"use client";

import { codiceDaQr } from "@/lib/qrVernice";
import ScansioneInventario, { type ConfigScansione } from "./ScansioneInventario";

const CONFIG: ConfigScansione = {
  nomeMagazzino: "Magazzino Vernici",
  titoloInventario: "Scansione inventario vernici",
  titoloLibera: "Scansione vernici",
  apiScansione: "/api/verniciatura/magazzino/scansione",
  apiInventario: "/api/verniciatura/magazzino/inventario",
  chiaveAggiungi: "verniceId",
  codiceDaQr,
  hrefHome: "/verniciatura/magazzino",
  hrefInventario: "/verniciatura/magazzino/inventario",
  hrefCerca: "/verniciatura/magazzino/cerca",
  testoQrNonValido: "Non è un'etichetta vernice attiva, oppure è una vecchia etichetta da ristampare.",
  testoSenzaInventario: "Inquadra un'etichetta: si apre la pagina della vernice per carico o scarico.",
  bottoneFuori: "Apri carico / scarico",
};

export default function ScansioneVernici() {
  return <ScansioneInventario config={CONFIG} />;
}
