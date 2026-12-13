-- Cestino delle prenotazioni (solo admin).
-- Una prenotazione eliminata viene spostata qui con tutti i suoi dati e può
-- essere ripristinata per 30 giorni; poi la pulizia automatica la cancella
-- definitivamente (contiene dati personali: telefono, codice fiscale, documento).
-- La tabella PRENOTAZIONI non cambia: vincoli e indici restano quelli di prima.
CREATE TABLE IF NOT EXISTS PRENOTAZIONI_CESTINO (
    id SERIAL PRIMARY KEY,
    prenotazione_id INTEGER NOT NULL,
    dati JSONB NOT NULL,
    eliminata_da INTEGER REFERENCES UTENTI(id) ON DELETE SET NULL,
    eliminata_il TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_prenotazioni_cestino_eliminata_il
    ON PRENOTAZIONI_CESTINO(eliminata_il);
