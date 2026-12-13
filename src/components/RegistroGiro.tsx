"use client";

import { useState } from "react";
import type { Giro, PassaggioGiro } from "@/lib/types";

// Registro delle uscite e dei rientri (parziali o a saldo) di un giro. Usato nella tab Fornitore
// Esterno e, in un riquadro a comparsa, in Ritiri e Consegne.

interface Props {
  giro: Giro;
  canEdit: boolean;
  onCambiato: () => void | Promise<void>; // dopo ogni registrazione, modifica o eliminazione
  apriTipo?: "uscita" | "rientro"; // modulo già aperto (arrivo da un movimento)
  movimentoId?: string | null; // il movimento da segnare Fatto
}

type Aperto = { tipo: "uscita" | "rientro"; riga: PassaggioGiro | null } | null;

const giorno = (d: string) => new Date(d).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" });
const bottone = "text-[15.4px] px-3.5 py-1.5 rounded-lg font-semibold border disabled:opacity-50";
const stile = { color: "var(--color-primary)", borderColor: "rgba(240,143,37,0.3)", background: "rgba(240,143,37,0.06)" };
const inputCls = "w-full text-[15.4px] px-3 py-2 rounded-lg border focus:outline-none focus:ring-2 focus:ring-orange-300";
const inputStyle = { border: "1px solid #e5e4e0", background: "white", color: "var(--color-black)" };

function leggiFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function RegistroGiro({ giro, canEdit, onCambiato, apriTipo, movimentoId }: Props) {
  const chiuso = giro.stato === "Rientrato";
  const uscito = giro.stato === "In Lavorazione" || giro.registro.some((p) => p.tipo === "uscita");
  // Già dal fornitore senza righe di registro (segnato con "Segna uscita oggi"): l'uscita è completa.
  const uscitaCompleta = giro.registro.some((p) => p.tipo === "uscita" && p.saldo)
    || (giro.stato === "In Lavorazione" && !giro.registro.some((p) => p.tipo === "uscita"));
  const [aperto, setAperto] = useState<Aperto>(
    apriTipo && canEdit && !chiuso && !(apriTipo === "uscita" && uscitaCompleta) ? { tipo: apriTipo, riga: null } : null,
  );
  const [occupato, setOccupato] = useState(false);
  const [errore, setErrore] = useState("");
  const url = `/api/schede/${giro.schedaId}/giri/${giro.id}/registro`;

  async function invia(indirizzo: string, method: string, corpo?: object): Promise<boolean> {
    setOccupato(true);
    setErrore("");
    try {
      const res = await fetch(indirizzo, { method, headers: { "Content-Type": "application/json" }, body: corpo ? JSON.stringify(corpo) : undefined });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out?.error ?? "Operazione non riuscita");
      if (out?.avviso) setErrore(out.avviso);
      await onCambiato();
      return true;
    } catch (e) {
      setErrore(e instanceof Error ? e.message : "Operazione non riuscita");
      return false;
    } finally {
      setOccupato(false);
    }
  }

  function elimina(p: PassaggioGiro) {
    const cosa = p.tipo === "uscita" ? "l'uscita" : "il rientro";
    if (!confirm(`Eliminare ${cosa} del ${giorno(p.data)}?\n\nMovimenti, giro e stato della scheda tornano come prima di questa riga.`)) return;
    void invia(`${url}/${p.id}`, "DELETE");
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-2 flex-wrap">
        <h3 className="text-[12.1px] font-bold uppercase tracking-widest" style={{ color: "#9c9894" }}>Uscite e rientri</h3>
        {canEdit && !chiuso && !aperto && (
          <div className="flex gap-2">
            {!uscitaCompleta && <button type="button" className={bottone} style={stile} disabled={occupato} onClick={() => setAperto({ tipo: "uscita", riga: null })}>Registra uscita</button>}
            {uscito && <button type="button" className={bottone} style={stile} disabled={occupato} onClick={() => setAperto({ tipo: "rientro", riga: null })}>Registra rientro</button>}
          </div>
        )}
      </div>

      {errore && <p className="text-[13.2px] font-medium mb-2" style={{ color: "#DC2626" }}>{errore}</p>}

      {giro.registro.length === 0 ? (
        <p className="text-[13.2px]" style={{ color: "var(--color-grey-mid)" }}>Nessun passaggio registrato.</p>
      ) : giro.registro.map((p, i) => (
        <div key={p.id} className="flex gap-3 flex-wrap py-2.5" style={{ borderTop: "1px solid #ebe9e5" }}>
          <span className="text-[15.4px] font-bold tabular-nums w-14">{giorno(p.data)}</span>
          <div className="w-28">
            <div className="text-[15.4px] font-bold">{p.tipo === "uscita" ? "Uscita" : "Rientro"}</div>
            <span className="text-[12.1px] font-bold px-2 py-0.5 rounded-full"
              style={p.saldo ? { background: "#F0FDF4", color: "#166534" } : { background: "#FEF3C7", color: "#92400E" }}>
              {p.saldo ? "a saldo" : "parziale"}
            </span>
          </div>
          <div className="flex-1 min-w-[180px]">
            <div className="text-[15.4px] whitespace-pre-wrap">{p.testo}</div>
            {!p.saldo && p.manca && (
              <div className="text-[13.2px]" style={{ color: "var(--color-grey-mid)" }}>
                Manca: {p.manca}{p.previsto ? ` · previsto il ${giorno(p.previsto)}` : ""}
              </div>
            )}
            {p.autore && <div className="text-[12.1px]" style={{ color: "#9c9894" }}>{p.autore}</div>}
            {p.foto.length > 0 && (
              <div className="flex gap-1.5 flex-wrap mt-1.5">
                {p.foto.map((f) => (
                  <a key={f.id} href={f.url} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.url} alt="Foto del passaggio" className="rounded-lg object-cover" style={{ width: 72, height: 72, border: "1px solid #e5e4e0" }} />
                  </a>
                ))}
              </div>
            )}
          </div>
          {canEdit && (
            <div className="flex gap-3 items-start text-[13.2px] font-semibold">
              <button type="button" disabled={occupato} onClick={() => setAperto({ tipo: p.tipo, riga: p })} style={{ color: "var(--color-primary)" }}>Modifica</button>
              {i === giro.registro.length - 1 && (
                <button type="button" disabled={occupato} onClick={() => elimina(p)} style={{ color: "#DC2626" }}>Elimina</button>
              )}
            </div>
          )}
        </div>
      ))}

      {aperto && canEdit && (
        <Modulo key={`${aperto.tipo}-${aperto.riga?.id ?? "nuova"}`} tipo={aperto.tipo} riga={aperto.riga} occupato={occupato}
          ultima={!aperto.riga || aperto.riga.id === giro.registro.at(-1)?.id}
          onAnnulla={() => { setAperto(null); setErrore(""); }}
          onSalva={async (dati, files) => {
            const foto_base64 = await Promise.all(files.map(leggiFile));
            const ok = aperto.riga
              ? await invia(`${url}/${aperto.riga.id}`, "PATCH", { ...dati, foto_base64 })
              : await invia(url, "POST", { ...dati, tipo: aperto.tipo, movimentoId, foto_base64 });
            if (ok) setAperto(null);
          }} />
      )}
    </div>
  );
}

interface DatiModulo { saldo: boolean; testo: string; manca: string; previsto: string | null; fotoDaEliminare: string[] }

function Modulo({ tipo, riga, ultima, occupato, onAnnulla, onSalva }: {
  tipo: "uscita" | "rientro";
  riga: PassaggioGiro | null; // null = nuova riga
  ultima: boolean; // parziale/saldo e data si cambiano solo sull'ultima
  occupato: boolean;
  onAnnulla: () => void;
  onSalva: (dati: DatiModulo, foto: File[]) => void;
}) {
  const [saldo, setSaldo] = useState(riga?.saldo ?? false);
  const [testo, setTesto] = useState(riga?.testo ?? "");
  const [manca, setManca] = useState(riga?.manca ?? "");
  const [previsto, setPrevisto] = useState(riga?.previsto ?? "");
  const [foto, setFoto] = useState<File[]>([]);
  const [daEliminare, setDaEliminare] = useState<string[]>([]);
  const completo = !!testo.trim() && (saldo || !!manca.trim());
  const etichetta = "block text-[12.1px] font-bold uppercase tracking-widest mb-1";
  const titolo = riga
    ? `Modifica ${tipo === "uscita" ? "uscita" : "rientro"} del ${giorno(riga.data)}`
    : tipo === "uscita" ? "Registra uscita" : "Registra rientro";

  return (
    <div className="rounded-xl p-4 mt-2 space-y-2.5" style={{ border: "1px solid var(--color-primary)", background: "#FFFBF5" }}>
      <div className="text-[15.4px] font-semibold">{titolo}</div>
      <div className="flex gap-5 flex-wrap text-[15.4px]">
        <label className="flex items-center gap-1.5"><input type="radio" disabled={!ultima} checked={!saldo} onChange={() => setSaldo(false)} /> Parziale</label>
        <label className="flex items-center gap-1.5"><input type="radio" disabled={!ultima} checked={saldo} onChange={() => setSaldo(true)} /> A saldo (non manca più niente)</label>
      </div>
      {!ultima && <p className="text-[13.2px]" style={{ color: "var(--color-grey-mid)" }}>Parziale/saldo e data prevista si cambiano solo sull&apos;ultima riga.</p>}
      <label className="block">
        <span className={etichetta} style={{ color: "#9c9894" }}>{tipo === "uscita" ? "Cosa esce" : "Cosa è arrivato"}</span>
        <textarea className={inputCls} style={inputStyle} rows={2} value={testo} onChange={(e) => setTesto(e.target.value)} />
      </label>
      {!saldo && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="sm:col-span-2">
            <span className={etichetta} style={{ color: "#9c9894" }}>{tipo === "uscita" ? "Cosa deve ancora uscire" : "Cosa manca ancora"}</span>
            <input className={inputCls} style={inputStyle} value={manca} onChange={(e) => setManca(e.target.value)} />
          </label>
          <label>
            <span className={etichetta} style={{ color: "#9c9894" }}>Previsto il</span>
            <input type="date" disabled={!ultima} className={inputCls} style={inputStyle} value={previsto} onChange={(e) => setPrevisto(e.target.value)} />
          </label>
        </div>
      )}
      {riga && riga.foto.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          {riga.foto.map((f) => {
            const via = daEliminare.includes(f.id);
            return (
              <button key={f.id} type="button" title={via ? "Ripristina foto" : "Togli foto"} className="relative"
                onClick={() => setDaEliminare((l) => (via ? l.filter((x) => x !== f.id) : [...l, f.id]))}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.url} alt="Foto del passaggio" className="rounded-lg object-cover" style={{ width: 64, height: 64, opacity: via ? 0.3 : 1 }} />
                <span className="absolute top-0.5 right-1 text-[13.2px] font-bold" style={{ color: "#DC2626" }}>{via ? "↩" : "✕"}</span>
              </button>
            );
          })}
        </div>
      )}
      <label className="block">
        <span className={etichetta} style={{ color: "#9c9894" }}>{riga ? "Aggiungi foto" : "Foto"}</span>
        <input type="file" accept="image/*" multiple className="text-[13.2px]" onChange={(e) => setFoto(Array.from(e.target.files ?? []))} />
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onAnnulla} disabled={occupato} className="text-[15.4px] px-3.5 py-1.5 rounded-lg border" style={{ borderColor: "#e5e4e0", background: "white" }}>Annulla</button>
        <button type="button" disabled={!completo || occupato}
          onClick={() => onSalva({ saldo, testo: testo.trim(), manca: saldo ? "" : manca.trim(), previsto: saldo ? null : previsto || null, fotoDaEliminare: daEliminare }, foto)}
          className="text-[15.4px] px-4 py-1.5 rounded-lg font-semibold text-white disabled:opacity-50" style={{ background: "var(--color-primary)" }}>
          {occupato ? "Salvo…" : riga ? "Salva" : "Registra"}
        </button>
      </div>
    </div>
  );
}
