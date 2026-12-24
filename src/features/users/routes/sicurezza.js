/**
 * @fileoverview Pagina "Sicurezza" del profilo: password, verifica in due passaggi, dispositivi
 * @module features/users/routes/sicurezza
 */

"use strict";

const express = require("express");
const router = express.Router();
const bcrypt = require("bcrypt");
const qrcode = require("qrcode-generator");
const { body, param } = require("express-validator");
const { isLoggedIn } = require("../../../core/middlewares/auth");
const { handleValidation } = require("../../../core/middlewares/validators");
const userDao = require("../services/dao-user");
const dueFattori = require("../services/due-fattori");
const accessi = require("../services/accessi");

const codiceValido = [
  body("codice").isString().trim().isLength({ min: 6, max: 20 }).withMessage("Inserisci il codice"),
  handleValidation,
];

router.use(isLoggedIn, (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

/** Chiude tutti gli accessi tranne questo, che viene rinnovato */
async function tieniSoloQuesto(req, res) {
  await accessi.invalidaAccessi(req.user.id);
  const user = await userDao.getUserById(req.user.id);
  res.clearCookie("rememberToken");
  await new Promise((ok, no) => req.logIn(user, (err) => (err ? no(err) : ok())));
}

/** Codice richiesto per ogni modifica: una sessione rubata non basta a togliere la protezione */
async function chiediCodice(req, res, next) {
  try {
    const esito = await dueFattori.verifica(req.user.id, req.body.codice);
    if (esito === "ok") return next();
    accessi.registraEvento(req.user.id, req, "codice_errato");
    res.status(esito === "bloccato" ? 429 : 400).json({ error: dueFattori.MESSAGGI[esito] });
  } catch (err) {
    next(err);
  }
}

router.get("/", async (req, res, next) => {
  try {
    const [verifica, sessioni, eventi, cambioPassword] = await Promise.all([
      dueFattori.stato(req.user.id),
      accessi.elencoSessioni(req.user, req.sessionID),
      accessi.cronologia(req.user.id),
      accessi.ultimoCambioPassword(req.user.id),
    ]);
    res.render("sicurezza", {
      user: req.user,
      haPassword: !!req.user.password_hash,
      verifica,
      sessioni,
      eventi,
      cambioPassword,
    });
  } catch (err) {
    next(err);
  }
});

// ==================== VERIFICA IN DUE PASSAGGI ====================

router.post("/2fa/prepara", async (req, res, next) => {
  try {
    if (await dueFattori.stato(req.user.id)) {
      return res.status(409).json({ error: "La verifica in due passaggi è già attiva" });
    }
    const { password } = req.body;
    if (
      req.user.password_hash &&
      !(typeof password === "string" && (await bcrypt.compare(password, req.user.password_hash)))
    ) {
      return res.status(400).json({ error: "Password non corretta" });
    }
    const segreto = dueFattori.nuovoSegreto();
    req.session.segreto2fa = segreto;
    const indirizzo = dueFattori.indirizzoApp(req.user.email, segreto);
    const qr = qrcode(0, "M");
    qr.addData(indirizzo);
    qr.make();
    res.json({ qr: qr.createDataURL(5, 20), segreto, indirizzo });
  } catch (err) {
    next(err);
  }
});

router.post("/2fa/attiva", codiceValido, async (req, res, next) => {
  try {
    const segreto = req.session.segreto2fa;
    if (!segreto) return res.status(400).json({ error: "Tempo scaduto. Ricomincia dall'inizio." });
    const passo = dueFattori.passoValido(segreto, req.body.codice.replace(/\s/g, ""));
    if (!passo) return res.status(400).json({ error: dueFattori.MESSAGGI.errato });
    const codici = await dueFattori.attiva(req.user.id, segreto, passo);
    if (!codici) return res.status(409).json({ error: "La verifica in due passaggi è già attiva" });
    accessi.registraEvento(req.user.id, req, "2fa_attivata");
    // Gli altri dispositivi sono entrati senza codice: devono rifare l'accesso
    await tieniSoloQuesto(req, res);
    res.json({ codici });
  } catch (err) {
    next(err);
  }
});

router.post("/2fa/codici", codiceValido, chiediCodice, async (req, res, next) => {
  try {
    res.json({ codici: await dueFattori.rigeneraCodici(req.user.id) });
  } catch (err) {
    next(err);
  }
});

router.post("/2fa/disattiva", codiceValido, chiediCodice, async (req, res, next) => {
  try {
    await dueFattori.disattiva(req.user.id);
    accessi.registraEvento(req.user.id, req, "2fa_disattivata");
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ==================== DISPOSITIVI ====================

router.delete("/dispositivi", async (req, res, next) => {
  try {
    await tieniSoloQuesto(req, res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete("/dispositivi/:id", param("id").isUUID(), handleValidation, async (req, res, next) => {
  try {
    if (!(await accessi.chiudiSessione(req.user, req.params.id, req.sessionID))) {
      return res.status(404).json({ error: "Questo dispositivo non è più collegato" });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
