"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ArticoloScansione, InventarioScansione as Inventario, RigaScansione as Riga, RispostaScansione as Risposta } from "@/lib/scansioneInventario";
import FotocameraQr from "./FotocameraQr";

export interface ConfigScansione {
  nomeMagazzino: string;
  titoloInventario: string;
  titoloLibera: string;
  apiScansione: string;
  apiInventario: string;
  chiaveAggiungi: "verniceId" | "articoloId"; // nome del campo atteso dall'API "aggiungi riga"
  codiceDaQr: (testo: string) => string | null;
  hrefHome: string;
  hrefInventario: string;
  hrefCerca: string;
  testoQrNonValido: string;
  testoSenzaInventario: string;
  bottoneFuori: string;
}

interface Letta {
  articolo: ArticoloScansione;
  inventarioId: string;
  teorica: number;
  daAggiungere: boolean; // inventario libero: la riga si crea solo alla conferma del conteggio
}

type Vista =
  | { tipo: "pronto" }
  | { tipo: "lettura" }
  | { tipo: "errore"; titolo: string; testo: string }
  | { tipo: "salvata"; nome: string; testo: string }
  | { tipo: "conteggio"; letta: Letta }
  | { tipo: "avviso"; letta: Letta }
  | { tipo: "giaContata"; letta: Letta; riga: Riga }
  | { tipo: "nonInLista"; letta: Letta }
  | { tipo: "fuori"; articolo: ArticoloScansione };

// Stessa soglia delle schede di conteggio: solo un avviso, non blocca.
const SOGLIA_SCOSTAMENTO = 0.5;
// La stessa etichetta resta ignorata finché non esce dall'inquadratura per questo tempo,
// altrimenti dopo "Conferma" o "Annulla" verrebbe riletta subito.
const PAUSA_STESSO_CODICE_MS = 2500;
const TASTI = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "⌫"];

const numero = (n: number) => n.toLocaleString("it-IT", { maximumFractionDigits: 3 });

async function chiama<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error ?? `Errore ${res.status}`);
  return data as T;
}

const post = <T,>(url: string, body: unknown) =>
  chiama<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function Scheda({ colore = "bianco", children }: { colore?: "bianco" | "ambra" | "verde" | "rosso"; children: React.ReactNode }) {
  const stile = {
    bianco: { background: "white", borderColor: "#E4E0DA" },
    ambra: { background: "#FFFBEB", borderColor: "#FCD34D" },
    verde: { background: "#F0FDF4", borderColor: "#86EFAC" },
    rosso: { background: "#FEF2F2", borderColor: "#FCA5A5" },
  }[colore];
  return <div className="rounded-2xl border p-4 space-y-3" style={stile}>{children}</div>;
}

function Intestazione({ etichetta, articolo }: { etichetta: string; articolo: ArticoloScansione }) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--color-grey-mid)" }}>{etichetta}</p>
      <p className="text-xl font-bold leading-tight mt-1">{articolo.nome}</p>
      <p className="text-sm" style={{ color: "var(--color-grey-mid)" }}>
        {articolo.dettagli}
      </p>
    </div>
  );
}

function Bottone({ secondario, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { secondario?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className="w-full min-h-12 rounded-xl border px-3 text-base font-bold disabled:opacity-50 active:opacity-80"
      style={secondario ? { background: "white", color: "#92400E", borderColor: "#FCD34D" } : { background: "#92400E", color: "white", borderColor: "#92400E" }}
    />
  );
}

export default function ScansioneInventario({ config }: { config: ConfigScansione }) {
  const router = useRouter();
  const [inventario, setInventario] = useState<Inventario | null | undefined>(undefined);
  const [vista, setVista] = useState<Vista>({ tipo: "pronto" });
  const [valore, setValore] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erroreSalvataggio, setErroreSalvataggio] = useState("");
  const [ultime, setUltime] = useState<{ id: string; nome: string; testo: string }[]>([]);
  const ultimoCodice = useRef({ testo: "", vistoIl: 0 });
  const occupato = useRef(false); // vero da quando si accetta una lettura fino al ritorno in ascolto

  async function aggiornaInventario() {
    try {
      setInventario((await chiama<Risposta>(config.apiScansione)).inventario);
    } catch (e) {
      setVista({ tipo: "errore", titolo: "Dati non disponibili", testo: (e as Error).message });
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void aggiornaInventario();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const inAscolto = vista.tipo === "pronto" || vista.tipo === "errore" || vista.tipo === "salvata";

  function riprendi(nuova: Vista = { tipo: "pronto" }) {
    ultimoCodice.current.vistoIl = Date.now();
    occupato.current = false;
    setValore("");
    setErroreSalvataggio("");
    setVista(nuova);
  }

  async function leggi(testo: string) {
    if (!inAscolto || occupato.current) return;
    const ora = Date.now();
    const stesso = testo === ultimoCodice.current.testo && ora - ultimoCodice.current.vistoIl < PAUSA_STESSO_CODICE_MS;
    ultimoCodice.current = { testo, vistoIl: ora };
    if (stesso) return;
    occupato.current = true;
    navigator.vibrate?.(60);

    const nonRiconosciuto: Vista = { tipo: "errore", titolo: "QR non riconosciuto", testo: config.testoQrNonValido };
    const codice = config.codiceDaQr(testo);
    if (!codice) { riprendi(nonRiconosciuto); return; }

    setVista({ tipo: "lettura" });
    try {
      const r = await chiama<Risposta>(`${config.apiScansione}?codice=${encodeURIComponent(codice)}`);
      setInventario(r.inventario);
      const a = r.articolo;
      if (!a) { riprendi(nonRiconosciuto); return; }
      if (!r.inventario) { router.push(a.pagina); return; }
      const letta: Letta = {
        articolo: a,
        inventarioId: r.inventario.id,
        teorica: r.riga?.giacenzaTeorica ?? a.giacenza,
        daAggiungere: !r.riga,
      };
      setValore("");
      setErroreSalvataggio("");
      if (r.riga && r.riga.giacenzaContata != null) setVista({ tipo: "giaContata", letta, riga: r.riga });
      else if (r.riga) setVista({ tipo: "conteggio", letta });
      else if (r.inventario.ambito === "libero") setVista({ tipo: "nonInLista", letta });
      else setVista({ tipo: "fuori", articolo: a });
    } catch (e) {
      // Errore di rete o server: si deve poter rileggere subito la stessa etichetta
      ultimoCodice.current.testo = "";
      riprendi({ tipo: "errore", titolo: "Lettura non riuscita", testo: (e as Error).message });
    }
  }

  function premi(tasto: string) {
    setErroreSalvataggio("");
    setValore((v) => {
      if (tasto === "⌫") return v.slice(0, -1);
      if (tasto === ",") return v.includes(",") ? v : `${v || "0"},`;
      if (v === "0") return tasto;
      return v.length >= 9 ? v : v + tasto;
    });
  }

  const quantita = valore === "" ? null : Number(valore.replace(",", "."));

  async function conferma(letta: Letta, ignoraAvviso = false) {
    if (quantita == null || !(quantita >= 0) || salvando) return;
    if (!ignoraAvviso && Math.abs(quantita - letta.teorica) / Math.max(letta.teorica, 1) > SOGLIA_SCOSTAMENTO) {
      setVista({ tipo: "avviso", letta });
      return;
    }
    setSalvando(true);
    setErroreSalvataggio("");
    const base = `${config.apiInventario}/${letta.inventarioId}/righe`;
    try {
      if (letta.daAggiungere) await post(base, { [config.chiaveAggiungi]: letta.articolo.id });
      const { delta } = await post<{ delta: number }>(`${base}/${letta.articolo.id}/conta`, { giacenzaContata: quantita });
      const { id, nome, unitaMisura } = letta.articolo;
      const quanto = `${numero(quantita)} ${unitaMisura}`.trim();
      setUltime((u) => [{ id, nome, testo: quanto }, ...u.filter((x) => x.id !== id)].slice(0, 5));
      riprendi({ tipo: "salvata", nome, testo: delta ? `${quanto} · scostamento ${delta > 0 ? "+" : ""}${numero(delta)}` : quanto });
      void aggiornaInventario();
    } catch (e) {
      setErroreSalvataggio((e as Error).message);
      setVista({ tipo: "conteggio", letta });
    } finally {
      setSalvando(false);
    }
  }

  const linkCerca = (
    <Link href={config.hrefCerca} className="block py-2 text-center text-sm underline" style={{ color: "var(--color-primary-dark)" }}>
      Cerca a mano (etichetta illeggibile)
    </Link>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
            {inventario ? config.titoloInventario : config.titoloLibera}
          </h1>
          <p className="text-sm" style={{ color: "var(--color-grey-mid)" }}>
            {inventario === undefined ? "Caricamento…" : inventario ? `${inventario.titolo} · ${inventario.contate} / ${inventario.totale} contate` : config.nomeMagazzino}
          </p>
        </div>
        <Link href={inventario ? config.hrefInventario : config.hrefHome} className="shrink-0 px-2 py-2 text-sm underline" style={{ color: "var(--color-primary-dark)" }}>
          ✕ Esci
        </Link>
      </div>
      {inventario && (
        <div className="h-1.5 rounded-full" style={{ background: "#e6e0d7" }}>
          <div className="h-1.5 rounded-full" style={{ background: "var(--color-primary)", width: `${inventario.totale ? (inventario.contate / inventario.totale) * 100 : 0}%` }} />
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <FotocameraQr onLettura={(t) => void leggi(t)} inPausa={!inAscolto} onCercaAMano={() => router.push(config.hrefCerca)} />

        <div className="space-y-3">
          {vista.tipo === "lettura" && <Scheda><p className="text-base font-semibold">Lettura in corso…</p></Scheda>}

          {vista.tipo === "errore" && (
            <Scheda colore="rosso">
              <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "#991B1B" }}>{vista.titolo}</p>
              <p className="text-sm">{vista.testo}</p>
            </Scheda>
          )}

          {vista.tipo === "salvata" && (
            <Scheda colore="verde">
              <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "#166534" }}>✓ Conteggio registrato</p>
              <p className="text-lg font-bold leading-tight">{vista.nome}</p>
              <p className="text-sm" style={{ color: "#166534" }}>{vista.testo}</p>
            </Scheda>
          )}

          {vista.tipo === "conteggio" && (
            <Scheda colore="ambra">
              <Intestazione etichetta={vista.letta.daAggiungere ? "Da aggiungere e contare" : "Letta"} articolo={vista.letta.articolo} />
              <p className="text-sm">Giacenza teorica: <strong>{numero(vista.letta.teorica)} {vista.letta.articolo.unitaMisura}</strong></p>
              <div className="flex items-baseline justify-between rounded-xl border-2 bg-white px-4 py-1" style={{ borderColor: "var(--color-primary)" }}>
                <span className="text-3xl font-bold tabular-nums" style={valore ? undefined : { color: "#c9c3ba" }}>{valore || "Quantità"}</span>
                <span className="text-sm font-semibold" style={{ color: "var(--color-grey-mid)" }}>{vista.letta.articolo.unitaMisura || "unità"}</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {TASTI.map((t) => (
                  <button key={t} type="button" onClick={() => premi(t)} disabled={salvando} aria-label={t === "⌫" ? "Cancella" : t}
                    className="h-12 md:h-14 rounded-xl border bg-white text-2xl font-semibold active:bg-orange-100" style={{ borderColor: "#d1d5db" }}>
                    {t}
                  </button>
                ))}
              </div>
              {erroreSalvataggio && <p className="text-sm font-medium" style={{ color: "#991B1B" }}>{erroreSalvataggio}</p>}
              <Bottone onClick={() => void conferma(vista.letta)} disabled={quantita == null || salvando}>
                {salvando ? "Registrazione…" : "Conferma conteggio"}
              </Bottone>
              <div className="grid grid-cols-2 gap-2">
                <Bottone secondario disabled={salvando} onClick={() => setValore(String(vista.letta.teorica).replace(".", ","))}>Uguale alla teorica</Bottone>
                <Bottone secondario disabled={salvando} onClick={() => { riprendi(); void aggiornaInventario(); }}>Annulla</Bottone>
              </div>
            </Scheda>
          )}

          {vista.tipo === "avviso" && (
            <Scheda colore="rosso">
              <Intestazione etichetta="Controlla il valore" articolo={vista.letta.articolo} />
              <p>Hai inserito <strong>{valore} {vista.letta.articolo.unitaMisura}</strong>, la giacenza teorica è <strong>{numero(vista.letta.teorica)} {vista.letta.articolo.unitaMisura}</strong>.</p>
              <Bottone disabled={salvando} onClick={() => setVista({ tipo: "conteggio", letta: vista.letta })}>Correggi</Bottone>
              <Bottone secondario disabled={salvando} onClick={() => void conferma(vista.letta, true)}>{salvando ? "Registrazione…" : "È giusto, conferma"}</Bottone>
            </Scheda>
          )}

          {vista.tipo === "giaContata" && (
            <Scheda colore="ambra">
              <Intestazione etichetta="Già contata" articolo={vista.letta.articolo} />
              <p className="text-sm">
                Contata{vista.riga.contatoDa ? ` da ${vista.riga.contatoDa}` : ""}{vista.riga.contatoIl ? ` il ${new Date(vista.riga.contatoIl).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}` : ""}: <strong>{numero(vista.riga.giacenzaContata!)} {vista.letta.articolo.unitaMisura}</strong>
              </p>
              <Bottone onClick={() => setVista({ tipo: "conteggio", letta: vista.letta })}>Riconta</Bottone>
              <Bottone secondario onClick={() => riprendi()}>Lascia così, scansiona la prossima</Bottone>
            </Scheda>
          )}

          {vista.tipo === "nonInLista" && (
            <Scheda colore="ambra">
              <Intestazione etichetta="Non ancora in lista" articolo={vista.letta.articolo} />
              <p className="text-sm">Giacenza attuale: <strong>{numero(vista.letta.teorica)} {vista.letta.articolo.unitaMisura}</strong></p>
              <Bottone onClick={() => setVista({ tipo: "conteggio", letta: vista.letta })}>Aggiungi e conta</Bottone>
              <Bottone secondario onClick={() => riprendi()}>Annulla</Bottone>
            </Scheda>
          )}

          {vista.tipo === "fuori" && (
            <Scheda>
              <Intestazione etichetta="Non fa parte di questo inventario" articolo={vista.articolo} />
              <Bottone onClick={() => riprendi()}>Scansiona un&apos;altra</Bottone>
              <Bottone secondario onClick={() => router.push(vista.articolo.pagina)}>{config.bottoneFuori}</Bottone>
            </Scheda>
          )}

          {inAscolto && (
            <>
              {inventario === null && (
                <Scheda>
                  <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--color-grey-mid)" }}>Nessun inventario aperto</p>
                  <p className="text-sm">{config.testoSenzaInventario}</p>
                </Scheda>
              )}
              {ultime.length > 0 && (
                <Scheda>
                  <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--color-grey-mid)" }}>Ultime contate</p>
                  <ul>
                    {ultime.map((u) => (
                      <li key={u.id} className="flex justify-between gap-3 border-b py-2 text-sm last:border-0" style={{ borderColor: "#f0ece5" }}>
                        <span className="min-w-0 truncate">{u.nome}</span>
                        <strong className="whitespace-nowrap">{u.testo}</strong>
                      </li>
                    ))}
                  </ul>
                </Scheda>
              )}
              {linkCerca}
              {inventario && (
                <Link href={`${config.hrefInventario}/${inventario.id}`} className="block py-2 text-center text-sm underline" style={{ color: "var(--color-primary-dark)" }}>
                  Vedi elenco da contare
                </Link>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
