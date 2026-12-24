-- Versioni del changelog scritte dall'admin (lo storico è in CHANGELOG.md).
-- Idempotente: si può rieseguire senza perdere dati.
CREATE TABLE IF NOT EXISTS CHANGELOG (
    id          SERIAL PRIMARY KEY,
    versione    VARCHAR(20) NOT NULL UNIQUE,
    data        DATE        NOT NULL,
    contenuto   TEXT        NOT NULL,
    autore_id   INTEGER REFERENCES UTENTI(id) ON DELETE SET NULL,
    created_at  TIMESTAMP DEFAULT NOW(),
    updated_at  TIMESTAMP DEFAULT NOW()
);
