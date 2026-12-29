-- Calendario dei campi: le squadre occupano un campo intero o una sua parte per allenarsi.
-- Si può rieseguire.

-- In quante parti si divide il campo: 1 (intero), 2 (metà), 4 (quarti). Al primo passaggio si ricava dal nome.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'campi' AND column_name = 'parti') THEN
    ALTER TABLE CAMPI ADD COLUMN parti SMALLINT NOT NULL DEFAULT 1 CHECK (parti IN (1, 2, 4));
    UPDATE CAMPI SET parti = CASE WHEN nome ~* '\ma\s*11\M' THEN 4 WHEN nome ~* '\ma\s*9\M' THEN 2 ELSE 1 END;
  END IF;
END $$;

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
