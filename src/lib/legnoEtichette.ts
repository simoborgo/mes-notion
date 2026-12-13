import type { Legno } from "./types";
import type { AmbitoMagazzinoVernici } from "./inventarioMagazzinoRepository";

export const AMBITO_LEGNO_LABEL: Record<AmbitoMagazzinoVernici, string> = {
  tutto: "Tutto il catalogo",
  movimentate: "Solo articoli movimentati",
  libero: "Inventario libero",
  tipologia: "Tipologia",
  colore_codice: "Colore/codice",
};

export function nomeLegno(l: Legno): string {
  return l.descrizione || l.essenza || l.codiceInventario || "Legname";
}

export function dettagliLegno(l: Legno): string {
  return [l.essenza, l.qualita, l.spessoreMm && `SP ${l.spessoreMm} mm`, l.larghezzaMm && l.lunghezzaMm && `${l.lunghezzaMm}x${l.larghezzaMm} mm`, l.codiceInventario && `Cod. inv. ${l.codiceInventario}`]
    .filter(Boolean)
    .join(" · ");
}

export function rigaInventarioLegno(l: Legno) {
  return {
    entitaId: l.id,
    codice: l.essenza,
    descrizione: l.descrizione || l.qualita || l.essenza,
    giacenzaTeorica: l.giacenzaAttuale,
  };
}

export function corrispondeLegno(l: Legno, q: string): boolean {
  return `${l.codiceInventario ?? ""} ${l.codice ?? ""} ${l.codiceFornitore ?? ""} ${l.descrizione ?? ""} ${l.essenza ?? ""} ${l.qualita ?? ""}`
    .toLowerCase()
    .includes(q);
}
