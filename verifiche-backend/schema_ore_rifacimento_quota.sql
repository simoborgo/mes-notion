-- Quota di rifacimento dentro la riga giornaliera (operatore, ODP, giorno): sullo stesso ODP si
-- possono alternare lavoro normale e rifacimento. Solo aggiunte: va applicato PRIMA del deploy,
-- il codice precedente continua a funzionare.
BEGIN;

-- Ore di rifacimento della riga, scritte dal tablet. NULL = vale il flag rif (riga tutta di
-- rifacimento se true): storico e inserimento manuale.
ALTER TABLE ore_registrate ADD COLUMN IF NOT EXISTS ore_rif NUMERIC(5,2) CHECK (ore_rif >= 0);

-- Valore da leggere in report e KPI. LEAST protegge dal caso di una riga la cui `ore` venga
-- ridotta da codice che non conosce ore_rif (rollback del deploy).
ALTER TABLE ore_registrate ADD COLUMN IF NOT EXISTS ore_rif_eff NUMERIC(5,2)
  GENERATED ALWAYS AS (
    CASE WHEN NOT rif THEN 0 ELSE LEAST(COALESCE(ore_rif, ore), ore) END
  ) STORED;

COMMIT;
