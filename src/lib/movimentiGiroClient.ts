import type { MancanteScheda, Scheda } from "./types";

// Lato client della conferma "chiudi i movimenti del giro" dopo Segna uscita/rientro (QR, tab
// Fornitore Esterno, Lavorazioni Esterne). Vedi /api/schede/[id]/giri/[giroId]/movimenti-aperti.

export type AzioneGiro = "uscita" | "rientro";

export interface MovimentoAperto {
  id: string;
  descrizione: string;
  tipoMovimento: string;
  dataTrasporto: string | null;
  stato: string;
}

export interface MovimentiAperti {
  giroId: string | null;
  movimenti: MovimentoAperto[];
}

// Stati da cui un'uscita/rientro non deve far proporre nulla: la scheda è chiusa, oppure aspetta la
// verifica di una rilavorazione ("Segna Rientrata").
const STATI_FERMI = ["Completato", "Annullata", "In Attesa Rilavorazione"];

// Dopo l'uscita/rientro di un giro chiede se allineare lo Stato Produzione della scheda (uscita →
// "In lavorazione Esterna", rientro → "In lavorazione", cioè interna). Senza conferma lo stato non
// cambia. Ritorna la scheda aggiornata, oppure null se non c'era nulla da cambiare o si è annullato.
// Solo per chi può modificare le schede (MODIFICA_SCHEDA_ROLES).
export async function proponiStatoScheda(schedaId: string, azione: AzioneGiro): Promise<Scheda | null> {
  const res = await fetch(`/api/schede/${schedaId}`);
  if (!res.ok) throw new Error("Stato della scheda non verificato: controllalo a mano");
  const scheda: Scheda = await res.json();
  const nuovo = azione === "uscita" ? "In lavorazione Esterna" : "In lavorazione";
  const attuale = scheda.statoProduzione;
  if (attuale === nuovo || STATI_FERMI.includes(attuale)) return null;
  // Rientrato un giro ma un altro è ancora dal fornitore: la scheda resta esterna.
  if (azione === "rientro" && scheda.statoProdEsterna === "In Lavorazione") return null;

  const fatto = azione === "uscita" ? "Il giro è uscito" : "Il giro è rientrato";
  const nome = scheda.odp || scheda.numeroScheda || "scheda";
  if (!window.confirm(`${fatto}.\n\nCambiare lo stato di ${nome} da "${attuale || "senza stato"}" a "${nuovo}"?`)) return null;

  const patch = await fetch(`/api/schede/${schedaId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ statoProduzione: nuovo }),
  });
  const out = await patch.json().catch(() => ({}));
  if (!patch.ok) throw new Error(out?.error ?? "Cambio di stato della scheda non riuscito");
  return out as Scheda;
}

const url = (schedaId: string, giroId: string) => `/api/schede/${schedaId}/giri/${giroId}/movimenti-aperti`;

// Da chiamare PRIMA dell'azione: dopo un rientro il giro "attivo" può non essere più lo stesso.
// `giroId = "attivo"` per chi lavora sulla scheda senza conoscere il giro. Un errore non deve
// bloccare l'uscita/rientro: in quel caso semplicemente non si propone nulla.
export async function leggiMovimentiAperti(schedaId: string, giroId: string, azione: AzioneGiro, token?: string): Promise<MovimentiAperti> {
  try {
    const res = await fetch(`${url(schedaId, giroId)}?azione=${azione}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) return { giroId: null, movimenti: [] };
    return (await res.json()) as MovimentiAperti;
  } catch {
    return { giroId: null, movimenti: [] };
  }
}

function dataBreve(d: string | null): string {
  if (!d) return "senza data";
  const [y, m, g] = d.slice(0, 10).split("-");
  return y && m && g ? `${g}/${m}` : d;
}

export function rigaMovimento(m: MovimentoAperto): string {
  return `${dataBreve(m.dataTrasporto)} · ${m.descrizione || m.tipoMovimento}`;
}

export function titoloConferma(azione: AzioneGiro, n: number): string {
  if (azione === "uscita") {
    return n === 1
      ? "In Ritiri e Consegne c'è 1 Consegna ancora aperta per questo giro"
      : `In Ritiri e Consegne ci sono ${n} Consegne ancora aperte per questo giro`;
  }
  return n === 1
    ? "In Ritiri e Consegne c'è 1 Ritiro ancora aperto per questo giro"
    : `In Ritiri e Consegne ci sono ${n} Ritiri ancora aperti per questo giro`;
}

// Testo completo per window.confirm (tab Fornitore Esterno, Lavorazioni Esterne).
export function testoConferma(azione: AzioneGiro, movimenti: MovimentoAperto[]): string {
  const n = movimenti.length;
  const elenco = movimenti.map((m) => `• ${rigaMovimento(m)}`).join("\n");
  return `${titoloConferma(azione, n)}:\n\n${elenco}\n\n${n === 1 ? "Segnarlo Fatto?" : "Segnarli tutti Fatto?"}`;
}

// Dopo un'uscita/rientro in cui non si è chiuso nulla (nessun movimento, o "Lascia aperti"): il server
// ricontrolla e, se Ritiri e Consegne non torna, avvisa la Logistica. Mai bloccante per l'utente.
export async function segnalaVerifica(schedaId: string, giroId: string, azione: AzioneGiro, origine: string, token?: string): Promise<void> {
  try {
    await fetch(url(schedaId, giroId), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ azione, verifica: true, origine }),
    });
  } catch {
    // la notifica non deve mai fermare l'uscita/rientro
  }
}

export async function chiudiMovimenti(schedaId: string, giroId: string, azione: AzioneGiro, ids: string[], token?: string): Promise<number> {
  const res = await fetch(url(schedaId, giroId), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ azione, ids }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out?.error ?? "Chiusura dei movimenti non riuscita");
  return Array.isArray(out.chiusi) ? out.chiusi.length : 0;
}

// Avviso prima di chiudere (scheda completata, giro rientrato, Ritiro Fatto) se un passaggio
// parziale dice che manca ancora materiale. true = si può procedere. Se non si riesce a
// verificare lo si dice: meglio una domanda in più che chiudere alla cieca.
export async function confermaSeManca(
  filtro: { schedaIds?: string[]; figlie?: boolean; ritiroIds?: string[] },
  domanda: string,
): Promise<boolean> {
  const q = new URLSearchParams();
  if (filtro.schedaIds?.length) q.set("schedaIds", filtro.schedaIds.join(","));
  if (filtro.ritiroIds?.length) q.set("ritiroIds", filtro.ritiroIds.join(","));
  if (filtro.figlie) q.set("figlie", "1");
  let mancanti: MancanteScheda[];
  try {
    const res = await fetch(`/api/parziali?${q}`);
    if (!res.ok) throw new Error();
    mancanti = await res.json();
  } catch {
    return window.confirm(`Non riesco a verificare se manca del materiale.\n\n${domanda}`);
  }
  if (mancanti.length === 0) return true;
  const elenco = mancanti.map((m) => [
    `• ${m.nome}`,
    m.mancaRientro ? `   ancora dal fornitore: ${m.mancaRientro}` : "",
    m.mancaUscita ? `   non ancora uscito: ${m.mancaUscita}` : "",
  ].filter(Boolean).join("\n")).join("\n");
  return window.confirm(`ATTENZIONE: manca ancora materiale.\n\n${elenco}\n\n${domanda}`);
}
