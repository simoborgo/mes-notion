-- Registro dei passaggi parziali di un giro esterno: ogni riga è un'uscita verso il fornitore o un
-- rientro, parziale o a saldo, descritto a parole (niente quantità) e con eventuali foto.
-- Solo aggiunte: il codice precedente continua a funzionare.

CREATE TABLE IF NOT EXISTS schede_giri_registro (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  giro_id    UUID NOT NULL REFERENCES schede_giri(id) ON DELETE CASCADE,
  tipo       TEXT NOT NULL CHECK (tipo IN ('uscita', 'rientro')),
  saldo      BOOLEAN NOT NULL,
  testo      TEXT NOT NULL,
  manca      TEXT NOT NULL DEFAULT '',
  previsto   DATE,
  autore     TEXT NOT NULL DEFAULT '',
  creato_il  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_schede_giri_registro_giro ON schede_giri_registro(giro_id, tipo, creato_il);

-- Le foto di un passaggio stanno con quelle del giro, marcate con la riga del registro.
ALTER TABLE schede_giri_foto ADD COLUMN IF NOT EXISTS registro_id UUID REFERENCES schede_giri_registro(id) ON DELETE CASCADE;

-- Cosa manca oggi, giro per giro. Un giro rientrato non ha mai niente in sospeso. L'uscita parziale
-- resta tale solo finché c'è una Consegna aperta: segnata Fatto in Ritiri e Consegne, è saldata.
CREATE OR REPLACE VIEW schede_giri_parziali AS
SELECT giro_id, scheda_id, manca_uscita, manca_rientro
FROM (
  SELECT g.id AS giro_id, g.scheda_id,
    CASE WHEN u.saldo = false AND EXISTS (
      SELECT 1 FROM ritiri m WHERE m.giro_id = g.id AND m.tipo_movimento = 'Consegna' AND m.stato <> 'Fatto' AND m.archiviato = false
    ) THEN u.manca END AS manca_uscita,
    CASE WHEN r.saldo = false THEN r.manca END AS manca_rientro
  FROM schede_giri g
  LEFT JOIN LATERAL (SELECT saldo, manca FROM schede_giri_registro x WHERE x.giro_id = g.id AND x.tipo = 'uscita' ORDER BY x.creato_il DESC LIMIT 1) u ON true
  LEFT JOIN LATERAL (SELECT saldo, manca FROM schede_giri_registro x WHERE x.giro_id = g.id AND x.tipo = 'rientro' ORDER BY x.creato_il DESC LIMIT 1) r ON true
  WHERE g.stato <> 'Rientrato'
) p
WHERE manca_uscita IS NOT NULL OR manca_rientro IS NOT NULL;

-- Cosa ha cambiato ogni riga su movimenti, giro e scheda: serve ad annullarla (elimina / modifica).
ALTER TABLE schede_giri_registro ADD COLUMN IF NOT EXISTS effetti JSONB NOT NULL DEFAULT '{}'::jsonb;
