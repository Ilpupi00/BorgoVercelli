"use strict";

/**
 * @fileoverview Giorni di allenamento, appelli, voti e note dei giocatori.
 * Ogni query è legata alla squadra: un id di un'altra squadra non trova nulla.
 * @module features/squadre/services/dao-presenze
 */

const db = require("../../../core/config/database");

const righe = async (sql, parametri) => (await db.query(sql, parametri)).rows;

const COLONNE = `s.id, to_char(s.data, 'YYYY-MM-DD') AS data, to_char(s.ora_inizio, 'HH24:MI') AS ora_inizio,
  to_char(s.ora_fine, 'HH24:MI') AS ora_fine, s.tipo, s.titolo, s.luogo, s.note, s.annullata, s.evento_id`;

async function inTransazione(lavoro) {
  const client = await db.pool.connect();
  try {
    await client.query("BEGIN");
    const esito = await lavoro(client);
    await client.query("COMMIT");
    return esito;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/* ---------- Giorni tipici ---------- */

const orari = (squadraId) =>
  righe(
    `SELECT id, giorno, to_char(ora_inizio, 'HH24:MI') AS ora_inizio, to_char(ora_fine, 'HH24:MI') AS ora_fine, luogo,
            to_char(created_at AT TIME ZONE 'Europe/Rome', 'YYYY-MM-DD') AS dal
     FROM ORARI_ALLENAMENTO WHERE squadra_id = $1 ORDER BY giorno, ora_inizio`,
    [squadraId]
  );

/** Sostituisce i giorni tipici. Quelli rimasti uguali tengono la data da cui valgono. */
const salvaOrari = (squadraId, elenco) =>
  inTransazione(async (c) => {
    const dati = JSON.stringify(elenco);
    await c.query(
      `DELETE FROM ORARI_ALLENAMENTO o WHERE o.squadra_id = $1 AND NOT EXISTS (
         SELECT 1 FROM jsonb_to_recordset($2::jsonb) AS n(giorno int, ora_inizio time) WHERE n.giorno = o.giorno AND n.ora_inizio = o.ora_inizio)`,
      [squadraId, dati]
    );
    await c.query(
      `INSERT INTO ORARI_ALLENAMENTO (squadra_id, giorno, ora_inizio, ora_fine, luogo)
       SELECT $1, n.giorno, n.ora_inizio, n.ora_fine, NULLIF(n.luogo, '')
       FROM jsonb_to_recordset($2::jsonb) AS n(giorno int, ora_inizio time, ora_fine time, luogo text)
       ON CONFLICT (squadra_id, giorno, ora_inizio) DO UPDATE SET ora_fine = EXCLUDED.ora_fine, luogo = EXCLUDED.luogo`,
      [squadraId, dati]
    );
  });

/* ---------- Appelli ---------- */

/** Allenamenti e partite salvati tra due date, dal più vecchio, con i conteggi */
const sedute = (squadraId, dal, al) =>
  righe(
    `SELECT ${COLONNE},
            COUNT(p.giocatore_id)::int AS segnati,
            COUNT(*) FILTER (WHERE p.stato IN ('presente', 'ritardo'))::int AS presenti,
            AVG(p.voto)::float AS media
     FROM SEDUTE s LEFT JOIN PRESENZE p ON p.seduta_id = s.id
     WHERE s.squadra_id = $1 AND s.data BETWEEN $2 AND $3
     GROUP BY s.id ORDER BY s.data, s.ora_inizio`,
    [squadraId, dal, al]
  );

async function seduta(squadraId, id) {
  const [s] = await righe(`SELECT ${COLONNE} FROM SEDUTE s WHERE s.id = $1 AND s.squadra_id = $2`, [id, squadraId]);
  if (!s) return null;
  s.presenze = await righe("SELECT giocatore_id, stato, voto::float AS voto, nota FROM PRESENZE WHERE seduta_id = $1", [id]);
  s.convocati = (await righe("SELECT giocatore_id FROM CONVOCATI WHERE seduta_id = $1", [id])).map((c) => c.giocatore_id);
  return s;
}

/**
 * Salva un appello. Senza id crea la seduta; torna null se la seduta non è di questa squadra
 * o, creando, se a quell'ora ce n'è già una (la può aver salvata un altro allenatore).
 * I giocatori che non sono della squadra vengono ignorati, quelli senza stato tolti dal foglio.
 */
const salvaAppello = (squadraId, id, d, presenze, utenteId) =>
  inTransazione(async (c) => {
    const valori = [squadraId, d.data, d.ora_inizio, d.ora_fine || null, d.tipo, d.titolo || null, d.luogo || null, d.note || null, Boolean(d.annullata)];
    const { rows } = id
      ? await c.query(
          `UPDATE SEDUTE SET data = $2, ora_inizio = $3, ora_fine = $4, tipo = $5, titolo = $6, luogo = $7, note = $8, annullata = $9, updated_at = NOW()
           WHERE squadra_id = $1 AND id = $10 RETURNING id`,
          [...valori, id])
      : await c.query(
          `INSERT INTO SEDUTE (squadra_id, data, ora_inizio, ora_fine, tipo, titolo, luogo, note, annullata, creata_da, evento_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT (squadra_id, data, ora_inizio) DO NOTHING RETURNING id`,
          [...valori, utenteId, d.evento_id || null]);
    if (!rows[0]) return null;
    const sedutaId = rows[0].id;
    // I giocatori usciti dalla rosa non sono nel modulo: la loro presenza passata resta
    await c.query(
      "DELETE FROM PRESENZE WHERE seduta_id = $1 AND giocatore_id IN (SELECT id FROM GIOCATORI WHERE squadra_id = $2 AND attivo = true)",
      [sedutaId, squadraId]);
    await c.query(
      `INSERT INTO PRESENZE (seduta_id, giocatore_id, stato, voto, nota)
       SELECT $1, g.id, n.stato, CASE WHEN n.stato IN ('presente', 'ritardo') THEN n.voto END, NULLIF(n.nota, '')
       FROM jsonb_to_recordset($3::jsonb) AS n(id int, stato text, voto numeric, nota text)
       JOIN GIOCATORI g ON g.id = n.id AND g.squadra_id = $2 AND g.attivo = true`,
      [sedutaId, squadraId, JSON.stringify(d.annullata ? [] : presenze)]);
    return sedutaId;
  });

const eliminaSeduta = async (squadraId, id) =>
  (await db.query("DELETE FROM SEDUTE WHERE id = $1 AND squadra_id = $2", [id, squadraId])).rowCount > 0;

/* ---------- Eventi e convocati ---------- */

// L'evento è di questa squadra se è stato creato per lei o se è iscritta al torneo
const EVENTI_SQUADRA = `SELECT e.id, e.titolo, e.tipo_evento, e.luogo, e.pubblicato,
    to_char(e.data_inizio, 'YYYY-MM-DD') AS data, to_char(e.data_inizio, 'HH24:MI') AS ora_inizio,
    CASE WHEN e.data_fine::date = e.data_inizio::date AND e.data_fine > e.data_inizio THEN to_char(e.data_fine, 'HH24:MI') END AS ora_fine,
    s.id AS seduta_id, COALESCE(s.annullata, FALSE) AS annullata,
    (SELECT COUNT(*) FROM CONVOCATI c WHERE c.seduta_id = s.id)::int AS convocati,
    (SELECT COUNT(*) FROM PRESENZE p WHERE p.seduta_id = s.id)::int AS segnati,
    (SELECT COUNT(*) FROM PRESENZE p WHERE p.seduta_id = s.id AND p.stato IN ('presente', 'ritardo'))::int AS presenti
  FROM EVENTI e LEFT JOIN SEDUTE s ON s.evento_id = e.id AND s.squadra_id = $1
  WHERE (e.squadra_id = $1 OR EXISTS (SELECT 1 FROM TORNEO_SQUADRE t WHERE t.evento_id = e.id AND t.squadra_id = $1))`;

const tipoSeduta = (e) => ({ Torneo: "partita", Partita: "partita", Allenamento: "allenamento" })[e.tipo_evento] || "evento";
const conTipo = (e) => ({ ...e, tipo: tipoSeduta(e) });

const eventi = async (squadraId, dal) => (await righe(`${EVENTI_SQUADRA} AND e.data_inizio >= $2 ORDER BY e.data_inizio, e.id`, [squadraId, dal])).map(conTipo);

const evento = async (squadraId, id) => (await righe(`${EVENTI_SQUADRA} AND e.id = $2`, [squadraId, id])).map(conTipo)[0] || null;

/** Salva chi è convocato. Se serve crea l'appuntamento nel foglio presenze, senza appello */
const salvaConvocati = (squadraId, e, giocatori, utenteId) =>
  inTransazione(async (c) => {
    const { rows } = await c.query(
      `INSERT INTO SEDUTE (squadra_id, data, ora_inizio, ora_fine, tipo, titolo, luogo, creata_da, evento_id)
       VALUES ($1, $2, $3, $4, $5, LEFT($6, 120), LEFT($7, 120), $8, $9)
       ON CONFLICT (squadra_id, evento_id) WHERE evento_id IS NOT NULL DO UPDATE SET updated_at = NOW() RETURNING id`,
      [squadraId, e.data, e.ora_inizio, e.ora_fine, e.tipo, e.titolo, e.luogo, utenteId, e.id]);
    await c.query("DELETE FROM CONVOCATI WHERE seduta_id = $1 AND giocatore_id IN (SELECT id FROM GIOCATORI WHERE squadra_id = $2 AND attivo = true)", [rows[0].id, squadraId]);
    await c.query("INSERT INTO CONVOCATI (seduta_id, giocatore_id) SELECT $1::int, id FROM GIOCATORI WHERE squadra_id = $2 AND attivo = true AND id = ANY($3::int[])", [rows[0].id, squadraId, giocatori]);
    return rows[0].id;
  });

/* ---------- Riepiloghi ---------- */

/** Le caselle del foglio presenze: una per giocatore e seduta non annullata */
const caselle = (squadraId, dal, al) =>
  righe(
    `SELECT p.seduta_id, p.giocatore_id, p.stato, p.voto::float AS voto, p.nota
     FROM PRESENZE p JOIN SEDUTE s ON s.id = p.seduta_id
     WHERE s.squadra_id = $1 AND s.data BETWEEN $2 AND $3 AND NOT s.annullata`,
    [squadraId, dal, al]
  );

/** Rosa attiva con i numeri della stagione. `percentuale` è null finché non c'è un appello */
const riepilogo = (squadraId, dal) =>
  righe(
    `SELECT g.id, g.Nome AS nome, g.Cognome AS cognome, g.numero_maglia, g.ruolo, to_char(g.data_nascita, 'YYYY-MM-DD') AS data_nascita, i.url AS foto,
            COUNT(s.id)::int AS segnati,
            COUNT(s.id) FILTER (WHERE p.stato IN ('presente', 'ritardo'))::int AS presenti,
            COUNT(s.id) FILTER (WHERE p.stato = 'ritardo')::int AS ritardi,
            COUNT(s.id) FILTER (WHERE p.stato = 'assente')::int AS assenze,
            COUNT(s.id) FILTER (WHERE p.stato = 'giustificato')::int AS giustificate,
            ROUND(100.0 * COUNT(s.id) FILTER (WHERE p.stato IN ('presente', 'ritardo')) / NULLIF(COUNT(s.id), 0))::int AS percentuale,
            (AVG(p.voto) FILTER (WHERE s.id IS NOT NULL))::float AS media,
            (SELECT COUNT(*) FROM CONVOCATI c JOIN SEDUTE sc ON sc.id = c.seduta_id
             WHERE c.giocatore_id = g.id AND sc.squadra_id = g.squadra_id AND sc.data >= $2 AND NOT sc.annullata)::int AS convocazioni
     FROM GIOCATORI g
     LEFT JOIN IMMAGINI i ON i.id = g.immagini_id
     LEFT JOIN PRESENZE p ON p.giocatore_id = g.id
     LEFT JOIN SEDUTE s ON s.id = p.seduta_id AND s.data >= $2 AND NOT s.annullata AND s.squadra_id = g.squadra_id
     WHERE g.squadra_id = $1 AND g.attivo = true
     GROUP BY g.id, i.url
     ORDER BY g.Cognome, g.Nome`,
    [squadraId, dal]
  );

/** Appelli di un giocatore, dal più recente */
const storico = (squadraId, giocatoreId, dal) =>
  righe(
    `SELECT ${COLONNE}, p.stato, p.voto::float AS voto, p.nota
     FROM PRESENZE p JOIN SEDUTE s ON s.id = p.seduta_id
     WHERE s.squadra_id = $1 AND p.giocatore_id = $2 AND s.data >= $3 AND NOT s.annullata
     ORDER BY s.data DESC, s.ora_inizio DESC`,
    [squadraId, giocatoreId, dal]
  );

/* ---------- Note ---------- */

const note = (giocatoreId) =>
  righe(
    `SELECT n.id, n.testo, n.created_at, n.autore_id, NULLIF(TRIM(CONCAT(u.nome, ' ', u.cognome)), '') AS autore
     FROM NOTE_GIOCATORI n LEFT JOIN UTENTI u ON u.id = n.autore_id
     WHERE n.giocatore_id = $1 ORDER BY n.created_at DESC, n.id DESC`,
    [giocatoreId]
  );

const aggiungiNota = (giocatoreId, autoreId, testo) =>
  db.query("INSERT INTO NOTE_GIOCATORI (giocatore_id, autore_id, testo) VALUES ($1, $2, $3)", [giocatoreId, autoreId, testo]);

/** autoreId null: chi dirige la società può togliere la nota di chiunque */
const eliminaNota = async (giocatoreId, id, autoreId) =>
  (await db.query("DELETE FROM NOTE_GIOCATORI WHERE id = $1 AND giocatore_id = $2 AND ($3::int IS NULL OR autore_id = $3)", [id, giocatoreId, autoreId])).rowCount > 0;

/* ---------- Staff ---------- */

const staff = (squadraId) =>
  righe(
    `SELECT ds.id, ds.ruolo, to_char(ds.data_nomina, 'YYYY-MM-DD') AS dal, to_char(ds.data_scadenza, 'YYYY-MM-DD') AS al,
            u.nome, u.cognome, u.tipo_utente_id,
            (SELECT i.url FROM IMMAGINI i WHERE i.entita_riferimento = 'utente' AND i.entita_id = u.id ORDER BY i.ordine NULLS LAST, i.id DESC LIMIT 1) AS foto
     FROM DIRIGENTI_SQUADRE ds JOIN UTENTI u ON u.id = ds.utente_id
     WHERE ds.squadra_id = $1 AND ds.attivo = true ORDER BY u.cognome, u.nome`,
    [squadraId]
  );

module.exports = {
  orari, salvaOrari, sedute, seduta, salvaAppello, eliminaSeduta, eventi, evento, salvaConvocati, caselle, riepilogo, storico, note, aggiungiNota, eliminaNota, staff,
};
