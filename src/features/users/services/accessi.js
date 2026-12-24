/**
 * @fileoverview Dispositivi collegati (sessioni in Redis) e cronologia degli accessi
 * @module features/users/services/accessi
 */

"use strict";

const crypto = require("crypto");
const db = require("../../../core/config/database");
const { redisClient } = require("../../../core/config/redis");
const { versioneSessione } = require("../../../core/middlewares/jwt");

const SETTE_GIORNI = 7 * 24 * 60 * 60;
const chiaveUtente = (id) => `accessi:${id}`;

/** "Chrome su Windows". Niente IP: dietro il proxy di Railway non è quello dell'utente. */
function dispositivo(userAgent = "") {
  const trova = (coppie) => (coppie.find(([re]) => re.test(userAgent)) || [])[1];
  const browser = trova([
    [/Edg(e|A|iOS)?\//, "Edge"],
    [/OPR\//, "Opera"],
    [/SamsungBrowser\//, "Samsung Internet"],
    [/(Firefox|FxiOS)\//, "Firefox"],
    [/(Chrome|CriOS)\//, "Chrome"],
    [/Safari\//, "Safari"],
  ]);
  const sistema = trova([
    [/iPhone/, "iPhone"],
    [/iPad/, "iPad"],
    [/Android/, "Android"],
    [/Windows/, "Windows"],
    [/Mac OS X/, "Mac"],
    [/Linux/, "Linux"],
  ]);
  if (!browser && !sistema) return "Dispositivo sconosciuto";
  return [browser || "Browser", sistema].filter(Boolean).join(" su ");
}

// ==================== CRONOLOGIA ====================

/** Non fa mai fallire l'operazione che la chiama. Tiene 90 giorni, più l'ultimo cambio password. */
async function registraEvento(utenteId, req, evento, metodo = null) {
  try {
    await db.query("INSERT INTO UTENTI_ACCESSI (utente_id, evento, metodo, dispositivo) VALUES ($1, $2, $3, $4)", [
      utenteId,
      evento,
      metodo,
      dispositivo(req.get?.("user-agent")),
    ]);
    await db.query(
      "DELETE FROM UTENTI_ACCESSI WHERE utente_id = $1 AND evento <> 'password' AND creato_il < NOW() - INTERVAL '90 days'",
      [utenteId]
    );
  } catch (err) {
    console.error("[ACCESSI] Evento non registrato:", err.message);
  }
}

/** Password sbagliata: si registra solo se l'email appartiene a un utente */
async function registraTentativo(email, req) {
  try {
    if (typeof email !== "string") return;
    const { rows } = await db.query("SELECT id FROM UTENTI WHERE LOWER(email) = LOWER($1)", [email]);
    if (rows[0]) await registraEvento(rows[0].id, req, "password_errata");
  } catch (err) {
    console.error("[ACCESSI] Tentativo non registrato:", err.message);
  }
}

async function cronologia(utenteId) {
  const { rows } = await db.query(
    "SELECT evento, metodo, dispositivo, creato_il FROM UTENTI_ACCESSI WHERE utente_id = $1 ORDER BY creato_il DESC, id DESC LIMIT 15",
    [utenteId]
  );
  return rows;
}

async function ultimoCambioPassword(utenteId) {
  const { rows } = await db.query(
    "SELECT MAX(creato_il) AS quando FROM UTENTI_ACCESSI WHERE utente_id = $1 AND evento = 'password'",
    [utenteId]
  );
  return rows[0].quando;
}

// ==================== DISPOSITIVI COLLEGATI ====================

async function annota(utenteId, sid) {
  await redisClient.sAdd(chiaveUtente(utenteId), sid);
  await redisClient.expire(chiaveUtente(utenteId), SETTE_GIORNI);
}

/** Chiamata da passport a ogni accesso, qualunque sia il metodo */
function apriSessione(req, user) {
  req.session.accesso = {
    id: crypto.randomUUID(),
    dal: new Date().toISOString(),
    dispositivo: dispositivo(req.get("user-agent")),
    ricordami: req.idRicordami,
  };
  annota(user.id, req.sessionID).catch((err) => console.error("[ACCESSI] Sessione non annotata:", err.message));
  if (req.metodoAccesso) registraEvento(user.id, req, "accesso", req.metodoAccesso);
}

async function sessioniValide(user) {
  const v = versioneSessione(user);
  const sids = await redisClient.sMembers(chiaveUtente(user.id));
  const valide = [];
  for (const sid of sids) {
    const testo = await redisClient.get(`sess:${sid}`);
    const dati = testo && JSON.parse(testo);
    const u = dati?.passport?.user;
    if (u?.id === user.id && u.v === v && dati.accesso) valide.push({ sid, ...dati.accesso });
    else await redisClient.sRem(chiaveUtente(user.id), sid);
  }
  return valide.sort((a, b) => b.dal.localeCompare(a.dal));
}

/** Il sid resta sul server: verso la pagina va solo un id che non permette di entrare */
async function elencoSessioni(user, sidCorrente) {
  return (await sessioniValide(user)).map(({ sid, id, dal, dispositivo: nome }) => ({
    id,
    dal,
    dispositivo: nome,
    corrente: sid === sidCorrente,
  }));
}

/** @returns {Promise<boolean>} false se la sessione non è di questo utente o è quella in uso */
async function chiudiSessione(user, id, sidCorrente) {
  const s = (await sessioniValide(user)).find((x) => x.id === id && x.sid !== sidCorrente);
  if (!s) return false;
  // Prima "Ricordami", altrimenti il dispositivo rientrerebbe da solo
  if (s.ricordami) await redisClient.set(`ricordami-revocato:${s.ricordami}`, "1", { EX: SETTE_GIORNI });
  await redisClient.del(`sess:${s.sid}`);
  await redisClient.sRem(chiaveUtente(user.id), s.sid);
  return true;
}

/** Rende non validi tutti gli accessi, compreso quello in uso: chi chiama deve rinnovarlo */
const invalidaAccessi = (utenteId) =>
  db.query("UPDATE UTENTI SET accessi_versione = accessi_versione + 1 WHERE id = $1", [utenteId]);

module.exports = {
  dispositivo,
  registraEvento,
  registraTentativo,
  cronologia,
  ultimoCambioPassword,
  apriSessione,
  elencoSessioni,
  chiudiSessione,
  invalidaAccessi,
};
