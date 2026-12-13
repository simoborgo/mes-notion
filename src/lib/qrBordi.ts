// Estrae il Codice Inventario dal testo letto da un QR di Bordi: l'URL stampato sulle
// etichette (.../magazzino/bordi/<codice>, qualunque sia l'host: si usa solo il codice,
// non si naviga mai all'indirizzo letto) oppure il solo codice.
const PERCORSO = /\/magazzino\/bordi\/([^/?#]+)\/?(?:[?#].*)?$/;
// Sotto-pagine della sezione: non sono codici articolo.
const PAGINE = ["inventario", "scansione", "cerca"];

export function codiceBordoDaQr(testo: string): string | null {
  const t = testo.trim();
  if (!t) return null;
  const m = t.match(PERCORSO);
  if (m) {
    if (PAGINE.includes(m[1])) return null;
    try {
      return decodeURIComponent(m[1]) || null;
    } catch {
      return m[1];
    }
  }
  if (t.includes("://") || t.startsWith("/") || /[\r\n]/.test(t) || t.length > 60) return null;
  return t;
}

export function percorsoBordo(codiceInventario: string): string {
  return `/magazzino/bordi/${encodeURIComponent(codiceInventario)}`;
}
