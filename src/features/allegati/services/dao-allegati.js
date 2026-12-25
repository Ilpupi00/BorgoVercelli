"use strict";

/**
 * @fileoverview Documenti allegati a notizie ed eventi (tabella ALLEGATI + file su disco)
 * @module features/allegati/services/dao-allegati
 */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const db = require("../../../core/config/database");
const { uploadDir } = require("../../../core/config/multer");

// Il punto iniziale conta: express.static non serve mai le cartelle nascoste, quindi un
// documento si scarica solo da /allegati/:id, dove si controlla chi può vederlo.
const CARTELLA = path.join(uploadDir, ".allegati");
const MASSIMO_BYTE = 15 * 1024 * 1024;
const MASSIMO_FILE = 10;

const inizia = (hex) => (b) => b.subarray(0, hex.length / 2).equals(Buffer.from(hex, "hex"));
const zip = inizia("504b0304");
const ole = inizia("d0cf11e0a1b11ae1");
const testo = (b) => !b.includes(0);

/** Estensioni ammesse: tipo con cui si serve il file e controllo sui primi byte */
const TIPI = {
  ".pdf": { mime: "application/pdf", valido: inizia("25504446") },
  ".doc": { mime: "application/msword", valido: ole },
  ".docx": { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", valido: zip },
  ".xls": { mime: "application/vnd.ms-excel", valido: ole },
  ".xlsx": { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", valido: zip },
  ".ppt": { mime: "application/vnd.ms-powerpoint", valido: ole },
  ".pptx": { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", valido: zip },
  ".odt": { mime: "application/vnd.oasis.opendocument.text", valido: zip },
  ".ods": { mime: "application/vnd.oasis.opendocument.spreadsheet", valido: zip },
  ".odp": { mime: "application/vnd.oasis.opendocument.presentation", valido: zip },
  ".txt": { mime: "text/plain; charset=utf-8", valido: testo },
  ".csv": { mime: "text/csv; charset=utf-8", valido: testo },
  ".jpg": { mime: "image/jpeg", valido: inizia("ffd8ff") },
  ".jpeg": { mime: "image/jpeg", valido: inizia("ffd8ff") },
  ".png": { mime: "image/png", valido: inizia("89504e470d0a1a0a") },
};

/** Tabella non ancora creata nel database: le pagine devono funzionare lo stesso */
const tabellaMancante = (err) => err && err.code === "42P01";

const estensione = (nome) => path.extname(String(nome || "")).toLowerCase();

/** Nome mostrato: senza percorso né caratteri di controllo */
const nomePulito = (nome) =>
  // eslint-disable-next-line no-control-regex
  String(nome || "").replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>:"/\\|?*]/g, " ").replace(/\s+/g, " ").trim().slice(-180);

/** Errore da mostrare a chi carica, o null se il file va bene */
function problema(nome, contenuto) {
  const tipo = Object.hasOwn(TIPI, estensione(nome)) ? TIPI[estensione(nome)] : null;
  if (!tipo) return "Formato non ammesso: usa PDF, Word, Excel, PowerPoint, OpenDocument, testo, JPG o PNG.";
  if (!contenuto.length) return "Il file è vuoto.";
  if (contenuto.length > MASSIMO_BYTE) return "Il file è troppo grande: massimo 15 MB.";
  if (!tipo.valido(contenuto)) return "Il contenuto non corrisponde al tipo di file.";
  return null;
}

async function elenco(entita, entitaId) {
  try {
    const { rows } = await db.query(
      "SELECT id, nome, dimensione, created_at FROM ALLEGATI WHERE entita = $1 AND entita_id = $2 ORDER BY id",
      [entita, entitaId]
    );
    return rows.map((r) => ({ ...r, tipo: estensione(r.nome).slice(1) }));
  } catch (err) {
    if (tabellaMancante(err)) return [];
    throw err;
  }
}

/** Quanti documenti ha ogni notizia o evento: { id: numero } */
async function conteggi(entita) {
  try {
    const { rows } = await db.query(
      "SELECT entita_id, COUNT(*)::int AS n FROM ALLEGATI WHERE entita = $1 GROUP BY entita_id",
      [entita]
    );
    return Object.fromEntries(rows.map((r) => [r.entita_id, r.n]));
  } catch (err) {
    if (tabellaMancante(err)) return {};
    throw err;
  }
}

async function trova(id) {
  try {
    const { rows } = await db.query("SELECT * FROM ALLEGATI WHERE id = $1", [id]);
    return rows[0] || null;
  } catch (err) {
    if (tabellaMancante(err)) return null;
    throw err;
  }
}

async function aggiungi({ entita, entitaId, nome, contenuto, utenteId }) {
  const file = crypto.randomUUID() + estensione(nome);
  await fs.promises.mkdir(CARTELLA, { recursive: true });
  await fs.promises.writeFile(path.join(CARTELLA, file), contenuto);
  try {
    const { rows } = await db.query(
      `INSERT INTO ALLEGATI (entita, entita_id, nome, file, dimensione, caricato_da)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, nome, dimensione`,
      [entita, entitaId, nomePulito(nome), file, contenuto.length, utenteId]
    );
    return { ...rows[0], tipo: estensione(nome).slice(1) };
  } catch (err) {
    await fs.promises.rm(path.join(CARTELLA, file), { force: true });
    throw err;
  }
}

const cancellaFile = (file) =>
  fs.promises.rm(path.join(CARTELLA, path.basename(file)), { force: true }).catch((err) =>
    console.error("[ALLEGATI] File non cancellato:", err.message)
  );

/** Elimina un documento solo se appartiene davvero a quella notizia o evento */
async function elimina(entita, entitaId, id) {
  const { rows } = await db.query(
    "DELETE FROM ALLEGATI WHERE id = $1 AND entita = $2 AND entita_id = $3 RETURNING file",
    [id, entita, entitaId]
  );
  if (!rows[0]) return false;
  await cancellaFile(rows[0].file);
  return true;
}

/** Da chiamare quando si elimina la notizia o l'evento: un errore qui non blocca l'eliminazione */
async function eliminaTutti(entita, entitaId) {
  try {
    const { rows } = await db.query(
      "DELETE FROM ALLEGATI WHERE entita = $1 AND entita_id = $2 RETURNING file",
      [entita, entitaId]
    );
    await Promise.all(rows.map((r) => cancellaFile(r.file)));
  } catch (err) {
    if (!tabellaMancante(err)) console.error("[ALLEGATI] Documenti non eliminati:", err.message);
  }
}

module.exports = {
  CARTELLA, MASSIMO_BYTE, MASSIMO_FILE, TIPI,
  estensione, problema, tabellaMancante,
  elenco, conteggi, trova, aggiungi, elimina, eliminaTutti,
};
