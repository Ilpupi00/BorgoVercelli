-- Allinea i nomi delle colonne CAMPI.docce e GIOCATORI.nazionalità a quelli usati dal codice.
-- Le versioni precedenti di create_postgres_db.sql le creavano tra virgolette ("Docce",
-- "Nazionalità"), con la maiuscola, e le query (docce, Nazionalità senza virgolette) non le trovavano.
-- Idempotente: rinomina solo se esiste il nome sbagliato e manca quello giusto.

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_name = 'campi' AND column_name = 'Docce')
       AND NOT EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_name = 'campi' AND column_name = 'docce') THEN
        ALTER TABLE campi RENAME COLUMN "Docce" TO docce;
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_name = 'giocatori' AND column_name = 'Nazionalità')
       AND NOT EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_name = 'giocatori' AND column_name = 'nazionalità') THEN
        ALTER TABLE giocatori RENAME COLUMN "Nazionalità" TO "nazionalità";
    END IF;
END $$;
