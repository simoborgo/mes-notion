import { pool } from "./db";
import { dataOggiRoma } from "./oraLocale";

// Impostazioni aziendali globali, riga singleton (id=1). Prima voce: costo orario medio della
// manodopera interna, usato dal Previsionale per stimare le ore di un'offerta senza righe
// articolo (ore = valore_commessa / costo_orario_manodopera).
export async function getCostoOrarioManodopera(): Promise<number> {
  const { rows } = await pool.query(`SELECT costo_orario_manodopera FROM parametri_generali WHERE id = 1`);
  return rows[0] ? Number(rows[0].costo_orario_manodopera) : 0;
}

export async function aggiornaCostoOrarioManodopera(valore: number): Promise<number> {
  const { rows } = await pool.query(
    `UPDATE parametri_generali SET costo_orario_manodopera = $1, aggiornato_il = now() WHERE id = 1 RETURNING costo_orario_manodopera`,
    [valore]
  );
  return Number(rows[0].costo_orario_manodopera);
}

export interface OrariTurno {
  turnoFerialeInizio: string;
  turnoFerialeFine: string;
  turnoFerialePausaInizio: string;
  turnoFerialePausaFine: string;
  turnoSabatoInizio: string;
  turnoSabatoFine: string;
}

// TIME di postgres torna come "HH:MM:SS" — troncato a "HH:MM" per la UI e per orarioChiusuraPresunta.
function riga(r: Record<string, string>): OrariTurno {
  return {
    turnoFerialeInizio: r.turno_feriale_inizio.slice(0, 5),
    turnoFerialeFine: r.turno_feriale_fine.slice(0, 5),
    turnoFerialePausaInizio: r.turno_feriale_pausa_inizio.slice(0, 5),
    turnoFerialePausaFine: r.turno_feriale_pausa_fine.slice(0, 5),
    turnoSabatoInizio: r.turno_sabato_inizio.slice(0, 5),
    turnoSabatoFine: r.turno_sabato_fine.slice(0, 5),
  };
}

const COLONNE_TURNO = `turno_feriale_inizio, turno_feriale_fine, turno_feriale_pausa_inizio, turno_feriale_pausa_fine,
  turno_sabato_inizio, turno_sabato_fine`;

export type OrariTurnoStorico = OrariTurno & { validoDal: string };

// Gli orari sono storicizzati (schema_orari_turno_storico.sql): ogni giornata va calcolata con
// quelli validi in quella data, altrimenti un cambio orario riapre i giorni già chiusi.
export async function getOrariTurno(data: string = dataOggiRoma()): Promise<OrariTurno> {
  const { rows } = await pool.query(
    `SELECT ${COLONNE_TURNO} FROM orari_turno_storico WHERE valido_dal <= $1 ORDER BY valido_dal DESC LIMIT 1`,
    [data]
  );
  return riga(rows[0]);
}

// Dal più recente al più vecchio — per chi deve risolvere molte date con una sola query.
export async function getStoricoOrariTurno(): Promise<OrariTurnoStorico[]> {
  const { rows } = await pool.query(
    `SELECT to_char(valido_dal, 'YYYY-MM-DD') AS valido_dal, ${COLONNE_TURNO}
     FROM orari_turno_storico ORDER BY valido_dal DESC`
  );
  return rows.map((r) => ({ validoDal: r.valido_dal, ...riga(r) }));
}

export function orariValidiIl(storico: OrariTurnoStorico[], data: string): OrariTurno {
  return storico.find((o) => o.validoDal <= data) ?? storico[storico.length - 1];
}

function minutiDa(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

// Durata standard del turno (ore decimali) per giorno feriale e per sabato, derivata dagli
// orari configurati — usata per il default di "ore totali giornata" in Rilevamento Ore, che
// prima era fisso a 9.5 anche di sabato (turno più corto e senza pausa pranzo).
export function calcolaOreStandard(orari: OrariTurno): { oreFeriale: number; oreSabato: number } {
  const pausaMin = minutiDa(orari.turnoFerialePausaFine) - minutiDa(orari.turnoFerialePausaInizio);
  const oreFeriale = (minutiDa(orari.turnoFerialeFine) - minutiDa(orari.turnoFerialeInizio) - pausaMin) / 60;
  const oreSabato = (minutiDa(orari.turnoSabatoFine) - minutiDa(orari.turnoSabatoInizio)) / 60;
  return { oreFeriale, oreSabato };
}

// Stessa data = correzione della riga esistente.
export async function aggiornaOrariTurno(valori: OrariTurno, validoDal: string): Promise<OrariTurno> {
  const { rows } = await pool.query(
    `INSERT INTO orari_turno_storico (valido_dal, ${COLONNE_TURNO})
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (valido_dal) DO UPDATE SET
       turno_feriale_inizio = $2, turno_feriale_fine = $3,
       turno_feriale_pausa_inizio = $4, turno_feriale_pausa_fine = $5,
       turno_sabato_inizio = $6, turno_sabato_fine = $7,
       aggiornato_il = now()
     RETURNING ${COLONNE_TURNO}`,
    [
      validoDal,
      valori.turnoFerialeInizio, valori.turnoFerialeFine,
      valori.turnoFerialePausaInizio, valori.turnoFerialePausaFine,
      valori.turnoSabatoInizio, valori.turnoSabatoFine,
    ]
  );
  return riga(rows[0]);
}
