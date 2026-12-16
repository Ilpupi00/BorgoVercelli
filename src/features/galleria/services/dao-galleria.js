"use strict";

/**
 * @fileoverview DAO per la galleria immagini
 * Fornisce funzioni per upload, recupero, update e cancellazione immagini
 * @module features/galleria/services/dao-galleria
 */

const db = require("../../../core/config/database");
const Immagine = require("../../../core/models/immagine.js");

const makeImmagine = (row) => {
  // Normalize URL: ensure it is an absolute public path that starts with '/'
  let url = row.url || "";
  // Trim whitespace
  url = url.trim();
  // If url stored like 'src/public/uploads/...' or 'uploads/...' make it absolute '/uploads/...'
  if (url.startsWith("src/public/uploads/")) {
    url = "/" + url.slice("src/public/".length);
  } else if (!url.startsWith("/") && url.length > 0) {
    // If it's e.g. 'uploads/..' or other relative path, prefix '/'
    url = "/" + url;
  }

  return new Immagine(
    row.id,
    row.descrizione,
    url,
    row.tipo,
    row.entita_riferimento,
    row.entita_id,
    row.ordine,
    row.created_at,
    row.updated_at
  );
};

/**
 * Recupera le immagini di tipo 'upload della Galleria'
 * @async
 * @returns {Promise<Array<Immagine>>}
 */
exports.getImmagini = function () {
  const sql = "SELECT * FROM IMMAGINI WHERE tipo = 'upload della Galleria';";
  return new Promise((resolve, reject) => {
    db.all(sql, (err, immagini) => {
      if (err) {
        console.error("Errore SQL:", err);
        return reject({
          error: "Errore nel recupero delle immagini: " + err.message,
        });
      }
      resolve(immagini.map(makeImmagine) || []);
    });
  });
};

/**
 * Foto per la galleria pubblica: quelle caricate in galleria più quelle già
 * collegate a notizie ed eventi pubblicati e alle squadre. Le foto profilo e
 * quelle di contenuti non pubblicati restano escluse.
 * @async
 * @returns {Promise<Array<{id:number,url:string,descrizione:string,categoria:string,collegato:string|null,link:string|null,created_at:Date}>>}
 */
exports.getImmaginiPubbliche = function () {
  const sql = `
    SELECT i.id, i.url, i.descrizione, i.tipo, i.entita_riferimento, i.entita_id, i.ordine,
           i.created_at, i.updated_at,
           CASE WHEN n.id IS NOT NULL THEN 'notizie'
                WHEN e.id IS NOT NULL THEN 'eventi'
                WHEN s.id IS NOT NULL THEN 'squadre'
                ELSE 'galleria' END AS categoria,
           COALESCE(n.titolo, e.titolo, s.nome) AS collegato,
           COALESCE(n.id, e.id, s.id) AS collegato_id
    FROM IMMAGINI i
    LEFT JOIN NOTIZIE n ON i.entita_riferimento = 'notizia' AND n.id = i.entita_id AND n.pubblicata = TRUE
    LEFT JOIN EVENTI e ON i.entita_riferimento = 'evento' AND e.id = i.entita_id AND e.pubblicato = TRUE
    LEFT JOIN SQUADRE s ON i.entita_riferimento = 'squadra' AND s.id = i.entita_id
    WHERE i.tipo = 'upload della Galleria' OR n.id IS NOT NULL OR e.id IS NOT NULL OR s.id IS NOT NULL
    ORDER BY i.created_at DESC NULLS LAST, i.id DESC;`;
  // La pagina squadre non apre una squadra dall'URL: il link porta all'elenco.
  const link = { notizie: (id) => "/notizia/" + id, eventi: (id) => "/evento/" + id, squadre: () => "/squadre" };
  return new Promise((resolve, reject) => {
    db.all(sql, (err, rows) => {
      if (err) {
        console.error("Errore SQL:", err);
        return reject({ error: "Errore nel recupero delle immagini: " + err.message });
      }
      resolve(
        (rows || []).map((row) => ({
          id: row.id,
          url: makeImmagine(row).url,
          descrizione: row.descrizione || "",
          categoria: row.categoria,
          collegato: row.collegato || null,
          link: link[row.categoria] ? link[row.categoria](row.collegato_id) : null,
          created_at: row.created_at,
        }))
      );
    });
  });
};

/**
 * Recupera un'immagine per ID
 * @async
 * @param {number} id
 * @returns {Promise<Immagine|null>}
 */
exports.getImmagineById = function (id) {
  const sql = "SELECT * FROM IMMAGINI WHERE id = ? LIMIT 1;";
  return new Promise((resolve, reject) => {
    db.get(sql, [parseInt(id)], (err, row) => {
      if (err) {
        console.error("Errore SQL getImmagineById:", err);
        return reject({
          error: "Errore nel recupero dell'immagine: " + err.message,
        });
      }
      if (!row) return resolve(null);
      resolve(makeImmagine(row));
    });
  });
};

/**
 * Inserisce un record immagine (usato per upload esterni)
 * @async
 * @param {string} url
 * @param {string} created_at
 * @param {string} updated_at
 * @param {string} [descrizione]
 * @returns {Promise<Object>} { id }
 */
exports.insertImmagine = function (
  url,
  created_at,
  updated_at,
  descrizione = ""
) {
  const sql =
    "INSERT INTO IMMAGINI (url, tipo, descrizione, created_at, updated_at) VALUES (?, ?, ?, ?, ?) RETURNING id;";
  return new Promise((resolve, reject) => {
    db.run(
      sql,
      [url, "upload della Galleria", descrizione, created_at, updated_at],
      function (err, result) {
        if (err) {
          console.error("Errore SQL insert:", err);
          return reject({
            error: "Errore nell'inserimento dell'immagine: " + err.message,
          });
        }
        // In Postgres con RETURNING, il risultato è in result.rows[0]
        const insertId =
          result && result.rows && result.rows[0] ? result.rows[0].id : null;
        resolve({ id: insertId });
      }
    );
  });
};

/**
 * Aggiorna la descrizione di un'immagine
 * @async
 * @param {number} id
 * @param {string} descrizione
 * @returns {Promise<Object>} { message }
 */
exports.updateImmagine = function (id, descrizione) {
  const sql =
    "UPDATE IMMAGINI SET descrizione = ?, updated_at = ? WHERE id = ?;";
  return new Promise((resolve, reject) => {
    const now = new Date().toISOString();
    db.run(sql, [descrizione, now, parseInt(id)], function (err, result) {
      if (err) {
        console.error("Errore SQL update:", err);
        return reject({
          error: "Errore nell'aggiornamento dell'immagine: " + err.message,
        });
      }
      const changes =
        result && typeof result.rowCount === "number" ? result.rowCount : 0;
      if (changes === 0) {
        return reject({ error: "Immagine non trovata" });
      }
      resolve({ message: "Immagine aggiornata con successo" });
    });
  });
};

/**
 * Elimina un'immagine: rimuove file fisico (se presente) e cancella record DB
 * @async
 * @param {number} id
 * @returns {Promise<Object>} { message }
 */
exports.deleteImmagine = function (id) {
  return new Promise((resolve, reject) => {
    // Prima recupero l'URL dell'immagine
    const selectSql = "SELECT url FROM IMMAGINI WHERE id = ?;";
    db.get(selectSql, [parseInt(id)], (err, row) => {
      if (err) {
        console.error("Errore SQL select:", err);
        return reject({
          error: "Errore nel recupero dell'immagine: " + err.message,
        });
      }
      if (!row) {
        return reject({ error: "Immagine non trovata" });
      }

      // Elimino il file fisico se esiste
      const { deleteImageFile } = require("../../../shared/utils/file-helper");
      deleteImageFile(row.url);

      // Poi elimino dal database
      const deleteSql = "DELETE FROM IMMAGINI WHERE id = ?;";
      db.run(deleteSql, [parseInt(id)], function (err, result) {
        if (err) {
          console.error("Errore SQL delete:", err);
          return reject({
            error: "Errore nella cancellazione dell'immagine: " + err.message,
          });
        }
        const changes =
          result && typeof result.rowCount === "number" ? result.rowCount : 0;
        if (changes === 0) {
          return reject({ error: "Immagine non trovata" });
        }
        resolve({ message: "Immagine cancellata con successo" });
      });
    });
  });
};

/**
 * Inserisce un'immagine a seguito di upload (riceve oggetto file di multer)
 * Restituisce il nuovo ID immagine
 * @async
 * @param {Object} file - Oggetto file (es. multer) con proprietà filename
 * @param {string} tipo - Tipo di immagine
 * @returns {Promise<number>} ID nuovo record
 */
exports.uploadImmagine = function (file, tipo) {
  // Compatibilità: alcuni punti del codice chiamavano il vecchio nome getAllImmagini
  exports.getAllImmagini = function () {
    return exports.getImmagini();
  };
  return new Promise((resolve, reject) => {
    const fs = require("fs");
    const path = require("path");
    // Use the public-facing uploads path. Store URLs as '/uploads/<filename>' so views
    // can reference them with an absolute path and the filesystem path can be derived
    // by stripping the leading '/'.
    const url = "/uploads/" + file.filename;
    const now = new Date().toISOString();
    const sql =
      "INSERT INTO IMMAGINI (url, tipo, descrizione, created_at, updated_at) VALUES (?, ?, ?, ?, ?) RETURNING id";
    db.run(sql, [url, tipo, "", now, now], function (err, result) {
      if (err) {
        console.error("Errore SQL insert immagine:", err);
        return reject({
          error: "Errore nell'inserimento dell'immagine: " + err.message,
        });
      }
      resolve(result.rows[0].id);
    });
  });
};

/**
 * Aggiorna il campo entita_id di un'immagine (collegamento a notizia/evento/utente)
 * @async
 * @param {number} id - ID immagine
 * @param {number} entita_id - ID entità di riferimento
 * @returns {Promise<Object>} { success: true }
 */
exports.updateImmagineEntitaId = function (id, entita_id) {
  const sql = "UPDATE IMMAGINI SET entita_id = ? WHERE id = ?;";
  return new Promise((resolve, reject) => {
    db.run(sql, [entita_id, id], function (err) {
      if (err) {
        console.error("Errore SQL update entita_id:", err);
        return reject({
          error: "Errore nell'aggiornamento dell'immagine: " + err.message,
        });
      }
      resolve({ success: true });
    });
  });
};

/**
 * Inserisce un'immagine associata a una notizia
 * @async
 * @param {string} url
 * @param {number} entita_id - ID notizia
 * @param {number} ordine - Ordine immagine nella notizia
 * @returns {Promise<Object>} { id }
 */
exports.insertImmagineNotizia = function (url, entita_id, ordine) {
  const sql =
    "INSERT INTO IMMAGINI (url, tipo, entita_riferimento, entita_id, ordine, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id";
  return new Promise((resolve, reject) => {
    const now = new Date().toISOString();
    db.run(
      sql,
      [url, "notizia", "notizia", entita_id, ordine, now, now],
      function (err, result) {
        if (err) {
          console.error("Errore SQL insert immagine notizia:", err);
          return reject({
            error:
              "Errore nell'inserimento dell'immagine notizia: " + err.message,
          });
        }
        resolve({ id: result.rows[0].id });
      }
    );
  });
};
