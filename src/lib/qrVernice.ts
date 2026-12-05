// Estrae il Codice Inventario dal testo letto da un QR. Accetta l'URL stampato sulle etichette
// Vernice/Scaffale (qualunque sia l'host: si usa solo il codice, non si naviga mai all'indirizzo
// letto) oppure il solo codice. Qualsiasi altro URL non è un'etichetta vernice → null.
const PERCORSO = /\/verniciatura\/magazzino\/vernici\/([^?#]+)/;

export function codiceDaQr(testo: string): string | null {
  const t = testo.trim();
  if (!t) return null;
  const m = t.match(PERCORSO);
  if (m) {
    const grezzo = m[1].replace(/\/+$/, "");
    try {
      return decodeURIComponent(grezzo) || null;
    } catch {
      return grezzo || null;
    }
  }
  if (t.includes("://") || t.startsWith("/") || /[\r\n]/.test(t) || t.length > 60) return null;
  return t;
}
