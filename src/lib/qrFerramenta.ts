// Estrae l'id articolo dal QR di un'etichetta Ferramenta (URL .../ferramenta/scarico/<uuid>).
// L'host non conta: si usa solo l'id, non si naviga mai all'indirizzo letto.
const PERCORSO = /\/ferramenta\/scarico\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?(?:[?#].*)?$/i;

export function articoloDaQr(testo: string): string | null {
  return testo.trim().match(PERCORSO)?.[1].toLowerCase() ?? null;
}
