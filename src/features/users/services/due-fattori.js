/**
 * @fileoverview Verifica in due passaggi con app di autenticazione (TOTP, RFC 6238)
 * @module features/users/services/due-fattori
 */

"use strict";

const crypto = require("crypto");
const db = require("../../../core/config/database");
const { chiaveDerivata, versioneSessione } = require("../../../core/middlewares/jwt");

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const PERIODO = 30; // secondi, come si aspettano tutte le app
const MAX_TENTATIVI = 10; // ogni 15 minuti
const ATTESA_MS = 5 * 60 * 1000;

const MESSAGGI = {
  errato: "Codice non valido o già usato. Aspetta il prossimo codice nell'app e riprova.",
  bloccato: "Troppi codici sbagliati. Riprova tra 15 minuti.",
};

// ==================== TOTP ====================

function base32(buffer) {
  let bit = "";
  for (const b of buffer) bit += b.toString(2).padStart(8, "0");
  return bit.match(/.{5}/g).map((g) => BASE32[parseInt(g, 2)]).join("");
}

function daBase32(testo) {
  const bit = [...testo].map((c) => BASE32.indexOf(c).toString(2).padStart(5, "0")).join("");
  return Buffer.from(bit.match(/.{8}/g).map((g) => parseInt(g, 2)));
}

function codiceAlPasso(segreto, passo) {
  const contatore = Buffer.alloc(8);
  contatore.writeBigUInt64BE(BigInt(passo));
  const h = crypto.createHmac("sha1", daBase32(segreto)).update(contatore).digest();
  const inizio = h[19] & 15;
  return String((h.readUInt32BE(inizio) & 0x7fffffff) % 1e6).padStart(6, "0");
}

/** @returns {number|null} Il passo a cui corrisponde il codice (±30 secondi), o null */
function passoValido(segreto, codice, ora = Date.now()) {
  if (!/^\d{6}$/.test(codice)) return null;
  const adesso = Math.floor(ora / 1000 / PERIODO);
  for (const passo of [adesso, adesso - 1, adesso + 1]) {
    if (crypto.timingSafeEqual(Buffer.from(codiceAlPasso(segreto, passo)), Buffer.from(codice))) return passo;
  }
  return null;
}

const nuovoSegreto = () => base32(crypto.randomBytes(20));

function indirizzoApp(email, segreto) {
  const nome = "BorgoVercelli";
  return `otpauth://totp/${nome}:${encodeURIComponent(email)}?secret=${segreto}&issuer=${nome}`;
}

// ==================== SEGRETO E CODICI A RIPOSO ====================

function cifra(testo) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", chiaveDerivata("due-fattori"), iv);
  const dati = Buffer.concat([c.update(testo, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), dati]).toString("base64");
}

/** @returns {string|null} null se JWT_SECRET è cambiato: restano validi i codici di recupero */
function decifra(testo) {
  try {
    const b = Buffer.from(testo, "base64");
    const d = crypto.createDecipheriv("aes-256-gcm", chiaveDerivata("due-fattori"), b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  } catch {
    console.error("[2FA] Segreto non leggibile: JWT_SECRET è cambiato?");
    return null;
  }
}

const normalizza = (codice) => codice.toUpperCase().replace(/[^A-Z0-9]/g, "");
const impronta = (codice) => crypto.createHash("sha256").update(normalizza(codice)).digest("hex");

function nuoviCodici() {
  // 50 bit casuali l'uno, scritti XXXXX-XXXXX
  return Array.from({ length: 10 }, () => base32(crypto.randomBytes(10)).slice(0, 10).replace(/^.{5}/, "$&-"));
}

// ==================== STATO SALVATO ====================

/** @returns {Promise<{attivato_il: Date, codici: number}|null>} null se non attiva */
async function stato(utenteId) {
  try {
    const { rows } = await db.query(
      "SELECT attivato_il, cardinality(codici_recupero) AS codici FROM UTENTI_DUE_FATTORI WHERE utente_id = $1",
      [utenteId]
    );
    return rows[0] || null;
  } catch (err) {
    // Tabella assente (migrazione non ancora eseguita): nessuno può averla attivata.
    // Ogni altro errore risale: meglio un accesso fallito che uno senza secondo passaggio.
    if (err.code === "42P01") return null;
    throw err;
  }
}

/**
 * Controlla un codice dell'app o di recupero. Ogni codice vale una volta sola.
 * @returns {Promise<"ok"|"errato"|"bloccato">}
 */
async function verifica(utenteId, codice) {
  // Il tentativo si conta prima del controllo, in un'unica query: richieste in parallelo non lo aggirano
  const { rows } = await db.query(
    `UPDATE UTENTI_DUE_FATTORI SET
       tentativi = CASE WHEN tentativi_da < NOW() - INTERVAL '15 minutes' THEN 1 ELSE tentativi + 1 END,
       tentativi_da = CASE WHEN tentativi_da < NOW() - INTERVAL '15 minutes' THEN NOW() ELSE tentativi_da END
     WHERE utente_id = $1 RETURNING segreto, tentativi`,
    [utenteId]
  );
  if (!rows[0]) return "errato";
  if (rows[0].tentativi > MAX_TENTATIVI) return "bloccato";

  const pulito = normalizza(codice);
  let usato;
  if (/^\d{6}$/.test(pulito)) {
    const segreto = decifra(rows[0].segreto);
    const passo = segreto && passoValido(segreto, pulito);
    if (!passo) return "errato";
    usato = await db.query(
      "UPDATE UTENTI_DUE_FATTORI SET ultimo_passo = $2, tentativi = 0 WHERE utente_id = $1 AND ultimo_passo < $2",
      [utenteId, passo]
    );
  } else {
    usato = await db.query(
      `UPDATE UTENTI_DUE_FATTORI SET codici_recupero = array_remove(codici_recupero, $2), tentativi = 0
       WHERE utente_id = $1 AND $2 = ANY(codici_recupero)`,
      [utenteId, impronta(pulito)]
    );
  }
  return usato.rowCount === 1 ? "ok" : "errato";
}

/** @returns {Promise<string[]|null>} I codici di recupero in chiaro, da mostrare una volta sola */
async function attiva(utenteId, segreto, passo) {
  const codici = nuoviCodici();
  const { rowCount } = await db.query(
    `INSERT INTO UTENTI_DUE_FATTORI (utente_id, segreto, codici_recupero, ultimo_passo)
     VALUES ($1, $2, $3, $4) ON CONFLICT (utente_id) DO NOTHING`,
    [utenteId, cifra(segreto), codici.map(impronta), passo]
  );
  return rowCount === 1 ? codici : null;
}

async function rigeneraCodici(utenteId) {
  const codici = nuoviCodici();
  await db.query("UPDATE UTENTI_DUE_FATTORI SET codici_recupero = $2 WHERE utente_id = $1", [
    utenteId,
    codici.map(impronta),
  ]);
  return codici;
}

const disattiva = (utenteId) => db.query("DELETE FROM UTENTI_DUE_FATTORI WHERE utente_id = $1", [utenteId]);

/**
 * Se l'utente ha la verifica attiva, mette da parte l'accesso in attesa del codice.
 * @returns {Promise<boolean>} true se serve il codice
 */
async function mettiInAttesa(req, user, metodo) {
  if (!(await stato(user.id))) return false;
  req.session.accesso2fa = {
    id: user.id,
    v: versioneSessione(user),
    metodo,
    scade: Date.now() + ATTESA_MS,
  };
  await new Promise((ok, no) => req.session.save((err) => (err ? no(err) : ok())));
  return true;
}

/**
 * Con la verifica attiva l'accesso non dura 7 giorni: il cookie finisce alla chiusura del
 * browser e la sessione in Redis dopo 24 ore senza attività (durata base di connect-redis).
 * Va chiamata a ogni login, sulla sessione appena creata.
 */
async function limitaSessione(req, user) {
  if (await stato(user.id)) req.session.cookie.maxAge = null;
}

module.exports = {
  MESSAGGI,
  codiceAlPasso,
  passoValido,
  nuovoSegreto,
  indirizzoApp,
  stato,
  verifica,
  attiva,
  rigeneraCodici,
  disattiva,
  mettiInAttesa,
  limitaSessione,
};
