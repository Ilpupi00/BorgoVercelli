-- Documenti e file allegati a notizie ed eventi.
-- Il file sta nella cartella degli upload (.allegati), qui ci sono nome, tipo e a cosa è collegato.
-- Finché la tabella manca il sito funziona: gli elenchi sono vuoti e il caricamento avvisa.
CREATE TABLE IF NOT EXISTS ALLEGATI (
    id SERIAL PRIMARY KEY,
    entita VARCHAR(20) NOT NULL CHECK (entita IN ('notizia', 'evento')),
    entita_id INTEGER NOT NULL,
    nome VARCHAR(200) NOT NULL,
    file VARCHAR(80) NOT NULL UNIQUE,
    dimensione INTEGER NOT NULL,
    caricato_da INTEGER REFERENCES UTENTI(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_allegati_entita ON ALLEGATI(entita, entita_id);
