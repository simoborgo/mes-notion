import type { ProfiloMetallico } from "./types";
import type { AmbitoMagazzinoVernici } from "./inventarioMagazzinoRepository";

export const AMBITO_PROFILI_LABEL: Record<AmbitoMagazzinoVernici, string> = {
  tutto: "Tutto il catalogo",
  movimentate: "Solo articoli movimentati",
  libero: "Inventario libero",
  tipologia: "Tipologia",
  colore_codice: "Colore/codice",
};

// Tipologie ricavate dall'anagrafica importata (Dicembre2026), per la select "Tipo profilo".
export const TIPI_PROFILO = [
  "Angolare",
  "Barra",
  "Canalino",
  "Lamiera",
  "Manina",
  "Pannello",
  "Piatto",
  "Profilo",
  "Tubo",
  "Altro",
];

export function nomeProfilo(p: ProfiloMetallico): string {
  return p.descrizione || p.tipoProfilo || p.codiceInventario || "Profilo";
}

export function dettagliProfilo(p: ProfiloMetallico): string {
  return [p.descrizione ? p.tipoProfilo : null, p.materiale, p.sezione, p.finitura, p.colore, p.codiceInventario && `Cod. inv. ${p.codiceInventario}`]
    .filter(Boolean)
    .join(" · ");
}

export function rigaInventarioProfilo(p: ProfiloMetallico) {
  return {
    entitaId: p.id,
    codice: p.tipoProfilo,
    descrizione: p.descrizione || [p.materiale, p.sezione].filter(Boolean).join(" · ") || p.tipoProfilo,
    giacenzaTeorica: p.giacenzaAttuale,
  };
}

export function corrispondeProfilo(p: ProfiloMetallico, q: string): boolean {
  return `${p.codiceInventario ?? ""} ${p.codice ?? ""} ${p.codiceFornitore ?? ""} ${p.tipoProfilo ?? ""} ${p.descrizione ?? ""} ${p.materiale ?? ""} ${p.sezione ?? ""}`
    .toLowerCase()
    .includes(q);
}
