"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

// Inventario libero: dalla pagina dell'articolo (QR o ricerca) lo si aggiunge alla lista; dopo
// l'aggiunta la pagina mostra il normale conteggio. Lo scarico resta disponibile sotto.
export default function AggiungiInventarioFerramentaCard({ articoloId, sessioneId }: { articoloId: string; sessioneId: string }) {
  const router = useRouter();
  const [salvando, setSalvando] = useState(false);
  const [error, setError] = useState("");

  async function aggiungi() {
    setSalvando(true);
    setError("");
    try {
      const res = await fetch(`/api/ferramenta/inventario/${sessioneId}/righe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ articoloId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error ?? `Errore ${res.status}`);
      router.refresh();
    } catch (e) {
      setSalvando(false);
      setError(e instanceof Error ? e.message : "Errore aggiunta all'inventario");
    }
  }

  return (
    <div className="rounded-xl border-2 p-4 space-y-3" style={{ borderColor: "#FCD34D", background: "#FFFBEB" }}>
      <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "#92400E" }}>Inventario libero in corso</p>
      <p className="text-sm">Questo articolo non è ancora nella lista. Aggiungerlo al conteggio?</p>
      {error && <p className="text-xs font-medium" style={{ color: "#991B1B" }}>{error}</p>}
      <button type="button" onClick={aggiungi} disabled={salvando}
        className="w-full py-3 rounded-xl text-sm font-bold text-white disabled:opacity-60" style={{ background: "#92400E" }}>
        {salvando ? "Aggiunta in corso…" : "Sì, aggiungi e conta"}
      </button>
    </div>
  );
}
