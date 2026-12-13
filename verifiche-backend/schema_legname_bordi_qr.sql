-- Legname e Bordi allineati al Materiale Elettrico: descrizione dell'articolo (nell'inventario OS1
-- è l'unico testo che lo identifica) e unità MQ per i bordi. Solo modifiche additive.
ALTER TABLE legni ADD COLUMN IF NOT EXISTS descrizione TEXT;
ALTER TABLE bordi ADD COLUMN IF NOT EXISTS descrizione TEXT;

ALTER TABLE bordi DROP CONSTRAINT IF EXISTS bordi_unita_misura_check;
ALTER TABLE bordi ADD CONSTRAINT bordi_unita_misura_check
  CHECK (unita_misura IN ('ML', 'MT', 'NR', 'MQ'));
