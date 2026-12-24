-- Pagina "Sicurezza" del profilo: verifica in due passaggi, cronologia accessi,
-- chiusura delle sessioni sugli altri dispositivi. Si può eseguire più volte.
BEGIN;

-- Cresce quando l'utente chiude gli altri accessi: sessioni e "Ricordami" precedenti non valgono più
ALTER TABLE UTENTI ADD COLUMN IF NOT EXISTS accessi_versione INTEGER NOT NULL DEFAULT 0;

-- Tabella separata: UTENTI viene letta con SELECT * in molti punti, il segreto non deve uscire da lì
CREATE TABLE IF NOT EXISTS UTENTI_DUE_FATTORI (
    utente_id INTEGER PRIMARY KEY REFERENCES UTENTI(id) ON DELETE CASCADE,
    segreto TEXT NOT NULL,                          -- cifrato (AES-256-GCM)
    codici_recupero TEXT[] NOT NULL DEFAULT '{}',   -- SHA-256, monouso
    ultimo_passo BIGINT NOT NULL DEFAULT 0,         -- un codice non vale due volte
    tentativi INTEGER NOT NULL DEFAULT 0,
    tentativi_da TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    attivato_il TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS UTENTI_ACCESSI (
    id SERIAL PRIMARY KEY,
    utente_id INTEGER NOT NULL REFERENCES UTENTI(id) ON DELETE CASCADE,
    evento VARCHAR(30) NOT NULL,
    metodo VARCHAR(30),
    dispositivo VARCHAR(80),
    creato_il TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_utenti_accessi ON UTENTI_ACCESSI(utente_id, creato_il DESC);

COMMIT;
