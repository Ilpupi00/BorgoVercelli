"use strict";

/** Piccole operazioni dell'admin: riepilogo del giorno e destinatari degli avvisi. */

const db = require("../../../core/config/database");

const OGGI = "(NOW() AT TIME ZONE 'Europe/Rome')::date";
async function oggi() {
  const [numeri, partite] = await Promise.all([
    db.query(`SELECT
      (SELECT COUNT(*)::int FROM PRENOTAZIONI WHERE stato = 'in_attesa' AND data_prenotazione >= ${OGGI}) AS da_confermare,
      (SELECT COUNT(*)::int FROM EVENTI WHERE pubblicato AND data_inizio >= ${OGGI} AND data_inizio < ${OGGI} + 7) AS eventi,
      (SELECT COUNT(*)::int FROM UTENTI WHERE COALESCE(data_registrazione, created_at) >= ${OGGI} - 6) AS nuovi_utenti`),
    db.query(`SELECT p.id, p.stato, to_char(p.ora_inizio, 'HH24:MI') AS inizio, to_char(p.ora_fine, 'HH24:MI') AS fine,
        c.nome AS campo, u.nome, u.cognome
      FROM PRENOTAZIONI p LEFT JOIN CAMPI c ON c.id = p.campo_id LEFT JOIN UTENTI u ON u.id = p.utente_id
      WHERE p.data_prenotazione = ${OGGI} AND p.stato IN ('confermata', 'in_attesa') ORDER BY p.ora_inizio, c.nome`),
  ]);
  return { ...numeri.rows[0], partite: partite.rows };
}

const staff = async () => (await db.query("SELECT id FROM UTENTI WHERE tipo_utente_id <> 0 AND stato = 'attivo'")).rows.map((u) => u.id);

module.exports = { oggi, staff };
