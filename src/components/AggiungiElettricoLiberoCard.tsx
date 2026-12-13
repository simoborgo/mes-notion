"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { ArticoloElettrico } from "@/lib/types";
import { nomeArticoloElettrico, dettagliArticoloElettrico } from "@/lib/materialeElettricoEtichette";

// Inventario libero: l'articolo letto non è ancora in lista, si aggiunge con conferma esplicita.
export default function AggiungiElettricoLiberoCard({ articolo, sessioneId }: { articolo: ArticoloElettrico; sessioneId: string }) {
  const router = useRouter();
  const [stato, setStato] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");

  const titolo = nomeArticoloElettrico(articolo);

  async function aggiungi() {
    setStato("loading");
    setError("");
    try {
      const res = await fetch(`/api/magazzino/materiale-elettrico/inventario/${sessioneId}/righe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ articoloId: articolo.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error ?? `Errore ${res.status}`);
      router.refresh();
    } catch (e) {
      setStato("error");
      setError(e instanceof Error ? e.message : "Errore aggiunta all'inventario");
    }
  }

  return (
    <div className="rounded-xl border-2 p-4 space-y-3" style={{ borderColor: "#FCD34D", background: "#FFFBEB" }}>
      <div>
        <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "#92400E" }}>Inventario libero in corso</p>
        <p className="font-bold text-lg mt-1" style={{ color: "var(--color-black)" }}>{titolo}</p>
        <p className="text-sm" style={{ color: "var(--color-grey-mid)" }}>{dettagliArticoloElettrico(articolo)}</p>
        <p className="text-sm mt-1" style={{ color: "var(--color-black)" }}>
          Giacenza attuale: <strong>{articolo.giacenzaAttuale} {articolo.unitaMisura ?? ""}</strong>
        </p>
      </div>

      <p className="text-sm" style={{ color: "var(--color-black)" }}>
        Questo articolo non è ancora nella lista di questo inventario. Aggiungerlo al conteggio?
      </p>

      {error && (
        <div className="rounded-md border px-3 py-2" style={{ background: "#FEF2F2", borderColor: "#FECACA" }}>
          <p className="text-xs font-medium" style={{ color: "#991B1B" }}>{error}</p>
        </div>
      )}

      <button
        onClick={aggiungi}
        disabled={stato === "loading"}
        className="w-full py-3 rounded-xl text-sm font-bold text-white transition-opacity disabled:opacity-60"
        style={{ background: "#92400E" }}
      >
        {stato === "loading" ? "Aggiunta in corso…" : "Sì, aggiungi e conta"}
      </button>
      <Link href="/magazzino/materiale-elettrico/cerca" className="block text-center text-xs underline" style={{ color: "#92400E" }}>
        ← Cerca un altro articolo
      </Link>
    </div>
  );
}
