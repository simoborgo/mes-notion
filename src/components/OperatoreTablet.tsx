"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Operatore, OdpAttivo } from "@/lib/types";
import { ATTIVITA_SPECIALI_COMMESSA } from "@/lib/attivitaSpecialiCommessa";
import OdpSelettore from "./OdpSelettore";

export interface OperatoreLoggato {
  matricola: string;
  cognome: string;
  nome: string;
  reparto: string;
  azienda: string;
  token: string;
}

interface SegmentoChiuso {
  id: string;
  odp: string;
  iniziatoAlle: string;
  chiusoAlle: string | null;
  ore: number | null;
  rif: boolean;
}

interface SegmentoAperto {
  id: string;
  odp: string;
  iniziatoAlle: string;
  rif: boolean;
}

export const STORAGE_KEY = "mes_operatore_tablet";

// Bottoni grandi abbastanza per il dito, leggibili sia sulla card verde sia su quella rossa.
const LINK_SCHEDA_CLS = "flex-1 min-w-[140px] py-2.5 px-3 rounded-xl text-sm font-bold border text-center";
const LINK_SCHEDA_STYLE = { borderColor: "#d1d5db", background: "white", color: "var(--color-black)" };

function fmtOra(iso: string): string {
  return new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
}

// Elenco leggibile ("A, B o C") generato dall'array invece che scritto a mano nel testo — così
// un domani un'aggiunta ad ATTIVITA_SPECIALI_COMMESSA non lascia questo hint disallineato (come
// era già successo: mancava "Campionatura" prima di questa modifica).
function elencoItaliano(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} o ${items[items.length - 1]}`;
}
const HINT_ATTIVITA_SPECIALI = `Per ${elencoItaliano(ATTIVITA_SPECIALI_COMMESSA.map(a => a.label))} di una commessa, cercali per numero commessa qui sotto.`;

export default function OperatoreTablet() {
  const [operatore, setOperatore] = useState<OperatoreLoggato | null>(null);
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      try { setOperatore(JSON.parse(raw)); } catch { /* ignora storage corrotto */ }
    }
    setPronto(true);
  }, []);

  function handleLogin(op: OperatoreLoggato) {
    setOperatore(op);
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(op));
  }

  function handleCambiaOperatore() {
    setOperatore(null);
    sessionStorage.removeItem(STORAGE_KEY);
  }

  return (
    <div className="min-h-screen w-full flex items-start justify-center px-4 py-8" style={{ background: "var(--color-offwhite)" }}>
      <div className="w-full max-w-md md:max-w-2xl">
        {!pronto ? null : operatore ? (
          <SchermataLavoro operatore={operatore} onCambiaOperatore={handleCambiaOperatore} />
        ) : (
          <SelettoreOperatore onOk={handleLogin} />
        )}
      </div>
    </div>
  );
}

export function Tastierino({ onDigit, onCancella, disabled }: { onDigit: (d: string) => void; onCancella: () => void; disabled: boolean }) {
  const tasti = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];
  return (
    <div className="grid grid-cols-3 gap-3">
      {tasti.map((t, i) => {
        if (t === "") return <span key={`vuoto-${i}`} />;
        if (t === "⌫") {
          return (
            <button
              key={t}
              type="button"
              onClick={onCancella}
              disabled={disabled}
              className="rounded-xl font-bold text-lg disabled:opacity-50"
              style={{ height: 64, background: "#F5F2EE", color: "var(--color-black)" }}
            >
              ⌫
            </button>
          );
        }
        return (
          <button
            key={t}
            type="button"
            onClick={() => onDigit(t)}
            disabled={disabled}
            className="rounded-xl font-bold text-2xl disabled:opacity-50"
            style={{ height: 64, background: "#F5F2EE", color: "var(--color-black)" }}
          >
            {t}
          </button>
        );
      })}
    </div>
  );
}

function SelettoreOperatore({ onOk }: { onOk: (op: OperatoreLoggato) => void }) {
  const [operatori, setOperatori] = useState<Operatore[]>([]);
  const [search, setSearch] = useState("");
  const [selezionato, setSelezionato] = useState<Operatore | null>(null);
  const [pin, setPin] = useState("");
  const [errore, setErrore] = useState("");
  const [verificando, setVerificando] = useState(false);

  useEffect(() => {
    fetch("/api/ore/operatore/lista")
      .then(r => r.json())
      .then(json => setOperatori(Array.isArray(json) ? json : []))
      .catch(() => setErrore("Errore caricamento operatori"));
  }, []);

  const filtrati = useMemo(() => {
    const q = search.toLowerCase().trim();
    const base = q ? operatori.filter(o => `${o.cognome} ${o.nome}`.toLowerCase().includes(q)) : operatori;
    return base.slice(0, 40);
  }, [operatori, search]);

  async function handleDigit(d: string) {
    if (verificando || !selezionato) return;
    const next = (pin + d).slice(0, 4);
    setPin(next);
    setErrore("");
    if (next.length === 4) {
      setVerificando(true);
      try {
        const res = await fetch("/api/ore/operatore/verifica-pin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ matricola: selezionato.matricola, pin: next }),
        });
        const json = await res.json();
        if (!res.ok) {
          setErrore(json.error ?? "PIN errato");
          setPin("");
          return;
        }
        onOk({ matricola: json.matricola, cognome: json.cognome, nome: json.nome, reparto: json.reparto, azienda: json.azienda, token: json.token });
      } catch {
        setErrore("Errore di rete");
        setPin("");
      } finally {
        setVerificando(false);
      }
    }
  }

  if (selezionato) {
    return (
      <div className="rounded-2xl border bg-white p-6 space-y-5 text-center" style={{ borderColor: "#E4E0DA" }}>
        <div>
          <p className="text-sm" style={{ color: "var(--color-grey-mid)" }}>Ciao</p>
          <p className="text-2xl font-bold" style={{ color: "var(--color-black)" }}>{selezionato.cognome} {selezionato.nome}</p>
        </div>
        <p className="text-sm font-medium" style={{ color: "var(--color-grey-mid)" }}>Inserisci il tuo PIN</p>
        <div className="flex items-center justify-center gap-3">
          {[0, 1, 2, 3].map(i => (
            <span
              key={i}
              className="rounded-full"
              style={{ width: 16, height: 16, background: i < pin.length ? "var(--color-primary)" : "#E4E0DA" }}
            />
          ))}
        </div>
        {errore && <p className="text-sm font-medium" style={{ color: "#991B1B" }}>{errore}</p>}
        <Tastierino onDigit={handleDigit} onCancella={() => setPin(p => p.slice(0, -1))} disabled={verificando} />
        <button
          type="button"
          onClick={() => { setSelezionato(null); setPin(""); setErrore(""); }}
          className="text-sm font-medium underline"
          style={{ color: "var(--color-grey-mid)" }}
        >
          ← Non sono io
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border bg-white p-6 space-y-4" style={{ borderColor: "#E4E0DA" }}>
      <h1 className="text-xl font-bold text-center" style={{ color: "var(--color-black)" }}>Chi sei?</h1>
      <input
        type="text"
        autoFocus
        className="w-full rounded-xl border px-4 text-lg focus:outline-none focus:ring-2 focus:ring-orange-300"
        style={{ height: 56, borderColor: "#d1d5db" }}
        placeholder="Cerca il tuo nome…"
        value={search}
        onChange={e => setSearch(e.target.value)}
      />
      {errore && <p className="text-sm font-medium text-center" style={{ color: "#991B1B" }}>{errore}</p>}
      <div className="space-y-2 overflow-y-auto" style={{ maxHeight: 420 }}>
        {filtrati.map(o => (
          <button
            key={o.matricola}
            type="button"
            onClick={() => setSelezionato(o)}
            className="w-full text-left px-4 py-3 rounded-xl border hover:bg-orange-50"
            style={{ borderColor: "#e5e4e0" }}
          >
            <span className="font-semibold text-base" style={{ color: "var(--color-black)" }}>{o.cognome} {o.nome}</span>
            <span className="block text-xs mt-0.5" style={{ color: "var(--color-grey-mid)" }}>{o.reparto}</span>
          </button>
        ))}
        {filtrati.length === 0 && (
          <p className="text-sm text-center py-4" style={{ color: "var(--color-grey-mid)" }}>Nessun operatore trovato</p>
        )}
      </div>
    </div>
  );
}

function SchermataLavoro({ operatore, onCambiaOperatore }: { operatore: OperatoreLoggato; onCambiaOperatore: () => void }) {
  const [odpList, setOdpList] = useState<OdpAttivo[]>([]);
  const [aperto, setAperto] = useState<SegmentoAperto | null>(null);
  const [segmentiOggi, setSegmentiOggi] = useState<SegmentoChiuso[]>([]);
  const [loading, setLoading] = useState(true);
  const [odp, setOdp] = useState<string | null>(null);
  const [rif, setRif] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [errore, setErrore] = useState("");
  const [odpGiornoPrecedente, setOdpGiornoPrecedente] = useState<string | null>(null);
  const [gap, setGap] = useState<{ inizioTurno: string; oraAttuale: string } | null>(null);
  const [gapOdp, setGapOdp] = useState<string | null>(null);
  const [promptCnc, setPromptCnc] = useState<{ odp: string; faseId: string } | null>(null);
  const [rispondendoCnc, setRispondendoCnc] = useState(false);

  const authHeaders = useMemo(() => ({ Authorization: `Bearer ${operatore.token}` }), [operatore.token]);

  // Solo i codici speciali che hanno una descrizione (es. ARR) — la maggior parte è
  // autoesplicativa (Setup, Pulizie...) e non serve appesantire lo schermo per tutti.
  const hintOdpSpeciali = useMemo(
    () => odpList.filter(o => o.isSpeciale && !o.commessaNr && o.descrizione).map(o => `${o.odp} = ${o.descrizione}`).join(" · "),
    [odpList]
  );

  const caricaStato = useCallback(async (precompila = false) => {
    const res = await fetch("/api/ore/operatore/stato", { headers: authHeaders });
    if (res.status === 401) { onCambiaOperatore(); return; }
    if (res.status === 403) { window.location.href = "/login"; return; } // sessione di login scaduta
    const json = await res.json();
    if (res.ok) {
      setAperto(json.aperto);
      setSegmentiOggi(json.segmentiOggi);
      setOdpGiornoPrecedente(json.odpGiornoPrecedente ?? null);
      if (precompila && !json.aperto && json.odpGiornoPrecedente) {
        setOdp(json.odpGiornoPrecedente);
      }
    }
  }, [authHeaders, onCambiaOperatore]);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetch("/api/ore/operatore/odp-list").then(r => r.json()).then(json => setOdpList(Array.isArray(json) ? json : [])),
      caricaStato(true),
    ]).finally(() => setLoading(false));
  }, [caricaStato]);

  // ODP in arrivo dalla scansione del QR della scheda (/q/<codice> → /operatore?odp=...): si
  // preseleziona una sola volta a caricamento finito, sopra il precompila dell'ODP del giorno
  // prima. Non conferma nulla: l'operatore controlla e preme Conferma (resta valido il controllo
  // del "buco" di inizio giornata). Un ODP non più attivo non è selezionabile: lo si dice.
  const odpDaQr = useRef<string | null>(null);
  useEffect(() => {
    odpDaQr.current = new URLSearchParams(window.location.search).get("odp");
  }, []);
  useEffect(() => {
    if (loading || !odpDaQr.current) return;
    const richiesto = odpDaQr.current;
    odpDaQr.current = null;
    window.history.replaceState(null, "", window.location.pathname);
    if (odpList.some(o => o.odp === richiesto)) setOdp(richiesto);
    else setErrore(`L'ODP ${richiesto} della scheda scansionata non è tra quelli attivi: cercalo a mano o chiedi al responsabile.`);
  }, [loading, odpList]);

  async function handleConferma(gapRisposta?: "primo" | { odpGap: string }) {
    if (!odp) { setErrore("Seleziona un ODP"); return; }
    setSalvando(true);
    setErrore("");
    try {
      const res = await fetch("/api/ore/operatore/segmento", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ odp, rif, gapRisposta }),
      });
      if (res.status === 401) { onCambiaOperatore(); return; }
      if (res.status === 403) { window.location.href = "/login"; return; } // sessione di login scaduta
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Errore salvataggio");
      if (json.gapRichiesto) {
        setGap({ inizioTurno: json.inizioTurno, oraAttuale: json.oraAttuale });
        setGapOdp(odpGiornoPrecedente);
        return;
      }
      setOdp(null);
      setRif(false);
      setGap(null);
      setGapOdp(null);
      if (json.promptCompletamentoCnc) setPromptCnc(json.promptCompletamentoCnc);
      await caricaStato();
    } catch (e) {
      setErrore(e instanceof Error ? e.message : "Errore salvataggio");
    } finally {
      setSalvando(false);
    }
  }

  // Scorciatoia dalla card "Stai lavorando su" (inizio e fine rifacimento): chiude il segmento
  // corrente e ne apre uno nuovo sullo stesso ODP con il nuovo valore di rif, senza dover ripassare dal selettore per ricercare l'ODP già
  // in corso — è la stessa apriSegmento() usata dal cambio ODP, solo con l'ODP invariato.
  async function handleCambiaRifacimento(nuovoRif: boolean) {
    if (!aperto) return;
    setSalvando(true);
    setErrore("");
    try {
      const res = await fetch("/api/ore/operatore/segmento", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ odp: aperto.odp, rif: nuovoRif }),
      });
      if (res.status === 401) { onCambiaOperatore(); return; }
      if (res.status === 403) { window.location.href = "/login"; return; } // sessione di login scaduta
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Errore salvataggio");
      await caricaStato();
    } catch (e) {
      setErrore(e instanceof Error ? e.message : "Errore salvataggio");
    } finally {
      setSalvando(false);
    }
  }

  // Non bloccante — a differenza della domanda sul "buco" di inizio giornata (gap), qui
  // l'operatore ha già passato il nuovo ODP: rispondere "No" o ignorare la card non impedisce
  // di continuare a lavorare, la fase resta semplicemente "In lavorazione" per essere richiesta
  // di nuovo al prossimo cambio ODP (o completata a mano dal responsabile).
  async function handleConfermaCnc(completata: boolean) {
    if (!promptCnc) return;
    if (!completata) { setPromptCnc(null); return; }
    setRispondendoCnc(true);
    try {
      const res = await fetch("/api/ore/operatore/fase-cnc-completa", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ odp: promptCnc.odp, faseId: promptCnc.faseId }),
      });
      if (res.status === 401) { onCambiaOperatore(); return; }
      if (res.status === 403) { window.location.href = "/login"; return; } // sessione di login scaduta
      // 409 = la fase non è più "In lavorazione" su CNC (già completata da altrove): non è un
      // errore da mostrare all'operatore, la card semplicemente non ha più senso.
      if (!res.ok && res.status !== 409) {
        const json = await res.json().catch(() => ({}));
        setErrore(json.error ?? "Errore nel completamento fase CNC");
        return;
      }
      setPromptCnc(null);
    } catch {
      setErrore("Errore di connessione durante il completamento fase CNC");
    } finally {
      setRispondendoCnc(false);
    }
  }

  async function handleFineGiornata() {
    setSalvando(true);
    setErrore("");
    try {
      const res = await fetch("/api/ore/operatore/fine-giornata", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
      });
      if (res.status === 401) { onCambiaOperatore(); return; }
      if (res.status === 403) { window.location.href = "/login"; return; } // sessione di login scaduta
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Errore salvataggio");
      await caricaStato();
    } catch (e) {
      setErrore(e instanceof Error ? e.message : "Errore salvataggio");
    } finally {
      setSalvando(false);
    }
  }

  const totaleOreOggi = segmentiOggi.reduce((s, seg) => s + (seg.ore ?? 0), 0);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border bg-white p-5 flex items-center justify-between" style={{ borderColor: "#E4E0DA" }}>
        <div>
          <p className="text-xs" style={{ color: "var(--color-grey-mid)" }}>{operatore.reparto}</p>
          <p className="text-lg font-bold" style={{ color: "var(--color-black)" }}>{operatore.cognome} {operatore.nome}</p>
        </div>
        <button type="button" onClick={onCambiaOperatore} className="text-sm font-medium underline" style={{ color: "var(--color-grey-mid)" }}>
          Cambia operatore
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-center" style={{ color: "var(--color-grey-mid)" }}>Caricamento…</p>
      ) : (
        <>
          {aperto && (() => {
            const info = odpList.find(o => o.odp === aperto.odp);
            // Durante il rifacimento tutta la card diventa rossa, così si vede anche da lontano.
            const testo = aperto.rif ? "#FFFFFF" : "#166534";
            return (
              <div
                className="rounded-2xl border-2 p-5"
                style={aperto.rif ? { borderColor: "#7F1D1D", background: "#B91C1C" } : { borderColor: "#86EFAC", background: "#F0FDF4" }}
              >
                {aperto.rif && (
                  <p role="status" className="lampeggia mb-3 text-center text-2xl font-bold uppercase tracking-wide text-white">
                    Rifacimento in atto
                  </p>
                )}
                <div className="flex items-start gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wide" style={{ color: testo }}>Stai lavorando su</p>
                    {info?.clienteInfo && (
                      <p className="text-sm font-semibold mt-1 truncate" style={{ color: testo }}>{info.clienteInfo}</p>
                    )}
                    <p className="text-xl font-bold mt-0.5 break-words" style={{ color: aperto.rif ? testo : "#14532D" }}>
                      {aperto.odp}
                      {info?.numeroScheda ? ` - ${info.numeroScheda}` : ""}
                      {info?.codiceArticolo ? ` (${info.codiceArticolo})` : ""}
                    </p>
                    <p className="text-sm mt-1" style={{ color: testo }}>
                      Dalle {fmtOra(aperto.iniziatoAlle)}
                    </p>
                  </div>
                  {info?.copertina && (
                    <a href={info.copertina} target="_blank" rel="noreferrer" className="flex-shrink-0" title="Apri a dimensione intera">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={info.copertina} alt="Copertina scheda" className="w-40 h-32 rounded-lg border object-contain bg-white" style={{ borderColor: "#e5e4e0" }} />
                    </a>
                  )}
                </div>
                {/* Si aprono in un'altra scheda del browser: la schermata ore resta com'è. */}
                {info?.id && (
                  <div className="flex flex-wrap gap-2 mt-3">
                    <a href={`/schede/${info.id}`} target="_blank" rel="noreferrer" className={LINK_SCHEDA_CLS} style={LINK_SCHEDA_STYLE}>
                      Scheda di produzione
                    </a>
                    {info.pdfAllegato?.map((pdf, i, tutti) => (
                      <a key={pdf.url} href={pdf.url} target="_blank" rel="noreferrer" title={pdf.name} className={LINK_SCHEDA_CLS} style={LINK_SCHEDA_STYLE}>
                        {tutti.length > 1 ? `PDF Allegato ${i + 1}` : "PDF Allegato"}
                      </a>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => handleCambiaRifacimento(!aperto.rif)}
                  disabled={salvando}
                  className="w-full mt-3 py-2.5 rounded-xl text-sm font-bold border disabled:opacity-60"
                  style={{ borderColor: aperto.rif ? "white" : "#991B1B", color: "#991B1B", background: "white" }}
                >
                  {aperto.rif ? "Segnala fine Rifacimento" : "Segnala inizio Rifacimento"}
                </button>
              </div>
            );
          })()}

          {promptCnc && (
            <div className="rounded-2xl border-2 p-5 space-y-3" style={{ borderColor: "#FBE9D2", background: "#FFFBF5" }}>
              <p className="text-sm font-semibold" style={{ color: "var(--color-primary-dark)" }}>
                Hai completato la lavorazione CNC di {promptCnc.odp}?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleConfermaCnc(true)}
                  disabled={rispondendoCnc}
                  className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white disabled:opacity-60"
                  style={{ background: "var(--color-primary)" }}
                >
                  {rispondendoCnc ? "…" : "Sì, completata"}
                </button>
                <button
                  type="button"
                  onClick={() => handleConfermaCnc(false)}
                  disabled={rispondendoCnc}
                  className="flex-1 py-2.5 rounded-xl text-sm font-bold border disabled:opacity-60"
                  style={{ borderColor: "var(--color-primary-dark)", color: "var(--color-primary-dark)", background: "white" }}
                >
                  No, non ancora
                </button>
              </div>
            </div>
          )}

          {gap ? (
            <div className="rounded-2xl border-2 p-5 space-y-3" style={{ borderColor: "#FED7AA", background: "#FFF7ED" }}>
              <p className="text-sm font-semibold" style={{ color: "#9A3412" }}>
                Il turno inizia alle {fmtOra(gap.inizioTurno)}, ma sono le {fmtOra(gap.oraAttuale)}. Prima di confermare {odp}, avevi già lavorato su qualcosa stamattina?
              </p>
              <button
                type="button"
                onClick={() => handleConferma("primo")}
                disabled={salvando}
                className="w-full py-2.5 rounded-xl text-sm font-bold border disabled:opacity-60"
                style={{ borderColor: "#9A3412", color: "#9A3412", background: "white" }}
              >
                No, è il primo ODP di oggi
              </button>
              <div className="space-y-2">
                <p className="text-sm" style={{ color: "#9A3412" }}>Sì, indica su cosa hai lavorato prima:</p>
                {odpList.some(o => o.isSpeciale && !o.commessaNr) && (
                  <div className="flex flex-wrap gap-2">
                    {odpList.filter(o => o.isSpeciale && !o.commessaNr).map(o => (
                      <button
                        key={o.odp}
                        type="button"
                        onClick={() => handleConferma({ odpGap: o.odp })}
                        disabled={salvando}
                        title={o.descrizione}
                        className="px-3 py-2 rounded-full text-sm font-semibold border disabled:opacity-60"
                        style={{ borderColor: "#9A3412", color: "#9A3412", background: "white" }}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                )}
                {hintOdpSpeciali && (
                  <p className="text-xs" style={{ color: "#9A3412", opacity: 0.8 }}>{hintOdpSpeciali}</p>
                )}
                <p className="text-xs" style={{ color: "#9A3412", opacity: 0.8 }}>
                  {HINT_ATTIVITA_SPECIALI}
                </p>
                <OdpSelettore odpList={odpList} value={gapOdp} onChange={setGapOdp} placeholder="Cerca ODP…" />
                {errore && <p className="text-sm font-medium" style={{ color: "#991B1B" }}>{errore}</p>}
                <button
                  type="button"
                  onClick={() => gapOdp && handleConferma({ odpGap: gapOdp })}
                  disabled={salvando || !gapOdp}
                  className="w-full py-2.5 rounded-xl text-sm font-bold text-white disabled:opacity-60"
                  style={{ background: "#9A3412" }}
                >
                  {salvando ? "…" : "Conferma con questo ODP"}
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border bg-white p-5 space-y-3" style={{ borderColor: "#E4E0DA" }}>
              <p className="text-sm font-semibold" style={{ color: "var(--color-black)" }}>
                {aperto ? "Passa a un altro ODP" : "Su cosa stai lavorando?"}
              </p>
              {odpList.some(o => o.isSpeciale && !o.commessaNr) && (
                <div className="flex flex-wrap gap-2">
                  {odpList.filter(o => o.isSpeciale && !o.commessaNr).map(o => (
                    <button
                      key={o.odp}
                      type="button"
                      onClick={() => setOdp(o.odp)}
                      title={o.descrizione}
                      className="px-3 py-2 rounded-full text-sm font-semibold border"
                      style={{
                        borderColor: odp === o.odp ? "var(--color-primary)" : "#d1d5db",
                        color: odp === o.odp ? "var(--color-primary)" : "var(--color-grey-mid)",
                        background: odp === o.odp ? "rgba(240,143,37,0.08)" : "white",
                      }}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              )}
              {hintOdpSpeciali && (
                <p className="text-xs" style={{ color: "var(--color-grey-mid)" }}>{hintOdpSpeciali}</p>
              )}
              <p className="text-xs" style={{ color: "var(--color-grey-mid)" }}>
                {HINT_ATTIVITA_SPECIALI}
              </p>
              <OdpSelettore odpList={odpList} value={odp} onChange={setOdp} placeholder="Cerca ODP…" />
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={rif} onChange={e => setRif(e.target.checked)} className="w-4 h-4 accent-red-600" />
                <span style={{ color: rif ? "#991B1B" : "var(--color-grey-mid)" }}>Segna ore come Rifacimento</span>
              </label>
              {errore && <p className="text-sm font-medium" style={{ color: "#991B1B" }}>{errore}</p>}
              <button
                type="button"
                onClick={() => handleConferma()}
                disabled={salvando || !odp}
                className="w-full py-3.5 rounded-xl text-base font-bold text-white disabled:opacity-60"
                style={{ background: "var(--color-primary)" }}
              >
                {salvando ? "…" : "Conferma"}
              </button>
            </div>
          )}

          {aperto && !gap && (
            <button
              type="button"
              onClick={handleFineGiornata}
              disabled={salvando}
              className="w-full py-3 rounded-xl text-sm font-bold border disabled:opacity-60"
              style={{ borderColor: "#d1d5db", color: "var(--color-black)" }}
            >
              Ho finito per oggi
            </button>
          )}

          {segmentiOggi.length > 0 && (
            <div className="rounded-2xl border bg-white p-5" style={{ borderColor: "#E4E0DA" }}>
              <p className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: "var(--color-grey-mid)" }}>
                Oggi ({totaleOreOggi}h)
              </p>
              <div className="space-y-2">
                {segmentiOggi.map(seg => (
                  <div key={seg.id} className="flex items-center justify-between text-sm">
                    <span className="font-medium" style={{ color: "var(--color-black)" }}>{seg.odp}{seg.rif ? " (rif.)" : ""}</span>
                    <span style={{ color: "var(--color-grey-mid)" }}>
                      {fmtOra(seg.iniziatoAlle)}–{seg.chiusoAlle ? fmtOra(seg.chiusoAlle) : "…"} · {seg.ore}h
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
