-- Aggiunge le colonne per la verifica delle prenotazioni tramite email
ALTER TABLE PRENOTAZIONI
ADD COLUMN IF NOT EXISTS token_verifica VARCHAR(100) UNIQUE,
ADD COLUMN IF NOT EXISTS data_scadenza_token TIMESTAMP;

-- Creazione di un indice per velocizzare la ricerca tramite token
CREATE INDEX IF NOT EXISTS idx_prenotazioni_token_verifica ON PRENOTAZIONI(token_verifica);
