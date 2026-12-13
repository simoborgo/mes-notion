"use client";

import { useState } from "react";
import type { Bordo, UnitaMisuraBordo } from "@/lib/types";

const inputCls = "w-full border rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300";
const inputDisabledCls = "w-full border rounded px-3 py-2 text-sm bg-gray-100 text-gray-500 cursor-not-allowed";
const labelCls = "block text-xs font-medium mb-1";

interface Props {
  bordo: Bordo | null;
  onClose: () => void;
  onSalvato: (b: Bordo) => void;
}

export default function BordoFormModal({ bordo, onClose, onSalvato }: Props) {
  const isEdit = !!bordo;
  const codiceBloccato = !!bordo?.codiceInventario;
  const [descrizione, setDescrizione] = useState(bordo?.descrizione ?? "");
  const [codice, setCodice] = useState(bordo?.codice ?? "");
  const [decorCodice, setDecorCodice] = useState(bordo?.decorCodice ?? "");
  const [decorNome, setDecorNome] = useState(bordo?.decorNome ?? "");
  const [materiale, setMateriale] = useState(bordo?.materiale ?? "");
  const [spessoreMm, setSpessoreMm] = useState(bordo?.spessoreMm != null ? String(bordo.spessoreMm) : "");
  const [altezzaMm, setAltezzaMm] = useState(bordo?.altezzaMm != null ? String(bordo.altezzaMm) : "");
  const [finitura, setFinitura] = useState(bordo?.finitura ?? "");
  const [fornitore, setFornitore] = useState(bordo?.fornitore ?? "");
  const [codiceFornitore, setCodiceFornitore] = useState(bordo?.codiceFornitore ?? "");
  const [codiceInventario, setCodiceInventario] = useState(bordo?.codiceInventario ?? "");
  const [unitaMisura, setUnitaMisura] = useState<UnitaMisuraBordo | "">(bordo?.unitaMisura ?? "");
  const [clienteRiferimento, setClienteRiferimento] = useState(bordo?.clienteRiferimento ?? "");
  const [attivo, setAttivo] = useState(bordo?.attivo ?? true);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = {
        codice: codice.trim() || null,
        descrizione: descrizione.trim() || null,
        decorCodice: decorCodice.trim() || null,
        decorNome: decorNome.trim() || null,
        materiale: materiale.trim() || null,
        spessoreMm: spessoreMm.trim() ? Number(spessoreMm) : null,
        altezzaMm: altezzaMm.trim() ? Number(altezzaMm) : null,
        finitura: finitura.trim() || null,
        fornitore: fornitore.trim() || null,
        codiceFornitore: codiceFornitore.trim() || null,
        ...(codiceBloccato ? {} : { codiceInventario: codiceInventario.trim() || null }),
        unitaMisura: unitaMisura || null,
        clienteRiferimento: clienteRiferimento.trim() || null,
        ...(isEdit ? { attivo } : {}),
      };
      const res = await fetch(isEdit ? `/api/magazzino/bordi/${bordo!.id}` : "/api/magazzino/bordi", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error ?? `Errore ${res.status}`);
      onSalvato(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore durante il salvataggio.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="w-full max-w-2xl bg-white rounded-lg shadow-2xl overflow-y-auto max-h-[90vh]" style={{ borderRadius: "var(--radius-modal)" }} onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b flex items-start justify-between" style={{ background: "linear-gradient(135deg, rgba(124,58,237,0.06), rgba(219,39,119,0.06))" }}>
          <div>
            <h2 className="font-semibold text-base">{isEdit ? "Modifica bordo" : "Nuovo bordo"}</h2>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
        </div>
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <div>
            <label className={labelCls} style={{ color: "var(--color-grey-mid)" }}>Descrizione</label>
            <input type="text" className={inputCls} value={descrizione} onChange={(e) => setDescrizione(e.target.value)} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls} style={{ color: "var(--color-grey-mid)" }}>Codice decor</label>
              <input type="text" className={inputCls} value={decorCodice} onChange={(e) => setDecorCodice(e.target.value)} placeholder="es. H1180 ST10" />
            </div>
            <div>
              <label className={labelCls} style={{ color: "var(--color-grey-mid)" }}>Descrizione decor</label>
              <input type="text" className={inputCls} value={decorNome} onChange={(e) => setDecorNome(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className={labelCls} style={{ color: "var(--color-grey-mid)" }}>Materiale</label>
              <input type="text" className={inputCls} value={materiale} onChange={(e) => setMateriale(e.target.value)} placeholder="ABS, PVC, Melaminico…" />
            </div>
            <div>
              <label className={labelCls} style={{ color: "var(--color-grey-mid)" }}>Spessore (mm)</label>
              <input type="number" min="0" step="0.1" className={inputCls} value={spessoreMm} onChange={(e) => setSpessoreMm(e.target.value)} />
            </div>
            <div>
              <label className={labelCls} style={{ color: "var(--color-grey-mid)" }}>Altezza (mm)</label>
              <input type="number" min="0" step="0.1" className={inputCls} value={altezzaMm} onChange={(e) => setAltezzaMm(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls} style={{ color: "var(--color-grey-mid)" }}>Finitura</label>
              <input type="text" className={inputCls} value={finitura} onChange={(e) => setFinitura(e.target.value)} placeholder="opaco, lucido, goffrato…" />
            </div>
            <div>
              <label className={labelCls} style={{ color: "var(--color-grey-mid)" }}>Unità di misura</label>
              <select className={inputCls} value={unitaMisura} onChange={(e) => setUnitaMisura(e.target.value as UnitaMisuraBordo | "")}>
                <option value="">—</option>
                <option value="ML">ML</option>
                <option value="MT">MT</option>
                <option value="NR">NR</option>
                <option value="MQ">MQ</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls} style={{ color: "var(--color-grey-mid)" }}>Fornitore</label>
              <input type="text" className={inputCls} value={fornitore} onChange={(e) => setFornitore(e.target.value)} />
            </div>
            <div>
              <label className={labelCls} style={{ color: "var(--color-grey-mid)" }}>Codice fornitore</label>
              <input type="text" className={inputCls} value={codiceFornitore} onChange={(e) => setCodiceFornitore(e.target.value)} />
            </div>
          </div>
          <p className="text-xs -mt-2" style={{ color: "var(--color-grey-mid)" }}>
            Fornitore informativo: non ancora collegato a un registro condiviso.
          </p>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className={labelCls} style={{ color: "var(--color-grey-mid)" }}>Codice interno</label>
              <input type="text" className={inputCls} value={codice} onChange={(e) => setCodice(e.target.value)} />
            </div>
            <div>
              <label className={labelCls} style={{ color: "var(--color-grey-mid)" }}>Cod. inventario {codiceBloccato && <span className="normal-case font-normal">(non modificabile)</span>}</label>
              <input
                type="text"
                className={codiceBloccato ? inputDisabledCls : inputCls}
                value={codiceInventario}
                onChange={(e) => setCodiceInventario(e.target.value)}
                disabled={codiceBloccato}
                readOnly={codiceBloccato}
              />
            </div>
            <div>
              <label className={labelCls} style={{ color: "var(--color-grey-mid)" }}>Cliente (riferimento)</label>
              <input type="text" className={inputCls} value={clienteRiferimento} onChange={(e) => setClienteRiferimento(e.target.value)} />
            </div>
          </div>

          {isEdit && (
            <div>
              <label className={labelCls} style={{ color: "var(--color-grey-mid)" }}>Stato</label>
              <select
                className={inputCls}
                style={{ color: attivo ? "#166534" : "#991B1B", fontWeight: 600 }}
                value={attivo ? "attivo" : "obsoleto"}
                onChange={(e) => setAttivo(e.target.value === "attivo")}
              >
                <option value="attivo">Attivo (In Uso)</option>
                <option value="obsoleto">Obsoleto</option>
              </select>
            </div>
          )}

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded border font-medium hover:bg-gray-50 transition-colors">Annulla</button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm rounded font-medium text-white transition-colors disabled:opacity-60"
              style={{ background: saving ? "var(--color-grey-mid)" : "linear-gradient(135deg, #7C3AED, #DB2777)", borderRadius: "var(--radius-button)" }}
            >
              {saving ? "Salvataggio…" : isEdit ? "Salva modifiche" : "Crea bordo"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
