import { logOperation } from "./audit";
import { pool, dateToStr } from "./db";
import { dataOggiRoma } from "./oraLocale";
import type { Scheda, SchedaUpdate, OdpAttivo } from "./types";
import { STATI_CHIUSI_ODP } from "./types";
import { codiciSpecialiPerCommessa, ODP_SPECIALI } from "./attivitaSpecialiCommessa";
import { getCommesse, getCommessaFolderId, setCommessaFolderId } from "./commesseRepository";
import { generaFasiPerScheda } from "./schedeFasiRepository";
import { applicaDatiEsterniAlGiroAttivo, chiudiGiriAlCompletamento, impostaStatoGiro } from "./giriRepository";
import { ricalcolaPiano } from "./apsSchedulerRepository";
import {
  getOrCreateCommessaFolder, getOrCreateSchedaFolder, getOrCreateAllegatiFolder,
  uploadPdfAllegato as driveUploadPdfAllegato,
  uploadOrdineFornitore as driveUploadOrdineFornitore,
  uploadCopertina as driveUploadCopertina,
  uploadFoto as driveUploadFoto,
  uploadAllegato as driveUploadAllegato,
  deleteDriveFile,
  downloadDriveFile,
} from "./googleDriveSchede";

const SELECT = `
  SELECT s.*,
    c.numero_commessa AS commessa_nr,
    c.brand_id AS brand_id,
    CASE WHEN c.id IS NOT NULL THEN c.numero_commessa || ' ' || c.cliente || ' - ' || c.localita ELSE '' END AS cliente_info,
    COALESCE(a.nome_arredo, '') AS area_label,
    COALESCE(f.nome, '') AS fornitore_nome,
    EXISTS (SELECT 1 FROM schede_giri_parziali p WHERE p.scheda_id = s.id AND p.manca_rientro IS NOT NULL) AS parte_in_sede,
    EXISTS (SELECT 1 FROM schede_giri_parziali p WHERE p.scheda_id = s.id AND p.manca_uscita IS NOT NULL) AS uscita_parziale
  FROM schede s
  LEFT JOIN commesse c ON c.id = s.commessa_id
  LEFT JOIN aree a ON a.id = s.area_id
  LEFT JOIN fornitori f ON f.id = s.fornitore_id
`;

function driveFileUrl(fileId: string): string {
  return `/api/drive-file/${fileId}`;
}
function legacyFileUrl(schedaId: string, prop: string, index: number): string {
  return `/api/files/${schedaId}?prop=${encodeURIComponent(prop)}&index=${index}`;
}

async function caricaAllegati(schedeIds: string[]) {
  if (schedeIds.length === 0) {
    return { pdfMap: new Map(), ofMap: new Map(), fotoMap: new Map(), alMap: new Map() };
  }
  const [pdf, of_, foto, al] = await Promise.all([
    pool.query(`SELECT * FROM scheda_pdf_allegato WHERE scheda_id = ANY($1) ORDER BY scheda_id, ordine`, [schedeIds]),
    pool.query(`SELECT * FROM scheda_ordine_fornitore WHERE scheda_id = ANY($1) ORDER BY scheda_id, ordine`, [schedeIds]),
    pool.query(`SELECT * FROM scheda_foto WHERE scheda_id = ANY($1) ORDER BY scheda_id, ordine`, [schedeIds]),
    pool.query(`SELECT * FROM scheda_allegato WHERE scheda_id = ANY($1) ORDER BY scheda_id, ordine`, [schedeIds]),
  ]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const group = (rows: any[]) => {
    const map = new Map<string, typeof rows>();
    for (const r of rows) {
      const arr = map.get(r.scheda_id) ?? [];
      arr.push(r);
      map.set(r.scheda_id, arr);
    }
    return map;
  };
  return { pdfMap: group(pdf.rows), ofMap: group(of_.rows), fotoMap: group(foto.rows), alMap: group(al.rows) };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRow(r: any, allegati: Awaited<ReturnType<typeof caricaAllegati>>): Scheda {
  const pdfRows = allegati.pdfMap.get(r.id) ?? [];
  const ofRows = allegati.ofMap.get(r.id) ?? [];
  const fotoRows = allegati.fotoMap.get(r.id) ?? [];
  const alRows = allegati.alMap.get(r.id) ?? [];

  const pdfAllegato = pdfRows.length > 0
    ? pdfRows.map((f: { id: string; drive_file_id: string; nome: string }) => ({ id: f.id, name: f.nome || "PDF Allegato", url: driveFileUrl(f.drive_file_id) }))
    : Array.from({ length: r.legacy_pdf_allegato_count ?? 0 }, (_, i) => ({ id: null, name: "PDF Allegato", url: legacyFileUrl(r.id, "PDF Allegato", i) }));

  const pdfOrdineFornitore = ofRows.length > 0
    ? ofRows.map((f: { id: string; drive_file_id: string; nome: string }) => ({ id: f.id, name: f.nome || "Ordine Fornitore", url: driveFileUrl(f.drive_file_id) }))
    : Array.from({ length: r.legacy_ordine_fornitore_count ?? 0 }, (_, i) => ({ id: null, name: "Ordine Fornitore", url: legacyFileUrl(r.id, "Ordine Fornitore", i) }));

  const foto = fotoRows.length > 0
    ? fotoRows.map((f: { id: string; drive_file_id: string }) => ({ id: f.id, name: "Foto", url: driveFileUrl(f.drive_file_id) }))
    : Array.from({ length: r.legacy_foto_count ?? 0 }, (_, i) => ({ id: null, name: "Foto", url: legacyFileUrl(r.id, "Foto", i) }));

  const copertina = r.copertina_drive_id
    ? driveFileUrl(r.copertina_drive_id)
    : (r.legacy_copertina ? legacyFileUrl(r.id, "Copertina", 0) : null);

  const allegatiVari = alRows.map((f: { id: string; drive_file_id: string; nome: string }) =>
    ({ id: f.id, name: f.nome || "Allegato", url: driveFileUrl(f.drive_file_id) }));

  return {
    id: r.id,
    odp: r.odp,
    clienteInfo: r.cliente_info ?? "",
    numeroScheda: r.numero_scheda,
    descrizioneFasi: r.descrizione_fasi,
    codiceArticolo: r.codice_articolo,
    posizione: r.posizione,
    quantita: r.quantita != null ? Number(r.quantita) : null,
    tipologia: r.tipologia,
    statoProduzione: r.stato,
    faseCorrente: r.fase_corrente,
    dataSchedaRicevuta: r.data_scheda_ricevuta ? dateToStr(r.data_scheda_ricevuta) : null,
    dataProduzionePrevista: r.data_produzione_prevista ? dateToStr(r.data_produzione_prevista) : null,
    dataProduzioneEffettiva: r.data_produzione_effettiva ? dateToStr(r.data_produzione_effettiva) : null,
    pdfAllegato,
    foto,
    allegati: allegatiVari,
    produzioneEsterna: r.produzione_esterna,
    statoProdEsterna: r.stato_prod_esterna,
    parteInSede: r.parte_in_sede,
    uscitaParziale: r.uscita_parziale,
    fornitore: r.fornitore_nome ?? "",
    fornitoreId: r.fornitore_id,
    ordineFornitore: "",
    pdfOrdineFornitore,
    dataRientroPrevista: r.data_rientro_prevista ? dateToStr(r.data_rientro_prevista) : null,
    dataUscitaMateriale: r.data_uscita_materiale ? dateToStr(r.data_uscita_materiale) : null,
    dataRientroEffettiva: r.data_rientro_effettiva ? dateToStr(r.data_rientro_effettiva) : null,
    copertina,
    note: r.descrizione_fasi,
    commessaId: r.commessa_id,
    commessaNr: r.commessa_nr ?? "",
    brandId: r.brand_id ?? null,
    areaId: r.area_id,
    offertaRigaId: r.offerta_riga_id ?? null,
    areaLabel: r.area_label ?? "",
    parentId: r.parent_id,
    notionUrl: "",
    kitFerramenta: r.kit_ferramenta,
    noteStato: r.note_stato,
    priorita: r.priorita,
    schedaVerniciaturaId: r.scheda_verniciatura_id,
    oreManodoperaPreviste: r.ore_manodopera_previste != null ? Number(r.ore_manodopera_previste) : null,
  };
}

async function mapRows(rows: unknown[]): Promise<Scheda[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ids = (rows as any[]).map(r => r.id);
  const allegati = await caricaAllegati(ids);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (rows as any[]).map(r => mapRow(r, allegati));
}

export async function getSchede(): Promise<Scheda[]> {
  const { rows } = await pool.query(`${SELECT} WHERE s.tipologia = 'Scheda' AND s.archiviata = false ORDER BY s.odp DESC`);
  return mapRows(rows);
}

// ODP "avviati" (non chiusi) — usata da Kit Ferramenta e Fogli di scarico
export async function getSchedeOdpAvviate(): Promise<Scheda[]> {
  const schede = await getSchede();
  return schede.filter(s => !STATI_CHIUSI_ODP.includes(s.statoProduzione) && !!s.odp);
}

export async function getSottoschede(): Promise<Scheda[]> {
  const { rows } = await pool.query(`${SELECT} WHERE s.tipologia <> 'Scheda' AND s.archiviata = false`);
  return mapRows(rows);
}

export async function getSchedaById(id: string): Promise<Scheda> {
  const { rows } = await pool.query(`${SELECT} WHERE s.id = $1`, [id]);
  if (rows.length === 0) throw new Error(`Scheda non trovata: ${id}`);
  return (await mapRows(rows))[0];
}

// Schede nell'ordine degli id passati (es. la vista filtrata di /schede); gli id inesistenti sono ignorati.
export async function getSchedeByIds(ids: string[]): Promise<Scheda[]> {
  if (ids.length === 0) return [];
  const { rows } = await pool.query(`${SELECT} WHERE s.id = ANY($1)`, [ids]);
  const byId = new Map((await mapRows(rows)).map((s) => [s.id, s]));
  return ids.map((id) => byId.get(id)).filter((s): s is Scheda => !!s);
}

// Sottoschede e rilavorazioni dirette di una scheda (pagina piena), le più vecchie prima.
export async function getSchedeFiglie(parentId: string): Promise<Scheda[]> {
  const { rows } = await pool.query(`${SELECT} WHERE s.parent_id = $1 AND s.archiviata = false ORDER BY s.creato_il`, [parentId]);
  return mapRows(rows);
}

export async function getSchedeByArea(areaId: string): Promise<Scheda[]> {
  const { rows } = await pool.query(`${SELECT} WHERE s.area_id = $1 AND s.tipologia = 'Scheda' AND s.archiviata = false`, [areaId]);
  return mapRows(rows);
}

export async function getSchedeByCommessa(commessaId: string): Promise<Scheda[]> {
  const { rows } = await pool.query(`${SELECT} WHERE s.commessa_id = $1 AND s.tipologia = 'Scheda' AND s.archiviata = false`, [commessaId]);
  return mapRows(rows);
}

// Vista reverse per la tab "Verniciatura" della Scheda di Verniciatura: tutti gli ODP dove quella
// ricetta è stata effettivamente usata (nessun filtro su tipologia/archiviata — è una lista di
// audit/tracciabilità, non un elenco di lavoro attivo).
export async function getSchedeByVerniciaturaId(schedaVerniciaturaId: string): Promise<Scheda[]> {
  const { rows } = await pool.query(`${SELECT} WHERE s.scheda_verniciatura_id = $1 ORDER BY s.creato_il DESC`, [schedaVerniciaturaId]);
  return mapRows(rows);
}

// ODP attivi per l'autocomplete di Rilevamento Ore + codici speciali indiretti — stessa logica
// già in vigore su Notion (vedi notion.ts), solo su query SQL invece di full-table Notion.
export async function getOdpAttivi(): Promise<OdpAttivo[]> {
  const [schede, commesse] = await Promise.all([getSchede(), getCommesse()]);
  const statoCommessaById = new Map(commesse.map(c => [c.id, c.stato]));
  const specialiCommessa: OdpAttivo[] = commesse
    .filter(c => c.numeroCommessa && c.stato !== "Chiusa")
    .flatMap(c => codiciSpecialiPerCommessa(c.numeroCommessa, c.cliente).map(s => ({
      id: null,
      odp: s.odp,
      label: s.label,
      commessaNr: c.numeroCommessa,
      isSpeciale: true,
    })));

  const vistiOdp = new Set<string>();
  const attivi: OdpAttivo[] = [];
  for (const s of schede) {
    if (!s.odp || vistiOdp.has(s.odp)) continue;
    if (s.statoProduzione === "Annullata") continue;
    if (s.commessaId && statoCommessaById.get(s.commessaId) === "Chiusa") continue;
    vistiOdp.add(s.odp);
    attivi.push({
      id: s.id,
      odp: s.odp,
      label: s.clienteInfo ? `${s.odp} — ${s.clienteInfo}` : s.odp,
      numeroScheda: s.numeroScheda || undefined,
      clienteInfo: s.clienteInfo || undefined,
      codiceArticolo: s.codiceArticolo || undefined,
      commessaNr: s.commessaNr || undefined,
      copertina: s.copertina,
      pdfAllegato: s.pdfAllegato.map(({ name, url }) => ({ name, url })),
      isSpeciale: false,
      completato: s.statoProduzione === "Completato",
      esterno: s.statoProduzione === "In lavorazione Esterna" || s.produzioneEsterna,
    });
  }

  const speciali: OdpAttivo[] = ODP_SPECIALI.map(s => ({
    id: null,
    odp: s.prefix,
    label: `${s.prefix} — ${s.label}`,
    descrizione: "descrizione" in s ? s.descrizione : undefined,
    isSpeciale: true,
  }));
  return [...attivi, ...speciali, ...specialiCommessa];
}

// Usata da registraChiusuraOdp (standardRepartoRepository.ts) per risolvere il Codice Articolo di
// un ODP dato solo il testo — approssimazione già accettata: se più Schede condividono lo stesso
// ODP (padre + sottoschede), prende la prima trovata.
export async function getCodiceArticoloPerOdp(odp: string): Promise<string | null> {
  const { rows } = await pool.query(`SELECT codice_articolo FROM schede WHERE odp = $1 LIMIT 1`, [odp]);
  return rows[0]?.codice_articolo || null;
}

export async function getNextOdp(): Promise<string> {
  const year = new Date().getFullYear().toString().slice(2);
  const prefix = `MP${year}-`;
  const { rows } = await pool.query(
    `SELECT odp FROM schede WHERE tipologia = 'Scheda' AND odp LIKE $1 ORDER BY odp DESC LIMIT 1`,
    [`${prefix}%`],
  );
  const maxNum = rows[0] ? parseInt(rows[0].odp.slice(prefix.length), 10) || 0 : 0;
  return `${prefix}${String(maxNum + 1).padStart(3, "0")}`;
}

export async function getNextRilavorazioneOdp(_parentId: string, parentOdp: string): Promise<string> {
  const prefix = `${parentOdp}/R`;
  const { rows } = await pool.query(
    `SELECT odp FROM schede WHERE tipologia = 'Rilavorazione' AND odp LIKE $1`,
    [`${prefix}%`],
  );
  const maxN = rows.reduce((max: number, r: { odp: string }) => {
    const m = r.odp.match(/\/R(\d+)$/);
    return m ? Math.max(max, parseInt(m[1], 10)) : max;
  }, 0);
  return `${parentOdp}/R${String(maxN + 1).padStart(2, "0")}`;
}

export async function createSchedaPage({
  numeroScheda, commessaId, odp, tipologia = "Scheda", stato, codiceArticolo, posizione,
  fornitoreId, quantita, dataProduzionePrevista, dataSchedaRicevuta, produzioneEsterna,
  dataRientroPrevista, note, parentId, areaId, offertaRigaId, qrCodice,
  pdfBuffer, pdfFilename, thumbnailBuffer, thumbnailFilename,
}: {
  numeroScheda: string;
  commessaId: string | null;
  odp: string;
  tipologia?: string;
  stato?: string;
  codiceArticolo?: string | null;
  posizione?: string | null;
  fornitore?: string | null; // ignorato: "Nome Fornitore" era una rollup non scrivibile su Notion, il nome si legge dalla FK fornitoreId
  fornitoreId?: string | null;
  quantita?: number | null;
  dataProduzionePrevista?: string | null;
  dataSchedaRicevuta?: string | null;
  produzioneEsterna?: boolean;
  dataRientroPrevista?: string | null;
  note?: string | null;
  parentId?: string | null;
  areaId?: string | null;
  offertaRigaId?: string | null;
  qrCodice?: string | null; // codice del QR già timbrato sul PDF allegato (vedi schedaQrRepository)
  pdfBuffer?: Buffer;
  pdfFilename?: string;
  thumbnailBuffer?: Buffer;
  thumbnailFilename?: string;
}): Promise<Scheda> {
  const { rows } = await pool.query(
    `INSERT INTO schede (id, numero_scheda, commessa_id, odp, tipologia, stato, codice_articolo, posizione,
       fornitore_id, quantita, data_produzione_prevista, data_scheda_ricevuta, produzione_esterna,
       data_rientro_prevista, descrizione_fasi, parent_id, area_id, qr_codice, offerta_riga_id)
     VALUES (gen_random_uuid(), $1,$2,$3,$4,COALESCE($5,'Da Iniziare'),$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
     RETURNING id`,
    [
      numeroScheda, commessaId, odp, tipologia, stato || null, codiceArticolo || "", posizione || "",
      fornitoreId || null, quantita ?? null, dataProduzionePrevista || null, dataSchedaRicevuta || null,
      produzioneEsterna ?? false, dataRientroPrevista || null, note || "", parentId || null, areaId || null,
      qrCodice || null, offertaRigaId || null,
    ],
  );
  const id = rows[0].id as string;

  // Fornitore e rientro previsto dati alla creazione sono il primo giro esterno della scheda. Una
  // scheda che nasce già "In lavorazione Esterna" (import PDF con fornitore, rilavorazioni) ha il
  // giro anche senza altri dati, e parte da "Da Ordinare" (scelto dall'utente 2026-10-20).
  const nascEsterna = stato === "In lavorazione Esterna";
  if (fornitoreId || dataRientroPrevista || nascEsterna) {
    await applicaDatiEsterniAlGiroAttivo(id, {
      fornitoreId: fornitoreId || null,
      dataRientroPrevista: dataRientroPrevista || null,
      statoProdEsterna: nascEsterna ? "Da Ordinare" : undefined,
    });
  }

  if (pdfBuffer && pdfFilename) {
    const folderId = await resolveSchedaFolder(id);
    const uploaded = await driveUploadPdfAllegato(folderId, pdfBuffer, pdfFilename);
    await pool.query(
      `INSERT INTO scheda_pdf_allegato (scheda_id, drive_file_id, nome, ordine) VALUES ($1,$2,$3,0)`,
      [id, uploaded.id, pdfFilename],
    );
  }
  if (thumbnailBuffer && thumbnailFilename) {
    const folderId = await resolveSchedaFolder(id);
    const mimeType = thumbnailFilename.endsWith(".png") ? "image/png" : "image/jpeg";
    const uploaded = await driveUploadCopertina(folderId, thumbnailBuffer, mimeType);
    await pool.query(`UPDATE schede SET copertina_drive_id = $1 WHERE id = $2`, [uploaded.id, id]);
  }

  const scheda = await getSchedaById(id);
  generaFasiSeApplicabile(scheda);
  return scheda;
}

// Fire-and-forget, non deve mai far fallire la creazione/modifica della Scheda: la
// generazione fasi APS è idempotente (generaFasiPerScheda no-op se già presenti) e può
// essere ritentata via il selettore manuale in UI se qualcosa va storto qui. Se la generazione
// produce fasi nuove, il piano si ricalcola da solo (Fase 5, trigger "nuovo ODP").
function generaFasiSeApplicabile(scheda: Scheda): void {
  if (scheda.tipologia === "Scheda" && scheda.codiceArticolo) {
    generaFasiPerScheda(scheda.id)
      .then((risultato) => {
        if (risultato.generato) void ricalcolaPiano();
      })
      .catch((e) => {
        console.error("[schede] generazione fasi APS fallita:", e instanceof Error ? e.message : String(e));
      });
  }
}

export async function updateScheda(id: string, data: SchedaUpdate): Promise<Scheda> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let i = 1;

  // ODP/Numero Scheda: correzione di un inserimento errato/doppio (es. numero digitato male alla
  // creazione). L'ODP è usato come chiave testuale da ore_registrate/storico_consuntivo_articolo
  // (vedi schema_ore.sql) — rinominarlo qui NON aggiorna lo storico già collegato al vecchio
  // codice, per questo il form mostra un avviso esplicito prima di salvare.
  if (data.odp !== undefined) { sets.push(`odp = $${i++}`); values.push(data.odp); }
  if (data.numeroScheda !== undefined) { sets.push(`numero_scheda = $${i++}`); values.push(data.numeroScheda); }
  // Cambio Commessa (correzione inserimento su commessa sbagliata): il chiamante deve anche
  // passare areaId (tipicamente null) nella stessa chiamata — un'Area appartiene a una singola
  // Commessa, lasciarla appesa alla vecchia commessa produrrebbe un riferimento incoerente.
  if (data.commessaId !== undefined) { sets.push(`commessa_id = $${i++}`); values.push(data.commessaId); }
  if (data.statoProduzione !== undefined) { sets.push(`stato = $${i++}`); values.push(data.statoProduzione); }
  if (data.dataProduzionePrevista !== undefined) { sets.push(`data_produzione_prevista = $${i++}`); values.push(data.dataProduzionePrevista); }
  // Data produzione effettiva (fine ciclo, base del KPI Lead Time). Regole:
  //  - stato finale "Completato": usa la data esplicita se c'è, altrimenti quella già salvata,
  //    altrimenti oggi. Il form di modifica rimanda sempre tutti i campi, quindi un salvataggio
  //    qualunque di una scheda già completata non deve spostarla;
  //  - esce da "Completato" (riapertura/rilavorazione): azzerata;
  //  - altrimenti non si tocca.
  let diventaCompletata = false;
  if (data.statoProduzione !== undefined || data.dataProduzioneEffettiva !== undefined) {
    const { rows: curRows } = await pool.query(`SELECT stato, data_produzione_effettiva FROM schede WHERE id = $1`, [id]);
    const cur = curRows[0];
    if (cur) {
      diventaCompletata = data.statoProduzione === "Completato" && cur.stato !== "Completato";
      const statoFinale = data.statoProduzione ?? cur.stato;
      let effettiva: string | null | undefined;
      if (statoFinale === "Completato") {
        effettiva = data.dataProduzioneEffettiva || (cur.data_produzione_effettiva ? dateToStr(cur.data_produzione_effettiva) : dataOggiRoma());
      } else if (cur.stato === "Completato" || data.dataProduzioneEffettiva !== undefined) {
        effettiva = null;
      }
      if (effettiva !== undefined) { sets.push(`data_produzione_effettiva = $${i++}`); values.push(effettiva); }
    }
  }
  // Il flag produzione_esterna non è più un campo editabile a sé: segue lo Stato Produzione.
  // Se questa chiamata porta lo stato a "In lavorazione Esterna" e nessuno ha già specificato
  // esplicitamente produzioneEsterna, lo forziamo a true — così la tab Fornitore Esterno si
  // sblocca automaticamente qualunque sia il form da cui è partito il cambio di stato.
  let produzioneEsterna = data.produzioneEsterna;
  if (produzioneEsterna === undefined && data.statoProduzione !== undefined) {
    if (data.statoProduzione === "In lavorazione Esterna") {
      produzioneEsterna = true;
    } else {
      // Stato in uscita da "In lavorazione Esterna": disattiva la tab Fornitore Esterno solo se
      // non ci sono ancora dati esterni compilati — altrimenti servono a mostrare lo storico
      // (es. dopo il rientro materiale, quando lo stato torna "In lavorazione" ma fornitore/date
      // restano visibili).
      const { rows: curRows } = await pool.query(
        `SELECT fornitore_id, stato_prod_esterna, data_uscita_materiale, data_rientro_prevista, data_rientro_effettiva
         FROM schede WHERE id = $1`,
        [id],
      );
      const cur = curRows[0];
      const fornitoreId = data.fornitoreId !== undefined ? data.fornitoreId : cur?.fornitore_id;
      const statoProdEsterna = data.statoProdEsterna !== undefined ? data.statoProdEsterna : cur?.stato_prod_esterna;
      const dataUscitaMateriale = data.dataUscitaMateriale !== undefined ? data.dataUscitaMateriale : cur?.data_uscita_materiale;
      const dataRientroPrevista = data.dataRientroPrevista !== undefined ? data.dataRientroPrevista : cur?.data_rientro_prevista;
      const dataRientroEffettiva = data.dataRientroEffettiva !== undefined ? data.dataRientroEffettiva : cur?.data_rientro_effettiva;
      const haDatiEsterni = !!fornitoreId || !!statoProdEsterna || !!dataUscitaMateriale || !!dataRientroPrevista || !!dataRientroEffettiva;
      if (!haDatiEsterni) produzioneEsterna = false;
    }
  }
  if (produzioneEsterna !== undefined) { sets.push(`produzione_esterna = $${i++}`); values.push(produzioneEsterna); }
  if (data.note !== undefined) { sets.push(`descrizione_fasi = $${i++}`); values.push(data.note); }
  if (data.codiceArticolo !== undefined) { sets.push(`codice_articolo = $${i++}`); values.push(data.codiceArticolo); }
  if (data.posizione !== undefined) { sets.push(`posizione = $${i++}`); values.push(data.posizione); }
  if (data.quantita !== undefined) { sets.push(`quantita = $${i++}`); values.push(data.quantita); }
  if (data.dataSchedaRicevuta !== undefined) { sets.push(`data_scheda_ricevuta = $${i++}`); values.push(data.dataSchedaRicevuta); }
  if (data.noteStato !== undefined) { sets.push(`note_stato = $${i++}`); values.push(data.noteStato); }
  if (data.areaId !== undefined) { sets.push(`area_id = $${i++}`); values.push(data.areaId); }
  if (data.offertaRigaId !== undefined) { sets.push(`offerta_riga_id = $${i++}`); values.push(data.offertaRigaId); }
  if (data.priorita !== undefined) { sets.push(`priorita = $${i++}`); values.push(data.priorita); }
  // fornitore (testo) ignorato: "Nome Fornitore" non era mai scrivibile nemmeno su Notion (rollup).
  // Fornitore, stato esterno e le tre date non si scrivono più direttamente su `schede`: sono il
  // riepilogo del giro attivo, quindi la modifica va sul giro (applicaDatiEsterniAlGiroAttivo
  // sotto) che poi li ricopia qui.
  if (data.oreManodoperaPreviste !== undefined) { sets.push(`ore_manodopera_previste = $${i++}`); values.push(data.oreManodoperaPreviste); }
  if (data.schedaVerniciaturaId !== undefined) { sets.push(`scheda_verniciatura_id = $${i++}`); values.push(data.schedaVerniciaturaId); }
  sets.push(`aggiornato_il = now()`);

  values.push(id);
  const { rows } = await pool.query(`UPDATE schede SET ${sets.join(", ")} WHERE id = $${i} RETURNING id`, values);
  if (rows.length === 0) throw new Error(`Scheda non trovata: ${id}`);
  await applicaDatiEsterniAlGiroAttivo(id, {
    fornitoreId: data.fornitoreId, statoProdEsterna: data.statoProdEsterna, dataUscitaMateriale: data.dataUscitaMateriale,
    dataRientroPrevista: data.dataRientroPrevista, dataRientroEffettiva: data.dataRientroEffettiva,
  });
  if (diventaCompletata) await chiudiGiriAlCompletamento([id]);
  const scheda = await getSchedaById(id);
  // Solo se questa chiamata ha toccato codice_articolo — non ha senso riverificare a ogni
  // modifica (es. una nota), generaFasiPerScheda è comunque idempotente da sola.
  if (data.codiceArticolo !== undefined) generaFasiSeApplicabile(scheda);
  // Cambio priorità (Fase 5, trigger "cambio priorità"): la coda dei reparti dipende
  // dall'ordinamento 4a, quindi il piano si ricalcola da solo.
  if (data.priorita !== undefined) void ricalcolaPiano();
  return scheda;
}

export async function updateSchedaStato(id: string, stato: string): Promise<void> {
  // Data produzione effettiva: al primo passaggio a "Completato" si imposta a oggi (una data già
  // presente, magari corretta a mano, non si sposta); uscendo da "Completato" si azzera. Nel SET
  // `stato` è ancora il valore precedente all'UPDATE.
  const { rows: prima } = await pool.query(`SELECT stato FROM schede WHERE id = $1`, [id]);
  await pool.query(
    `UPDATE schede SET
       data_produzione_effettiva = CASE
         WHEN $1::text = 'Completato' THEN COALESCE(data_produzione_effettiva, $3::date)
         WHEN stato = 'Completato' THEN NULL
         ELSE data_produzione_effettiva END,
       stato = $1::text, aggiornato_il = now()
     WHERE id = $2`,
    [stato, id, dataOggiRoma()],
  );
  if (stato === "Completato" && prima[0]?.stato !== "Completato") await chiudiGiriAlCompletamento([id]);
}

// Bottone admin "Completa tutte le sottoschede" — chiude in blocco le sottoschede/rilavorazioni
// figlie ancora aperte quando la scheda padre risulta già Completato. Ritorna gli id toccati,
// così il chiamante può loggarli uno per uno nell'audit.
export async function completaSottoschedeAperte(parentId: string): Promise<string[]> {
  const { rows } = await pool.query(
    `UPDATE schede SET stato = 'Completato', data_produzione_effettiva = COALESCE(data_produzione_effettiva, $2::date), aggiornato_il = now()
     WHERE parent_id = $1 AND stato NOT IN ('Completato', 'Annullata') AND archiviata = false
     RETURNING id`,
    [parentId, dataOggiRoma()],
  );
  const ids = rows.map((r) => r.id as string);
  await chiudiGiriAlCompletamento(ids);
  return ids;
}

// Stati che un movimento Fatto in Ritiri e Consegne non deve sovrascrivere.
const STATI_FERMI_MOVIMENTO = ["Completato", "Annullata", "In Attesa Rilavorazione"];

// Porta la scheda nello stato che corrisponde al movimento. Se è chiusa o in attesa di
// rilavorazione non la tocca e lascia un WARNING nel log del server e nell'audit log: il movimento
// risulta Fatto, qualcuno deve controllare perché la merce si è mossa.
async function statoSchedaDaMovimento(id: string, nuovo: "In lavorazione" | "In lavorazione Esterna", operatore: string): Promise<void> {
  const { rows } = await pool.query(`SELECT odp, stato FROM schede WHERE id = $1`, [id]);
  if (rows.length === 0 || rows[0].stato === nuovo) return;
  const { odp, stato } = rows[0];
  if (STATI_FERMI_MOVIMENTO.includes(stato)) {
    const warning = `Movimento Fatto su scheda "${stato}": stato non cambiato in "${nuovo}"`;
    console.warn(`[WARNING stato-scheda] ${odp || id} | ${operatore} | ${warning}`);
    void logOperation(operatore, "UPDATE", "scheda", id, { warning, odp });
    return;
  }
  await updateSchedaStato(id, nuovo);
}

// Ritiro → Fatto: materiale rientrato. Se un altro giro è ancora fuori la scheda resta esterna.
export async function updateSchedaRientrato(id: string, giroId: string | null | undefined, operatore: string): Promise<void> {
  if (giroId) await impostaStatoGiro(giroId, "Rientrato");
  else await applicaDatiEsterniAlGiroAttivo(id, { statoProdEsterna: "Rientrato" });
  const { rows } = await pool.query(`SELECT stato_prod_esterna FROM schede WHERE id = $1`, [id]);
  if (rows[0]?.stato_prod_esterna !== "In Lavorazione") await statoSchedaDaMovimento(id, "In lavorazione", operatore);
}

// Ritiro rilavorazione → Fatto: pezzo tornato fisicamente, in attesa di verifica
export async function updateRilavorazioneRientrata(id: string, giroId?: string | null): Promise<void> {
  if (giroId) await impostaStatoGiro(giroId, "Rientrato");
  else await applicaDatiEsterniAlGiroAttivo(id, { statoProdEsterna: "Rientrato" });
}

// Consegna → Fatto: materiale consegnato al fornitore, ora in lavorazione
export async function updateSchedaConsegnaFatta(id: string, giroId: string | null | undefined, operatore: string): Promise<void> {
  if (giroId) await impostaStatoGiro(giroId, "In Lavorazione");
  else await applicaDatiEsterniAlGiroAttivo(id, { statoProdEsterna: "In Lavorazione" });
  await statoSchedaDaMovimento(id, "In lavorazione Esterna", operatore);
}

export async function updateSchedaKitFerramenta(id: string, stato: "Si" | "No" | null): Promise<Scheda> {
  await pool.query(`UPDATE schede SET kit_ferramenta = $1, aggiornato_il = now() WHERE id = $2`, [stato ?? "", id]);
  return getSchedaById(id);
}

export async function updateSchedaKitFerramentaDescrizione(id: string, descrizione: string): Promise<void> {
  await pool.query(`UPDATE schede SET descrizione_kit_ferramenta = $1, aggiornato_il = now() WHERE id = $2`, [descrizione, id]);
}

// Soft-delete, stesso pattern già in uso su Notion: la riga resta recuperabile via getSchedaById
// (usata da Kit Ferramenta/Ritiri/Verifiche che referenziano l'id), sparisce solo dalle liste.
export async function archiveScheda(id: string): Promise<void> {
  await pool.query(`UPDATE schede SET archiviata = true, aggiornato_il = now() WHERE id = $1`, [id]);
}

// ── Drive: risoluzione cartella Commessa/MP ─────────────────────────────────────────────────────
// Esportata: riusata da ritiriRepository per le Foto dei Ritiri collegati a una Scheda, che
// finiscono nella stessa cartella MP invece di una struttura Drive separata.
export async function resolveSchedaFolder(schedaId: string): Promise<string> {
  const { rows } = await pool.query(
    `SELECT s.odp, s.commessa_id, c.numero_commessa, c.cliente, c.localita
     FROM schede s LEFT JOIN commesse c ON c.id = s.commessa_id
     WHERE s.id = $1`,
    [schedaId],
  );
  if (rows.length === 0) throw new Error(`Scheda non trovata: ${schedaId}`);
  const r = rows[0];

  let commessaFolderId: string | null = null;
  if (r.commessa_id) {
    commessaFolderId = await getCommessaFolderId(r.commessa_id);
    if (!commessaFolderId) {
      commessaFolderId = await getOrCreateCommessaFolder({ numeroCommessa: r.numero_commessa, cliente: r.cliente, localita: r.localita });
      await setCommessaFolderId(r.commessa_id, commessaFolderId);
    }
  }
  // Scheda senza Commessa collegata (raro): la cartella MP finisce direttamente nella root, per
  // non far fallire l'upload — meglio recuperabile a mano che perso.
  const parentFolderId = commessaFolderId ?? process.env.COMMESSE_DRIVE_FOLDER_ID!;
  return getOrCreateSchedaFolder(parentFolderId, r.odp);
}

// Niente regex qui: su data URL di file grandi (PDF multi-MB → decine di milioni di caratteri
// base64) un match con `.+$` può far esplodere lo stack di V8 ("Maximum call stack size
// exceeded") per il backtracking dell'engine su stringhe così lunghe. indexOf/slice sono O(n)
// senza backtracking e funzionano per qualunque dimensione.
export function decodeBase64File(base64: string): { buffer: Buffer; mimeType: string } {
  const marker = ";base64,";
  const markerIdx = base64.indexOf(marker);
  if (!base64.startsWith("data:") || markerIdx === -1) throw new Error("File non valido");
  const mimeType = base64.slice(5, markerIdx);
  const buffer = Buffer.from(base64.slice(markerIdx + marker.length), "base64");
  return { mimeType, buffer };
}

// drive_file_id del primo PDF Allegato di una Scheda (ordine più basso) — usato per allegare la
// prima pagina del disegno tecnico ad altre stampe (es. distinta Kit Ferramenta). null se la
// Scheda non ha alcun PDF Allegato su Drive (mai caricato, o ancora solo su storage legacy).
export async function getPrimoPdfAllegatoDriveFileId(schedaId: string): Promise<string | null> {
  const { rows } = await pool.query(
    `SELECT drive_file_id FROM scheda_pdf_allegato WHERE scheda_id = $1 ORDER BY ordine LIMIT 1`,
    [schedaId],
  );
  return rows[0]?.drive_file_id ?? null;
}

// PDF originale da annotare/verificare per una Scheda: le Schede create dopo la migrazione a
// Postgres hanno id = gen_random_uuid() (vedi createSchedaPage), quindi non corrispondono a
// nessuna pagina Notion reale — il fetch da Notion fallirebbe. Per queste si legge invece il primo
// PDF Allegato già su Drive. Ritorna null se la Scheda non ha alcun PDF Allegato su Drive: in quel
// caso il chiamante ricade sul vecchio fetch da Notion (Schede legacy, dove id == notion_page_id —
// deciso con l'utente 2026-08-30: non serve migrarle, stanno già completando).
export async function getPdfOriginaleDaDrive(schedaId: string): Promise<Buffer | null> {
  const driveFileId = await getPrimoPdfAllegatoDriveFileId(schedaId);
  return driveFileId ? downloadDriveFile(driveFileId) : null;
}

// ── File: PDF Allegato / Ordine Fornitore / Foto (liste additive) / Copertina (sostituisce) ────
export async function appendPdfAllegatoToScheda(schedaId: string, pdfBase64: string, filename: string): Promise<void> {
  const { buffer } = decodeBase64File(pdfBase64);
  const folderId = await resolveSchedaFolder(schedaId);
  const { rows } = await pool.query(`SELECT COALESCE(MAX(ordine), -1) + 1 AS next FROM scheda_pdf_allegato WHERE scheda_id = $1`, [schedaId]);
  const ordine = rows[0].next as number;
  const uploaded = await driveUploadPdfAllegato(folderId, buffer, filename);
  await pool.query(
    `INSERT INTO scheda_pdf_allegato (scheda_id, drive_file_id, nome, ordine) VALUES ($1,$2,$3,$4)`,
    [schedaId, uploaded.id, filename, ordine],
  );
}

export async function appendOrdineFornitoreToScheda(schedaId: string, pdfBase64: string, filename: string): Promise<void> {
  const { buffer } = decodeBase64File(pdfBase64);
  const folderId = await resolveSchedaFolder(schedaId);
  const { rows } = await pool.query(`SELECT COALESCE(MAX(ordine), -1) + 1 AS next FROM scheda_ordine_fornitore WHERE scheda_id = $1`, [schedaId]);
  const ordine = rows[0].next as number;
  const uploaded = await driveUploadOrdineFornitore(folderId, buffer, filename);
  await pool.query(
    `INSERT INTO scheda_ordine_fornitore (scheda_id, drive_file_id, nome, ordine) VALUES ($1,$2,$3,$4)`,
    [schedaId, uploaded.id, filename, ordine],
  );
}

export async function appendFotoToPage(schedaId: string, fotoBase64Array: string[]): Promise<void> {
  if (!fotoBase64Array.length) return;
  const folderId = await resolveSchedaFolder(schedaId);
  const { rows } = await pool.query(`SELECT COALESCE(MAX(ordine), -1) + 1 AS next FROM scheda_foto WHERE scheda_id = $1`, [schedaId]);
  let ordine = rows[0].next as number;

  for (const base64 of fotoBase64Array) {
    let decoded: { buffer: Buffer; mimeType: string };
    try {
      decoded = decodeBase64File(base64);
    } catch {
      continue;
    }
    const { mimeType, buffer } = decoded;
    const uploaded = await driveUploadFoto(folderId, buffer, ordine, mimeType);
    await pool.query(`INSERT INTO scheda_foto (scheda_id, drive_file_id, ordine) VALUES ($1,$2,$3)`, [schedaId, uploaded.id, ordine]);
    ordine++;
  }
}

// Allegato generico (file vari, qualsiasi tipo): a differenza di PDF Allegato/Ordine
// Fornitore/Foto finisce nella sottocartella Allegati/ dentro la cartella ODP, non direttamente
// dentro la cartella ODP — mantiene il nome file originale, non un nome fisso per tipo.
export async function appendAllegatoToScheda(schedaId: string, fileBase64: string, filename: string): Promise<void> {
  const { buffer, mimeType } = decodeBase64File(fileBase64);
  const schedaFolderId = await resolveSchedaFolder(schedaId);
  const folderId = await getOrCreateAllegatiFolder(schedaFolderId);
  const { rows } = await pool.query(`SELECT COALESCE(MAX(ordine), -1) + 1 AS next FROM scheda_allegato WHERE scheda_id = $1`, [schedaId]);
  const ordine = rows[0].next as number;
  const uploaded = await driveUploadAllegato(folderId, buffer, filename, mimeType);
  await pool.query(
    `INSERT INTO scheda_allegato (scheda_id, drive_file_id, nome, ordine) VALUES ($1,$2,$3,$4)`,
    [schedaId, uploaded.id, filename, ordine],
  );
}

// Sostituisce (non aggiunge) la Copertina — è un'immagine di anteprima singola, non un elenco.
export async function updateCopertinaScheda(schedaId: string, imageBase64: string, filename: string): Promise<void> {
  const { buffer, mimeType } = decodeBase64File(imageBase64);
  void filename;
  const folderId = await resolveSchedaFolder(schedaId);
  const uploaded = await driveUploadCopertina(folderId, buffer, mimeType);
  await pool.query(`UPDATE schede SET copertina_drive_id = $1, aggiornato_il = now() WHERE id = $2`, [uploaded.id, schedaId]);
}

// ── Rimozione file: elimina la riga e il file su Drive. Sui file legacy (mai migrati su Drive,
// riconoscibili dall'assenza di riga in queste tabelle) non c'è nulla da eliminare qui: restano
// raggiungibili solo tramite il proxy /api/files finché non vengono ricaricati.
export async function removePdfAllegatoFromScheda(schedaId: string, rowId: string): Promise<void> {
  const { rows } = await pool.query(
    `DELETE FROM scheda_pdf_allegato WHERE id = $1 AND scheda_id = $2 RETURNING drive_file_id`,
    [rowId, schedaId],
  );
  if (rows.length === 0) throw new Error("Allegato non trovato");
  try {
    await deleteDriveFile(rows[0].drive_file_id);
  } catch (e) {
    console.error("[removePdfAllegatoFromScheda] pulizia Drive fallita:", (e as Error).message);
  }
}

export async function removeOrdineFornitoreFromScheda(schedaId: string, rowId: string): Promise<void> {
  const { rows } = await pool.query(
    `DELETE FROM scheda_ordine_fornitore WHERE id = $1 AND scheda_id = $2 RETURNING drive_file_id`,
    [rowId, schedaId],
  );
  if (rows.length === 0) throw new Error("Allegato non trovato");
  try {
    await deleteDriveFile(rows[0].drive_file_id);
  } catch (e) {
    console.error("[removeOrdineFornitoreFromScheda] pulizia Drive fallita:", (e as Error).message);
  }
}

export async function removeFotoFromScheda(schedaId: string, rowId: string): Promise<void> {
  const { rows } = await pool.query(
    `DELETE FROM scheda_foto WHERE id = $1 AND scheda_id = $2 RETURNING drive_file_id`,
    [rowId, schedaId],
  );
  if (rows.length === 0) throw new Error("Foto non trovata");
  try {
    await deleteDriveFile(rows[0].drive_file_id);
  } catch (e) {
    console.error("[removeFotoFromScheda] pulizia Drive fallita:", (e as Error).message);
  }
}

export async function removeAllegatoFromScheda(schedaId: string, rowId: string): Promise<void> {
  const { rows } = await pool.query(
    `DELETE FROM scheda_allegato WHERE id = $1 AND scheda_id = $2 RETURNING drive_file_id`,
    [rowId, schedaId],
  );
  if (rows.length === 0) throw new Error("Allegato non trovato");
  try {
    await deleteDriveFile(rows[0].drive_file_id);
  } catch (e) {
    console.error("[removeAllegatoFromScheda] pulizia Drive fallita:", (e as Error).message);
  }
}

export async function removeCopertinaScheda(schedaId: string): Promise<void> {
  const { rows } = await pool.query(`SELECT copertina_drive_id FROM schede WHERE id = $1`, [schedaId]);
  const driveFileId = rows[0]?.copertina_drive_id as string | null | undefined;
  await pool.query(`UPDATE schede SET copertina_drive_id = NULL, aggiornato_il = now() WHERE id = $1`, [schedaId]);
  if (driveFileId) {
    try {
      await deleteDriveFile(driveFileId);
    } catch (e) {
      console.error("[removeCopertinaScheda] pulizia Drive fallita:", (e as Error).message);
    }
  }
}
