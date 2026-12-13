"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { ArticoloElettrico } from "@/lib/types";
import { corrispondeArticoloElettrico, nomeArticoloElettrico, dettagliArticoloElettrico } from "@/lib/materialeElettricoEtichette";
import { percorsoArticoloElettrico } from "@/lib/qrMaterialeElettrico";

// Due usi: senza inventarioId apre la pagina dell'articolo (la stessa del QR); con inventarioId
// aggiunge il risultato a un inventario libero e resta sulla pagina per aggiungerne altri.
export default function CercaArticoloElettricoForm({ articoli, inventarioId }: { articoli: ArticoloElettrico[]; inventarioId?: string }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [aggiungendoId, setAggiungendoId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const risultati = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return articoli.filter((a) => corrispondeArticoloElettrico(a, q)).slice(0, 20);
  }, [articoli, query]);

  async function scegli(a: ArticoloElettrico) {
    setError("");
    if (!inventarioId) {
      if (a.codiceInventario) router.push(percorsoArticoloElettrico(a.codiceInventario));
      else setError("Articolo senza Codice Inventario: assegnalo da Modifica, nella pagina del magazzino.");
      return;
    }
    setAggiungendoId(a.id);
    try {
      const res = await fetch(`/api/magazzino/materiale-elettrico/inventario/${inventarioId}/righe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ articoloId: a.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error ?? `Errore ${res.status}`);
      setQuery("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore aggiunta");
    } finally {
      setAggiungendoId(null);
    }
  }

  // Invio con il Codice Inventario esatto: va dritto, senza toccare la lista.
  function invio() {
    const q = query.trim().toLowerCase();
    const esatto = articoli.find((a) => a.codiceInventario?.toLowerCase() === q);
    if (esatto) void scegli(esatto);
  }

  return (
    <div className="rounded-xl border-2 p-4 space-y-3" style={{ borderColor: "#e5e4e0", background: "white" }}>
      {inventarioId && <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "#92400E" }}>Aggiungi articolo alla lista</p>}
      <input
        type="text"
        inputMode="search"
        autoFocus={!inventarioId}
        placeholder="Codice, tipo, descrizione o marca…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); invio(); } }}
        className="w-full rounded-lg border px-3 text-lg font-semibold"
        style={{ height: 52, borderColor: "#d1d5db" }}
      />
      {error && <p className="text-xs font-medium" style={{ color: "#991B1B" }}>{error}</p>}
      {query.trim() && (
        risultati.length === 0 ? (
          <p className="text-sm text-center py-4" style={{ color: "var(--color-grey-mid)" }}>Nessun articolo trovato</p>
        ) : (
          <div className="space-y-1.5 max-h-[60vh] overflow-y-auto">
            {risultati.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => void scegli(a)}
                disabled={aggiungendoId === a.id}
                className="w-full text-left rounded-lg border px-3 py-2.5 hover:bg-orange-50 transition-colors disabled:opacity-50"
                style={{ borderColor: "#e5e4e0" }}
              >
                <p className="font-semibold text-sm" style={{ color: "var(--color-black)" }}>{nomeArticoloElettrico(a)}</p>
                <p className="text-xs mt-0.5" style={{ color: "var(--color-grey-mid)" }}>{dettagliArticoloElettrico(a)}</p>
              </button>
            ))}
          </div>
        )
      )}
    </div>
  );
}
