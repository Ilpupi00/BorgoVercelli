-- Categoria della squadra (Primi calci, Pulcini, ..., Prima squadra): decide quanti giocano in campo.
-- Se è vuota il sito la ricava dal nome della squadra.
ALTER TABLE SQUADRE ADD COLUMN IF NOT EXISTS categoria VARCHAR(255);
