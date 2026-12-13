// Estrae il Codice Inventario dal testo letto da un QR di Legname: l'URL stampato sulle
// etichette (.../magazzino/legno/<codice>, qualunque sia l'host: si usa solo il codice,
// non si naviga mai all'indirizzo letto) oppure il solo codice.
const PERCORSO = /\/magazzino\/legno\/([^/?#]+)\/?(?:[?#].*)?$/;
// Sotto-pagine della sezione: non sono codici articolo.
const PAGINE = ["inventario", "scansione", "cerca"];

export function codiceLegnoDaQr(testo: string): string | null {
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

export function percorsoLegno(codiceInventario: string): string {
  return `/magazzino/legno/${encodeURIComponent(codiceInventario)}`;
}
