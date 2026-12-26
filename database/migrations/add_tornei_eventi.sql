-- Presenze agli eventi (convocati, iscritti) e tornei con gironi, partite e fase finale.
-- Richiede add_area_allenatori.sql. Si può rieseguire.
ALTER TABLE SEDUTE DROP CONSTRAINT IF EXISTS sedute_tipo_check;
ALTER TABLE SEDUTE ADD CONSTRAINT sedute_tipo_check CHECK (tipo IN ('allenamento', 'partita', 'evento'));
ALTER TABLE SEDUTE ADD COLUMN IF NOT EXISTS evento_id INTEGER REFERENCES EVENTI(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_sedute_evento ON SEDUTE(squadra_id, evento_id) WHERE evento_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS CONVOCATI (
    seduta_id INTEGER NOT NULL REFERENCES SEDUTE(id) ON DELETE CASCADE,
    giocatore_id INTEGER NOT NULL REFERENCES GIOCATORI(id) ON DELETE CASCADE,
    PRIMARY KEY (seduta_id, giocatore_id)
);
CREATE INDEX IF NOT EXISTS idx_convocati_giocatore ON CONVOCATI(giocatore_id);

-- Eliminando un evento se ne vanno anche le iscrizioni (prima l'eliminazione falliva)
ALTER TABLE PARTECIPAZIONI_EVENTI DROP CONSTRAINT IF EXISTS partecipazioni_eventi_evento_id_fkey;
ALTER TABLE PARTECIPAZIONI_EVENTI ADD CONSTRAINT partecipazioni_eventi_evento_id_fkey FOREIGN KEY (evento_id) REFERENCES EVENTI(id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS TORNEI (
    evento_id INTEGER PRIMARY KEY REFERENCES EVENTI(id) ON DELETE CASCADE,
    finaliste SMALLINT NOT NULL DEFAULT 0 CHECK (finaliste IN (0, 2, 4, 8, 16)), -- squadre che passano i gironi
    terzo_posto BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS TORNEO_SQUADRE (
    id SERIAL PRIMARY KEY,
    evento_id INTEGER NOT NULL REFERENCES TORNEI(evento_id) ON DELETE CASCADE,
    nome VARCHAR(80) NOT NULL,
    girone CHAR(1) NOT NULL CHECK (girone BETWEEN 'A' AND 'H'),
    squadra_id INTEGER REFERENCES SQUADRE(id) ON DELETE SET NULL -- solo per le squadre della società
);
CREATE INDEX IF NOT EXISTS idx_torneo_squadre ON TORNEO_SQUADRE(evento_id);
CREATE INDEX IF NOT EXISTS idx_torneo_squadre_nostre ON TORNEO_SQUADRE(squadra_id);

-- Nella fase finale casa_id/ospite_id sono vuoti: la squadra si ricava da da_casa/da_ospite
-- (1A = prima del girone A, M1 = migliore tra le escluse, V:quarti:1 = vincente, P:semifinale:1 = perdente)
CREATE TABLE IF NOT EXISTS TORNEO_PARTITE (
    id SERIAL PRIMARY KEY,
    evento_id INTEGER NOT NULL REFERENCES TORNEI(evento_id) ON DELETE CASCADE,
    fase VARCHAR(12) NOT NULL CHECK (fase IN ('girone', 'ottavi', 'quarti', 'semifinale', 'terzo', 'finale')),
    numero SMALLINT NOT NULL,
    casa_id INTEGER REFERENCES TORNEO_SQUADRE(id) ON DELETE SET NULL,
    ospite_id INTEGER REFERENCES TORNEO_SQUADRE(id) ON DELETE SET NULL,
    da_casa VARCHAR(20),
    da_ospite VARCHAR(20),
    data DATE,
    ora TIME,
    campo VARCHAR(80),
    gol_casa SMALLINT CHECK (gol_casa BETWEEN 0 AND 99),
    gol_ospite SMALLINT CHECK (gol_ospite BETWEEN 0 AND 99),
    rigori_casa SMALLINT CHECK (rigori_casa BETWEEN 0 AND 99),
    rigori_ospite SMALLINT CHECK (rigori_ospite BETWEEN 0 AND 99),
    CHECK ((gol_casa IS NULL) = (gol_ospite IS NULL)),
    CHECK ((rigori_casa IS NULL) = (rigori_ospite IS NULL)),
    UNIQUE (evento_id, fase, numero)
);
