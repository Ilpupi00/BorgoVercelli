"use strict";

/**
 * @fileoverview Changelog del sito: unisce CHANGELOG.md (storico nel repo) e la tabella
 * CHANGELOG (versioni scritte dall'admin). A parità di versione vince il database.
 * @module features/changelog/services/dao-changelog
 */

const fs = require("fs");
const path = require("path");
const db = require("../../../core/config/database");

const FILE = path.join(__dirname, "../../../../CHANGELOG.md");
const RE_VERSIONE = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const TABELLA_MANCANTE = "42P01";

/** Estrae le sezioni "## [1.2.3] - 2026-12-24" da un testo in formato Keep a Changelog */
function leggiMarkdown(testo) {
  return String(testo)
    .replace(/\r\n/g, "\n")
    .split(/^(?=## \[)/m)
    .map((sezione) =>
      sezione.match(
        /^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})[^\n]*\n?([\s\S]*)$/
      )
    )
    .filter(Boolean)
    .map(([, versione, data, contenuto]) => ({
      versione,
      data,
      contenuto: contenuto.trim(),
    }));
}

let versioniFile = null;
/** Il file cambia solo con un deploy: basta leggerlo una volta */
function getDalFile() {
  if (!versioniFile) {
    try {
      versioniFile = leggiMarkdown(fs.readFileSync(FILE, "utf8"));
    } catch (err) {
      console.error("[CHANGELOG] CHANGELOG.md non leggibile:", err.message);
      versioniFile = [];
    }
  }
  return versioniFile;
}

/** Versioni scritte dall'admin; null se la migrazione non è ancora stata eseguita */
async function getDalDb() {
  try {
    const { rows } = await db.query(
      "SELECT versione, data, contenuto FROM CHANGELOG"
    );
    return rows;
  } catch (err) {
    if (err.code === TABELLA_MANCANTE) return null;
    throw err;
  }
}

const perVersione = (a, b) =>
  b.versione.localeCompare(a.versione, "en", { numeric: true });

/** Tutte le versioni, dalla più recente */
async function getVersioni() {
  const dalDb = await getDalDb();
  const file = getDalFile();
  const unite = new Map(
    file.map((v) => [v.versione, { ...v, origine: "file" }])
  );
  (dalDb || []).forEach((v) =>
    unite.set(v.versione, {
      ...v,
      origine: unite.has(v.versione) ? "file-modificato" : "db",
    })
  );
  return {
    versioni: [...unite.values()].sort(perVersione),
    tabellaPresente: dalDb !== null,
  };
}

/** Salva una versione (la crea o ne sostituisce il testo) */
async function salva({ versione, data, contenuto, autoreId }) {
  await db.query(
    `INSERT INTO CHANGELOG (versione, data, contenuto, autore_id)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (versione) DO UPDATE
       SET data = EXCLUDED.data, contenuto = EXCLUDED.contenuto,
           autore_id = EXCLUDED.autore_id, updated_at = NOW()`,
    [versione, data, contenuto, autoreId]
  );
}

/** Elimina la versione dal database (una versione del file torna al testo originale) */
async function elimina(versione) {
  const { rowCount } = await db.query(
    "DELETE FROM CHANGELOG WHERE versione = ?",
    [versione]
  );
  return rowCount;
}

module.exports = { RE_VERSIONE, leggiMarkdown, getVersioni, salva, elimina };
