-- Aggiunge l'ambito "libero" (si apre vuoto, gli articoli si aggiungono scansionando) alle
-- sessioni di inventario Ferramenta.
ALTER TABLE inventari_ferramenta DROP CONSTRAINT inventari_ferramenta_ambito_check;
ALTER TABLE inventari_ferramenta ADD CONSTRAINT inventari_ferramenta_ambito_check
  CHECK (ambito IN ('tutto', 'kanban', 'ubicazione', 'sotto_scorta', 'inventariato', 'libero'));
