-- Profili Metallici allineati al Materiale Elettrico: descrizione dell'articolo (nell'inventario OS1
-- è l'unico testo che lo identifica) e unità MQ per i pannelli. Solo modifiche additive.
ALTER TABLE profili_metallici ADD COLUMN IF NOT EXISTS descrizione TEXT;

ALTER TABLE profili_metallici DROP CONSTRAINT IF EXISTS profili_metallici_unita_misura_check;
ALTER TABLE profili_metallici ADD CONSTRAINT profili_metallici_unita_misura_check
  CHECK (unita_misura IN ('ML', 'NR', 'KG', 'MQ'));
