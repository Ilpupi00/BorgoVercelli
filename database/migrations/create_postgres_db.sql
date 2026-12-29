-- =============================================================================
-- Script SQL completo per creare il database Postgres per Sito_BorgoVercelli
-- Versione consolidata: include tutte le migrazioni successive all'init iniziale
-- =============================================================================

-- ===================== EXTENSIONS =====================
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ===================== DROP TABLES (order: dipendenti prima) =====================
DROP TABLE IF EXISTS tema_preferenza_utente CASCADE;
DROP TABLE IF EXISTS tema_personalizzato CASCADE;
DROP TABLE IF EXISTS tema_config CASCADE;
DROP TABLE IF EXISTS POPS CASCADE;
DROP TABLE IF EXISTS CHANGELOG CASCADE;
DROP TABLE IF EXISTS notifications CASCADE;
DROP TABLE IF EXISTS push_subscriptions CASCADE;
DROP TABLE IF EXISTS UTENTI_DATI_PERSONALI CASCADE;
DROP TABLE IF EXISTS UTENTI_PREFERENZE CASCADE;
DROP TABLE IF EXISTS UTENTI_RESET_TOKEN CASCADE;
DROP TABLE IF EXISTS UTENTI_SOSPENSIONI CASCADE;
DROP TABLE IF EXISTS ORARI_CAMPI CASCADE;
DROP TABLE IF EXISTS BADGE_UTENTI CASCADE;
DROP TABLE IF EXISTS BADGE CASCADE;
DROP TABLE IF EXISTS REVISIONI CASCADE;
DROP TABLE IF EXISTS TORNEO_PARTITE CASCADE;
DROP TABLE IF EXISTS TORNEO_SQUADRE CASCADE;
DROP TABLE IF EXISTS TORNEI CASCADE;
DROP TABLE IF EXISTS CONVOCATI CASCADE;
DROP TABLE IF EXISTS NOTE_GIOCATORI CASCADE;
DROP TABLE IF EXISTS PRESENZE CASCADE;
DROP TABLE IF EXISTS SEDUTE CASCADE;
DROP TABLE IF EXISTS ORARI_ALLENAMENTO CASCADE;
DROP TABLE IF EXISTS DIRIGENTI_SQUADRE CASCADE;
DROP TABLE IF EXISTS RECENSIONI CASCADE;
DROP TABLE IF EXISTS PARTECIPAZIONI_EVENTI CASCADE;
DROP TABLE IF EXISTS CLASSIFICA CASCADE;
DROP TABLE IF EXISTS CAMPIONATI CASCADE;
DROP TABLE IF EXISTS EVENTI CASCADE;
DROP TABLE IF EXISTS NOTIZIE CASCADE;
DROP TABLE IF EXISTS PRENOTAZIONI_CESTINO CASCADE;
DROP TABLE IF EXISTS PRENOTAZIONI CASCADE;
DROP TABLE IF EXISTS GIOCATORI CASCADE;
DROP TABLE IF EXISTS CAMPI CASCADE;
DROP TABLE IF EXISTS IMMAGINI CASCADE;
DROP TABLE IF EXISTS SQUADRE CASCADE;
DROP TABLE IF EXISTS UTENTI CASCADE;
DROP TABLE IF EXISTS TIPI_UTENTE CASCADE;

-- ===================== TIPI_UTENTE =====================
CREATE TABLE TIPI_UTENTE (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(255) UNIQUE NOT NULL,
    descrizione TEXT
);

-- Ruoli di sistema (0=Utente, 1=Admin, 2=Presidente, 3=Vicepresidente, 4=Dirigente, 5=Segretario, 6=Gestore Campo)
INSERT INTO TIPI_UTENTE (id, nome, descrizione) VALUES
  (0, 'Utente',         'Tipo utente standard, con accesso limitato alle funzionalità di base del sistema.'),
  (1, 'Admin',          'Amministratore di sistema con accesso completo.'),
  (2, 'Presidente',     'Presidente della società sportiva.'),
  (3, 'Vicepresidente', 'Vicepresidente della società sportiva.'),
  (4, 'Dirigente',      'Dirigente di squadra.'),
  (5, 'Segretario',     'Segretario della società sportiva con accesso a tutte le squadre.'),
  (6, 'Gestore Campo',  'Gestore dei campi sportivi con permessi di accettare prenotazioni, modificare campi e orari.')
ON CONFLICT (id) DO UPDATE SET
  nome = EXCLUDED.nome,
  descrizione = EXCLUDED.descrizione;

-- ===================== UTENTI =====================
CREATE TABLE UTENTI (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255),          -- nullable per utenti OAuth
    nome VARCHAR(255) NOT NULL,
    cognome VARCHAR(255) NOT NULL,
    telefono VARCHAR(255),
    tipo_utente_id INTEGER DEFAULT 0,    -- 0 = Utente standard
    stato VARCHAR(50) DEFAULT 'attivo' CHECK (stato IN ('attivo', 'sospeso', 'bannato')),
    oauth_provider VARCHAR(20) DEFAULT NULL,
    oauth_id VARCHAR(255) DEFAULT NULL,
    foto_oauth TEXT DEFAULT NULL,
    accessi_versione INTEGER NOT NULL DEFAULT 0, -- cresce quando l'utente chiude gli altri accessi
    data_registrazione TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    FOREIGN KEY (tipo_utente_id) REFERENCES TIPI_UTENTE(id)
);

-- Indice univoco OAuth (evita duplicati provider+id)
CREATE UNIQUE INDEX IF NOT EXISTS idx_utenti_oauth ON UTENTI (oauth_provider, oauth_id)
  WHERE oauth_provider IS NOT NULL AND oauth_id IS NOT NULL;

-- ===================== UTENTI_SOSPENSIONI =====================
CREATE TABLE UTENTI_SOSPENSIONI (
    id SERIAL PRIMARY KEY,
    utente_id INTEGER NOT NULL UNIQUE REFERENCES UTENTI(id) ON DELETE CASCADE,
    motivo TEXT,
    data_inizio TIMESTAMP NOT NULL DEFAULT NOW(),
    data_fine TIMESTAMP,          -- NULL = ban permanente
    admin_id INTEGER REFERENCES UTENTI(id),
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sospensioni_admin ON UTENTI_SOSPENSIONI(admin_id);

-- ===================== SICUREZZA ACCESSI =====================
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

-- ===================== UTENTI_RESET_TOKEN =====================
CREATE TABLE UTENTI_RESET_TOKEN (
    id SERIAL PRIMARY KEY,
    utente_id INTEGER NOT NULL UNIQUE REFERENCES UTENTI(id) ON DELETE CASCADE,
    token VARCHAR(255) NOT NULL,
    expires TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reset_token   ON UTENTI_RESET_TOKEN(token);
CREATE INDEX IF NOT EXISTS idx_reset_expires ON UTENTI_RESET_TOKEN(expires);

-- ===================== UTENTI_PREFERENZE =====================
CREATE TABLE UTENTI_PREFERENZE (
    id SERIAL PRIMARY KEY,
    utente_id INTEGER NOT NULL UNIQUE REFERENCES UTENTI(id) ON DELETE CASCADE,
    ruolo_preferito VARCHAR(50),
    piede_preferito VARCHAR(50)
);

-- ===================== UTENTI_DATI_PERSONALI =====================
CREATE TABLE UTENTI_DATI_PERSONALI (
    id SERIAL PRIMARY KEY,
    utente_id INTEGER NOT NULL UNIQUE REFERENCES UTENTI(id) ON DELETE CASCADE,
    data_nascita DATE,
    codice_fiscale VARCHAR(16)
);

-- ===================== SQUADRE =====================
CREATE TABLE SQUADRE (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(255) NOT NULL,
    categoria VARCHAR(255),
    anno_fondazione INTEGER,
    colori_sociali VARCHAR(255),
    stemma_url VARCHAR(255),
    allenatore_id INTEGER,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    FOREIGN KEY (allenatore_id) REFERENCES UTENTI(id)
);

-- ===================== IMMAGINI =====================
CREATE TABLE IMMAGINI (
    id SERIAL PRIMARY KEY,
    titolo VARCHAR(255),
    descrizione TEXT,
    url VARCHAR(255) NOT NULL,
    tipo VARCHAR(255),
    entita_riferimento VARCHAR(255),
    entita_id INTEGER,
    ordine INTEGER,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- ===================== GIOCATORI =====================
CREATE TABLE GIOCATORI (
    id SERIAL PRIMARY KEY,
    utente_id INTEGER,
    squadra_id INTEGER,
    numero_maglia INTEGER,
    ruolo VARCHAR(255),
    data_nascita DATE,
    altezza REAL,
    peso REAL,
    piede_preferito VARCHAR(255),
    data_inizio_tesseramento DATE,
    data_fine_tesseramento DATE,
    attivo BOOLEAN DEFAULT TRUE,
    Nome VARCHAR(255),
    Cognome VARCHAR(255),
    nazionalità VARCHAR(255),
    immagini_id INTEGER,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    FOREIGN KEY (utente_id)   REFERENCES UTENTI(id),
    FOREIGN KEY (squadra_id)  REFERENCES SQUADRE(id),
    FOREIGN KEY (immagini_id) REFERENCES IMMAGINI(id)
);

-- ===================== CAMPI =====================
CREATE TABLE CAMPI (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(255) NOT NULL,
    indirizzo TEXT,
    tipo_superficie VARCHAR(255),
    dimensioni VARCHAR(255),
    illuminazione BOOLEAN,
    coperto BOOLEAN,
    spogliatoi BOOLEAN,
    capienza_pubblico INTEGER,
    attivo BOOLEAN DEFAULT TRUE,
    descrizione TEXT,
    docce BOOLEAN,
    parti SMALLINT NOT NULL DEFAULT 1 CHECK (parti IN (1, 2, 4)), -- parti che le squadre possono occupare
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- ===================== ORARI_CAMPI =====================
CREATE TABLE ORARI_CAMPI (
    id SERIAL PRIMARY KEY,
    campo_id INTEGER NOT NULL,
    giorno_settimana INTEGER,
    ora_inizio TIME NOT NULL,
    ora_fine TIME NOT NULL,
    attivo BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    FOREIGN KEY (campo_id) REFERENCES CAMPI(id),
    UNIQUE(campo_id, giorno_settimana, ora_inizio, ora_fine)
);

-- ===================== PRENOTAZIONI =====================
CREATE TABLE PRENOTAZIONI (
    id SERIAL PRIMARY KEY,
    campo_id INTEGER,
    utente_id INTEGER,
    squadra_id INTEGER,
    data_prenotazione DATE NOT NULL,
    ora_inizio TIME NOT NULL,
    ora_fine TIME NOT NULL,
    tipo_attivita VARCHAR(255),
    note TEXT,
    telefono VARCHAR(20),
    codice_fiscale VARCHAR(16),
    tipo_documento VARCHAR(2),
    numero_documento VARCHAR(50),
    stato VARCHAR(255) DEFAULT 'in_attesa',
    token_verifica VARCHAR(100) UNIQUE,
    data_scadenza_token TIMESTAMP,
    annullata_da VARCHAR(10),
    reminder_sent BOOLEAN DEFAULT FALSE,
    -- Computed timestamp columns for exclusion constraint
    inizio_timestamp TIMESTAMPTZ,
    fine_timestamp TIMESTAMPTZ,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    FOREIGN KEY (campo_id)   REFERENCES CAMPI(id),
    FOREIGN KEY (utente_id)  REFERENCES UTENTI(id),
    FOREIGN KEY (squadra_id) REFERENCES SQUADRE(id),
    -- Validation constraints
    CONSTRAINT prenotazioni_tipo_documento_check
        CHECK (tipo_documento IN ('CF', 'ID') OR tipo_documento IS NULL),
    CONSTRAINT prenotazioni_documento_presence_check CHECK (
        (tipo_documento = 'CF' AND codice_fiscale IS NOT NULL AND char_length(codice_fiscale) = 16)
        OR (tipo_documento = 'ID' AND numero_documento IS NOT NULL AND char_length(numero_documento) > 2)
        OR (tipo_documento IS NULL)
    )
);

-- Trigger: mantiene le colonne timestamp sincronizzate
CREATE OR REPLACE FUNCTION update_prenotazione_timestamps()
RETURNS TRIGGER AS $$
BEGIN
    NEW.inizio_timestamp := (NEW.data_prenotazione::date + NEW.ora_inizio::time);
    NEW.fine_timestamp   := (NEW.data_prenotazione::date + NEW.ora_fine::time);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_prenotazione_timestamps
    BEFORE INSERT OR UPDATE ON PRENOTAZIONI
    FOR EACH ROW
    EXECUTE FUNCTION update_prenotazione_timestamps();

-- Exclusion constraint: impedisce prenotazioni sovrapposte per lo stesso campo
ALTER TABLE PRENOTAZIONI
ADD CONSTRAINT prenotazioni_no_overlap
EXCLUDE USING GIST (
    campo_id WITH =,
    tstzrange(inizio_timestamp, fine_timestamp) WITH &&
)
WHERE (stato != 'annullata' AND stato != 'rifiutata');

-- Indici PRENOTAZIONI
CREATE INDEX IF NOT EXISTS idx_prenotazioni_token_verifica   ON PRENOTAZIONI(token_verifica);
CREATE INDEX IF NOT EXISTS idx_prenotazioni_telefono         ON PRENOTAZIONI(telefono);
CREATE INDEX IF NOT EXISTS idx_prenotazioni_codice_fiscale   ON PRENOTAZIONI(codice_fiscale);
CREATE INDEX IF NOT EXISTS idx_prenotazioni_numero_documento ON PRENOTAZIONI(numero_documento);
CREATE INDEX IF NOT EXISTS idx_prenotazioni_timestamps
    ON PRENOTAZIONI(campo_id, inizio_timestamp, fine_timestamp)
    WHERE stato != 'annullata' AND stato != 'rifiutata';
CREATE INDEX IF NOT EXISTS idx_prenotazioni_reminder_check
    ON PRENOTAZIONI (stato, reminder_sent, data_prenotazione, ora_inizio)
    WHERE stato = 'confermata' AND reminder_sent = false;

-- Cestino prenotazioni (solo admin): le prenotazioni eliminate restano qui
-- per 30 giorni e possono essere ripristinate, poi vengono cancellate.
CREATE TABLE IF NOT EXISTS PRENOTAZIONI_CESTINO (
    id SERIAL PRIMARY KEY,
    prenotazione_id INTEGER NOT NULL,
    dati JSONB NOT NULL,
    eliminata_da INTEGER REFERENCES UTENTI(id) ON DELETE SET NULL,
    eliminata_il TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prenotazioni_cestino_eliminata_il
    ON PRENOTAZIONI_CESTINO(eliminata_il);

-- ===================== OCCUPAZIONI_CAMPO =====================
CREATE TABLE IF NOT EXISTS OCCUPAZIONI_CAMPO (
    id SERIAL PRIMARY KEY,
    campo_id INTEGER NOT NULL REFERENCES CAMPI(id) ON DELETE CASCADE,
    squadra_id INTEGER NOT NULL REFERENCES SQUADRE(id) ON DELETE CASCADE,
    data DATE NOT NULL,
    ora_inizio TIME NOT NULL,
    ora_fine TIME NOT NULL,
    parti SMALLINT NOT NULL CHECK (parti BETWEEN 1 AND 15), -- un bit per parte: 1, 2, 4, 8
    serie UUID,                                             -- uguale per le settimane prenotate insieme
    creata_da INTEGER REFERENCES UTENTI(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (ora_fine > ora_inizio)
);
CREATE INDEX IF NOT EXISTS idx_occupazioni_campo_data ON OCCUPAZIONI_CAMPO(campo_id, data);
CREATE INDEX IF NOT EXISTS idx_occupazioni_squadra ON OCCUPAZIONI_CAMPO(squadra_id, data);
CREATE INDEX IF NOT EXISTS idx_occupazioni_serie ON OCCUPAZIONI_CAMPO(serie);

-- Due squadre non prendono la stessa parte, e squadre e pubblico non si sovrappongono.
-- Il lucchetto sul campo mette in fila chi conferma nello stesso momento.
-- 23P01 è lo stesso errore di prenotazioni_no_overlap: il sito lo gestisce già.
CREATE OR REPLACE FUNCTION controlla_occupazione_campo()
RETURNS TRIGGER AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(7301, NEW.campo_id);
    IF EXISTS (
        SELECT 1 FROM OCCUPAZIONI_CAMPO o
        WHERE o.campo_id = NEW.campo_id AND o.data = NEW.data AND o.id <> NEW.id
          AND o.ora_inizio < NEW.ora_fine AND NEW.ora_inizio < o.ora_fine AND (o.parti & NEW.parti) <> 0
    ) OR EXISTS (
        SELECT 1 FROM PRENOTAZIONI p
        WHERE p.campo_id = NEW.campo_id AND p.data_prenotazione = NEW.data
          AND p.stato NOT IN ('annullata', 'rifiutata')
          AND p.ora_inizio < NEW.ora_fine AND NEW.ora_inizio < p.ora_fine
    ) THEN
        RAISE EXCEPTION 'Il campo è già occupato in questo orario' USING ERRCODE = '23P01';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_controlla_occupazione ON OCCUPAZIONI_CAMPO;
CREATE TRIGGER trigger_controlla_occupazione
    BEFORE INSERT OR UPDATE ON OCCUPAZIONI_CAMPO
    FOR EACH ROW EXECUTE FUNCTION controlla_occupazione_campo();

CREATE OR REPLACE FUNCTION controlla_prenotazione_occupata()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.campo_id IS NULL OR NEW.stato IN ('annullata', 'rifiutata') THEN
        RETURN NEW;
    END IF;
    -- Conferme, note e promemoria non spostano la prenotazione: niente da ricontrollare
    IF TG_OP = 'UPDATE' AND OLD.stato NOT IN ('annullata', 'rifiutata')
       AND (OLD.campo_id, OLD.data_prenotazione, OLD.ora_inizio, OLD.ora_fine)
           IS NOT DISTINCT FROM (NEW.campo_id, NEW.data_prenotazione, NEW.ora_inizio, NEW.ora_fine) THEN
        RETURN NEW;
    END IF;
    PERFORM pg_advisory_xact_lock(7301, NEW.campo_id);
    IF EXISTS (
        SELECT 1 FROM OCCUPAZIONI_CAMPO o
        WHERE o.campo_id = NEW.campo_id AND o.data = NEW.data_prenotazione
          AND o.ora_inizio < NEW.ora_fine AND NEW.ora_inizio < o.ora_fine
    ) THEN
        RAISE EXCEPTION 'Il campo è già occupato in questo orario' USING ERRCODE = '23P01';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_controlla_prenotazione_occupata ON PRENOTAZIONI;
CREATE TRIGGER trigger_controlla_prenotazione_occupata
    BEFORE INSERT OR UPDATE ON PRENOTAZIONI
    FOR EACH ROW EXECUTE FUNCTION controlla_prenotazione_occupata();

-- ===================== NOTIZIE =====================
CREATE TABLE NOTIZIE (
    id SERIAL PRIMARY KEY,
    titolo VARCHAR(255) NOT NULL,
    sottotitolo VARCHAR(255),
    contenuto TEXT NOT NULL,
    autore_id INTEGER,
    immagine_principale_id INTEGER,
    pubblicata BOOLEAN DEFAULT FALSE,
    is_pinned BOOLEAN DEFAULT FALSE,
    data_pubblicazione TIMESTAMP,
    visualizzazioni INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    FOREIGN KEY (autore_id)              REFERENCES UTENTI(id),
    FOREIGN KEY (immagine_principale_id) REFERENCES IMMAGINI(id)
);

-- ===================== EVENTI =====================
CREATE TABLE EVENTI (
    id SERIAL PRIMARY KEY,
    titolo VARCHAR(255) NOT NULL,
    descrizione TEXT,
    data_inizio TIMESTAMP NOT NULL,
    data_fine TIMESTAMP,
    luogo VARCHAR(255),
    tipo_evento VARCHAR(255),
    autore_id INTEGER,
    squadra_id INTEGER,
    campo_id INTEGER,
    max_partecipanti INTEGER,
    pubblicato BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    FOREIGN KEY (autore_id)  REFERENCES UTENTI(id),
    FOREIGN KEY (squadra_id) REFERENCES SQUADRE(id),
    FOREIGN KEY (campo_id)   REFERENCES CAMPI(id)
);

-- ===================== ALLEGATI =====================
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

-- ===================== CAMPIONATI =====================
CREATE TABLE CAMPIONATI (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(255) NOT NULL,
    stagione VARCHAR(255) NOT NULL,
    categoria VARCHAR(255),
    fonte_esterna_id VARCHAR(255),
    url_fonte VARCHAR(255),
    attivo BOOLEAN DEFAULT TRUE,
    promozione_diretta INTEGER DEFAULT 2,
    playoff_start INTEGER,
    playoff_end INTEGER,
    playout_start INTEGER,
    playout_end INTEGER,
    retrocessione_diretta INTEGER DEFAULT 2,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- ===================== CLASSIFICA =====================
CREATE TABLE CLASSIFICA (
    id SERIAL PRIMARY KEY,
    campionato_id INTEGER,
    squadra_nome VARCHAR(255) NOT NULL,
    nostra_squadra_id INTEGER,
    posizione INTEGER NOT NULL,
    punti INTEGER NOT NULL,
    partite_giocate INTEGER,
    vittorie INTEGER,
    pareggi INTEGER,
    sconfitte INTEGER,
    gol_fatti INTEGER,
    gol_subiti INTEGER,
    differenza_reti INTEGER,
    ultimo_aggiornamento TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    FOREIGN KEY (campionato_id)      REFERENCES CAMPIONATI(id),
    FOREIGN KEY (nostra_squadra_id)  REFERENCES SQUADRE(id),
    UNIQUE(campionato_id, squadra_nome)
);

-- ===================== PARTECIPAZIONI_EVENTI =====================
CREATE TABLE PARTECIPAZIONI_EVENTI (
    id SERIAL PRIMARY KEY,
    evento_id INTEGER,
    utente_id INTEGER,
    stato VARCHAR(255),
    note TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    FOREIGN KEY (evento_id) REFERENCES EVENTI(id),
    FOREIGN KEY (utente_id) REFERENCES UTENTI(id),
    UNIQUE(evento_id, utente_id)
);

-- ===================== RECENSIONI =====================
CREATE TABLE RECENSIONI (
    id SERIAL PRIMARY KEY,
    utente_id INTEGER NOT NULL,
    entita_tipo VARCHAR(255) NOT NULL,
    entita_id INTEGER NOT NULL,
    valutazione INTEGER NOT NULL,
    titolo VARCHAR(255),
    contenuto TEXT,
    data_recensione TIMESTAMP NOT NULL DEFAULT NOW(),
    visibile BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    FOREIGN KEY (utente_id) REFERENCES UTENTI(id)
);

-- ===================== DIRIGENTI_SQUADRE =====================
CREATE TABLE DIRIGENTI_SQUADRE (
    id SERIAL PRIMARY KEY,
    utente_id INTEGER NOT NULL,
    squadra_id INTEGER,
    ruolo VARCHAR(255) NOT NULL,
    data_nomina DATE,
    data_scadenza DATE,
    attivo BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    FOREIGN KEY (utente_id)  REFERENCES UTENTI(id),
    FOREIGN KEY (squadra_id) REFERENCES SQUADRE(id),
    UNIQUE(utente_id, squadra_id, ruolo)
);

-- ===================== PUSH_SUBSCRIPTIONS =====================
CREATE TABLE push_subscriptions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES UTENTI(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    is_admin BOOLEAN DEFAULT FALSE,
    user_agent TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    last_success_at TIMESTAMP,
    last_error_at TIMESTAMP,
    error_count INTEGER DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id  ON push_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_is_admin ON push_subscriptions(is_admin);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_endpoint ON push_subscriptions(endpoint);

CREATE OR REPLACE FUNCTION update_push_subscriptions_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER push_subscriptions_updated_at
    BEFORE UPDATE ON push_subscriptions
    FOR EACH ROW
    EXECUTE FUNCTION update_push_subscriptions_updated_at();

-- ===================== NOTIFICATIONS =====================
CREATE TABLE notifications (
    id SERIAL PRIMARY KEY,
    type VARCHAR(50) NOT NULL,
    user_ids INTEGER[],
    payload JSONB NOT NULL,
    status VARCHAR(20) DEFAULT 'pending',
    priority INTEGER DEFAULT 0,
    send_after TIMESTAMP DEFAULT NOW(),
    attempts INTEGER DEFAULT 0,
    max_attempts INTEGER DEFAULT 3,
    last_error TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    sent_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notifications_status_sendafter
    ON notifications(status, send_after)
    WHERE status = 'pending' OR status = 'failed';
CREATE INDEX IF NOT EXISTS idx_notifications_type    ON notifications(type);
CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at DESC);

-- ===================== POPS =====================
CREATE TABLE POPS (
    id              SERIAL PRIMARY KEY,
    titolo          VARCHAR(255) NOT NULL,
    messaggio       TEXT         NOT NULL,
    icona           VARCHAR(100) DEFAULT '🎉',
    colore_primario   VARCHAR(20) DEFAULT '#3b82f6',
    colore_secondario VARCHAR(20) DEFAULT '#1e40af',
    tipo            VARCHAR(20)  DEFAULT 'custom' CHECK (tipo IN ('default', 'custom')),
    giorno_inizio   INTEGER CHECK (giorno_inizio BETWEEN 1 AND 31),
    mese_inizio     INTEGER CHECK (mese_inizio   BETWEEN 1 AND 12),
    giorno_fine     INTEGER CHECK (giorno_fine   BETWEEN 1 AND 31),
    mese_fine       INTEGER CHECK (mese_fine     BETWEEN 1 AND 12),
    data_inizio     DATE,
    data_fine       DATE,
    attivo          BOOLEAN DEFAULT TRUE,
    is_system       BOOLEAN DEFAULT FALSE,
    autore_id       INTEGER REFERENCES UTENTI(id) ON DELETE SET NULL,
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pops_tipo      ON POPS(tipo);
CREATE INDEX IF NOT EXISTS idx_pops_attivo    ON POPS(attivo);
CREATE INDEX IF NOT EXISTS idx_pops_is_system ON POPS(is_system);

-- ===================== CHANGELOG =====================
-- Versioni scritte dall'admin; lo storico è in CHANGELOG.md
CREATE TABLE CHANGELOG (
    id          SERIAL PRIMARY KEY,
    versione    VARCHAR(20) NOT NULL UNIQUE,
    data        DATE        NOT NULL,
    contenuto   TEXT        NOT NULL,
    autore_id   INTEGER REFERENCES UTENTI(id) ON DELETE SET NULL,
    created_at  TIMESTAMP DEFAULT NOW(),
    updated_at  TIMESTAMP DEFAULT NOW()
);

-- ===================== SISTEMA TEMI =====================

CREATE TABLE tema_config (
    id SERIAL PRIMARY KEY,
    tema_attivo VARCHAR(50) NOT NULL DEFAULT 'light',
    custom_colori JSONB,
    data_aggiornamento TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tema_config_single_row ON tema_config((1));

INSERT INTO tema_config (id, tema_attivo, data_aggiornamento)
VALUES (1, 'light', CURRENT_TIMESTAMP)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE tema_personalizzato (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(100) NOT NULL UNIQUE,
    slug VARCHAR(100) NOT NULL UNIQUE,
    descrizione TEXT,
    colori JSONB NOT NULL,
    attivo BOOLEAN DEFAULT TRUE,
    creato_da INTEGER REFERENCES UTENTI(id) ON DELETE SET NULL,
    data_creazione TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    data_aggiornamento TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tema_personalizzato_slug   ON tema_personalizzato(slug);
CREATE INDEX IF NOT EXISTS idx_tema_personalizzato_attivo ON tema_personalizzato(attivo);

CREATE TABLE tema_preferenza_utente (
    utente_id INTEGER PRIMARY KEY REFERENCES UTENTI(id) ON DELETE CASCADE,
    tema_id VARCHAR(100) NOT NULL,
    data_aggiornamento TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tema_preferenza_tema_id ON tema_preferenza_utente(tema_id);

-- Trigger aggiornamento timestamp temi
CREATE OR REPLACE FUNCTION update_data_aggiornamento_tema()
RETURNS TRIGGER AS $$
BEGIN
    NEW.data_aggiornamento = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_tema_config_update ON tema_config;
CREATE TRIGGER trg_tema_config_update
    BEFORE UPDATE ON tema_config
    FOR EACH ROW EXECUTE FUNCTION update_data_aggiornamento_tema();

DROP TRIGGER IF EXISTS trg_tema_personalizzato_update ON tema_personalizzato;
CREATE TRIGGER trg_tema_personalizzato_update
    BEFORE UPDATE ON tema_personalizzato
    FOR EACH ROW EXECUTE FUNCTION update_data_aggiornamento_tema();

DROP TRIGGER IF EXISTS trg_tema_preferenza_update ON tema_preferenza_utente;
CREATE TRIGGER trg_tema_preferenza_update
    BEFORE UPDATE ON tema_preferenza_utente
    FOR EACH ROW EXECUTE FUNCTION update_data_aggiornamento_tema();

-- ===================== AREA ALLENATORI =====================
-- Area allenatori: giorni di allenamento tipici, foglio presenze con voti, note sui giocatori.
CREATE TABLE IF NOT EXISTS ORARI_ALLENAMENTO (
    id SERIAL PRIMARY KEY,
    squadra_id INTEGER NOT NULL REFERENCES SQUADRE(id) ON DELETE CASCADE,
    giorno SMALLINT NOT NULL CHECK (giorno BETWEEN 1 AND 7), -- 1 = lunedì
    ora_inizio TIME NOT NULL,
    ora_fine TIME NOT NULL,
    luogo VARCHAR(120),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (ora_fine > ora_inizio),
    UNIQUE (squadra_id, giorno, ora_inizio)
);

-- Un allenamento o una partita di cui si è fatto l'appello (o che è stato annullato)
CREATE TABLE IF NOT EXISTS SEDUTE (
    id SERIAL PRIMARY KEY,
    squadra_id INTEGER NOT NULL REFERENCES SQUADRE(id) ON DELETE CASCADE,
    data DATE NOT NULL,
    ora_inizio TIME NOT NULL,
    ora_fine TIME,
    tipo VARCHAR(20) NOT NULL DEFAULT 'allenamento' CHECK (tipo IN ('allenamento', 'partita')),
    titolo VARCHAR(120),
    luogo VARCHAR(120),
    note TEXT,
    annullata BOOLEAN NOT NULL DEFAULT FALSE,
    creata_da INTEGER REFERENCES UTENTI(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (squadra_id, data, ora_inizio)
);

CREATE TABLE IF NOT EXISTS PRESENZE (
    seduta_id INTEGER NOT NULL REFERENCES SEDUTE(id) ON DELETE CASCADE,
    giocatore_id INTEGER NOT NULL REFERENCES GIOCATORI(id) ON DELETE CASCADE,
    stato VARCHAR(12) NOT NULL CHECK (stato IN ('presente', 'ritardo', 'assente', 'giustificato')),
    voto NUMERIC(3,1) CHECK (voto BETWEEN 1 AND 10),
    nota VARCHAR(300),
    PRIMARY KEY (seduta_id, giocatore_id)
);
CREATE INDEX IF NOT EXISTS idx_presenze_giocatore ON PRESENZE(giocatore_id);

CREATE TABLE IF NOT EXISTS NOTE_GIOCATORI (
    id SERIAL PRIMARY KEY,
    giocatore_id INTEGER NOT NULL REFERENCES GIOCATORI(id) ON DELETE CASCADE,
    autore_id INTEGER REFERENCES UTENTI(id) ON DELETE SET NULL,
    testo VARCHAR(2000) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_note_giocatori ON NOTE_GIOCATORI(giocatore_id, created_at);

-- ===================== EVENTI: CONVOCATI, ISCRITTI, TORNEI =====================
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

-- ===================== REDATTORI E BADGE =====================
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

-- ===================== CAMPI VISIBILI E BADGE MODIFICABILI =====================
-- "attivo" resta "prenotabile". Al primo passaggio i campi non prenotabili restano nascosti, com'erano finora.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'campi' AND column_name = 'visibile') THEN
    ALTER TABLE CAMPI ADD COLUMN visibile BOOLEAN NOT NULL DEFAULT TRUE;
    UPDATE CAMPI SET visibile = COALESCE(attivo, FALSE);
  END IF;
END $$;

-- Elenco dei badge, modificabile da /admin/badge. BADGE_UTENTI.badge contiene il codice.
CREATE TABLE IF NOT EXISTS BADGE (
    id SERIAL UNIQUE,
    codice VARCHAR(30) PRIMARY KEY,
    serie VARCHAR(40) NOT NULL,       -- i badge della stessa serie stanno sulla stessa riga dell'album
    nome VARCHAR(40) NOT NULL,
    come VARCHAR(120) NOT NULL,       -- cosa fare per ottenerlo
    icona VARCHAR(40) NOT NULL,
    metallo SMALLINT NOT NULL CHECK (metallo BETWEEN 1 AND 3),
    conta VARCHAR(20) NOT NULL,       -- cosa si conta (vedi REGOLE in shared/utils/badge.js); "mano" = lo assegna un admin
    soglia INTEGER NOT NULL DEFAULT 1 CHECK (soglia >= 1),
    attivo BOOLEAN NOT NULL DEFAULT TRUE
);
-- Solo la prima volta: così un badge eliminato non torna rieseguendo il file
INSERT INTO BADGE (codice, serie, icona, metallo, conta, soglia, nome, come)
SELECT v.* FROM (VALUES
  ('squadra-1', 'In squadra', 'bi-person-heart', 3, 'iscritto', 1, 'Uno di noi', 'Crea il tuo account'),
  ('partite-1', 'In campo', 'bi-calendar-check', 1, 'partite', 1, 'Calcio d''inizio', 'Gioca la prima partita prenotata'),
  ('partite-2', 'In campo', 'bi-calendar-check', 2, 'partite', 5, 'Titolare', 'Gioca 5 partite prenotate'),
  ('partite-3', 'In campo', 'bi-calendar-check', 3, 'partite', 20, 'Bandiera', 'Gioca 20 partite prenotate'),
  ('tuttocampo-1', 'Tuttocampo', 'bi-map', 3, 'campi', 3, 'Tuttocampo', 'Gioca su 3 campi diversi'),
  ('riflettori-1', 'Sotto i riflettori', 'bi-moon-stars', 3, 'sera', 1, 'Sotto i riflettori', 'Gioca una partita dalle 21 in poi'),
  ('mattino-1', 'Primo sul campo', 'bi-sunrise', 3, 'mattina', 1, 'Primo sul campo', 'Gioca una partita prima delle 10'),
  ('eventi-1', 'Agli eventi', 'bi-people', 1, 'eventi', 1, 'C''ero anch''io', 'Partecipa a un evento'),
  ('eventi-2', 'Agli eventi', 'bi-people', 2, 'eventi', 3, 'Presenza fissa', 'Partecipa a 3 eventi'),
  ('eventi-3', 'Agli eventi', 'bi-people', 3, 'eventi', 10, 'Anima della festa', 'Partecipa a 10 eventi'),
  ('voce-1', 'Voce in campo', 'bi-chat-quote', 3, 'recensioni', 1, 'Voce in campo', 'Scrivi una recensione'),
  ('penna-1', 'In redazione', 'bi-pencil', 1, 'articoli', 1, 'Prima firma', 'Pubblica una notizia o un evento'),
  ('penna-2', 'In redazione', 'bi-pencil', 2, 'articoli', 10, 'Cronista', 'Pubblica 10 notizie o eventi'),
  ('penna-3', 'In redazione', 'bi-pencil', 3, 'articoli', 30, 'Prima pagina', 'Pubblica 30 notizie o eventi'),
  ('anni-1', 'Anni insieme', 'bi-cake2', 1, 'anni', 1, 'Un anno insieme', 'Resta con noi un anno'),
  ('anni-2', 'Anni insieme', 'bi-cake2', 2, 'anni', 3, 'Veterano', 'Resta con noi 3 anni'),
  ('anni-3', 'Anni insieme', 'bi-cake2', 3, 'anni', 5, 'Una vita in maglia', 'Resta con noi 5 anni')
) AS v WHERE NOT EXISTS (SELECT 1 FROM BADGE);
