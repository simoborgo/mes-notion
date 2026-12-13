import type { PoolClient } from "pg";
import { pool, dateToStr } from "./db";
import { dataOggiRoma } from "./oraLocale";
import { inTransazione, sincronizzaRiepilogo } from "./giriRepository";
import { deleteDriveFile } from "./googleDriveSchede";
import type { NuovoPassaggioInput, ModificaPassaggioInput, MancanteScheda } from "./types";

// Passaggi parziali di un giro (vedi verifiche-backend/schema_schede_giri_registro.sql). Il
// parziale non chiude il giro: segna Fatto il movimento appena fatto in Ritiri e Consegne e ne
// lascia (o crea) uno aperto per il saldo. Scrive sui movimenti direttamente, senza passare dalla
// logica "Fatto → giro" di PATCH /api/ritiri/[id], che chiuderebbe il giro.
// Ogni riga ricorda cosa ha cambiato (`effetti`), così l'ultima si può annullare.

export class PassaggioNonAmmesso extends Error {}

interface GiroBase {
  id: string; scheda_id: string; ordine: number; fornitore_id: string | null; stato: string;
  data_uscita: Date | null; data_rientro_prevista: Date | null; data_rientro_effettiva: Date | null;
}

interface Effetti {
  // Movimenti toccati, com'erano prima
  movimenti: { id: string; stato: string; dataFatto: string | null; dataTrasporto: string | null; archiviato: boolean }[];
  creato: string | null; // movimento di saldo creato da questa riga
  giro: { stato: string; dataUscita: string | null; dataRientroPrevista: string | null; dataRientroEffettiva: string | null };
  giroDopo: string;
  scheda: { prima: string; dopo: string } | null;
}

const data = (d: Date | null) => (d ? dateToStr(d) : null);
const verso = (tipo: "uscita" | "rientro") => (tipo === "uscita" ? "consegna" : "ritiro");

async function nomeScheda(client: PoolClient, schedaId: string): Promise<string> {
  const { rows } = await client.query(`SELECT odp, numero_scheda FROM schede WHERE id = $1`, [schedaId]);
  return rows[0]?.odp || rows[0]?.numero_scheda || "";
}

const descrizioneSaldo = (tipo: "uscita" | "rientro", ordine: number, nome: string, manca: string) =>
  `Saldo ${verso(tipo)} giro ${ordine} — ${nome}: ${manca}`;

async function bloccaGiro(client: PoolClient, giroId: string): Promise<GiroBase> {
  const { rows } = await client.query(`SELECT * FROM schede_giri WHERE id = $1 FOR UPDATE`, [giroId]);
  if (!rows[0]) throw new PassaggioNonAmmesso("Giro non trovato");
  return rows[0] as GiroBase;
}

// Applica il passaggio a movimenti, giro e stato della scheda; ritorna com'era prima.
// `movimentoId`: il viaggio scelto da Ritiri e Consegne, altrimenti il più vicino.
async function applica(client: PoolClient, giro: GiroBase, dati: NuovoPassaggioInput, rigaId: string | null, movimentoId?: string | null): Promise<Effetti> {
  if (giro.stato === "Rientrato") throw new PassaggioNonAmmesso("Il giro è già rientrato a saldo");
  if (dati.tipo === "uscita") {
    const saldata = await client.query(
      `SELECT 1 FROM schede_giri_registro WHERE giro_id = $1 AND tipo = 'uscita' AND saldo AND id IS DISTINCT FROM $2`,
      [giro.id, rigaId],
    );
    if (saldata.rows.length) throw new PassaggioNonAmmesso("L'uscita è già stata saldata");
  }
  const effetti: Effetti = {
    movimenti: [],
    creato: null,
    giro: {
      stato: giro.stato, dataUscita: data(giro.data_uscita),
      dataRientroPrevista: data(giro.data_rientro_prevista), dataRientroEffettiva: data(giro.data_rientro_effettiva),
    },
    giroDopo: dati.tipo === "rientro" && dati.saldo ? "Rientrato" : "In Lavorazione",
    scheda: null,
  };
  const ricorda = (m: { id: string; stato: string; data_fatto: Date | null; data_trasporto: Date | null; archiviato: boolean }) =>
    effetti.movimenti.push({ id: m.id, stato: m.stato, dataFatto: data(m.data_fatto), dataTrasporto: data(m.data_trasporto), archiviato: m.archiviato });

  const tipo = dati.tipo === "uscita" ? "Consegna" : "Ritiro";
  const { rows: aperti } = await client.query(
    `SELECT * FROM ritiri WHERE giro_id = $1 AND tipo_movimento = $2 AND stato <> 'Fatto' AND archiviato = false
     ORDER BY (id = $3::uuid) DESC NULLS LAST, data_trasporto NULLS LAST, creato_il FOR UPDATE`,
    [giro.id, tipo, movimentoId ?? null],
  );
  // A saldo si chiudono tutti; col parziale solo il viaggio appena fatto.
  const fatti = dati.saldo ? aperti : aperti.slice(0, 1);
  for (const m of fatti) ricorda(m);
  if (fatti.length) {
    await client.query(
      `UPDATE ritiri SET stato = 'Fatto', data_fatto = $2, aggiornato_il = now() WHERE id = ANY($1)`,
      [fatti.map((m) => m.id), dataOggiRoma()],
    );
  }

  if (dati.saldo) {
    // Tutto rientrato: una Consegna mai partita non ha più senso.
    if (dati.tipo === "rientro") {
      const { rows } = await client.query(
        `SELECT * FROM ritiri WHERE giro_id = $1 AND tipo_movimento = 'Consegna' AND stato = 'Da Fare' AND archiviato = false FOR UPDATE`,
        [giro.id],
      );
      for (const m of rows) ricorda(m);
      if (rows.length) {
        await client.query(`UPDATE ritiri SET archiviato = true, aggiornato_il = now() WHERE id = ANY($1)`, [rows.map((m) => m.id)]);
      }
    }
  } else if (aperti.length > 1) {
    if (dati.previsto) {
      ricorda(aperti[1]);
      await client.query(`UPDATE ritiri SET data_trasporto = $2, aggiornato_il = now() WHERE id = $1`, [aperti[1].id, dati.previsto]);
    }
  } else {
    const prima = fatti[0];
    const { rows } = await client.query(
      `INSERT INTO ritiri (id, descrizione, tipo_movimento, data_trasporto, scheda_id, fornitore_id, rilavorazione_id, commessa_id, giro_id, trasporto)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [descrizioneSaldo(dati.tipo, giro.ordine, await nomeScheda(client, giro.scheda_id), dati.manca), tipo, dati.previsto || null,
        prima ? prima.scheda_id : giro.scheda_id, giro.fornitore_id, prima?.rilavorazione_id ?? null,
        prima?.commessa_id ?? null, giro.id, prima?.trasporto ?? "Modar"],
    );
    effetti.creato = rows[0].id as string;
  }

  const chiude = effetti.giroDopo === "Rientrato";
  await client.query(
    `UPDATE schede_giri SET stato = $2,
       data_uscita = CASE WHEN $3 THEN COALESCE(data_uscita, $4::date) ELSE data_uscita END,
       data_rientro_effettiva = CASE WHEN $5 THEN COALESCE(data_rientro_effettiva, $4::date) ELSE data_rientro_effettiva END,
       data_rientro_prevista = COALESCE($6::date, data_rientro_prevista),
       aggiornato_il = now()
     WHERE id = $1`,
    [giro.id, effetti.giroDopo, dati.tipo === "uscita", dataOggiRoma(), chiude,
      dati.tipo === "rientro" && !dati.saldo ? dati.previsto || null : null],
  );
  await sincronizzaRiepilogo(client, giro.scheda_id);

  // Finché manca qualcosa la scheda è "In lavorazione Esterna"; a saldo torna interna, a meno che
  // un altro giro sia ancora fuori. Schede chiuse o in attesa di rilavorazione restano come sono.
  const { rows } = await client.query(`SELECT stato, stato_prod_esterna FROM schede WHERE id = $1 FOR UPDATE`, [giro.scheda_id]);
  const { stato, stato_prod_esterna } = rows[0];
  let nuovo: string | null = null;
  if (chiude) {
    if (stato === "In lavorazione Esterna" && stato_prod_esterna !== "In Lavorazione") nuovo = "In lavorazione";
  } else if (!["In lavorazione Esterna", "Completato", "Annullata", "In Attesa Rilavorazione"].includes(stato)) {
    nuovo = "In lavorazione Esterna";
  }
  if (nuovo) {
    await client.query(`UPDATE schede SET stato = $2, aggiornato_il = now() WHERE id = $1`, [giro.scheda_id, nuovo]);
    effetti.scheda = { prima: stato, dopo: nuovo };
  }
  return effetti;
}

// Riporta movimenti, giro e scheda a com'erano prima della riga. Rifiuta se nel frattempo qualcun
// altro ha portato avanti le cose: meglio fermarsi che cancellare lavoro vero.
async function annulla(client: PoolClient, giro: GiroBase, effetti: Effetti): Promise<void> {
  if (giro.stato !== effetti.giroDopo) {
    throw new PassaggioNonAmmesso(`Il giro è cambiato dopo questa riga (ora è "${giro.stato || "senza stato"}"): non si può annullare.`);
  }
  if (effetti.creato) {
    const { rows } = await client.query(`SELECT stato FROM ritiri WHERE id = $1 FOR UPDATE`, [effetti.creato]);
    if (rows[0]?.stato === "Fatto") {
      throw new PassaggioNonAmmesso("Il movimento di saldo è già segnato Fatto in Ritiri e Consegne: non si può annullare.");
    }
    await client.query(`UPDATE ritiri SET archiviato = true, aggiornato_il = now() WHERE id = $1`, [effetti.creato]);
  }
  for (const m of effetti.movimenti) {
    await client.query(
      `UPDATE ritiri SET stato = $2, data_fatto = $3, data_trasporto = $4, archiviato = $5, aggiornato_il = now() WHERE id = $1`,
      [m.id, m.stato, m.dataFatto, m.dataTrasporto, m.archiviato],
    );
  }
  const g = effetti.giro;
  await client.query(
    `UPDATE schede_giri SET stato = $2, data_uscita = $3, data_rientro_prevista = $4, data_rientro_effettiva = $5, aggiornato_il = now()
     WHERE id = $1`,
    [giro.id, g.stato, g.dataUscita, g.dataRientroPrevista, g.dataRientroEffettiva],
  );
  await sincronizzaRiepilogo(client, giro.scheda_id);
  if (effetti.scheda) {
    await client.query(`UPDATE schede SET stato = $3, aggiornato_il = now() WHERE id = $1 AND stato = $2`,
      [giro.scheda_id, effetti.scheda.dopo, effetti.scheda.prima]);
  }
}

export async function registraPassaggio(giroId: string, dati: NuovoPassaggioInput, autore: string, movimentoId?: string | null): Promise<string> {
  return inTransazione(async (client) => {
    const giro = await bloccaGiro(client, giroId);
    const effetti = await applica(client, giro, dati, null, movimentoId);
    const { rows } = await client.query(
      `INSERT INTO schede_giri_registro (giro_id, tipo, saldo, testo, manca, previsto, autore, effetti)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [giroId, dati.tipo, dati.saldo, dati.testo, dati.saldo ? "" : dati.manca, dati.saldo ? null : dati.previsto || null, autore, effetti],
    );
    return rows[0].id as string;
  });
}

async function leggiRiga(client: PoolClient, giroId: string, rigaId: string) {
  const { rows } = await client.query(
    `SELECT r.*, NOT EXISTS (SELECT 1 FROM schede_giri_registro x WHERE x.giro_id = r.giro_id AND x.creato_il > r.creato_il) AS ultima
     FROM schede_giri_registro r WHERE r.id = $1 AND r.giro_id = $2`,
    [rigaId, giroId],
  );
  if (!rows[0]) throw new PassaggioNonAmmesso("Riga non trovata");
  return rows[0];
}

async function togliFoto(client: PoolClient, rigaId: string, ids: string[] | null): Promise<string[]> {
  const { rows } = await client.query(
    `DELETE FROM schede_giri_foto WHERE registro_id = $1 AND ($2::uuid[] IS NULL OR id = ANY($2::uuid[])) RETURNING drive_file_id`,
    [rigaId, ids],
  );
  return rows.map((r) => r.drive_file_id as string);
}

async function pulisciDrive(files: string[]): Promise<void> {
  for (const id of files) {
    try {
      await deleteDriveFile(id);
    } catch (e) {
      console.error("[registro giro] pulizia Drive fallita:", (e as Error).message);
    }
  }
}

// Testo, cosa manca e foto si correggono su qualsiasi riga. Parziale/saldo e data prevista solo
// sull'ultima: cambiano movimenti e giro, quindi la riga si annulla e si riapplica.
export async function modificaPassaggio(giroId: string, rigaId: string, dati: ModificaPassaggioInput): Promise<void> {
  const files = await inTransazione(async (client) => {
    const giro = await bloccaGiro(client, giroId);
    const riga = await leggiRiga(client, giroId, rigaId);
    const manca = dati.saldo ? "" : dati.manca;
    const previsto = dati.saldo ? null : dati.previsto || null;
    const rifare = dati.saldo !== riga.saldo || previsto !== (riga.previsto ? dateToStr(riga.previsto) : null);
    let effetti = riga.effetti as Effetti;
    if (rifare) {
      if (!riga.ultima) throw new PassaggioNonAmmesso("Parziale/saldo e data prevista si cambiano solo sull'ultima riga");
      await annulla(client, giro, effetti);
      effetti = await applica(client, await bloccaGiro(client, giroId), { ...dati, tipo: riga.tipo, manca, previsto }, rigaId,
        effetti.movimenti[0]?.id);
    } else if (manca !== riga.manca && effetti.creato) {
      await client.query(
        `UPDATE ritiri SET descrizione = $2, aggiornato_il = now() WHERE id = $1 AND stato <> 'Fatto'`,
        [effetti.creato, descrizioneSaldo(riga.tipo, giro.ordine, await nomeScheda(client, giro.scheda_id), manca)],
      );
    }
    await client.query(
      `UPDATE schede_giri_registro SET saldo = $2, testo = $3, manca = $4, previsto = $5, effetti = $6 WHERE id = $1`,
      [rigaId, dati.saldo, dati.testo, manca, previsto, effetti],
    );
    return dati.fotoDaEliminare.length ? togliFoto(client, rigaId, dati.fotoDaEliminare) : [];
  });
  await pulisciDrive(files);
}

// Solo l'ultima riga: le precedenti hanno altre righe costruite sopra.
export async function eliminaPassaggio(giroId: string, rigaId: string): Promise<void> {
  const files = await inTransazione(async (client) => {
    const giro = await bloccaGiro(client, giroId);
    const riga = await leggiRiga(client, giroId, rigaId);
    if (!riga.ultima) throw new PassaggioNonAmmesso("Si può eliminare solo l'ultima riga: elimina prima quelle successive");
    await annulla(client, giro, riga.effetti as Effetti);
    const tolte = await togliFoto(client, rigaId, null);
    await client.query(`DELETE FROM schede_giri_registro WHERE id = $1`, [rigaId]);
    return tolte;
  });
  await pulisciDrive(files);
}

// Cosa manca per le schede indicate (con `figlie` anche per le loro sottoschede), oppure per i giri
// che si chiuderebbero segnando Fatto i Ritiri indicati. Alimenta l'avviso prima di chiudere.
export async function getMancanti(filtro: { schedaIds?: string[]; figlie?: boolean; ritiroIds?: string[] }): Promise<MancanteScheda[]> {
  const { schedaIds = [], figlie = false, ritiroIds = [] } = filtro;
  const { rows } = await pool.query(
    `SELECT s.odp, s.numero_scheda, p.manca_uscita, p.manca_rientro
     FROM schede_giri_parziali p JOIN schede s ON s.id = p.scheda_id
     WHERE s.archiviata = false AND (
       s.id = ANY($1::uuid[]) OR ($2 AND s.parent_id = ANY($1::uuid[]))
       OR p.giro_id IN (SELECT giro_id FROM ritiri WHERE id = ANY($3::uuid[]) AND tipo_movimento = 'Ritiro' AND stato <> 'Fatto'))
     ORDER BY s.odp, s.numero_scheda`,
    [schedaIds, figlie, ritiroIds],
  );
  return rows.map((r) => ({
    nome: [r.odp, r.numero_scheda].filter(Boolean).join(" · "),
    mancaUscita: r.manca_uscita,
    mancaRientro: r.manca_rientro,
  }));
}
