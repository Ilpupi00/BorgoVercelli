-- Campi visibili anche se non prenotabili, e badge modificabili dal pannello admin.
-- Si può rieseguire.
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
