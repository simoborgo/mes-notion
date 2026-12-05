// Forma comune delle risposte delle API di scansione (Vernici e Ferramenta).
export interface InventarioScansione { id: string; ambito: string; titolo: string; totale: number; contate: number }

export interface ArticoloScansione {
  id: string;
  nome: string;
  dettagli: string;
  unitaMisura: string;
  giacenza: number;
  pagina: string; // scheda dell'articolo (carico/scarico)
}

export interface RigaScansione { giacenzaTeorica: number; giacenzaContata: number | null; contatoDa: string | null; contatoIl: string | null }

export interface RispostaScansione { inventario: InventarioScansione | null; articolo?: ArticoloScansione | null; riga?: RigaScansione | null }
