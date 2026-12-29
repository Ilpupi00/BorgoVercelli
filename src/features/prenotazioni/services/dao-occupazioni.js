"use strict";

/**
 * @fileoverview Campi occupati dalle squadre per gli allenamenti.
 * Le sovrapposizioni le blocca il database (add_occupazioni_campo.sql, errore 23P01).
 * @module features/prenotazioni/services/dao-occupazioni
 */

const { randomUUID } = require("crypto");
const db = require("../../../core/config/database");
const { nome: nomeParti } = require("../../../shared/utils/parti-campo");

const DIREZIONE = [1, 2, 3, 5];
const righe = async (sql, parametri) => (await db.query(sql, parametri)).rows;

const COLONNE = `o.id, o.campo_id, o.squadra_id, s.nome AS squadra, to_char(o.data, 'YYYY-MM-DD') AS data,
  to_char(o.ora_inizio, 'HH24:MI') AS ora_inizio, to_char(o.ora_fine, 'HH24:MI') AS ora_fine, o.parti, o.serie`;

const campi = () =>
  righe(`SELECT id, nome, parti FROM CAMPI C
         WHERE attivo = TRUE OR COALESCE((to_jsonb(C)->>'visibile')::boolean, FALSE) ORDER BY parti, nome`, []);

/** Squadre per cui l'utente può occupare un campo: tutte per la direzione, le sue per un allenatore */
const squadreDi = (utente) =>
  DIREZIONE.includes(utente.tipo_utente_id)
    ? righe("SELECT id, nome FROM SQUADRE ORDER BY nome", [])
    : utente.tipo_utente_id === 4
      ? righe(`SELECT DISTINCT s.id, s.nome FROM SQUADRE s JOIN DIRIGENTI_SQUADRE d ON d.squadra_id = s.id
               WHERE d.utente_id = $1 AND d.attivo = TRUE ORDER BY s.nome`, [utente.id])
      : Promise.resolve([]);

const tra = (dal, al) =>
  righe(`SELECT ${COLONNE} FROM OCCUPAZIONI_CAMPO o JOIN SQUADRE s ON s.id = o.squadra_id
         WHERE o.data BETWEEN $1 AND $2 ORDER BY o.data, o.ora_inizio, o.id`, [dal, al]);

/** Prenotazioni del pubblico: solo campo e orario, mai chi ha prenotato */
const pubbliche = (dal, al) =>
  righe(`SELECT campo_id, to_char(data_prenotazione, 'YYYY-MM-DD') AS data, to_char(ora_inizio, 'HH24:MI') AS ora_inizio, to_char(ora_fine, 'HH24:MI') AS ora_fine
         FROM PRENOTAZIONI WHERE data_prenotazione BETWEEN $1 AND $2 AND stato NOT IN ('annullata', 'rifiutata')
         ORDER BY data_prenotazione, ora_inizio`, [dal, al]);

/** Allenamenti tipici di quel giorno senza un campo occupato dalla stessa squadra in quell'orario */
const senzaCampo = (squadre, data) =>
  righe(`SELECT a.squadra_id, s.nome AS squadra, to_char(a.ora_inizio, 'HH24:MI') AS ora_inizio, to_char(a.ora_fine, 'HH24:MI') AS ora_fine, a.luogo
         FROM ORARI_ALLENAMENTO a JOIN SQUADRE s ON s.id = a.squadra_id
         WHERE a.squadra_id = ANY($1::int[]) AND a.giorno = EXTRACT(ISODOW FROM $2::date)
           AND NOT EXISTS (SELECT 1 FROM OCCUPAZIONI_CAMPO o WHERE o.squadra_id = a.squadra_id AND o.data = $2::date
                           AND o.ora_inizio < a.ora_fine AND a.ora_inizio < o.ora_fine)
         ORDER BY a.ora_inizio, s.nome`, [squadre, data]);

const una = async (id) =>
  (await righe(`SELECT ${COLONNE} FROM OCCUPAZIONI_CAMPO o JOIN SQUADRE s ON s.id = o.squadra_id WHERE o.id = $1`, [id]))[0] || null;

/** Date dell'elenco in cui quelle parti non sono libere */
const conflitti = async (d, date) =>
  (await righe(
    `SELECT to_char(g.data, 'YYYY-MM-DD') AS data FROM unnest($1::date[]) AS g(data)
     WHERE EXISTS (SELECT 1 FROM OCCUPAZIONI_CAMPO o WHERE o.campo_id = $2 AND o.data = g.data
                   AND o.ora_inizio < $4::time AND $3::time < o.ora_fine AND (o.parti & $5::int) <> 0)
        OR EXISTS (SELECT 1 FROM PRENOTAZIONI p WHERE p.campo_id = $2 AND p.data_prenotazione = g.data
                   AND p.stato NOT IN ('annullata', 'rifiutata') AND p.ora_inizio < $4::time AND $3::time < p.ora_fine)
     ORDER BY g.data`,
    [date, d.campo_id, d.ora_inizio, d.ora_fine, d.parti])).map((r) => r.data);

/** Un solo INSERT: tutte le date o nessuna */
const crea = (d, date, utenteId) =>
  righe(`INSERT INTO OCCUPAZIONI_CAMPO (campo_id, squadra_id, data, ora_inizio, ora_fine, parti, serie, creata_da)
         SELECT $1, $2, g.data, $4, $5, $6, $7, $8 FROM unnest($3::date[]) AS g(data) RETURNING id`,
    [d.campo_id, d.squadra_id, date, d.ora_inizio, d.ora_fine, d.parti, date.length > 1 ? randomUUID() : null, utenteId]);

/** Il luogo dell'allenamento tipico diventa il campo scelto, così appello e panoramica lo mostrano */
const scriviLuogo = (d, campo) =>
  db.query(`UPDATE ORARI_ALLENAMENTO SET luogo = $4
            WHERE squadra_id = $1 AND giorno = EXTRACT(ISODOW FROM $2::date) AND ora_inizio = $3::time`,
    [d.squadra_id, d.data, d.ora_inizio, `${campo.nome}, ${nomeParti(d.parti, campo.parti).replace(/^./, (x) => x.toLowerCase())}`.slice(0, 120)]);

/** Sposta una sola data: esce dalla serie, così "libera anche le prossime" non la tocca */
const sposta = async (id, d) =>
  (await db.query(`UPDATE OCCUPAZIONI_CAMPO SET campo_id = $2, squadra_id = $3, data = $4, ora_inizio = $5, ora_fine = $6, parti = $7, serie = NULL WHERE id = $1`,
    [id, d.campo_id, d.squadra_id, d.data, d.ora_inizio, d.ora_fine, d.parti])).rowCount > 0;

/** Libera il campo quel giorno o, con `dopo`, anche nelle settimane seguenti della stessa serie */
const libera = async (o, dopo) =>
  (await db.query("DELETE FROM OCCUPAZIONI_CAMPO WHERE id = $1 OR ($2 AND serie = $3 AND squadra_id = $4 AND data >= $5)",
    [o.id, Boolean(dopo && o.serie), o.serie, o.squadra_id, o.data])).rowCount;

/** Orari in cui il campo non è prenotabile dal pubblico. Prima della migrazione la tabella può mancare. */
async function orariOccupati(campoId, data) {
  try {
    return await righe("SELECT ora_inizio, ora_fine FROM OCCUPAZIONI_CAMPO WHERE campo_id = $1 AND data = $2", [campoId, data]);
  } catch (err) {
    if (err.code !== "42P01") throw err;
    return [];
  }
}

/** In quante parti si divide un campo: 1 anche prima della migrazione */
const partiDi = async (campoId) =>
  (await righe("SELECT COALESCE((to_jsonb(C)->>'parti')::int, 1) AS parti FROM CAMPI C WHERE id = $1", [campoId]))[0]?.parti || 1;

/** Cambia la divisione. False se ci sono allenamenti futuri: le loro parti non avrebbero più senso. */
const impostaParti = async (campoId, parti) =>
  (await db.query(`UPDATE CAMPI SET parti = $2, updated_at = NOW() WHERE id = $1 AND NOT EXISTS (
       SELECT 1 FROM OCCUPAZIONI_CAMPO WHERE campo_id = $1 AND data >= (NOW() AT TIME ZONE 'Europe/Rome')::date)`, [campoId, parti])).rowCount > 0;

module.exports = { partiDi, impostaParti, DIREZIONE, campi, squadreDi, tra, pubbliche, senzaCampo, una, conflitti, crea, scriviLuogo, sposta, libera, orariOccupati };
