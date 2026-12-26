"use strict";

/**
 * @fileoverview Squadre, gironi e partite di un torneo (un evento di tipo "Torneo").
 * @module features/tornei/services/dao-tornei
 */

const db = require("../../../core/config/database");

const righe = async (sql, parametri) => (await db.query(sql, parametri)).rows;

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

/** Dati salvati del torneo, da passare a `componi`. null se non è ancora stato preparato */
async function torneo(eventoId) {
  const [t] = await righe("SELECT finaliste, terzo_posto FROM TORNEI WHERE evento_id = $1", [eventoId]);
  if (!t) return null;
  const [squadre, partite] = await Promise.all([
    righe("SELECT id, nome, girone, squadra_id FROM TORNEO_SQUADRE WHERE evento_id = $1 ORDER BY girone, id", [eventoId]),
    righe(
      `SELECT id, fase, numero, casa_id, ospite_id, da_casa, da_ospite, to_char(data, 'YYYY-MM-DD') AS data, to_char(ora, 'HH24:MI') AS ora,
              campo, gol_casa, gol_ospite, rigori_casa, rigori_ospite
       FROM TORNEO_PARTITE WHERE evento_id = $1`,
      [eventoId]
    ),
  ]);
  return { ...t, squadre, partite };
}

/** Sostituisce l'elenco delle squadre. Chi resta tiene partite e risultati, se non cambia girone. */
const salvaSquadre = (eventoId, { finaliste, terzo_posto, squadre }) =>
  inTransazione(async (c) => {
    await c.query(
      `INSERT INTO TORNEI (evento_id, finaliste, terzo_posto) VALUES ($1, $2, $3)
       ON CONFLICT (evento_id) DO UPDATE SET finaliste = EXCLUDED.finaliste, terzo_posto = EXCLUDED.terzo_posto`,
      [eventoId, finaliste, terzo_posto]);
    await c.query("DELETE FROM TORNEO_PARTITE WHERE evento_id = $1 AND fase = 'girone' AND NOT (casa_id = ANY($2::int[]) AND ospite_id = ANY($2::int[]))", [eventoId, squadre.map((s) => s.id).filter(Boolean)]);
    await c.query("DELETE FROM TORNEO_SQUADRE WHERE evento_id = $1 AND NOT (id = ANY($2::int[]))", [eventoId, squadre.map((s) => s.id).filter(Boolean)]);
    for (const s of squadre) {
      const valori = [eventoId, s.nome, s.girone, s.squadra_id || null];
      if (s.id) await c.query("UPDATE TORNEO_SQUADRE SET nome = $2, girone = $3, squadra_id = $4 WHERE evento_id = $1 AND id = $5", [...valori, s.id]);
      else await c.query("INSERT INTO TORNEO_SQUADRE (evento_id, nome, girone, squadra_id) VALUES ($1, $2, $3, $4)", valori);
    }
    await c.query(
      `DELETE FROM TORNEO_PARTITE p USING TORNEO_SQUADRE a, TORNEO_SQUADRE b
       WHERE p.evento_id = $1 AND p.fase = 'girone' AND a.id = p.casa_id AND b.id = p.ospite_id AND a.girone <> b.girone`,
      [eventoId]);
  });

/** Riscrive il calendario. I risultati dei gironi già giocati passano alla nuova partita tra le stesse squadre. */
const salvaCalendario = (eventoId, partite) =>
  inTransazione(async (c) => {
    await c.query("SELECT 1 FROM TORNEI WHERE evento_id = $1 FOR UPDATE", [eventoId]);
    const { rows: vecchie } = await c.query("DELETE FROM TORNEO_PARTITE WHERE evento_id = $1 RETURNING fase, casa_id, ospite_id, gol_casa, gol_ospite", [eventoId]);
    const risultati = new Map(vecchie.filter((p) => p.fase === "girone" && p.gol_casa !== null).flatMap((p) => [
      [`${p.casa_id}-${p.ospite_id}`, [p.gol_casa, p.gol_ospite]], [`${p.ospite_id}-${p.casa_id}`, [p.gol_ospite, p.gol_casa]],
    ]));
    const dati = partite.map((p) => {
      const [gol_casa, gol_ospite] = (p.fase === "girone" && risultati.get(`${p.casa_id}-${p.ospite_id}`)) || [null, null];
      return { ...p, gol_casa, gol_ospite };
    });
    await c.query(
      `INSERT INTO TORNEO_PARTITE (evento_id, fase, numero, casa_id, ospite_id, da_casa, da_ospite, data, ora, campo, gol_casa, gol_ospite)
       SELECT $1::int, n.* FROM jsonb_to_recordset($2::jsonb)
         AS n(fase text, numero int, casa_id int, ospite_id int, da_casa text, da_ospite text, data date, ora time, campo text, gol_casa int, gol_ospite int)`,
      [eventoId, JSON.stringify(dati)]);
  });

/** Le squadre si possono scegliere a mano solo nella fase finale, e solo tra quelle del torneo */
const salvaPartita = async (eventoId, id, d) =>
  (await db.query(
    `UPDATE TORNEO_PARTITE SET data = $3, ora = $4, campo = $5, gol_casa = $6, gol_ospite = $7, rigori_casa = $8, rigori_ospite = $9,
       casa_id = CASE WHEN fase = 'girone' THEN casa_id ELSE (SELECT s.id FROM TORNEO_SQUADRE s WHERE s.id = $10::int AND s.evento_id = $1) END,
       ospite_id = CASE WHEN fase = 'girone' THEN ospite_id ELSE (SELECT s.id FROM TORNEO_SQUADRE s WHERE s.id = $11::int AND s.evento_id = $1) END
     WHERE evento_id = $1 AND id = $2`,
    [eventoId, id, d.data || null, d.ora || null, d.campo || null, d.gol_casa ?? null, d.gol_ospite ?? null, d.rigori_casa ?? null, d.rigori_ospite ?? null, d.casa_id || null, d.ospite_id || null]
  )).rowCount > 0;

module.exports = { torneo, salvaSquadre, salvaCalendario, salvaPartita };
