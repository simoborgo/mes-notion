"use client";

import { useCallback, useEffect, useState } from "react";
import type { Giro, Ritiro } from "@/lib/types";
import RegistroGiro from "./RegistroGiro";

// Il registro del giro aperto da un movimento di Ritiri e Consegne.
export default function RiquadroRegistroGiro({ movimento, canEdit, onCambiato, onClose }: {
  movimento: Ritiro;
  canEdit: boolean;
  onCambiato: () => void | Promise<void>;
  onClose: () => void;
}) {
  const [giro, setGiro] = useState<Giro | null>(null);
  const [errore, setErrore] = useState("");
  const carica = useCallback(async () => {
    const res = await fetch(`/api/giri/${movimento.giroId}`);
    if (!res.ok) throw new Error();
    setGiro(await res.json());
  }, [movimento.giroId]);

  useEffect(() => {
    let annullato = false;
    (async () => {
      try { await carica(); } catch { if (!annullato) setErrore("Impossibile leggere il giro."); }
    })();
    return () => { annullato = true; };
  }, [carica]);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="w-full max-w-2xl bg-white rounded-lg shadow-2xl overflow-y-auto max-h-[90vh]"
        style={{ borderRadius: "var(--radius-modal)" }} onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b flex items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold text-base">
              {giro ? `Giro ${giro.ordine}${giro.fornitore ? ` · ${giro.fornitore}` : ""}` : "Giro"}
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--color-grey-mid)" }}>{movimento.descrizioneMerce}</p>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
        </div>
        <div className="px-6 py-5">
          {giro ? (
            <RegistroGiro giro={giro} canEdit={canEdit}
              apriTipo={movimento.stato === "Fatto" ? undefined : movimento.tipoMovimento === "Consegna" ? "uscita" : movimento.tipoMovimento === "Ritiro" ? "rientro" : undefined}
              movimentoId={movimento.stato === "Fatto" ? null : movimento.id}
              onCambiato={async () => { await carica(); await onCambiato(); }} />
          ) : (
            <p className="text-sm" style={{ color: "var(--color-grey-mid)" }}>{errore || "Carico…"}</p>
          )}
        </div>
      </div>
    </div>
  );
}
