import type { Bordo } from "./types";
import type { AmbitoMagazzinoVernici } from "./inventarioMagazzinoRepository";

export const AMBITO_BORDI_LABEL: Record<AmbitoMagazzinoVernici, string> = {
  tutto: "Tutto il catalogo",
  movimentate: "Solo articoli movimentati",
  libero: "Inventario libero",
  tipologia: "Tipologia",
  colore_codice: "Colore/codice",
};

export function nomeBordo(b: Bordo): string {
  return b.descrizione || b.decorNome || b.decorCodice || b.materiale || b.codiceInventario || "Bordo";
}

export function dettagliBordo(b: Bordo): string {
  return [b.materiale, b.decorCodice, b.decorNome, b.altezzaMm && `H ${b.altezzaMm} mm`, b.spessoreMm && `SP ${b.spessoreMm} mm`, b.finitura, b.codiceInventario && `Cod. inv. ${b.codiceInventario}`]
    .filter(Boolean)
    .join(" · ");
}

export function rigaInventarioBordo(b: Bordo) {
  return {
    entitaId: b.id,
    codice: b.decorCodice ?? b.materiale,
    descrizione: b.descrizione || b.decorNome || b.materiale,
    giacenzaTeorica: b.giacenzaAttuale,
  };
}

export function corrispondeBordo(b: Bordo, q: string): boolean {
  return `${b.codiceInventario ?? ""} ${b.codice ?? ""} ${b.codiceFornitore ?? ""} ${b.descrizione ?? ""} ${b.materiale ?? ""} ${b.decorCodice ?? ""} ${b.decorNome ?? ""}`
    .toLowerCase()
    .includes(q);
}
