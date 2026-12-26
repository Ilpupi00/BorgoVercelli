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
