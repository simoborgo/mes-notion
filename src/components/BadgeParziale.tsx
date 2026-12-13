import type { Scheda } from "@/lib/types";

// Etichette dei passaggi parziali in sospeso su un giro, accanto allo stato della scheda.
export default function BadgeParziale({ scheda }: { scheda: Pick<Scheda, "parteInSede" | "uscitaParziale"> }) {
  const voci = [scheda.parteInSede && "parte in sede", scheda.uscitaParziale && "uscita parziale"].filter(Boolean) as string[];
  return voci.map((v) => (
    <span key={v} className="inline-block text-[12.1px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap"
      style={{ background: "#FEF3C7", color: "#92400E", border: "1px solid #FDE68A" }}>
      {v}
    </span>
  ));
}
