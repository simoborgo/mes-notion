"use client";

import { useState, useMemo, useEffect } from "react";
import { confermaSeManca } from "@/lib/movimentiGiroClient";
import RiquadroRegistroGiro from "./RiquadroRegistroGiro";
import type { Ritiro, Scheda, Commessa } from "@/lib/types";
import { WRITE_ROLES, MODIFICA_SCHEDA_ROLES, RITIRI_CREATE_ROLES, type Role } from "@/lib/roles";
import BadgeStato from "./BadgeStato";
import CopertinaTooltip, { type TooltipState } from "./CopertinaTooltip";
import FormModificaRitiro from "./FormModificaRitiro";
import FormNuovoRitiro from "./FormNuovoRitiro";

function DocLinks({ files, label }: { files: { name: string; url: string }[]; label: string }) {
  if (!files.length) return null;
  return (
    <div className="flex flex-col gap-1">
      {files.map((d, i) => (
        <a
          key={i}
          href={d.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
          style={{ color: "var(--color-primary)" }}
        >
          <span>📎</span> {d.name || label}
        </a>
      ))}
    </div>
  );
}

type Vista = "tabella" | "split" | "kanban";

const COLONNE_KANBAN: { stato: string; titolo: string; band: string; drop: string; vuoto: string }[] = [
  { stato: "Da Fare",  titolo: "Da Fare",    band: "#D97706", drop: "#FFFBEB", vuoto: "Niente da fare" },
  { stato: "In corso", titolo: "In corso",   band: "#2563EB", drop: "#EFF6FF", vuoto: "Nessun movimento in corso" },
  { stato: "Fatto",    titolo: "Fatto oggi", band: "#059669", drop: "#ECFDF5", vuoto: "Nessun movimento completato oggi" },
];

const TRANSIZIONI: Record<string, string[]> = {
  "Da Fare":  ["In corso", "Fatto"],
  "In corso": ["Fatto", "Da Fare"],
  "Fatto":    ["Da Fare"],
};

const TRANSIZIONE_BTN: Record<string, { bg: string; icon: string }> = {
  "Da Fare":  { bg: "#F59E0B", icon: "○" },
  "In corso": { bg: "#3B82F6", icon: "▶" },
  "Fatto":    { bg: "#10B981", icon: "✓" },
};

const STATO_BADGE: Record<string, { bg: string; text: string; border: string; blink?: boolean }> = {
  "Da Fare":  { bg: "#FEF3C7", text: "#92400E", border: "#F59E0B" },
  "In corso": { bg: "#DBEAFE", text: "#1E40AF", border: "#60A5FA", blink: true },
  "Fatto":    { bg: "#D1FAE5", text: "#065F46", border: "#34D399" },
};

const TIPO_CONFIG: Record<string, { bg: string; text: string; border: string; arrow: "in" | "out" }> = {
  "Ritiro":   { bg: "#EFF6FF", text: "#1D4ED8", border: "#93C5FD", arrow: "in" },
  "Consegna": { bg: "#FFF7ED", text: "#C2410C", border: "#FDBA74", arrow: "out" },
};

function TipoBadge({ tipo }: { tipo: string }) {
  const cfg = TIPO_CONFIG[tipo];
  if (!cfg) return <span className="text-sm">{tipo}</span>;
  return (
    <span
      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-semibold whitespace-nowrap"
      style={{ background: cfg.bg, color: cfg.text, borderColor: cfg.border, fontSize: "0.85rem" }}
    >
      {cfg.arrow === "in" ? (
        <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
          <path d="M11 2L2 11M2 11h6M2 11V5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      ) : (
        <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
          <path d="M2 11L11 2M11 2H5M11 2v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      )}
      {tipo}
    </span>
  );
}

function getDatePart(d: string | null): string {
  if (!d) return "";
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return d.slice(0, 10);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${p(dt.getMonth()+1)}-${p(dt.getDate())}`;
}

// Le rilavorazioni create dallo shortcut NC non hanno un proprio PDF Allegato:
// ricade sul PDF della scheda padre (il disegno tecnico originale)
function pdfSchedaEffettivo(scheda: Scheda | null | undefined, schedeMap: Map<string, Scheda>): { name: string; url: string }[] {
  if (!scheda) return [];
  if (scheda.pdfAllegato?.length) return scheda.pdfAllegato;
  if (scheda.parentId) return schedeMap.get(scheda.parentId)?.pdfAllegato ?? [];
  return [];
}

// Stessa logica del PDF: le rilavorazioni senza copertina propria mostrano quella della scheda padre
function copertinaEffettiva(scheda: Scheda | null | undefined, schedeMap: Map<string, Scheda>): string | null {
  if (!scheda) return null;
  if (scheda.copertina) return scheda.copertina;
  if (scheda.parentId) return schedeMap.get(scheda.parentId)?.copertina ?? null;
  return null;
}

function fmt(d: string | null, showTime = true) {
  if (!d) return "—";
  const dt = new Date(d);
  const dateStr = dt.toLocaleDateString("it-IT");
  if (showTime && d.includes("T")) {
    const h = dt.getHours(), m = dt.getMinutes();
    if (h !== 0 || m !== 0) {
      return `${dateStr} ${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}`;
    }
  }
  return dateStr;
}

// Colonna ODP / Commessa
function RifCell({ r, schedeMap }: { r: Ritiro; schedeMap: Map<string, Scheda> }) {
  const odp = r.numeroOrdine || r.commessaNr;
  const sub = r.numeroOrdine && r.commessaNr ? r.commessaNr : null;
  return (
    <div>
      <span className="font-semibold tabular-nums" style={{ color: "var(--color-black)" }}>{odp || "—"}</span>
      {!r.numeroOrdine && r.commessaNr && (
        <div className="text-xs mt-0.5 font-medium" style={{ color: "#6B7280" }}>Commessa</div>
      )}
      {sub && (
        <div className="text-xs mt-0.5 tabular-nums" style={{ color: "var(--color-grey-mid)" }}>{sub}</div>
      )}
      {r.giroOrdine != null && (
        <div className="text-xs mt-0.5 font-medium" style={{ color: "#4338CA" }}>
          Giro {r.giroOrdine}{r.giroLavorazione ? ` · ${r.giroLavorazione}` : ""}
        </div>
      )}
    </div>
  );
}

export default function TabellaRitiri({
  ritiri: initial,
  schede = [],
  fornitori = [],
  commesse = [],
  userRole,
  cercaIniziale = "",
  apriArchivio = false,
  vistaIniziale = "tabella",
}: {
  ritiri: Ritiro[];
  schede?: Scheda[];
  fornitori?: { id: string; nome: string }[];
  commesse?: Commessa[];
  userRole?: Role;
  // Arrivo dalla ricerca globale: filtra sul testo; i movimenti Fatti stanno nell'archivio, che si apre da solo
  cercaIniziale?: string;
  apriArchivio?: boolean;
  vistaIniziale?: Vista;
}) {
  const canWrite = userRole === "admin" || userRole === "operatore" || userRole === "logistica";
  const canDelete = !!userRole && WRITE_ROLES.includes(userRole);
  // Uscite e rientri parziali: chi gestisce Ritiri o chi muove il giro dalla scheda
  const canRegistro = !!userRole && (WRITE_ROLES.includes(userRole) || MODIFICA_SCHEDA_ROLES.includes(userRole));
  const [registroDi, setRegistroDi] = useState<Ritiro | null>(null);
  // Creazione di un nuovo Ritiro/Consegna — RITIRI_CREATE_ROLES, NON canWrite: operatore può
  // correggere/aggiornare un Ritiro esistente ma non crearne uno nuovo (deciso con l'utente 2026-08-13).
  const canCreate = !!userRole && RITIRI_CREATE_ROLES.includes(userRole);
  const [ritiri, setRitiri] = useState(initial);
  const [search, setSearch] = useState(apriArchivio ? "" : cercaIniziale);
  const [filtroStato, setFiltroStato] = useState("");
  const [filtroTipo, setFiltroTipo] = useState("");
  const [filtroData, setFiltroData] = useState("");
  const [filtroDataAbilitato, setFiltroDataAbilitato] = useState(false);
  const [filtroUrgente, setFiltroUrgente] = useState(false);
  const [editing, setEditing] = useState<Ritiro | null>(null);
  const [creando, setCreando] = useState(false);
  const [loadingIds, setLoadingIds] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showRiassegnaModal, setShowRiassegnaModal] = useState(false);
  const [reassigning, setReassigning] = useState(false);
  const [confermaStato, setConfermaStato] = useState<{ id: string; nuovoStato: string; dataTrasportoOriginale: string | null } | null>(null);

  // Filtri archivio (separati)
  const [archSearch, setArchSearch] = useState(apriArchivio ? cercaIniziale : "");
  const [archTipo, setArchTipo] = useState("");
  const [archFornitore, setArchFornitore] = useState("");
  const [archDa, setArchDa] = useState("");
  const [archA, setArchA] = useState("");
  const [archivioAperto, setArchivioAperto] = useState(apriArchivio);

  // Data di oggi in timezone locale — usata per riassegna e badge scaduti
  // (useState con inizializzatore: valore fisso per la vita della pagina, compatibile con React Compiler)
  const [todayStr] = useState(() => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
  });

  // Vista attivi: tabella unica, split Ritiri (sx) / Consegne (dx) o kanban per stato.
  // Tenuta nell'URL (?vista=split|kanban) così sopravvive al reload ed è linkabile.
  const [vista, setVista] = useState<Vista>(vistaIniziale);
  function cambiaVista(v: Vista) {
    setVista(v);
    if (v === "split") setFiltroTipo("");   // in split il tipo è già la colonna
    if (v === "kanban") setFiltroStato(""); // nel kanban lo stato è già la colonna
    const url = new URL(window.location.href);
    if (v === "tabella") url.searchParams.delete("vista");
    else url.searchParams.set("vista", v);
    window.history.replaceState(null, "", url);
  }

  // Kanban: card trascinata e colonna sotto il cursore
  const [trascinata, setTrascinata] = useState<string | null>(null);
  const [sopra, setSopra] = useState<string | null>(null);
  function rilascia(stato: string) {
    const id = trascinata;
    setTrascinata(null);
    setSopra(null);
    if (!id) return;
    const r = ritiri.find(x => x.id === id);
    if (r && r.stato !== stato) handleStatoChange(id, stato);
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      const res = await fetch("/api/ritiri");
      if (res.ok) {
        setRitiri(await res.json());
        setToast("Dati aggiornati");
      }
    } catch {
      setToast("Errore durante l'aggiornamento");
    } finally {
      setRefreshing(false);
    }
  }

  async function doStatoChange(id: string, nuovoStato: string, newDataTrasporto?: string) {
    if (nuovoStato === "Fatto" && !(await confermaSeManca({ ritiroIds: [id] }, "Segnare comunque il rientro a saldo?"))) return;
    const vecchioStato = ritiri.find((r) => r.id === id)?.stato ?? "";
    const vecchiaData = ritiri.find((r) => r.id === id)?.dataTrasporto ?? null;
    setRitiri((prev) => prev.map((r) => (r.id === id ? { ...r, stato: nuovoStato, ...(newDataTrasporto !== undefined ? { dataTrasporto: newDataTrasporto } : {}) } : r)));
    setLoadingIds((prev) => new Set(prev).add(id));
    try {
      const body: Record<string, unknown> = { stato: nuovoStato };
      if (newDataTrasporto !== undefined) body.dataTrasporto = newDataTrasporto;
      const res = await fetch(`/api/ritiri/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Errore aggiornamento");
      const updated: Ritiro = await res.json();
      setRitiri((prev) => prev.map((r) => (r.id === id ? updated : r)));
    } catch {
      setRitiri((prev) => prev.map((r) => (r.id === id ? { ...r, stato: vecchioStato, dataTrasporto: vecchiaData } : r)));
      setToast("Errore durante l'aggiornamento dello stato. Riprova.");
    } finally {
      setLoadingIds((prev) => { const next = new Set(prev); next.delete(id); return next; });
    }
  }

  async function programma(r: Ritiro, data: string) {
    setLoadingIds((prev) => new Set(prev).add(r.id));
    try {
      const res = await fetch(`/api/ritiri/${r.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataTrasporto: data }),
      });
      if (!res.ok) throw new Error("Errore aggiornamento");
      const updated: Ritiro = await res.json();
      setRitiri((prev) => prev.map((x) => (x.id === r.id ? updated : x)));
    } catch {
      setToast("Errore durante la programmazione. Riprova.");
    } finally {
      setLoadingIds((prev) => { const next = new Set(prev); next.delete(r.id); return next; });
    }
  }

  // Comandi di programmazione per un movimento ancora senza data. La data si scrive con una PATCH,
  // ammessa solo a WRITE_ROLES.
  function renderProgramma(r: Ritiro) {
    if (r.dataTrasporto || r.stato === "Fatto" || !canDelete) return null;
    // Per una Consegna di un giro, il rientro previsto del Ritiro gemello dice entro quando muoversi
    const rientro = r.tipoMovimento === "Consegna" && r.giroId
      ? ritiri.find((x) => x.giroId === r.giroId && x.tipoMovimento === "Ritiro" && x.stato !== "Fatto")?.dataTrasporto
      : null;
    return (
      <ProgrammaRapido
        todayStr={todayStr}
        rientroPrevisto={rientro ?? null}
        loading={loadingIds.has(r.id)}
        onProgramma={(data) => programma(r, data)}
      />
    );
  }

  // Il fornitore ha portato/ritirato lui il materiale: il movimento va direttamente in Fatto, segnato
  // come trasporto del fornitore. Il giro avanza come per un Fatto normale (logica lato server).
  async function fattoDalFornitore(r: Ritiro) {
    const cosa = r.tipoMovimento === "Consegna" ? "è venuto a prendere il materiale" : "ha portato il materiale";
    if (!confirm(`Il fornitore ${cosa}?\n\n${r.causale}\n\nIl movimento passa in Fatto, segnato come trasporto del fornitore.`)) return;
    if (!(await confermaSeManca({ ritiroIds: [r.id] }, "Segnare comunque il rientro a saldo?"))) return;
    setLoadingIds((prev) => new Set(prev).add(r.id));
    try {
      const res = await fetch(`/api/ritiri/${r.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stato: "Fatto", trasporto: "Fornitore" }),
      });
      if (!res.ok) throw new Error("Errore aggiornamento");
      const updated: Ritiro = await res.json();
      setRitiri((prev) => prev.map((x) => (x.id === r.id ? updated : x)));
    } catch {
      setToast("Errore durante l'aggiornamento dello stato. Riprova.");
    } finally {
      setLoadingIds((prev) => { const next = new Set(prev); next.delete(r.id); return next; });
    }
  }

  function handleStatoChange(id: string, nuovoStato: string) {
    const r = ritiri.find(r => r.id === id);
    if (!r) return;
    // "In corso" vuol dire che si sta facendo adesso: il movimento passa a oggi senza chiedere,
    // anche se era senza data. Il rientro previsto del giro non cambia.
    if (nuovoStato === "In corso") {
      doStatoChange(id, nuovoStato, getDatePart(r.dataTrasporto) === todayStr ? undefined : todayStr);
      return;
    }
    // Se il ritiro non è di oggi, chiedi conferma prima di modificare lo stato
    if (r.dataTrasporto && getDatePart(r.dataTrasporto) !== todayStr) {
      setConfermaStato({ id, nuovoStato, dataTrasportoOriginale: r.dataTrasporto });
      return;
    }
    doStatoChange(id, nuovoStato);
  }

  // Ritiri attivi (non Fatto) con data trasporto precedente a oggi
  const scadutiAttivi = useMemo(() =>
    ritiri.filter(r => r.stato !== "Fatto" && r.dataTrasporto && getDatePart(r.dataTrasporto) < todayStr),
    [ritiri, todayStr]
  );

  async function handleRiassegnaOggi() {
    setReassigning(true);
    const oggi = new Date();
    const p = (n: number) => String(n).padStart(2, "0");
    const todayPrefix = `${oggi.getFullYear()}-${p(oggi.getMonth()+1)}-${p(oggi.getDate())}`;

    const results = await Promise.allSettled(
      scadutiAttivi.map(r => {
        // data_trasporto è una colonna DATE: si manda la data locale "YYYY-MM-DD". Un ISO della mezzanotte
        // locale (…T23:00:00Z del giorno prima in UTC) veniva troncato da Postgres al giorno precedente
        // e il movimento restava dov'era.
        const newDate = todayPrefix;
        return fetch(`/api/ritiri/${r.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dataTrasporto: newDate }),
        }).then(res => res.ok ? res.json() : Promise.reject(res.status));
      })
    );

    const aggiornati = results
      .filter((r): r is PromiseFulfilledResult<Ritiro> => r.status === "fulfilled")
      .map(r => r.value);

    if (aggiornati.length > 0) {
      setRitiri(prev => prev.map(r => {
        const upd = aggiornati.find(u => u.id === r.id);
        return upd ?? r;
      }));
    }
    const falliti = results.filter(r => r.status === "rejected").length;
    setToast(falliti > 0
      ? `${aggiornati.length} riassegnati, ${falliti} errori`
      : `${aggiornati.length} moviment${aggiornati.length === 1 ? "o riassegnato" : "i riassegnati"} a oggi`
    );
    setShowRiassegnaModal(false);
    setReassigning(false);
  }

  const statiUniq = ["Da Fare", "In corso", "Fatto"];
  const tipiUniq  = ["Ritiro", "Consegna"];

  const schedeMap = useMemo(() => new Map(schede.map(s => [s.id, s])), [schede]);
  const commesseMap = useMemo(() => new Map(commesse.map(c => [c.id, c])), [commesse]);

  // Commessa del movimento: quella diretta del ritiro, altrimenti quella della scheda collegata
  function commessaDi(r: Ritiro): Commessa | null {
    const scheda = r.numeroOrdineId ? schedeMap.get(r.numeroOrdineId) : null;
    const id = r.commessaId ?? scheda?.commessaId ?? null;
    return id ? commesseMap.get(id) ?? null : null;
  }

  // Testo su cui gira la ricerca: dati del movimento + scheda (titolo, ODP, cliente/info) + commessa (numero, cliente, info)
  function testoRicerca(r: Ritiro): string {
    const scheda = r.numeroOrdineId ? schedeMap.get(r.numeroOrdineId) : null;
    const c = commessaDi(r);
    return [
      r.causale, r.numeroOrdine, r.commessaNr, r.fornitore, r.descrizioneMerce,
      scheda?.numeroScheda, scheda?.odp, scheda?.clienteInfo,
      c?.numeroCommessa, c?.cliente, c?.localita, c?.info,
    ].filter(Boolean).join(" ").toLowerCase();
  }

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return ritiri.filter((r) => {
      if (q && !testoRicerca(r).includes(q)) return false;
      if (filtroStato && r.stato !== filtroStato) return false;
      if (filtroTipo && r.tipoMovimento !== filtroTipo) return false;
      if (filtroDataAbilitato && filtroData && getDatePart(r.dataTrasporto) !== filtroData) return false;
      if (filtroUrgente && !r.urgenza) return false;
      return true;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ritiri, search, filtroStato, filtroTipo, filtroData, filtroDataAbilitato, filtroUrgente, schedeMap, commesseMap]);

  const filteredAttivi = useMemo(() => filtered.filter(r => r.stato !== "Fatto"), [filtered]);
  const allFatti       = useMemo(() => ritiri.filter(r => r.stato === "Fatto"), [ritiri]);

  // Raggruppamento per giorno — usato sia dalla tabella interattiva sia da quella di stampa.
  const gruppiGiorno = useMemo(() => {
    const groupMap = new Map<string, { dateKey: string; label: string; items: Ritiro[] }>();
    for (const r of filteredAttivi) {
      const dateKey = r.dataTrasporto ? getDatePart(r.dataTrasporto) : "senza-data";
      if (!groupMap.has(dateKey)) {
        let label: string;
        if (dateKey === "senza-data") {
          label = "Da programmare";
        } else {
          const raw = new Date(dateKey).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
          label = raw.charAt(0).toUpperCase() + raw.slice(1);
        }
        groupMap.set(dateKey, { dateKey, label, items: [] });
      }
      groupMap.get(dateKey)!.items.push(r);
    }
    return Array.from(groupMap.values()).sort((a, b) => {
      // I movimenti senza data sono lavoro da decidere: stanno in cima
      if (a.dateKey === "senza-data") return -1;
      if (b.dateKey === "senza-data") return 1;
      return a.dateKey.localeCompare(b.dateKey);
    });
  }, [filteredAttivi]);

  const filtriAttiviLabel = useMemo(() => {
    const parts: string[] = [];
    if (search) parts.push(`Ricerca: "${search}"`);
    if (filtroStato) parts.push(`Stato: ${filtroStato}`);
    if (filtroTipo) parts.push(`Tipo: ${filtroTipo}`);
    if (filtroDataAbilitato && filtroData) parts.push(`Data: ${filtroData}`);
    if (filtroUrgente) parts.push("Solo urgenti");
    return parts.length > 0 ? parts.join(" · ") : "Nessun filtro attivo";
  }, [search, filtroStato, filtroTipo, filtroData, filtroDataAbilitato, filtroUrgente]);

  // Fornitori unici nell'archivio
  const archFornitori = useMemo(() => {
    const set = new Set(allFatti.map(r => r.fornitore).filter(Boolean));
    return Array.from(set).sort();
  }, [allFatti]);

  const archivioFatti = useMemo(() => {
    const q = archSearch.toLowerCase().trim();
    return allFatti.filter(r => {
      if (q && !testoRicerca(r).includes(q)) return false;
      if (archTipo && r.tipoMovimento !== archTipo) return false;
      if (archFornitore && r.fornitore !== archFornitore) return false;
      if (archDa && getDatePart(r.dataTrasporto) < archDa) return false;
      if (archA && getDatePart(r.dataTrasporto) > archA) return false;
      return true;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allFatti, archSearch, archTipo, archFornitore, archDa, archA, schedeMap, commesseMap]);

  function handleSave(updated: Ritiro) {
    setRitiri((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    setEditing(null);
  }

  function handleCreated(ritiro: Ritiro) {
    setRitiri((prev) => [ritiro, ...prev]);
    setCreando(false);
  }

  async function handleDelete(id: string) {
    setLoadingIds((prev) => new Set(prev).add(id));
    try {
      const res = await fetch(`/api/ritiri/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Errore eliminazione");
      setRitiri((prev) => prev.filter((r) => r.id !== id));
      setConfirmDelete(null);
    } catch {
      setToast("Errore durante l'eliminazione. Riprova.");
    } finally {
      setLoadingIds((prev) => { const n = new Set(prev); n.delete(id); return n; });
    }
  }

  // Copertina della scheda in rollover (come in Schede di Produzione): handler da spalmare sull'area di hover
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  function hoverCopertina(scheda: Scheda | null | undefined) {
    const url = copertinaEffettiva(scheda, schedeMap);
    if (!url) return {};
    return {
      onMouseEnter: (e: React.MouseEvent) => setTooltip({ copertinaUrl: url, x: e.clientX, y: e.clientY }),
      onMouseMove: (e: React.MouseEvent) => setTooltip((t) => t ? { ...t, x: e.clientX, y: e.clientY } : null),
      onMouseLeave: () => setTooltip(null),
    };
  }

  const inputCls = "border rounded px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-300";

  // Card compatta di un movimento attivo — usata dalla vista split Ritiri | Consegne.
  // Stesse azioni della tabella: transizioni di stato, "Dal fornitore", etichetta, modifica, elimina.
  function renderCard(r: Ritiro, opz: { mostraTipo?: boolean; trascinabile?: boolean } = {}) {
    const isLoading = loadingIds.has(r.id);
    const transizioniPossibili = TRANSIZIONI[r.stato] ?? [];
    const statoBadge = STATO_BADGE[r.stato];
    const scheda = r.numeroOrdineId ? schedeMap.get(r.numeroOrdineId) : null;
    const pdfScheda = pdfSchedaEffettivo(scheda, schedeMap);
    const ora = (() => {
      if (!r.dataTrasporto || !r.dataTrasporto.includes("T")) return null;
      const dt = new Date(r.dataTrasporto);
      const h = dt.getHours(), m = dt.getMinutes();
      return (h !== 0 || m !== 0) ? `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}` : null;
    })();
    const commessa = commessaDi(r);
    const titolo = scheda
      ? [scheda.numeroScheda, scheda.odp || r.numeroOrdine].filter(Boolean).join(" - ")
      : (r.numeroOrdine || (r.commessaNr ? `Commessa ${r.commessaNr}` : "—"));
    const sottotitolo = commessa
      ? [commessa.numeroCommessa || r.commessaNr, commessa.cliente, commessa.localita, commessa.info].filter(Boolean).join(" - ")
      : (scheda?.clienteInfo || r.commessaNr || "");
    const hasDocs = r.ordineFornitore.length > 0 || (scheda?.pdfOrdineFornitore?.length ?? 0) > 0 || pdfScheda.length > 0 || r.foto.length > 0;
    return (
      <div
        key={r.id}
        className={`rounded-lg border bg-white p-3 space-y-2 shadow-sm ${opz.trascinabile ? "cursor-grab active:cursor-grabbing" : ""}`}
        style={{
          borderColor: "#e5e7eb",
          ...(r.nc ? { borderLeft: "3px solid #DC2626" } : {}),
          ...(trascinata === r.id ? { opacity: 0.4 } : {}),
        }}
        draggable={opz.trascinabile}
        onDragStart={opz.trascinabile ? (e) => {
          setTooltip(null);
          setTrascinata(r.id);
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", r.id);
        } : undefined}
        onDragEnd={opz.trascinabile ? () => { setTrascinata(null); setSopra(null); } : undefined}
      >
        {opz.mostraTipo && r.tipoMovimento && <TipoBadge tipo={r.tipoMovimento} />}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0" {...hoverCopertina(scheda)}>
            <div className="font-semibold leading-snug" style={{ color: "var(--color-black)" }}>{titolo}</div>
            {sottotitolo && <div className="text-sm mt-0.5" style={{ color: "var(--color-grey-mid)" }}>{sottotitolo}</div>}
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            {statoBadge ? (
              <span
                className="inline-flex items-center px-2.5 py-0.5 rounded-full border font-semibold whitespace-nowrap text-xs"
                style={{ background: statoBadge.bg, color: statoBadge.text, borderColor: statoBadge.border }}
              >
                <span className={statoBadge.blink ? "ritiro-blink" : ""}>{r.stato}</span>
              </span>
            ) : (
              <BadgeStato stato={r.stato} />
            )}
            {r.urgenza && (
              <span className="inline-flex items-center gap-0.5 text-xs font-bold px-1.5 py-0.5 rounded" style={{ background: "#FEE2E2", color: "#DC2626" }}>
                ⚠ Urgente
              </span>
            )}
          </div>
        </div>

        {(r.giroOrdine != null || ora) && (
          <div className="text-xs font-medium flex flex-wrap gap-x-3">
            {r.giroOrdine != null && (
              <span style={{ color: "#4338CA" }}>Giro {r.giroOrdine}{r.giroLavorazione ? ` · ${r.giroLavorazione}` : ""}</span>
            )}
            {ora && <span className="tabular-nums" style={{ color: "#6B7280" }}>⏱ {ora}</span>}
          </div>
        )}
        {r.descrizioneMerce && (
          <div className="font-semibold" style={{ color: "var(--color-black)" }} {...hoverCopertina(scheda)}>{r.descrizioneMerce}</div>
        )}
        <div className="text-sm flex flex-wrap items-center gap-x-2">
          <span style={{ color: r.fornitore ? "var(--color-black)" : "var(--color-grey-icon)" }}>{r.fornitore || "Nessun fornitore"}</span>
          {r.trasporto === "Fornitore" && <BadgeTrasportoFornitore />}
        </div>

        {hasDocs && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <DocLinks files={r.ordineFornitore} label="OF" />
            <DocLinks files={scheda?.pdfOrdineFornitore ?? []} label="PDF OF" />
            <DocLinks files={pdfScheda} label="PDF Scheda" />
            {r.foto.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {r.foto.map((f, i) => (
                  <a key={i} href={f.url} target="_blank" rel="noopener noreferrer" title={f.name || `Foto ${i + 1}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.url} alt={f.name || `Foto ${i + 1}`} className="rounded object-cover hover:opacity-80" style={{ width: 32, height: 32, border: "1px solid #e5e4e0" }} />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {renderProgramma(r)}

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t" style={{ borderColor: "#f0efeb" }}>
          {canWrite && transizioniPossibili.map((stato) => {
            const btn = TRANSIZIONE_BTN[stato] ?? { bg: "#6B7280", icon: "→" };
            return (
              <button
                key={stato}
                disabled={isLoading}
                onClick={() => handleStatoChange(r.id, stato)}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold text-white shadow-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:shadow-md active:scale-95"
                style={{ background: btn.bg }}
                title={`Segna come ${stato}`}
              >
                {isLoading
                  ? <span className="inline-block w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  : <span className="text-[0.65rem] leading-none">{btn.icon}</span>}
                {stato}
              </button>
            );
          })}
          {canWrite && r.stato !== "Fatto" && (
            <button
              disabled={isLoading}
              onClick={() => fattoDalFornitore(r)}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold text-white shadow-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:shadow-md active:scale-95"
              style={{ background: "#0E7490" }}
              title="Il fornitore ha portato o ritirato lui il materiale: segna Fatto"
            >
              <span className="text-[0.65rem] leading-none">⇄</span>
              Dal fornitore
            </button>
          )}
          <div className="ml-auto flex items-center gap-1.5">
            {canRegistro && r.giroId && (
              <button type="button" onClick={() => setRegistroDi(r)} title="Uscite e rientri parziali del giro"
                className="font-semibold px-2.5 py-1 rounded whitespace-nowrap transition-colors hover:opacity-80"
                style={{ color: "#92400E", background: "#FEF3C7", fontSize: "0.75rem", borderRadius: "var(--radius-badge)" }}>
                {r.stato === "Fatto" ? "Registro" : "Parziale"}
              </button>
            )}
            <a
              href={`/api/ritiri/${r.id}/etichetta`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold px-2 py-1 rounded transition-colors hover:opacity-80"
              style={{ color: "#1D4ED8", background: "rgba(29,78,216,0.07)", fontSize: "0.75rem", borderRadius: "var(--radius-badge)" }}
              title="Stampa etichetta PDF"
            >
              🖨️
            </a>
            {canWrite && (
              <button
                onClick={() => setEditing(r)}
                className="font-semibold px-2.5 py-1 rounded transition-colors hover:opacity-80"
                style={{ color: "var(--color-primary)", background: "rgba(240,143,37,0.08)", fontSize: "0.75rem", borderRadius: "var(--radius-badge)" }}
              >
                Modifica
              </button>
            )}
            {canDelete && (
              confirmDelete === r.id ? (
                <span className="inline-flex items-center gap-1">
                  <button
                    onClick={() => handleDelete(r.id)}
                    disabled={isLoading}
                    className="font-semibold px-2.5 py-1 rounded text-white transition-colors disabled:opacity-40"
                    style={{ background: "#DC2626", fontSize: "0.75rem", borderRadius: "var(--radius-badge)" }}
                  >
                    Conferma
                  </button>
                  <button
                    onClick={() => setConfirmDelete(null)}
                    className="font-semibold px-2 py-1 rounded transition-colors"
                    style={{ color: "#6B7280", background: "#F3F4F6", fontSize: "0.75rem", borderRadius: "var(--radius-badge)" }}
                  >
                    ✕
                  </button>
                </span>
              ) : (
                <button
                  onClick={() => setConfirmDelete(r.id)}
                  className="font-semibold px-2.5 py-1 rounded transition-colors hover:opacity-80"
                  style={{ color: "#DC2626", background: "rgba(220,38,38,0.07)", fontSize: "0.75rem", borderRadius: "var(--radius-badge)" }}
                >
                  Elimina
                </button>
              )
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <style>{`
        @keyframes ritiro-blink {
          0%, 49% { opacity: 1; }
          50%, 100% { opacity: 0.15; }
        }
        .ritiro-blink { animation: ritiro-blink 2s step-start infinite; }
      `}</style>

      {toast && (
        <div
          className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium border"
          style={{ background: "#FEF2F2", color: "#991B1B", borderColor: "#FECACA" }}
          role="alert"
        >
          <span className="text-base leading-none">⚠</span>
          {toast}
          <button onClick={() => setToast(null)} className="ml-auto text-base leading-none opacity-60 hover:opacity-100" aria-label="Chiudi">×</button>
        </div>
      )}

      {/* Intestazione: titolo a sinistra, Nuovo ritiro a destra */}
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
            Ritiri e Consegne
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--color-grey-mid)" }}>
            {ritiri.length} movimenti totali
          </p>
        </div>
        {canCreate && (
          <button
            onClick={() => setCreando(true)}
            className="flex items-center gap-2 px-5 py-2.5 text-base font-semibold text-white transition-opacity hover:opacity-90"
            style={{ background: "var(--color-primary)", borderRadius: "var(--radius-button)" }}
          >
            <span className="text-lg leading-none">+</span> Nuovo ritiro
          </button>
        )}
      </div>

      {/* Seconda riga: comandi secondari a destra */}
      <div className="no-print flex justify-end">
        <div className="flex flex-wrap items-center gap-2">
          {canWrite && scadutiAttivi.length > 0 && (
            <button
              onClick={() => setShowRiassegnaModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold transition-colors hover:opacity-80 disabled:opacity-40 border"
              style={{ color: "#92400E", background: "#FEF3C7", borderColor: "#F59E0B", borderRadius: "var(--radius-button)" }}
              title={`${scadutiAttivi.length} movimenti con data passata`}
            >
              ⏰ Riassegna a oggi ({scadutiAttivi.length})
            </button>
          )}
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold transition-colors hover:opacity-80 disabled:opacity-40 border"
            style={{ color: "var(--color-grey-mid)", background: "white", borderColor: "#E5E7EB", borderRadius: "var(--radius-button)" }}
            title="Ricarica i dati"
          >
            <span className={refreshing ? "inline-block animate-spin" : ""}>↻</span>
            {refreshing ? "Aggiornamento…" : "Aggiorna"}
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold transition-colors hover:opacity-80 disabled:opacity-40 border"
            style={{ color: "var(--color-grey-mid)", background: "white", borderColor: "#E5E7EB", borderRadius: "var(--radius-button)" }}
            title="Stampa i movimenti attivi con i filtri correnti"
          >
            🖨 Stampa Vista Corrente
          </button>
        </div>
      </div>

      {/* Terza riga: selettore vista, a destra sotto i comandi */}
      <div className="no-print flex justify-end">
        <div className="flex rounded-lg border overflow-hidden" style={{ borderColor: "#d1d5db" }}>
          {([["tabella", "Tabella"], ["split", "Ritiri | Consegne"], ["kanban", "Kanban"]] as const).map(([v, label]) => (
            <button
              key={v}
              onClick={() => cambiaVista(v)}
              className="px-3 py-1.5 text-sm font-medium transition-colors"
              style={vista === v
                ? { background: "var(--color-primary)", color: "white" }
                : { background: "white", color: "var(--color-grey-mid)" }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Filtri attivi */}
      <div className="flex flex-wrap gap-3 no-print">
        <input
          className={inputCls + " min-w-48"}
          placeholder="Cerca ODP, scheda, commessa, cliente, fornitore…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {vista !== "kanban" && (
          <select className={inputCls} value={filtroStato} onChange={(e) => setFiltroStato(e.target.value)}>
            <option value="">Tutti gli stati</option>
            {statiUniq.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        )}
        {vista !== "split" && (
          <select className={inputCls} value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)}>
            <option value="">Tutti i tipi</option>
            {tipiUniq.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={filtroDataAbilitato}
            onChange={(e) => setFiltroDataAbilitato(e.target.checked)}
            className="accent-orange-500"
          />
          <input
            type="date"
            className={inputCls}
            value={filtroData}
            onChange={(e) => setFiltroData(e.target.value)}
            disabled={!filtroDataAbilitato}
            style={{ opacity: filtroDataAbilitato ? 1 : 0.4 }}
          />
        </label>
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={filtroUrgente} onChange={(e) => setFiltroUrgente(e.target.checked)} className="accent-orange-500" />
          Solo urgenti
        </label>
        <span className="text-sm self-center" style={{ color: "var(--color-grey-mid)" }}>
          {filteredAttivi.length} attivi · {allFatti.length} completati
        </span>
      </div>

      {/* ── Vista split: Ritiri a sinistra, Consegne a destra ── */}
      {vista === "split" && (
        <div className="no-print grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {(["Ritiro", "Consegna"] as const).map((tipo) => {
            const cfg = TIPO_CONFIG[tipo];
            const gruppi = gruppiGiorno
              .map(g => ({ ...g, items: g.items.filter(r => r.tipoMovimento === tipo) }))
              .filter(g => g.items.length > 0);
            const totale = gruppi.reduce((n, g) => n + g.items.length, 0);
            return (
              <div key={tipo} className="rounded-lg border overflow-hidden bg-[#faf9f7]" style={{ borderColor: "#e5e7eb" }}>
                <div className="flex items-center justify-between px-4 py-3 border-b" style={{ background: cfg.bg, borderColor: cfg.border }}>
                  <TipoBadge tipo={tipo} />
                  <span className="text-sm font-bold tabular-nums" style={{ color: cfg.text }}>
                    {totale} attiv{totale === 1 ? "o" : "i"}
                  </span>
                </div>
                <div className="p-3 space-y-4">
                  {gruppi.length === 0 ? (
                    <p className="py-10 text-center text-sm" style={{ color: "var(--color-grey-mid)" }}>
                      Nessun{tipo === "Ritiro" ? " ritiro" : "a consegna"} attiv{tipo === "Ritiro" ? "o" : "a"}
                    </p>
                  ) : gruppi.map(({ dateKey, label, items }) => (
                    <div key={dateKey} className="space-y-2">
                      <GiornoHeader dateKey={dateKey} label={label} count={items.length} todayStr={todayStr} compatto />
                      {items.map(r => renderCard(r))}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Vista kanban per stato: si trascina una card su un'altra colonna per cambiarne lo stato ── */}
      {vista === "kanban" && (
        <div className="no-print grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
          {COLONNE_KANBAN.map((col) => {
            // Da Fare / In corso: tutti gli attivi filtrati, raggruppati per giorno.
            // Fatto: solo quelli completati oggi (lo storico resta nell'Archivio qui sotto).
            const gruppi = col.stato === "Fatto"
              ? (() => {
                  const items = filtered.filter(r => r.stato === "Fatto" && getDatePart(r.dataFatto) === todayStr);
                  return items.length ? [{ dateKey: "fatti-oggi", label: "", items }] : [];
                })()
              : gruppiGiorno
                  .map(g => ({ ...g, items: g.items.filter(r => r.stato === col.stato) }))
                  .filter(g => g.items.length > 0);
            const totale = gruppi.reduce((n, g) => n + g.items.length, 0);
            const evidenzia = sopra === col.stato && trascinata !== null;
            return (
              <div
                key={col.stato}
                className="rounded-lg border overflow-hidden transition-colors"
                style={{
                  borderColor: evidenzia ? col.band : "#e5e7eb",
                  background: evidenzia ? col.drop : "#faf9f7",
                  outline: evidenzia ? `2px dashed ${col.band}` : undefined,
                }}
                onDragOver={(e) => { if (trascinata && canWrite) { e.preventDefault(); setSopra(col.stato); } }}
                onDragLeave={() => setSopra((v) => (v === col.stato ? null : v))}
                onDrop={(e) => { e.preventDefault(); rilascia(col.stato); }}
              >
                <div className="flex items-center justify-between px-4 py-3" style={{ background: col.band }}>
                  <h3 className="text-sm font-bold uppercase tracking-wide text-white">{col.titolo}</h3>
                  <span className="inline-flex items-center justify-center rounded-full text-xs font-bold min-w-6 h-6 px-1.5 bg-white/90" style={{ color: col.band }}>
                    {totale}
                  </span>
                </div>
                <div className="p-3 space-y-4 min-h-32">
                  {gruppi.length === 0 ? (
                    <p className="py-8 text-center text-sm" style={{ color: "var(--color-grey-mid)" }}>
                      {col.vuoto}
                    </p>
                  ) : gruppi.map(({ dateKey, label, items }) => (
                    <div key={dateKey} className="space-y-2">
                      {label && <GiornoHeader dateKey={dateKey} label={label} count={items.length} todayStr={todayStr} compatto />}
                      {items.map(r => renderCard(r, { mostraTipo: true, trascinabile: canWrite }))}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Tabella attivi ── */}
      {vista === "tabella" && (
      <div className="no-print overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full" style={{ fontSize: "0.95rem" }}>
          <thead>
            <tr className="border-b text-left text-xs font-bold uppercase tracking-wide" style={{ color: "var(--color-grey-mid)", background: "#faf9f7" }}>
              <th className="px-4 py-4">Tipo</th>
              <th className="px-4 py-4">ODP / Commessa</th>
              <th className="px-4 py-4">Scheda</th>
              <th className="px-4 py-4">Descrizione</th>
              <th className="px-4 py-4">Stato</th>
              <th className="px-4 py-4">Fornitore</th>
              <th className="px-4 py-4">Ordine Fornitore</th>
              <th className="px-4 py-4">PDF Scheda</th>
              <th className="px-4 py-4">Foto</th>
              <th className="px-4 py-4">Azioni</th>
            </tr>
          </thead>
          <tbody>
            {filteredAttivi.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-14 text-center" style={{ color: "var(--color-grey-mid)", fontSize: "0.95rem" }}>
                  Nessun movimento attivo
                </td>
              </tr>
            ) : (
              (() => {
                return gruppiGiorno.flatMap(({ dateKey, label, items }) => [
                  <tr key={`day-${dateKey}`}>
                    <td colSpan={10} className="px-3 pt-5 pb-2 bg-white">
                      <GiornoHeader dateKey={dateKey} label={label} count={items.length} todayStr={todayStr} />
                    </td>
                  </tr>,
                  ...items.map((r) => {
                    const isLoading = loadingIds.has(r.id);
                    const transizioniPossibili = TRANSIZIONI[r.stato] ?? [];
                    const statoBadge = STATO_BADGE[r.stato];
                    const scheda = r.numeroOrdineId ? schedeMap.get(r.numeroOrdineId) : null;
                    return (
                      <tr key={r.id} className="border-b last:border-0 hover:bg-orange-50/30 transition-colors" style={r.nc ? { borderLeft: "3px solid #DC2626" } : {}}>
                        <td className="px-4 py-4">
                          {r.tipoMovimento ? <TipoBadge tipo={r.tipoMovimento} /> : "—"}
                        </td>
                        <td className="px-4 py-4">
                          <div>
                            <RifCell r={r} schedeMap={schedeMap} />
                            {r.dataTrasporto && r.dataTrasporto.includes("T") && (() => {
                              const dt = new Date(r.dataTrasporto);
                              const h = dt.getHours(), m = dt.getMinutes();
                              return (h !== 0 || m !== 0) ? (
                                <div className="text-xs mt-0.5 font-medium tabular-nums" style={{ color: "#6B7280" }}>
                                  ⏱ {String(h).padStart(2,"0")}:{String(m).padStart(2,"0")}
                                </div>
                              ) : null;
                            })()}
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          {scheda ? (
                            <div>
                              <span className="font-semibold tabular-nums" style={{ color: "var(--color-black)" }}>
                                {scheda.numeroScheda || scheda.odp}
                              </span>
                              {scheda.clienteInfo && <div className="text-xs mt-0.5" style={{ color: "var(--color-grey-mid)" }}>{scheda.clienteInfo}</div>}
                            </div>
                          ) : "—"}
                        </td>
                        <td className="px-4 py-4 font-semibold" style={{ color: "var(--color-black)" }}>{r.descrizioneMerce || "—"}</td>
                        <td className="px-4 py-4">
                          {statoBadge ? (
                            <span
                              className="inline-flex items-center px-3 py-1 rounded-full border font-semibold whitespace-nowrap"
                              style={{ background: statoBadge.bg, color: statoBadge.text, borderColor: statoBadge.border, fontSize: "0.85rem" }}
                            >
                              <span className={statoBadge.blink ? "ritiro-blink" : ""}>{r.stato}</span>
                            </span>
                          ) : (
                            <BadgeStato stato={r.stato} />
                          )}
                        </td>
                        <td className="px-4 py-4">
                          <div>
                            {r.urgenza && (
                              <div className="mb-0.5">
                                <span className="inline-flex items-center gap-0.5 text-xs font-bold px-1.5 py-0.5 rounded" style={{ background: "#FEE2E2", color: "#DC2626" }}>
                                  ⚠ Urgente
                                </span>
                              </div>
                            )}
                            <div style={{ color: r.fornitore ? "var(--color-black)" : "var(--color-grey-icon)" }}>
                              {r.fornitore || "—"}
                            </div>
                            {r.trasporto === "Fornitore" && <BadgeTrasportoFornitore />}
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex flex-col gap-1">
                            <DocLinks files={r.ordineFornitore} label="OF" />
                            <DocLinks files={scheda?.pdfOrdineFornitore ?? []} label="PDF OF" />
                            {!r.ordineFornitore.length && !(scheda?.pdfOrdineFornitore?.length) && (
                              <span style={{ color: "var(--color-grey-icon)" }}>—</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-4" {...hoverCopertina(scheda)}>
                          <DocLinks files={pdfSchedaEffettivo(scheda, schedeMap)} label="PDF Scheda" />
                          {!pdfSchedaEffettivo(scheda, schedeMap).length && <span style={{ color: "var(--color-grey-icon)" }}>—</span>}
                        </td>
                        <td className="px-4 py-4">
                          {r.foto.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {r.foto.map((f, i) => (
                                <a key={i} href={f.url} target="_blank" rel="noopener noreferrer" title={f.name || `Foto ${i + 1}`}>
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={f.url}
                                    alt={f.name || `Foto ${i + 1}`}
                                    className="rounded object-cover hover:opacity-80 transition-opacity"
                                    style={{ width: 36, height: 36, border: "1px solid #e5e4e0" }}
                                  />
                                </a>
                              ))}
                            </div>
                          ) : (
                            <span style={{ color: "var(--color-grey-icon)" }}>—</span>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          {!r.dataTrasporto && canDelete && <div className="mb-2">{renderProgramma(r)}</div>}
                          {canWrite && (
                            <div className="flex items-center gap-2 mb-2">
                              {transizioniPossibili.map((stato) => (
                                <BtnComando
                                  key={stato}
                                  colore={TRANSIZIONE_BTN[stato]?.bg ?? "#6B7280"}
                                  icon={TRANSIZIONE_BTN[stato]?.icon ?? "→"}
                                  label={stato}
                                  loading={isLoading}
                                  onClick={() => handleStatoChange(r.id, stato)}
                                  title={`Segna come ${stato}`}
                                />
                              ))}
                              <BtnComando
                                colore="#0E7490"
                                icon="⇄"
                                label="Dal fornitore"
                                loading={isLoading}
                                onClick={() => fattoDalFornitore(r)}
                                title="Il fornitore ha portato o ritirato lui il materiale: segna Fatto"
                              />
                            </div>
                          )}
                          <div className="flex items-center gap-2">
                            {canRegistro && r.giroId && (
                              <button type="button" onClick={() => setRegistroDi(r)} title="Uscite e rientri parziali del giro"
                                className="font-semibold px-2.5 py-1 rounded whitespace-nowrap transition-colors hover:opacity-80"
                                style={{ color: "#92400E", background: "#FEF3C7", fontSize: "0.75rem", borderRadius: "var(--radius-badge)" }}>
                                {r.stato === "Fatto" ? "Registro" : "Parziale"}
                              </button>
                            )}
                            <a
                              href={`/api/ritiri/${r.id}/etichetta`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold px-3 py-1 rounded transition-colors hover:opacity-80 inline-flex items-center gap-1"
                              style={{ color: "#1D4ED8", background: "rgba(29,78,216,0.07)", fontSize: "0.8rem", borderRadius: "var(--radius-badge)" }}
                              title="Stampa etichetta PDF"
                            >
                              🖨️ Etichetta
                            </a>
                            {canWrite && (
                              <button
                                onClick={() => setEditing(r)}
                                className="font-semibold px-3 py-1 rounded transition-colors hover:opacity-80"
                                style={{ color: "var(--color-primary)", background: "rgba(240,143,37,0.08)", fontSize: "0.8rem", borderRadius: "var(--radius-badge)" }}
                              >
                                Modifica
                              </button>
                            )}
                            {canDelete && (
                              confirmDelete === r.id ? (
                                <span className="inline-flex items-center gap-1">
                                  <button
                                    onClick={() => handleDelete(r.id)}
                                    disabled={isLoading}
                                    className="font-semibold px-3 py-1 rounded text-white transition-colors disabled:opacity-40"
                                    style={{ background: "#DC2626", fontSize: "0.8rem", borderRadius: "var(--radius-badge)" }}
                                  >
                                    Conferma
                                  </button>
                                  <button
                                    onClick={() => setConfirmDelete(null)}
                                    className="font-semibold px-2 py-1 rounded transition-colors"
                                    style={{ color: "#6B7280", background: "#F3F4F6", fontSize: "0.8rem", borderRadius: "var(--radius-badge)" }}
                                  >
                                    ✕
                                  </button>
                                </span>
                              ) : (
                                <button
                                  onClick={() => setConfirmDelete(r.id)}
                                  className="font-semibold px-3 py-1 rounded transition-colors hover:opacity-80"
                                  style={{ color: "#DC2626", background: "rgba(220,38,38,0.07)", fontSize: "0.8rem", borderRadius: "var(--radius-badge)" }}
                                >
                                  Elimina
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  }),
                ]);
              })()
            )}
          </tbody>
        </table>
      </div>
      )}

      {/* Intestazione di stampa — logo + titolo + filtri attivi */}
      <div className="print-header hidden">
        <div className="print-brand" style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/modar-logo.png"
            alt="Modar"
            width={80}
            height={80}
            style={{ height: 80, width: 80, objectFit: "contain", background: "#000", borderRadius: 5, padding: 4, flexShrink: 0 }}
          />
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "#1A1918" }}>MES DASHBOARD — RIEPILOGHI</span>
        </div>
        <div className="print-header-row">
          <h1>Ritiri e Consegne</h1>
          <div className="print-filters">
            <strong>Filtri:</strong> {filtriAttiviLabel}
          </div>
        </div>
        <div className="print-meta">
          {filteredAttivi.length} movimenti attivi · stampato il {new Date().toLocaleDateString("it-IT")} alle {new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}
        </div>
      </div>

      {/* Tabella di stampa — raggruppata per giorno come la vista interattiva, senza azioni/foto */}
      <table className="print-table hidden">
        <thead>
          <tr>
            <th>ODP / Commessa</th>
            <th>Scheda</th>
            <th>Descrizione</th>
            <th>Tipo</th>
            <th>Stato</th>
            <th>Fornitore</th>
          </tr>
        </thead>
        <tbody>
          {gruppiGiorno.flatMap(({ dateKey, label, items }) => [
            <tr key={`print-day-${dateKey}`}>
              <td colSpan={6} style={{ fontWeight: 700, background: "#f3f3f3" }}>{label}</td>
            </tr>,
            ...items.map((r) => {
              const scheda = r.numeroOrdineId ? schedeMap.get(r.numeroOrdineId) : null;
              return (
                <tr key={r.id}>
                  <td>{r.numeroOrdine || r.commessaNr || "—"}</td>
                  <td>{scheda ? (scheda.numeroScheda || scheda.odp) : "—"}</td>
                  <td>{r.descrizioneMerce || "—"}</td>
                  <td>{r.tipoMovimento || "—"}{r.urgenza ? " (Urgente)" : ""}</td>
                  <td>{r.stato || "—"}</td>
                  <td>{r.fornitore || "—"}{r.trasporto === "Fornitore" ? " (porta il fornitore)" : ""}</td>
                </tr>
              );
            }),
          ])}
        </tbody>
      </table>

      {/* ── Separatore archivio ── */}
      <div className="no-print mt-10 mb-6 flex items-center gap-4">
        <hr className="flex-1" style={{ borderColor: "#D1D5DB" }} />
        <span className="text-xs font-bold uppercase tracking-widest px-2" style={{ color: "var(--color-grey-mid)" }}>Archivio</span>
        <hr className="flex-1" style={{ borderColor: "#D1D5DB" }} />
      </div>

      {/* ── Archivio Completati ── */}
      <div className="no-print pb-4 rounded-lg border" style={{ borderColor: "#e5e4e0" }}>
        <button
          onClick={() => setArchivioAperto((v) => !v)}
          className="w-full flex items-center gap-2 px-3 py-2.5 text-left rounded-lg hover:bg-gray-50 transition-colors"
        >
          <span
            className="text-xs transition-transform"
            style={{ color: "var(--color-grey-icon)", transform: archivioAperto ? "rotate(90deg)" : "rotate(0deg)", display: "inline-block" }}
          >
            ▶
          </span>
          <h2 className="text-sm font-bold uppercase tracking-wide" style={{ color: "var(--color-grey-mid)" }}>
            Archivio Completati ({allFatti.length})
          </h2>
          <span className="text-xs font-normal normal-case" style={{ color: "var(--color-grey-icon)" }}>
            {archivioAperto ? "— clicca per comprimere" : "— clicca per espandere"}
          </span>
        </button>

        {archivioAperto && (
        <div className="px-3">
        {/* Filtri archivio */}
        <div className="flex flex-wrap gap-2 mb-3">
          <input
            className={inputCls}
            placeholder="Cerca nell'archivio…"
            value={archSearch}
            onChange={e => setArchSearch(e.target.value)}
            style={{ minWidth: 180 }}
          />
          <select className={inputCls} value={archTipo} onChange={e => setArchTipo(e.target.value)}>
            <option value="">Tutti i tipi</option>
            {tipiUniq.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          {archFornitori.length > 0 && (
            <select className={inputCls} value={archFornitore} onChange={e => setArchFornitore(e.target.value)}>
              <option value="">Tutti i fornitori</option>
              {archFornitori.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          )}
          <input type="date" className={inputCls} value={archDa} onChange={e => setArchDa(e.target.value)} title="Da data" />
          <span className="self-center text-xs" style={{ color: "var(--color-grey-mid)" }}>→</span>
          <input type="date" className={inputCls} value={archA} onChange={e => setArchA(e.target.value)} title="A data" />
          {(archSearch || archTipo || archFornitore || archDa || archA) && (
            <button
              onClick={() => { setArchSearch(""); setArchTipo(""); setArchFornitore(""); setArchDa(""); setArchA(""); }}
              className="text-xs px-2 py-1.5 rounded border font-medium hover:bg-gray-50 transition-colors"
              style={{ color: "#6B7280", borderColor: "#E5E7EB" }}
            >
              ✕ Pulisci
            </button>
          )}
        </div>

        {allFatti.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--color-grey-mid)" }}>Nessun movimento completato.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
            <table className="min-w-full" style={{ fontSize: "0.9rem" }}>
              <thead>
                <tr className="border-b text-left text-xs font-bold uppercase tracking-wide" style={{ color: "var(--color-grey-mid)", background: "#faf9f7" }}>
                  <th className="px-3 py-3"></th>
                  <th className="px-4 py-3">Data trasporto</th>
                  <th className="px-4 py-3">Completato il</th>
                  <th className="px-4 py-3">ODP / Commessa</th>
                  <th className="px-4 py-3">Scheda</th>
                  <th className="px-4 py-3">Descrizione</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Fornitore</th>
                  <th className="px-4 py-3">Foto</th>
                  <th className="px-4 py-3">Azioni</th>
                </tr>
              </thead>
              <tbody>
                {archivioFatti.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-sm" style={{ color: "var(--color-grey-mid)" }}>
                      Nessun risultato per i filtri selezionati
                    </td>
                  </tr>
                ) : (
                  archivioFatti.map((r) => {
                    const scheda = r.numeroOrdineId ? schedeMap.get(r.numeroOrdineId) : null;
                    const isLoading = loadingIds.has(r.id);
                    return (
                      <tr key={r.id} className="border-b last:border-0 hover:bg-green-50/30 transition-colors" style={{ opacity: 0.92 }}>
                        <td className="px-3 py-3">
                          <span
                            className="inline-flex items-center justify-center w-6 h-6 rounded-full text-sm font-bold"
                            style={{ background: "#D1FAE5", color: "#065F46" }}
                          >✓</span>
                        </td>
                        <td className="px-4 py-3 tabular-nums text-sm whitespace-nowrap" style={{ color: "var(--color-grey-mid)" }}>
                          {fmt(r.dataTrasporto)}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-sm whitespace-nowrap">
                          {r.dataFatto ? (
                            <span style={{ color: "#065F46" }}>{fmt(r.dataFatto)}</span>
                          ) : (
                            <span style={{ color: "var(--color-grey-icon)" }}>—</span>
                          )}
                        </td>
                        <td className="px-4 py-3" {...hoverCopertina(scheda)}>
                          <RifCell r={r} schedeMap={schedeMap} />
                        </td>
                        <td className="px-4 py-3" {...hoverCopertina(scheda)}>
                          {scheda ? (
                            <div>
                              <span className="font-semibold tabular-nums text-sm" style={{ color: "var(--color-black)" }}>
                                {scheda.numeroScheda || scheda.odp}
                              </span>
                              {scheda.clienteInfo && <div className="text-xs mt-0.5" style={{ color: "var(--color-grey-mid)" }}>{scheda.clienteInfo}</div>}
                            </div>
                          ) : "—"}
                        </td>
                        <td className="px-4 py-3 font-medium text-sm" style={{ color: "var(--color-black)" }}>{r.descrizioneMerce || "—"}</td>
                        <td className="px-4 py-3">
                          {r.tipoMovimento ? <TipoBadge tipo={r.tipoMovimento} /> : "—"}
                        </td>
                        <td className="px-4 py-3 text-sm" style={{ color: r.fornitore ? "var(--color-black)" : "var(--color-grey-icon)" }}>
                          {r.urgenza && <span className="inline-flex items-center gap-0.5 text-xs font-bold mr-1 px-1.5 py-0.5 rounded" style={{ background: "#FEE2E2", color: "#DC2626" }}>⚠</span>}
                          {r.fornitore || "—"}
                          {r.trasporto === "Fornitore" && <div><BadgeTrasportoFornitore /></div>}
                        </td>
                        <td className="px-4 py-3">
                          {r.foto.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {r.foto.slice(0, 3).map((f, i) => (
                                <a key={i} href={f.url} target="_blank" rel="noopener noreferrer">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={f.url} alt="" className="rounded object-cover" style={{ width: 28, height: 28, border: "1px solid #e5e4e0" }} />
                                </a>
                              ))}
                              {r.foto.length > 3 && <span className="text-xs self-center" style={{ color: "var(--color-grey-mid)" }}>+{r.foto.length - 3}</span>}
                            </div>
                          ) : <span style={{ color: "var(--color-grey-icon)" }}>—</span>}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            {canRegistro && r.giroId && (
                              <button type="button" onClick={() => setRegistroDi(r)} title="Uscite e rientri parziali del giro"
                                className="font-semibold px-2.5 py-1 rounded whitespace-nowrap transition-colors hover:opacity-80"
                                style={{ color: "#92400E", background: "#FEF3C7", fontSize: "0.75rem", borderRadius: "var(--radius-badge)" }}>
                                {r.stato === "Fatto" ? "Registro" : "Parziale"}
                              </button>
                            )}
                            <a
                              href={`/api/ritiri/${r.id}/etichetta`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold px-2.5 py-1 rounded transition-colors hover:opacity-80 inline-flex items-center gap-1"
                              style={{ color: "#1D4ED8", background: "rgba(29,78,216,0.07)", fontSize: "0.75rem", borderRadius: "var(--radius-badge)" }}
                            >
                              🖨️ Etichetta
                            </a>
                            {canWrite && (
                              <button
                                onClick={() => handleStatoChange(r.id, "In corso")}
                                disabled={isLoading}
                                title="Riapri"
                                className="font-semibold px-2.5 py-1 rounded border transition-colors hover:opacity-80 disabled:opacity-40"
                                style={{ background: "#FEF3C7", color: "#92400E", borderColor: "#FCD34D", fontSize: "0.75rem", borderRadius: "var(--radius-badge)" }}
                              >
                                ↩ Riapri
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
        </div>
        )}
      </div>

      {/* ── Modal Riassegna a oggi ── */}
      {showRiassegnaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={() => !reassigning && setShowRiassegnaModal(false)}>
          <div
            className="w-full max-w-md bg-white rounded-lg shadow-2xl"
            style={{ borderRadius: "var(--radius-modal)" }}
            onClick={e => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b flex items-start gap-3">
              <span className="text-2xl leading-none mt-0.5">⏰</span>
              <div>
                <h2 className="font-semibold text-base">Riassegna movimenti scaduti</h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--color-grey-mid)" }}>
                  {scadutiAttivi.length} moviment{scadutiAttivi.length === 1 ? "o" : "i"} con data precedente a oggi
                </p>
              </div>
            </div>
            <div className="px-6 py-4">
              <p className="text-sm mb-3" style={{ color: "var(--color-grey-mid)" }}>
                La data trasporto verrà aggiornata a <strong style={{ color: "var(--color-black)" }}>{new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })}</strong>.
                {scadutiAttivi.some(r => r.dataTrasporto?.includes("T") && (() => { const dt = new Date(r.dataTrasporto!); return dt.getHours() !== 0 || dt.getMinutes() !== 0; })()) &&
                  " Gli orari esistenti verranno mantenuti."
                }
              </p>
              <ul className="space-y-1.5 max-h-48 overflow-y-auto">
                {scadutiAttivi.map(r => (
                  <li key={r.id} className="flex items-center gap-2 text-sm px-3 py-2 rounded" style={{ background: "#FEF3C7" }}>
                    <span className="font-semibold tabular-nums" style={{ color: "#92400E" }}>
                      {r.numeroOrdine || r.commessaNr || "—"}
                    </span>
                    <span style={{ color: "#78716C" }}>{r.descrizioneMerce || r.causale || ""}</span>
                    <span className="ml-auto tabular-nums text-xs" style={{ color: "#92400E" }}>
                      {fmt(r.dataTrasporto)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="px-6 py-4 border-t flex justify-end gap-3">
              <button
                onClick={() => setShowRiassegnaModal(false)}
                disabled={reassigning}
                className="px-4 py-2 text-sm rounded border font-medium hover:bg-gray-50 transition-colors disabled:opacity-40"
              >
                Annulla
              </button>
              <button
                onClick={handleRiassegnaOggi}
                disabled={reassigning}
                className="px-4 py-2 text-sm rounded font-semibold text-white transition-colors disabled:opacity-60 flex items-center gap-2"
                style={{ background: reassigning ? "var(--color-grey-mid)" : "#D97706", borderRadius: "var(--radius-button)" }}
              >
                {reassigning && <span className="inline-block w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                {reassigning ? "Aggiornamento…" : `Riassegna ${scadutiAttivi.length} moviment${scadutiAttivi.length === 1 ? "o" : "i"}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal conferma stato su data non odierna ── */}
      {confermaStato && (() => {
        const r = ritiri.find(r => r.id === confermaStato.id);
        const dataFmt = r?.dataTrasporto ? fmt(r.dataTrasporto) : "—";
        const todayFmt = new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });

        function buildTodayDate(): string {
          const p = (n: number) => String(n).padStart(2, "0");
          const today = new Date();
          const prefix = `${today.getFullYear()}-${p(today.getMonth()+1)}-${p(today.getDate())}`;
          // Colonna DATE: solo la data locale, mai un ISO UTC (vedi handleRiassegnaOggi)
          return prefix;
        }

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={() => setConfermaStato(null)}>
            <div
              className="w-full max-w-sm bg-white rounded-lg shadow-2xl"
              style={{ borderRadius: "var(--radius-modal)" }}
              onClick={e => e.stopPropagation()}
            >
              <div className="px-6 py-4 border-b">
                <h2 className="font-semibold text-base">Movimento non di oggi</h2>
                <p className="text-xs mt-1" style={{ color: "var(--color-grey-mid)" }}>
                  Data trasporto: <strong>{dataFmt}</strong>
                </p>
              </div>
              <div className="px-6 py-4 text-sm" style={{ color: "var(--color-grey-mid)" }}>
                Vuoi spostare il movimento a <strong style={{ color: "var(--color-black)" }}>{todayFmt}</strong>?
              </div>
              <div className="px-6 py-4 border-t flex flex-col gap-2">
                <button
                  onClick={() => {
                    const newDate = buildTodayDate();
                    doStatoChange(confermaStato.id, confermaStato.nuovoStato, newDate);
                    setConfermaStato(null);
                  }}
                  className="w-full px-4 py-2 text-sm rounded font-semibold text-white transition-colors"
                  style={{ background: "var(--color-primary)", borderRadius: "var(--radius-button)" }}
                >
                  Sì, sposta a oggi e aggiorna stato
                </button>
                <button
                  onClick={() => {
                    doStatoChange(confermaStato.id, confermaStato.nuovoStato);
                    setConfermaStato(null);
                  }}
                  className="w-full px-4 py-2 text-sm rounded font-medium border transition-colors hover:bg-gray-50"
                  style={{ borderRadius: "var(--radius-button)" }}
                >
                  Solo aggiorna stato (mantieni data)
                </button>
                <button
                  onClick={() => setConfermaStato(null)}
                  className="w-full px-4 py-2 text-sm rounded font-medium transition-colors hover:bg-gray-50"
                  style={{ color: "var(--color-grey-mid)", borderRadius: "var(--radius-button)" }}
                >
                  Annulla
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      <CopertinaTooltip tooltip={tooltip} />

      {creando && (
        <FormNuovoRitiro
          schede={schede}
          fornitori={fornitori}
          commesse={commesse}
          onClose={() => setCreando(false)}
          onCreated={handleCreated}
        />
      )}
      {registroDi && (
        <RiquadroRegistroGiro movimento={registroDi} canEdit={canRegistro} onCambiato={handleRefresh} onClose={() => setRegistroDi(null)} />
      )}
      {editing && (
        <FormModificaRitiro
          ritiro={editing}
          schede={schede}
          fornitori={fornitori}
          commesse={commesse}
          onClose={() => setEditing(null)}
          onSave={handleSave}
        />
      )}
    </div>
  );
}

// Pulsante di comando nella colonna Azioni: rettangolo con bordo e fondo tenue, come Modifica/Etichetta,
// così non si confonde con i badge di stato/tipo
function BtnComando({ colore, icon, label, loading, onClick, title }: {
  colore: string; icon: string; label: string; loading: boolean; onClick: () => void; title: string;
}) {
  return (
    <button
      disabled={loading}
      onClick={onClick}
      title={title}
      className="inline-flex items-center gap-1 font-semibold px-3 py-1 border whitespace-nowrap transition-colors hover:brightness-95 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
      style={{ color: colore, background: `${colore}14`, borderColor: `${colore}66`, fontSize: "0.8rem", borderRadius: "var(--radius-badge)" }}
    >
      {loading
        ? <span className="inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
        : <span className="text-[0.7rem] leading-none">{icon}</span>}
      {label}
    </button>
  );
}

// Intestazione di un gruppo-giorno: banda con data in evidenza, etichetta relativa (In ritardo / Oggi / Domani)
// e conteggio, così nella lista lunga si capisce subito dove inizia ogni giorno
function GiornoHeader({ dateKey, label, count, todayStr, compatto = false }: {
  dateKey: string; label: string; count: number; todayStr: string; compatto?: boolean;
}) {
  const domani = (() => {
    const d = new Date(`${todayStr}T12:00`);
    d.setDate(d.getDate() + 1);
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  })();
  const rel =
    dateKey === "senza-data" ? { txt: "Manca la data", bg: "#FEF3C7", fg: "#92400E", accent: "#D97706" }
    : dateKey < todayStr ? { txt: "In ritardo", bg: "#FEE2E2", fg: "#B91C1C", accent: "#DC2626" }
    : dateKey === todayStr ? { txt: "Oggi", bg: "#FFEDD5", fg: "#C2410C", accent: "var(--color-primary)" }
    : dateKey === domani ? { txt: "Domani", bg: "#DBEAFE", fg: "#1D4ED8", accent: "#3B82F6" }
    : null;
  const accent = rel?.accent ?? "#4B5563";
  return (
    <div
      className={`flex items-center gap-3 rounded-md ${compatto ? "px-3 py-1.5" : "px-4 py-2.5"}`}
      style={{ background: dateKey === "senza-data" ? "#FFFBEB" : "#F3F2EE", borderLeft: `4px solid ${accent}` }}
    >
      <span className={compatto ? "text-sm" : "text-base"} aria-hidden="true">{dateKey === "senza-data" ? "🗂" : "📅"}</span>
      <span className={`font-bold ${compatto ? "text-sm" : "text-base"}`} style={{ color: "var(--color-black)" }}>{label}</span>
      {rel && (
        <span className="text-xs font-bold uppercase tracking-wide px-2 py-0.5 rounded-full" style={{ background: rel.bg, color: rel.fg }}>
          {rel.txt}
        </span>
      )}
      <span className="ml-auto text-xs font-semibold tabular-nums" style={{ color: "var(--color-grey-mid)" }}>
        {count} moviment{count === 1 ? "o" : "i"}
      </span>
    </div>
  );
}

function ProgrammaRapido({ todayStr, rientroPrevisto, loading, onProgramma }: {
  todayStr: string; rientroPrevisto: string | null; loading: boolean; onProgramma: (data: string) => void;
}) {
  const [data, setData] = useState("");
  const iso = (d: Date) => {
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  // Prossimo giorno lavorativo (salta sabato e domenica; per i festivi c'è il campo data)
  const prossimo = new Date(`${todayStr}T12:00`);
  do { prossimo.setDate(prossimo.getDate() + 1); } while (prossimo.getDay() === 0 || prossimo.getDay() === 6);
  const prossimoLabel = prossimo.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "numeric" });
  const btn = "px-2.5 py-1.5 rounded text-xs font-bold border bg-white whitespace-nowrap hover:bg-amber-100 disabled:opacity-40";
  const stile = { borderColor: "#F59E0B", color: "#92400E" };

  return (
    <div className="rounded-md p-2 space-y-1.5" style={{ background: "#FFFBEB", border: "1px dashed #F59E0B" }}>
      <div className="text-xs font-semibold" style={{ color: "#92400E" }}>
        Programma{rientroPrevisto ? ` · rientro previsto ${fmt(rientroPrevisto, false)}` : ""}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={btn} style={stile} disabled={loading} onClick={() => onProgramma(todayStr)}>Oggi</button>
        <button type="button" className={btn} style={stile} disabled={loading} onClick={() => onProgramma(iso(prossimo))}>{prossimoLabel}</button>
        <input
          type="date"
          aria-label="Data di trasporto"
          min={todayStr}
          value={data}
          onChange={(e) => setData(e.target.value)}
          className="border rounded px-1.5 py-1 text-xs bg-white"
          style={{ borderColor: "#d1d5db" }}
        />
        {/* Conferma esplicita: digitando, il campo data passa da valori intermedi */}
        <button
          type="button"
          className="px-2.5 py-1.5 rounded text-xs font-bold text-white disabled:opacity-40"
          style={{ background: "#D97706" }}
          disabled={loading || data < todayStr}
          onClick={() => onProgramma(data)}
        >
          OK
        </button>
      </div>
    </div>
  );
}

function BadgeTrasportoFornitore() {
  return (
    <span className="inline-block mt-1 text-xs font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
      style={{ background: "#ECFEFF", color: "#155E75", border: "1px solid #A5F3FC" }}>
      porta il fornitore
    </span>
  );
}
