-- Storico degli orari turno: ogni riga vale dalla data valido_dal fino alla riga successiva.
-- Serve a non ricalcolare le giornate passate di Rilevamento Ore con l'orario di oggi.
-- Sostituisce le colonne turno_* di parametri_generali (lasciate dove sono, non piu' lette).
CREATE TABLE IF NOT EXISTS orari_turno_storico (
  valido_dal                  DATE PRIMARY KEY,
  turno_feriale_inizio        TIME NOT NULL,
  turno_feriale_fine          TIME NOT NULL,
  turno_feriale_pausa_inizio  TIME NOT NULL,
  turno_feriale_pausa_fine    TIME NOT NULL,
  turno_sabato_inizio         TIME NOT NULL,
  turno_sabato_fine           TIME NOT NULL,
  aggiornato_il               TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ricostruito dall'audit_log (cambi del 31/08 e 16/11). Due cambi valgono da prima del giorno in cui sono
-- stati impostati: le 9 ore dal 30/11 (impostate il 01/12 mattina) e le 8 ore dal 04/12 (il 12/12). La riga 2000-01-01 copre tutto il periodo precedente.
INSERT INTO orari_turno_storico
  (valido_dal, turno_feriale_inizio, turno_feriale_fine, turno_feriale_pausa_inizio, turno_feriale_pausa_fine, turno_sabato_inizio, turno_sabato_fine)
VALUES
  ('2000-01-01', '07:30', '18:30', '12:00', '13:30', '07:30', '12:00'),
  ('2026-08-31', '07:30', '18:00', '12:00', '13:30', '07:30', '12:00'),
  ('2026-11-16', '07:30', '18:30', '12:00', '13:30', '07:30', '14:00'),
  ('2026-11-30', '07:30', '18:00', '12:00', '13:30', '07:30', '12:00'),
  ('2026-12-04', '07:30', '17:00', '12:00', '13:30', '07:30', '12:00')
ON CONFLICT (valido_dal) DO NOTHING;
