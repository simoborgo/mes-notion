import type { InventarioAmbito } from "./inventarioFerramentaRepository";

// Etichette degli ambiti, in un file senza accesso al database così le usa anche il client.
export const AMBITO_FERRAMENTA_LABEL: Record<InventarioAmbito, string> = {
  tutto: "Tutto il catalogo",
  kanban: "Solo Kanban",
  ubicazione: "Ubicazione",
  sotto_scorta: "Sotto scorta",
  inventariato: "Solo voci Inventariati",
  libero: "Inventario libero",
};

export function etichettaAmbito(s: { ambito: InventarioAmbito; ambitoValore: string | null }): string {
  return `${AMBITO_FERRAMENTA_LABEL[s.ambito]}${s.ambitoValore ? `: ${s.ambitoValore}` : ""}`;
}
