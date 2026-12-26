"use strict";

/**
 * @fileoverview Badge degli utenti: si calcolano dai dati veri (prenotazioni, eventi, articoli) e,
 * una volta ottenuti, restano anche se quei dati cambiano.
 * @module features/badge/services/dao-badge
 */

const db = require("../../../core/config/database");
const { raggiunti } = require("../../../shared/utils/badge");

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

module.exports = { situazione, segnaVisti, scegli };
