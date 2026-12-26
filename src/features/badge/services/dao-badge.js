"use strict";

/**
 * @fileoverview Badge degli utenti: si calcolano dai dati veri (prenotazioni, eventi, articoli) e,
 * una volta ottenuti, restano anche se quei dati cambiano.
 * @module features/badge/services/dao-badge
 */

const db = require("../../../core/config/database");
const crypto = require("crypto");
const { BADGE, imposta, raggiunti } = require("../../../shared/utils/badge");

const COLONNE = "codice, serie, nome, come, icona, metallo, conta, soglia, attivo";
const DURATA = 60 * 1000;
let letto = 0;

/** Rilegge l'elenco dal database, al massimo una volta al minuto. Se non ci riesce resta quello che c'è */
async function carica(subito = false) {
  if (!subito && Date.now() - letto < DURATA) return;
  try {
    const { rows } = await db.query(`SELECT ${COLONNE} FROM BADGE ORDER BY id`);
    imposta(rows);
    letto = Date.now();
  } catch (err) {
    if (err.code !== "42P01") console.error("[badge] elenco non riletto:", err.message);
  }
}

// Una partita giocata: confermata e già finita. Finito l'orario una confermata diventa "scaduta";
// "scaduta" prima della fine è invece una richiesta mai confermata (stessa regola del report Excel)
const GIOCATE = `
  SELECT p.campo_id, p.ora_inizio FROM PRENOTAZIONI p
  CROSS JOIN LATERAL (SELECT (p.data_prenotazione + p.ora_fine) AT TIME ZONE 'Europe/Rome' AS fine) f
  WHERE p.utente_id = $1 AND f.fine < NOW()
    AND (p.stato = 'confermata' OR (p.stato = 'scaduta' AND p.updated_at::timestamptz >= f.fine
      AND (p.data_scadenza_token IS NULL OR p.data_scadenza_token::timestamptz <= f.fine OR p.updated_at < p.data_scadenza_token)))`;

const NUMERI = `
  WITH giocate AS (${GIOCATE})
  SELECT 1 AS iscritto,
    (SELECT COUNT(*) FROM giocate)::int AS partite,
    (SELECT COUNT(DISTINCT campo_id) FROM giocate)::int AS campi,
    (SELECT COUNT(*) FROM giocate WHERE ora_inizio >= '21:00')::int AS sera,
    (SELECT COUNT(*) FROM giocate WHERE ora_inizio < '10:00')::int AS mattina,
    (SELECT COUNT(*) FROM PARTECIPAZIONI_EVENTI pe JOIN EVENTI e ON e.id = pe.evento_id
      WHERE pe.utente_id = $1 AND pe.stato IS DISTINCT FROM 'assente' AND COALESCE(e.data_fine, e.data_inizio) < (NOW() AT TIME ZONE 'Europe/Rome'))::int AS eventi,
    (SELECT COUNT(*) FROM RECENSIONI WHERE utente_id = $1 AND visibile)::int AS recensioni,
    ((SELECT COUNT(*) FROM NOTIZIE WHERE autore_id = $1 AND pubblicata) + (SELECT COUNT(*) FROM EVENTI WHERE autore_id = $1 AND pubblicato))::int AS articoli,
    (SELECT COALESCE(EXTRACT(YEAR FROM AGE(NOW(), COALESCE(data_registrazione, created_at))), 0) FROM UTENTI WHERE id = $1)::int AS anni`;

/** Assegna quelli appena raggiunti e restituisce tutto: { numeri, ottenuti: { codice: { quando, nuovo } }, vetrina } */
async function situazione(utenteId) {
  await carica();
  const [numeri] = (await db.query(NUMERI, [utenteId])).rows;
  await db.query(
    "INSERT INTO BADGE_UTENTI (utente_id, badge) SELECT $1::int, b FROM UNNEST($2::text[]) b ON CONFLICT DO NOTHING",
    [utenteId, raggiunti(numeri)]
  );
  const { rows } = await db.query(
    `SELECT b.badge, b.ottenuto_il, b.visto, u.badge_vetrina FROM BADGE_UTENTI b JOIN UTENTI u ON u.id = b.utente_id WHERE b.utente_id = $1 ORDER BY b.ottenuto_il, b.badge`,
    [utenteId]
  );
  return {
    numeri,
    ottenuti: Object.fromEntries(rows.map((r) => [r.badge, { quando: r.ottenuto_il, nuovo: !r.visto }])),
    vetrina: rows.length ? rows[0].badge_vetrina : null,
  };
}

/** Festeggiati: non si ripresentano. Solo quelli mostrati, non quelli arrivati nel frattempo */
const segnaVisti = (utenteId, codici) =>
  db.query("UPDATE BADGE_UTENTI SET visto = TRUE WHERE utente_id = $1 AND badge = ANY($2::text[])", [utenteId, codici]);

/** Si mette accanto al nome solo un badge che si ha. false se non è suo */
const scegli = async (utenteId, codice) =>
  (await db.query(
    `UPDATE UTENTI SET badge_vetrina = $2::text WHERE id = $1
       AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM BADGE_UTENTI WHERE utente_id = $1 AND badge = $2::text))`,
    [utenteId, codice]
  )).rowCount > 0;

/* ---------- Pannello admin ---------- */

const CAMPI = ["serie", "nome", "come", "icona", "metallo", "conta", "soglia", "attivo"];

/** Tutti i badge, con quante persone li hanno */
const elenco = async () =>
  (await db.query(`SELECT ${COLONNE}, (SELECT COUNT(*) FROM BADGE_UTENTI u WHERE u.badge = b.codice)::int AS quanti FROM BADGE b ORDER BY id`)).rows;

const trova = async (codice) => (await db.query(`SELECT ${COLONNE} FROM BADGE WHERE codice = $1`, [codice])).rows[0] || null;

async function crea(dati) {
  const codice = `nuovo-${crypto.randomBytes(6).toString("hex")}`;
  await db.query(
    "INSERT INTO BADGE (codice, serie, nome, come, icona, metallo, conta, soglia, attivo) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
    [codice, ...CAMPI.map((c) => dati[c])]
  );
  await carica(true);
  return codice;
}

/** Chi l'ha già ottenuto lo tiene, anche se la regola cambia */
async function modifica(codice, dati) {
  const { rowCount } = await db.query(
    "UPDATE BADGE SET serie = $2, nome = $3, come = $4, icona = $5, metallo = $6, conta = $7, soglia = $8, attivo = $9 WHERE codice = $1",
    [codice, ...CAMPI.map((c) => dati[c])]
  );
  await carica(true);
  return rowCount > 0;
}

/** Sparisce anche dagli album e da accanto ai nomi */
async function elimina(codice) {
  const { rowCount } = await db.query(
    `WITH tolto AS (DELETE FROM BADGE WHERE codice = $1 RETURNING codice),
       album AS (DELETE FROM BADGE_UTENTI WHERE badge IN (SELECT codice FROM tolto)),
       nomi AS (UPDATE UTENTI SET badge_vetrina = NULL WHERE badge_vetrina IN (SELECT codice FROM tolto))
     SELECT codice FROM tolto`,
    [codice]
  );
  await carica(true);
  return rowCount > 0;
}

const chiLoHa = async (codice) =>
  (await db.query(
    `SELECT u.id, u.nome, u.cognome, b.ottenuto_il FROM BADGE_UTENTI b JOIN UTENTI u ON u.id = b.utente_id
      WHERE b.badge = $1 ORDER BY b.ottenuto_il DESC, u.id LIMIT 200`,
    [codice]
  )).rows;

/** Persone a cui si può ancora dare */
const cerca = async (codice, testo) =>
  (await db.query(
    `SELECT u.id, u.nome, u.cognome, u.email FROM UTENTI u
      WHERE STRPOS(LOWER(CONCAT_WS(' ', u.nome, u.cognome, u.nome, u.email)), LOWER($2)) > 0
        AND NOT EXISTS (SELECT 1 FROM BADGE_UTENTI b WHERE b.utente_id = u.id AND b.badge = $1)
      ORDER BY u.cognome, u.nome, u.id LIMIT 8`,
    [codice, testo]
  )).rows;

/** Solo i badge "a mano": gli altri tornerebbero da soli */
const assegna = async (codice, utenteId) =>
  (await db.query(
    `INSERT INTO BADGE_UTENTI (utente_id, badge)
      SELECT u.id, b.codice FROM UTENTI u, BADGE b WHERE u.id = $2 AND b.codice = $1 AND b.conta = 'mano'
     ON CONFLICT (utente_id, badge) DO UPDATE SET badge = EXCLUDED.badge`,
    [codice, utenteId]
  )).rowCount > 0;

const togli = async (codice, utenteId) =>
  (await db.query(
    `WITH tolto AS (DELETE FROM BADGE_UTENTI WHERE badge = $1 AND utente_id = $2
         AND EXISTS (SELECT 1 FROM BADGE WHERE codice = $1 AND conta = 'mano') RETURNING utente_id),
       nome AS (UPDATE UTENTI SET badge_vetrina = NULL WHERE id IN (SELECT utente_id FROM tolto) AND badge_vetrina = $1)
     SELECT utente_id FROM tolto`,
    [codice, utenteId]
  )).rowCount > 0;

module.exports = { BADGE, carica, situazione, segnaVisti, scegli, elenco, trova, crea, modifica, elimina, chiLoHa, cerca, assegna, togli };
