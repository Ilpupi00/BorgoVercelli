-- Ruolo Redattore con revisione dei contenuti, e badge degli utenti.
-- Si può rieseguire.
INSERT INTO TIPI_UTENTE (id, nome, descrizione) VALUES
  (7, 'Redattore', 'Scrive solo notizie ed eventi. Finché non è fidato, li approva un admin.')
ON CONFLICT (id) DO UPDATE SET nome = EXCLUDED.nome, descrizione = EXCLUDED.descrizione;

ALTER TABLE UTENTI ADD COLUMN IF NOT EXISTS fidato BOOLEAN NOT NULL DEFAULT FALSE; -- redattore che pubblica da solo
ALTER TABLE UTENTI ADD COLUMN IF NOT EXISTS badge_vetrina VARCHAR(30);            -- badge mostrato accanto al nome

-- Una riga solo mentre il contenuto aspetta un admin o va corretto: approvato o pubblicato, sparisce
CREATE TABLE IF NOT EXISTS REVISIONI (
    entita VARCHAR(10) NOT NULL CHECK (entita IN ('notizia', 'evento')),
    entita_id INTEGER NOT NULL,
    stato VARCHAR(12) NOT NULL CHECK (stato IN ('attesa', 'correggere')),
    nota VARCHAR(1000),
    versione INTEGER NOT NULL DEFAULT 1, -- cresce a ogni modifica: si approva solo ciò che si è letto
    inviata_il TIMESTAMP NOT NULL DEFAULT NOW(),
    PRIMARY KEY (entita, entita_id)
);

CREATE TABLE IF NOT EXISTS BADGE_UTENTI (
    utente_id INTEGER NOT NULL REFERENCES UTENTI(id) ON DELETE CASCADE,
    badge VARCHAR(30) NOT NULL,
    ottenuto_il TIMESTAMP NOT NULL DEFAULT NOW(),
    visto BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (utente_id, badge)
);
