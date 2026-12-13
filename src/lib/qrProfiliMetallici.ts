// Estrae il Codice Inventario dal testo letto da un QR di Profili Metallici: l'URL stampato sulle
// etichette (.../magazzino/profili-metallici/<codice>, qualunque sia l'host: si usa solo il codice,
// non si naviga mai all'indirizzo letto) oppure il solo codice.
const PERCORSO = /\/magazzino\/profili-metallici\/([^/?#]+)\/?(?:[?#].*)?$/;
// Sotto-pagine della sezione: non sono codici articolo.
const PAGINE = ["inventario", "scansione", "cerca"];

export function codiceProfiloDaQr(testo: string): string | null {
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

export function percorsoProfiloMetallico(codiceInventario: string): string {
  return `/magazzino/profili-metallici/${encodeURIComponent(codiceInventario)}`;
}
