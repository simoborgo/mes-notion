import type { Pool, PoolClient } from "pg";
import { pool, dateToStr } from "./db";
import { aggiornaStandardRepartoPerOdp } from "./standardRepartoRepository";
import { getSchede } from "./schedeRepository";
import { getTuttiOperatori } from "./operatoriRepository";
import { getOperatoriInForzaAlla } from "./operatoriPeriodiRepository";
import { getAssenzeApprovatePerData, isAssente } from "./permessiRepository";
import {
  type AssenzaManuale, getAssenzeManualiPerData, oreDaPermesso, reconciliaAssenzeConPermessi, oreEqual,
} from "./assenzeRepository";
import { getRepartiSecondari } from "./articoliRepository";

export type OreCategoria = "COMMESSA" | "SETUP" | "MANUTENZIONE" | "RIUNIONE" | "FORMAZIONE" | "PULIZIE" | "FERMO_MACCHINA" | "ARREDI_MASSELLI" | "INVENTARIO" | "MONTAGGIO_ESTERNO";
export type OreCausale = "P" | "T" | "M" | "C" | "F" | "CA";

const COSTO_ORARIO = 41;

export interface OreRegistrata {
  id: string;
  data: string;
  matricola: string;
  cognome: string;
  nome: string;
  azienda: string | null;
  reparto: string | null;
  odp: string;
  categoria: OreCategoria;
  ore: number;
  rif: boolean; // la riga contiene ore di rifacimento
  oreRif: number; // quante delle `ore` sono di rifacimento
  causale: OreCausale | null;
  note: string | null;
  costoRif: number | null;
  createdAt: string;
  updatedAt: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRow(r: any): OreRegistrata {
  return {
    id: r.id,
    data: r.data instanceof Date ? r.data.toISOString().slice(0, 10) : r.data,
    matricola: r.matricola,
    cognome: r.cognome,
    nome: r.nome,
    azienda: r.azienda,
    reparto: r.reparto,
    odp: r.odp,
    categoria: r.categoria,
    ore: Number(r.ore),
    rif: r.rif,
    oreRif: Number(r.ore_rif_eff),
    causale: r.causale,
    note: r.note,
    costoRif: r.costo_rif != null ? Number(r.costo_rif) : null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function categoriaFromOdp(odp: string): OreCategoria {
  const upper = odp.toUpperCase();
  if (upper.startsWith("SET")) return "SETUP";
  if (upper.startsWith("MNT")) return "MANUTENZIONE";
  if (upper.startsWith("MEET")) return "RIUNIONE";
  if (upper.startsWith("FORM")) return "FORMAZIONE";
  if (upper.startsWith("PUL")) return "PULIZIE";
  if (upper.startsWith("ARR")) return "ARREDI_MASSELLI";
  if (upper.startsWith("FERMO")) return "FERMO_MACCHINA";
  if (upper.startsWith("INV")) return "INVENTARIO";
  if (upper.startsWith("MONTAGGIO EST")) return "MONTAGGIO_ESTERNO";
  return "COMMESSA";
}

export async function getRegistrazioniPerData(data: string): Promise<OreRegistrata[]> {
  const { rows } = await pool.query(
    `SELECT * FROM ore_registrate WHERE data = $1 ORDER BY cognome, nome, odp`,
    [data]
  );
  return rows.map(mapRow);
}

export async function upsertRegistrazione(entry: {
  data: string;
  matricola: string;
  cognome: string;
  nome: string;
  azienda: string | null;
  reparto: string | null;
  odp: string;
  ore: number;
  rif: boolean;
  causale: OreCausale | null;
  note: string | null;
}): Promise<OreRegistrata> {
  const categoria = categoriaFromOdp(entry.odp);
  const costoRif = entry.rif ? Math.round(entry.ore * COSTO_ORARIO * 100) / 100 : null;
  const { rows } = await pool.query(
    `INSERT INTO ore_registrate (data, matricola, cognome, nome, azienda, reparto, odp, categoria, ore, rif, causale, note, costo_rif)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     ON CONFLICT (data, matricola, odp) DO UPDATE SET
       cognome = EXCLUDED.cognome, nome = EXCLUDED.nome, azienda = EXCLUDED.azienda, reparto = EXCLUDED.reparto,
       categoria = EXCLUDED.categoria, ore = EXCLUDED.ore, rif = EXCLUDED.rif, ore_rif = NULL, causale = EXCLUDED.causale,
       note = EXCLUDED.note, costo_rif = EXCLUDED.costo_rif
     RETURNING *`,
    [entry.data, entry.matricola, entry.cognome, entry.nome, entry.azienda, entry.reparto,
     entry.odp, categoria, entry.ore, entry.rif, entry.causale, entry.note, costoRif]
  );
  void aggiornaStandardRepartoPerOdp(entry.odp);
  return mapRow(rows[0]);
}

// Upsert del flusso operatore/tablet: scrive il totale ASSOLUTO dell'ODP nella giornata, ricalcolato
// ogni volta dall'intera giornata di segmenti (vedi ricalcolaGiornataTablet in
// segmentiOperatoreRepository.ts) — non più una somma di delta, che con la ripartizione a quarti
// della giornata può anche togliere un quarto a un ODP. Conserva la causale già impostata dal
// responsabile se resta un rifacimento. Accetta un client/pool esplicito per partecipare a una transazione.
export async function impostaOreRegistrateTablet(
  entry: {
    data: string;
    matricola: string;
    cognome: string;
    nome: string;
    azienda: string | null;
    reparto: string | null;
    odp: string;
    ore: number;
    oreRif: number;
  },
  executor: Pool | PoolClient = pool
): Promise<OreRegistrata> {
  const categoria = categoriaFromOdp(entry.odp);
  const rif = entry.oreRif > 0;
  const { rows } = await executor.query(
    `INSERT INTO ore_registrate (data, matricola, cognome, nome, azienda, reparto, odp, categoria, ore, rif, causale, note, costo_rif, ore_rif)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NULL,NULL,$11,$12)
     ON CONFLICT (data, matricola, odp) DO UPDATE SET
       cognome = EXCLUDED.cognome, nome = EXCLUDED.nome, azienda = EXCLUDED.azienda, reparto = EXCLUDED.reparto,
       categoria = EXCLUDED.categoria, ore = EXCLUDED.ore, rif = EXCLUDED.rif, ore_rif = EXCLUDED.ore_rif,
       causale = CASE WHEN EXCLUDED.rif THEN ore_registrate.causale ELSE NULL END,
       costo_rif = EXCLUDED.costo_rif
     RETURNING *`,
    [entry.data, entry.matricola, entry.cognome, entry.nome, entry.azienda, entry.reparto,
     entry.odp, categoria, entry.ore, rif, rif ? Math.round(entry.oreRif * COSTO_ORARIO * 100) / 100 : null, entry.oreRif]
  );
  return mapRow(rows[0]);
}

// Un ODP tablet a cui la ripartizione della giornata assegna 0 quarti non deve restare in
// ore_registrate (ore > 0 per vincolo): si elimina la riga scritta da una chiusura precedente.
export async function eliminaOreRegistrateTablet(data: string, matricola: string, odp: string, executor: Pool | PoolClient = pool): Promise<void> {
  await executor.query(`DELETE FROM ore_registrate WHERE data = $1 AND matricola = $2 AND odp = $3`, [data, matricola, odp]);
}

export async function deleteRegistrazione(id: string): Promise<boolean> {
  const { rows } = await pool.query(`DELETE FROM ore_registrate WHERE id = $1 RETURNING odp`, [id]);
  if (rows[0]) void aggiornaStandardRepartoPerOdp(rows[0].odp);
  return rows.length > 0;
}

export async function classificaCausale(id: string, causale: OreCausale): Promise<OreRegistrata> {
  const { rows } = await pool.query(
    `UPDATE ore_registrate SET causale = $2 WHERE id = $1 RETURNING *`,
    [id, causale]
  );
  return mapRow(rows[0]);
}

// Correzione manuale del reparto su una singola riga (operatori polivalenti, Fase 3a
// Gestione Ore avanzato) — sposta il conteggio ore verso il reparto corretto nella vista
// di oggi, dato che sez.oreRegistrate raggruppa per questo stesso campo.
export async function correggiReparto(id: string, reparto: string): Promise<OreRegistrata> {
  const { rows } = await pool.query(
    `UPDATE ore_registrate SET reparto = $2 WHERE id = $1 RETURNING *`,
    [id, reparto]
  );
  void aggiornaStandardRepartoPerOdp(rows[0].odp);
  return mapRow(rows[0]);
}

// ODP dominante di ciascun operatore nella data indicata (di norma il giorno prima di quello
// visualizzato) — usato per precompilare la selezione ODP. Query diretta su ore_registrate,
// non una cache denormalizzata: la vecchia tabella ultimo_odp veniva aggiornata ad ogni salvataggio
// indipendentemente dalla data della voce (anche correggendo una data passata), quindi poteva
// mostrare l'ODP di settimane prima come se fosse "di ieri" — bug reale, non solo un rischio.
// "Dominante" = più ore in quella data; a parità, la voce inserita per prima.
export async function getOdpGiornoPrecedenteMap(matricole: string[], dataPrecedente: string): Promise<Record<string, string>> {
  if (matricole.length === 0) return {};
  const { rows } = await pool.query(
    `SELECT DISTINCT ON (matricola) matricola, odp
     FROM ore_registrate
     WHERE data = $1 AND matricola = ANY($2)
     ORDER BY matricola, ore DESC, created_at ASC`,
    [dataPrecedente, matricole]
  );
  const map: Record<string, string> = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rows.forEach((r: any) => { map[r.matricola] = r.odp; });
  return map;
}

export interface PresenteRow {
  matricola: string;
  cognome: string;
  nome: string;
  azienda: string;
  reparto: string;
  tipo: string;
  assenza: ReturnType<typeof isAssente>;
  assenzaManuale: {
    ore: number | null;
    modificataManualmente: boolean;
    conflitto: boolean;
    permessoOreSuggerite: number | null;
  } | null;
  odpGiornoPrecedente: string | null;
  registrazioni: (OreRegistrata & { codiceArticolo: string | null })[];
  repartoSecondarioSuggerito: string | null;
}

// Calcolo esplicito su anno/mese/giorno (non new Date(dataStr) + setDate) per evitare
// spostamenti di fuso orario — stessa tecnica già usata lato client in VistaOggi.tsx.
function giornoPrecedente(dataStr: string): string {
  const [y, m, d] = dataStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d - 1);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
}

// Reparti esclusi dalla pagina Rilevamento Ore (Vista Oggi + relativa stampa PDF): non
// registrano ore su ODP da qui, restano gestiti altrove (tablet timbratura, PIN, webhook
// chiusura automatica continuano a usare getOperatori() senza questo filtro).
const REPARTI_ESCLUSI_RILEVAMENTO_ORE = ["Logistica", "Produzione", "Spedizioni", "Ferramenta"];

// Estratto da /api/ore/presenti (route GET) così la stessa identica logica (registrazioni,
// permessi/assenze riconciliate, ODP del giorno precedente) è riusabile anche server-side, es.
// dalla stampa PDF di Vista Oggi — nessuna duplicazione, nessun self-fetch interno all'API.
export async function getPresentiPerData(data: string): Promise<{ presenti: PresenteRow[]; warningPermessi: string | null }> {
  // "In forza" alla data richiesta è calcolato sullo storico periodi (operatori_periodi_impiego),
  // non sul solo booleano operatori.in_forza che riflette lo stato odierno. In più si riammette chi
  // non risulta in forza quel giorno secondo lo storico periodi ma ha comunque almeno una riga
  // (ore/assenza) registrata per quel giorno specifico — rete di sicurezza per dati storici
  // inconsistenti (es. periodi non ancora migrati correttamente).
  const [operatoriInForza, tuttiOperatori, registrazioni, assenzeManualiEsistenti] = await Promise.all([
    getOperatoriInForzaAlla(data),
    getTuttiOperatori(),
    getRegistrazioniPerData(data),
    getAssenzeManualiPerData(data).catch(() => new Map<string, AssenzaManuale>()),
  ]);
  const matricoleInForza = new Set(operatoriInForza.map(o => o.matricola));
  const matricoleConStoricoData = new Set([
    ...registrazioni.map(r => r.matricola),
    ...assenzeManualiEsistenti.keys(),
  ]);
  const operatori = tuttiOperatori.filter(o =>
    !REPARTI_ESCLUSI_RILEVAMENTO_ORE.includes(o.reparto) &&
    (matricoleInForza.has(o.matricola) || matricoleConStoricoData.has(o.matricola))
  );
  const matricole = operatori.map(o => o.matricola);

  const [odpGiornoPrecedenteMap, assenzeResult, repartiSecondari, schede] = await Promise.all([
    getOdpGiornoPrecedenteMap(matricole, giornoPrecedente(data)),
    getAssenzeApprovatePerData(data).then(
      assenze => ({ ok: true as const, assenze }),
      e => ({ ok: false as const, error: (e as Error).message })
    ),
    getRepartiSecondari(),
    getSchede(),
  ]);

  // Codice articolo mai salvato su ore_registrate (vedi commento più sotto), join a runtime con
  // Notion, così se il codice viene aggiunto sulla Scheda dopo la registrazione delle ore compare
  // comunque subito, anche per le ore già segnate nei giorni passati.
  const codiceArticoloPerOdp = new Map<string, string | null>();
  for (const s of schede) {
    if (s.odp && !codiceArticoloPerOdp.has(s.odp)) codiceArticoloPerOdp.set(s.odp, s.codiceArticolo || null);
  }
  const registrazioniArricchite = registrazioni.map(r => ({
    ...r,
    codiceArticolo: codiceArticoloPerOdp.get(r.odp) ?? null,
  }));

  const registrazioniPerMatricola = new Map<string, typeof registrazioniArricchite>();
  for (const r of registrazioniArricchite) {
    const list = registrazioniPerMatricola.get(r.matricola) ?? [];
    list.push(r);
    registrazioniPerMatricola.set(r.matricola, list);
  }

  // Permesso live per operatore (join con Gestione Permessi).
  const permessoPerMatricola = new Map<string, ReturnType<typeof isAssente>>();
  if (assenzeResult.ok) {
    for (const o of operatori) {
      permessoPerMatricola.set(o.matricola, isAssente(o.cognome, o.nome, assenzeResult.assenze));
    }
  }

  // Assenze manuali/riconciliate: se Permessi è raggiungibile, riconcilia (crea/aggiorna le righe
  // auto-sincronizzate, non tocca quelle modificate a mano) — altrimenti sola lettura di quanto già
  // salvato. Un errore di scrittura qui non deve impedire il caricamento della pagina.
  let assenzeManualiMap: Map<string, AssenzaManuale>;
  if (assenzeResult.ok) {
    const permessiOreMap = new Map<string, number | null>();
    for (const [matricola, permesso] of permessoPerMatricola) {
      if (permesso) permessiOreMap.set(matricola, oreDaPermesso(permesso));
    }
    try {
      assenzeManualiMap = await reconciliaAssenzeConPermessi(data, permessiOreMap);
    } catch (e) {
      console.error("[oreRepository] riconciliazione assenze fallita", e);
      assenzeManualiMap = await getAssenzeManualiPerData(data).catch(() => new Map());
    }
  } else {
    assenzeManualiMap = await getAssenzeManualiPerData(data).catch(() => new Map());
  }

  const presenti: PresenteRow[] = operatori.map(o => {
    const permesso = permessoPerMatricola.get(o.matricola) ?? null;
    const manuale = assenzeManualiMap.get(o.matricola) ?? null;
    const permessoOre = permesso ? oreDaPermesso(permesso) : null;
    const assenzaManuale = manuale ? {
      ore: manuale.ore,
      modificataManualmente: manuale.modificataManualmente,
      conflitto: manuale.modificataManualmente && permesso !== null && !oreEqual(manuale.ore, permessoOre),
      permessoOreSuggerite: permesso ? permessoOre : null,
    } : null;
    return {
      matricola: o.matricola,
      cognome: o.cognome,
      nome: o.nome,
      azienda: o.azienda,
      reparto: o.reparto,
      tipo: o.tipo,
      assenza: permesso,
      assenzaManuale,
      odpGiornoPrecedente: odpGiornoPrecedenteMap[o.matricola] ?? null,
      registrazioni: registrazioniPerMatricola.get(o.matricola) ?? [],
      repartoSecondarioSuggerito: repartiSecondari.get(o.matricola)?.repartoSecondario ?? null,
    };
  });

  return {
    presenti,
    warningPermessi: assenzeResult.ok ? null : `Impossibile verificare i permessi/ferie: ${assenzeResult.error}`,
  };
}

export interface RifacimentoDaClassificare extends OreRegistrata {
  clienteInfo: string | null;
  numeroScheda: string | null;
  codiceArticolo: string | null;
  commessaNr: string | null;
}

// L'ODP da solo non basta a capire di cosa si tratta a distanza di giorni/settimane — stesso
// arricchimento (join a runtime con le Schede, mai salvato su ore_registrate) già usato in
// getPresentiPerData per il codice articolo.
export async function getRifacimentiDaClassificare(): Promise<RifacimentoDaClassificare[]> {
  const { rows } = await pool.query(
    `SELECT * FROM ore_registrate WHERE rif = true AND causale IS NULL ORDER BY data DESC, cognome`
  );
  const voci = rows.map(mapRow);
  if (voci.length === 0) return [];

  const schede = await getSchede();
  const schedaPerOdp = new Map<string, { clienteInfo: string | null; numeroScheda: string | null; codiceArticolo: string | null; commessaNr: string | null }>();
  for (const s of schede) {
    if (s.odp && !schedaPerOdp.has(s.odp)) {
      schedaPerOdp.set(s.odp, {
        clienteInfo: s.clienteInfo || null,
        numeroScheda: s.numeroScheda || null,
        codiceArticolo: s.codiceArticolo || null,
        commessaNr: s.commessaNr || null,
      });
    }
  }

  return voci.map(v => ({
    ...v,
    ...(schedaPerOdp.get(v.odp) ?? { clienteInfo: null, numeroScheda: null, codiceArticolo: null, commessaNr: null }),
  }));
}

export async function getStoricoOdp(odp: string): Promise<OreRegistrata[]> {
  const { rows } = await pool.query(
    `SELECT * FROM ore_registrate WHERE odp = $1 ORDER BY data, cognome`,
    [odp]
  );
  return rows.map(mapRow);
}

export async function getStoricoOdps(odps: string[]): Promise<OreRegistrata[]> {
  if (odps.length === 0) return [];
  const { rows } = await pool.query(
    `SELECT * FROM ore_registrate WHERE odp = ANY($1) ORDER BY data, cognome`,
    [odps]
  );
  return rows.map(mapRow);
}

// Ore sulle causali fisse di stabilimento (Setup, Manutenzione, Riunione, ...): tutto ciò che su
// ore_registrate ha categoria diversa da COMMESSA. Intervallo opzionale su data.
export async function getOreCausaliStabilimento(da?: string, a?: string): Promise<OreRegistrata[]> {
  const conditions = ["categoria <> 'COMMESSA'"];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const params: any[] = [];
  if (da) { params.push(da); conditions.push(`data >= $${params.length}`); }
  if (a) { params.push(a); conditions.push(`data <= $${params.length}`); }
  const { rows } = await pool.query(
    `SELECT * FROM ore_registrate WHERE ${conditions.join(" AND ")} ORDER BY data, cognome`,
    params
  );
  return rows.map(mapRow);
}

export async function getStoricoOperatore(matricola: string, da?: string, a?: string): Promise<OreRegistrata[]> {
  const conditions = ["matricola = $1"];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const params: any[] = [matricola];
  if (da) { params.push(da); conditions.push(`data >= $${params.length}`); }
  if (a) { params.push(a); conditions.push(`data <= $${params.length}`); }
  const { rows } = await pool.query(
    `SELECT * FROM ore_registrate WHERE ${conditions.join(" AND ")} ORDER BY data DESC`,
    params
  );
  return rows.map(mapRow);
}

export interface OreGiornoOperatore {
  matricola: string;
  data: string;
  ore: number;
  montaggioEsterno: boolean; // almeno una riga del giorno è di montaggio esterno
}

// Ore lavorate per operatore e giorno in un intervallo — rifacimenti inclusi senza distinzione
// (sono comunque ore di presenza da pagare/fatturare). Usata dal Calendario Esterni per il
// totale di fine mese: nessun filtro sul reparto, a differenza di getPresentiPerData, perché qui
// contano tutte le ore registrate per quella matricola, non solo quelle passate da Vista Oggi.
export async function getOreLavoratePerGiornoPeriodo(da: string, a: string): Promise<OreGiornoOperatore[]> {
  const { rows } = await pool.query(
    `SELECT matricola, data, SUM(ore) AS ore,
            bool_or(categoria = 'MONTAGGIO_ESTERNO' AND ore > 0) AS montaggio_esterno
     FROM ore_registrate
     WHERE data BETWEEN $1 AND $2 GROUP BY matricola, data`,
    [da, a]
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return rows.map((r: any) => ({
    matricola: r.matricola,
    data: r.data instanceof Date ? dateToStr(r.data) : r.data,
    ore: Number(r.ore),
    montaggioEsterno: r.montaggio_esterno === true,
  }));
}

export interface OreOdpGiorno {
  odp: string;
  data: string;
  ore: number;
  operatori: string;
}

// Ore lavorate per ODP e giorno in un intervallo, filtrate su un singolo reparto (nome storico,
// es. "CNC" — vedi REPARTO_ID_A_NOME_STORICO in schedeFasiRepository.ts) — usata dalla Vista CNC
// settimanale per mostrare le ore realmente registrate ogni giorno (e chi le ha lavorate), non
// solo l'intervallo pianificato. Filtrare sul reparto evita di sommare ore che lo stesso ODP ha
// ricevuto altrove (es. Falegnameria) nella stessa finestra di date. `operatori` è la lista (di
// norma un solo nome) di chi ha registrato ore quel giorno su quell'ODP, già unita in stringa —
// più di un nome capita solo con un cambio operatore a metà giornata sulla stessa corsia.
export async function getOreLavoratePerOdpGiornoReparto(odps: string[], reparto: string, da: string, a: string): Promise<OreOdpGiorno[]> {
  if (odps.length === 0) return [];
  const { rows } = await pool.query(
    `SELECT odp, data, SUM(ore) AS ore,
            string_agg(DISTINCT cognome || ' ' || nome, ', ') AS operatori
     FROM ore_registrate
     WHERE odp = ANY($1) AND reparto = $2 AND data BETWEEN $3 AND $4
     GROUP BY odp, data`,
    [odps, reparto, da, a]
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return rows.map((r: any) => ({
    odp: r.odp,
    data: r.data instanceof Date ? dateToStr(r.data) : r.data,
    ore: Number(r.ore),
    operatori: r.operatori ?? "",
  }));
}

export interface KpiTotali {
  oreTotali: number;
  oreValore: number;
  oreRifacimento: number;
  percRifacimento: number;
  costoTotale: number;
  costoRifacimento: number;
}

export async function getKpiTotali(da: string, a: string): Promise<KpiTotali> {
  const { rows } = await pool.query(
    `SELECT
       COALESCE(SUM(ore),0) AS ore_totali,
       COALESCE(SUM(ore - ore_rif_eff),0) AS ore_valore,
       COALESCE(SUM(ore_rif_eff),0) AS ore_rifacimento,
       COALESCE(SUM(ore) * $3,0) AS costo_totale,
       COALESCE(SUM(ore_rif_eff) * $3,0) AS costo_rifacimento
     FROM ore_registrate WHERE data BETWEEN $1 AND $2`,
    [da, a, COSTO_ORARIO]
  );
  const r = rows[0];
  const oreTotali = Number(r.ore_totali);
  const oreRifacimento = Number(r.ore_rifacimento);
  return {
    oreTotali,
    oreValore: Number(r.ore_valore),
    oreRifacimento,
    percRifacimento: oreTotali > 0 ? (oreRifacimento / oreTotali) * 100 : 0,
    costoTotale: Number(r.costo_totale),
    costoRifacimento: Number(r.costo_rifacimento),
  };
}

export interface KpiPerOdp {
  odp: string;
  oreTotali: number;
  oreRifacimento: number;
  percRifacimento: number;
  costo: number;
}

export async function getKpiPerOdp(da: string, a: string): Promise<KpiPerOdp[]> {
  const { rows } = await pool.query(
    `SELECT odp,
       SUM(ore) AS ore_totali,
       SUM(ore_rif_eff) AS ore_rifacimento,
       SUM(ore) * $3 AS costo
     FROM ore_registrate WHERE data BETWEEN $1 AND $2 AND categoria = 'COMMESSA'
     GROUP BY odp ORDER BY ore_totali DESC`,
    [da, a, COSTO_ORARIO]
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return rows.map((r: any) => {
    const oreTotali = Number(r.ore_totali);
    const oreRifacimento = Number(r.ore_rifacimento ?? 0);
    return { odp: r.odp, oreTotali, oreRifacimento, percRifacimento: oreTotali > 0 ? (oreRifacimento / oreTotali) * 100 : 0, costo: Number(r.costo) };
  });
}

export interface KpiPerOperatore {
  matricola: string;
  cognome: string;
  nome: string;
  oreTotali: number;
  giorniLavorati: number;
}

export async function getKpiPerOperatore(da: string, a: string): Promise<KpiPerOperatore[]> {
  const { rows } = await pool.query(
    `SELECT matricola, MAX(cognome) AS cognome, MAX(nome) AS nome,
       SUM(ore) AS ore_totali, COUNT(DISTINCT data) AS giorni_lavorati
     FROM ore_registrate WHERE data BETWEEN $1 AND $2
     GROUP BY matricola ORDER BY cognome`,
    [da, a]
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return rows.map((r: any) => ({
    matricola: r.matricola, cognome: r.cognome, nome: r.nome,
    oreTotali: Number(r.ore_totali), giorniLavorati: Number(r.giorni_lavorati),
  }));
}

export interface KpiPerCausale {
  causale: string;
  ore: number;
  perc: number;
  costo: number;
}

export async function getKpiPerCausale(da: string, a: string): Promise<KpiPerCausale[]> {
  const { rows } = await pool.query(
    `SELECT COALESCE(causale,'Non classificato') AS causale, SUM(ore_rif_eff) AS ore, SUM(ore_rif_eff) * $3 AS costo
     FROM ore_registrate WHERE data BETWEEN $1 AND $2 AND rif = true
     GROUP BY causale ORDER BY ore DESC`,
    [da, a, COSTO_ORARIO]
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const totale = rows.reduce((s: number, r: any) => s + Number(r.ore), 0);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return rows.map((r: any) => ({
    causale: r.causale, ore: Number(r.ore),
    perc: totale > 0 ? (Number(r.ore) / totale) * 100 : 0, costo: Number(r.costo),
  }));
}

export interface KpiPerReparto {
  reparto: string;
  oreTotali: number;
  oreRifacimento: number;
  percRifacimento: number;
}

export async function getKpiPerReparto(da: string, a: string): Promise<KpiPerReparto[]> {
  const { rows } = await pool.query(
    `SELECT COALESCE(reparto,'Non specificato') AS reparto,
       SUM(ore) AS ore_totali, SUM(ore_rif_eff) AS ore_rifacimento
     FROM ore_registrate WHERE data BETWEEN $1 AND $2
     GROUP BY reparto ORDER BY reparto`,
    [da, a]
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return rows.map((r: any) => {
    const oreTotali = Number(r.ore_totali);
    const oreRifacimento = Number(r.ore_rifacimento ?? 0);
    return { reparto: r.reparto, oreTotali, oreRifacimento, percRifacimento: oreTotali > 0 ? (oreRifacimento / oreTotali) * 100 : 0 };
  });
}

export async function getTop5OdpRifacimento(da: string, a: string): Promise<{ odp: string; oreRifacimento: number }[]> {
  const { rows } = await pool.query(
    `SELECT odp, SUM(ore_rif_eff) AS ore_rifacimento FROM ore_registrate
     WHERE data BETWEEN $1 AND $2 AND rif = true
     GROUP BY odp ORDER BY ore_rifacimento DESC LIMIT 5`,
    [da, a]
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return rows.map((r: any) => ({ odp: r.odp, oreRifacimento: Number(r.ore_rifacimento) }));
}
