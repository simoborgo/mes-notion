import { pool } from "./db";
import type { Operatore } from "./types";
import { apriPeriodo, chiudiPeriodoAperto } from "./operatoriPeriodiRepository";
import { normalizzaNome } from "./normalizzaNome";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRow(r: any): Operatore {
  return {
    id: r.id,
    matricola: r.matricola,
    cognome: r.cognome,
    nome: r.nome,
    reparto: r.reparto,
    tipo: r.tipo,
    azienda: r.azienda,
    inForza: r.in_forza,
  };
}

// Operatori "in forza" — usati da Rilevamento Ore.
export async function getOperatori(): Promise<Operatore[]> {
  const { rows } = await pool.query(
    `SELECT * FROM operatori WHERE in_forza = true ORDER BY cognome ASC`
  );
  return rows.map(mapRow);
}

// Tutti gli operatori, inclusi quelli non più in forza — vista sola lettura in Parametri Reparto.
export async function getTuttiOperatori(): Promise<Operatore[]> {
  const { rows } = await pool.query(`SELECT * FROM operatori ORDER BY cognome ASC`);
  return rows.map(mapRow);
}

// Operatori (anche non più in forza) con lo stesso Cognome+Nome — usato per avvisare prima di
// creare un duplicato (caso reale 2026-11-14/16: stesse due persone create due volte a distanza
// di giorni, con ore poi registrate su matricole diverse).
export async function getOperatoriOmonimi(cognome: string, nome: string): Promise<Operatore[]> {
  const c = normalizzaNome(cognome);
  const n = normalizzaNome(nome);
  const tutti = await getTuttiOperatori();
  return tutti.filter(o => normalizzaNome(o.cognome ?? "") === c && normalizzaNome(o.nome ?? "") === n);
}

// CRUD Personale — stessa regola già in vigore su Notion: nessuna cancellazione reale,
// "rimuovere" un operatore significa sempre disattivarlo (inForza -> false), mai eliminare la riga
// (altrimenti si perderebbe il collegamento con lo storico ore già registrato per quella matricola,
// che in Postgres chiava per matricola TEXT, non per id).
// dataEvento: data del periodo aperto quando inForza = true (default oggi se omessa, gestito dal
// chiamante). Il formato atteso è "YYYY-MM-DD".
export async function createOperatorePage(entry: {
  cognome: string; nome: string; reparto: string; tipo: string; azienda: string; inForza: boolean; dataEvento?: string;
}): Promise<Operatore> {
  const { rows } = await pool.query(
    `INSERT INTO operatori (id, matricola, cognome, nome, reparto, tipo, azienda, in_forza)
     VALUES (gen_random_uuid(), 'DIP-' || LPAD(nextval('operatori_matricola_seq')::text, 4, '0'), $1,$2,$3,$4,$5,$6)
     RETURNING *`,
    [entry.cognome, entry.nome, entry.reparto, entry.tipo, entry.azienda, entry.inForza],
  );
  const operatore = mapRow(rows[0]);
  if (entry.inForza) await apriPeriodo(operatore.id, entry.dataEvento ?? new Date().toISOString().slice(0, 10));
  return operatore;
}

// dataEvento: data della transizione di inForza (assunzione/cessazione), usata per aprire/chiudere
// il periodo corrispondente in operatori_periodi_impiego — ignorata se inForza non è tra i campi
// aggiornati o non cambia rispetto al valore corrente.
export async function updateOperatorePage(id: string, entry: Partial<{
  cognome: string; nome: string; reparto: string; tipo: string; azienda: string; inForza: boolean; dataEvento: string;
}>): Promise<Operatore> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let i = 1;

  if (entry.cognome !== undefined) { sets.push(`cognome = $${i++}`); values.push(entry.cognome); }
  if (entry.nome !== undefined) { sets.push(`nome = $${i++}`); values.push(entry.nome); }
  if (entry.reparto !== undefined) { sets.push(`reparto = $${i++}`); values.push(entry.reparto); }
  if (entry.tipo !== undefined) { sets.push(`tipo = $${i++}`); values.push(entry.tipo); }
  if (entry.azienda !== undefined) { sets.push(`azienda = $${i++}`); values.push(entry.azienda); }
  if (entry.inForza !== undefined) { sets.push(`in_forza = $${i++}`); values.push(entry.inForza); }
  sets.push(`aggiornato_il = now()`);

  let inForzaPrecedente: boolean | undefined;
  if (entry.inForza !== undefined) {
    const { rows: prev } = await pool.query(`SELECT in_forza FROM operatori WHERE id = $1`, [id]);
    if (prev.length === 0) throw new Error(`Operatore non trovato: ${id}`);
    inForzaPrecedente = prev[0].in_forza;
  }

  values.push(id);
  const { rows } = await pool.query(
    `UPDATE operatori SET ${sets.join(", ")} WHERE id = $${i} RETURNING *`,
    values,
  );
  if (rows.length === 0) throw new Error(`Operatore non trovato: ${id}`);

  if (entry.inForza !== undefined && entry.inForza !== inForzaPrecedente) {
    const dataEvento = entry.dataEvento ?? new Date().toISOString().slice(0, 10);
    if (entry.inForza) await apriPeriodo(id, dataEvento);
    else await chiudiPeriodoAperto(id, dataEvento);
  }

  return mapRow(rows[0]);
}
