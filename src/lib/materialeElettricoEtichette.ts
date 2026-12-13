import type { ArticoloElettrico } from "./types";
import type { AmbitoMagazzinoVernici } from "./inventarioMagazzinoRepository";

export const AMBITO_ELETTRICO_LABEL: Record<AmbitoMagazzinoVernici, string> = {
  tutto: "Tutto il catalogo",
  movimentate: "Solo articoli movimentati",
  libero: "Inventario libero",
  tipologia: "Tipologia",
  colore_codice: "Colore/codice",
};

// Tipologie ricavate dall'anagrafica importata (Dicembre2026), per la select "Tipo articolo".
export const TIPI_ARTICOLO_ELETTRICO = [
  "Accessorio serratura / porta",
  "Alimentatore",
  "Antenna",
  "Barra LED",
  "Batteria / UPS",
  "Canalina",
  "Capicorda / Occhiello",
  "Cavo",
  "Connettore",
  "Dimmer",
  "Faretto / Faro",
  "Fascetta / Basetta",
  "Filo",
  "Guaina",
  "Interruttore / Pulsante",
  "Lampada / Lampadina",
  "Morsetto",
  "Multipresa / Ciabatta",
  "Placca / Supporto",
  "Portalampada",
  "Presa",
  "Pressacavo / Raccordo",
  "Profilo / Diffusore LED",
  "Scatola / Centralino",
  "Spina",
  "Strip LED",
  "Tubo fluorescente / Starter",
  "Ventola",
  "Altro",
];

export function nomeArticoloElettrico(a: ArticoloElettrico): string {
  return a.descrizione || a.tipoArticolo || a.codiceInventario || "Articolo";
}

export function dettagliArticoloElettrico(a: ArticoloElettrico): string {
  return [a.descrizione ? a.tipoArticolo : null, a.marca, a.caratteristiche, a.colore, a.codiceInventario && `Cod. inv. ${a.codiceInventario}`]
    .filter(Boolean)
    .join(" · ");
}

export function rigaInventarioElettrico(a: ArticoloElettrico) {
  return {
    entitaId: a.id,
    codice: a.tipoArticolo,
    descrizione: [a.descrizione, a.marca, a.caratteristiche].filter(Boolean).join(" · ") || a.tipoArticolo,
    giacenzaTeorica: a.giacenzaAttuale,
  };
}

export function corrispondeArticoloElettrico(a: ArticoloElettrico, q: string): boolean {
  return `${a.codiceInventario ?? ""} ${a.codice ?? ""} ${a.codiceFornitore ?? ""} ${a.tipoArticolo ?? ""} ${a.descrizione ?? ""} ${a.marca ?? ""} ${a.caratteristiche ?? ""}`
    .toLowerCase()
    .includes(q);
}
