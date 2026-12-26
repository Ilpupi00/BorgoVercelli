"use strict";

/**
 * @fileoverview Iscrizioni degli utenti agli eventi con posti disponibili e registro di chi è venuto.
 * @module features/tornei/services/dao-iscritti
 */

const db = require("../../../core/config/database");

// Gli eventi sono salvati nell'ora italiana, il database lavora in UTC
const ADESSO = "(NOW() AT TIME ZONE 'Europe/Rome')";

/** Posti e iscrizione di chi guarda. null se l'evento non prevede iscrizioni */
async function situazione(eventoId, utenteId) {
  const { rows } = await db.query(
    `SELECT e.max_partecipanti AS posti, e.pubblicato AND e.data_inizio > ${ADESSO} AS aperte,
            COUNT(p.id)::int AS iscritti, COALESCE(BOOL_OR(p.utente_id = $2::int), FALSE) AS mia
     FROM EVENTI e LEFT JOIN PARTECIPAZIONI_EVENTI p ON p.evento_id = e.id
     WHERE e.id = $1 AND e.max_partecipanti > 0 GROUP BY e.id`,
    [eventoId, utenteId || null]
  );
  return rows[0] ? { ...rows[0], liberi: Math.max(0, rows[0].posti - rows[0].iscritti) } : null;
}

/** "ok", "chiuse" o "piene". L'evento resta bloccato mentre si conta: l'ultimo posto va a uno solo */
async function iscrivi(eventoId, utenteId) {
  const c = await db.pool.connect();
  try {
    await c.query("BEGIN");
    const { rows: [e] } = await c.query(`SELECT max_partecipanti AS posti FROM EVENTI WHERE id = $1 AND max_partecipanti > 0 AND pubblicato AND data_inizio > ${ADESSO} FOR UPDATE`, [eventoId]);
    let esito = "chiuse";
    if (e) {
      const { rows } = await c.query(
        `INSERT INTO PARTECIPAZIONI_EVENTI (evento_id, utente_id, stato)
         SELECT $1::int, $2::int, 'iscritto' WHERE (SELECT COUNT(*) FROM PARTECIPAZIONI_EVENTI WHERE evento_id = $1) < $3
         ON CONFLICT (evento_id, utente_id) DO NOTHING RETURNING id`,
        [eventoId, utenteId, e.posti]);
      const { rowCount: gia } = rows.length ? { rowCount: 1 } : await c.query("SELECT 1 FROM PARTECIPAZIONI_EVENTI WHERE evento_id = $1 AND utente_id = $2", [eventoId, utenteId]);
      esito = gia ? "ok" : "piene";
    }
    await c.query("COMMIT");
    return esito;
  } catch (err) {
    await c.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    c.release();
  }
}

/** Ci si cancella solo prima dell'inizio: dopo, l'elenco è il registro di chi è venuto */
const cancella = async (eventoId, utenteId) =>
  (await db.query(
    `DELETE FROM PARTECIPAZIONI_EVENTI p USING EVENTI e WHERE p.evento_id = $1 AND p.utente_id = $2 AND e.id = p.evento_id AND e.data_inizio > ${ADESSO}`,
    [eventoId, utenteId]
  )).rowCount > 0;

const elenco = async (eventoId) =>
  (await db.query(
    `SELECT p.id, u.nome, u.cognome, p.stato, p.created_at FROM PARTECIPAZIONI_EVENTI p JOIN UTENTI u ON u.id = p.utente_id
     WHERE p.evento_id = $1 ORDER BY u.cognome, u.nome, p.id`,
    [eventoId]
  )).rows;

const segna = (eventoId, iscritti) =>
  db.query(
    `UPDATE PARTECIPAZIONI_EVENTI p SET stato = n.stato FROM jsonb_to_recordset($2::jsonb) AS n(id int, stato text) WHERE p.id = n.id AND p.evento_id = $1`,
    [eventoId, JSON.stringify(iscritti)]
  );

module.exports = { situazione, iscrivi, cancella, elenco, segna };
