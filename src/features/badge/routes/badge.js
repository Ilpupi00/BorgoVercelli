"use strict";

/** Badge: la bacheca (pubblica come catalogo, personale per chi è entrato) e quello da mostrare accanto al nome */

const express = require("express");
const dao = require("../services/dao-badge");
const { FAMIGLIE, BADGE } = require("../../../shared/utils/badge");
const { isLoggedIn } = require("../../../core/middlewares/auth");
const { validateVetrina } = require("../../../core/middlewares/validators");

const router = express.Router();

/** Prima della migrazione la bacheca si apre lo stesso, come catalogo */
const manca = (err) => ["42P01", "42703"].includes(err && err.code);

router.get("/badge", async (req, res) => {
  const utente = req.isAuthenticated && req.isAuthenticated() ? req.user : null;
  let stato = null;
  try {
    if (utente) stato = await dao.situazione(utente.id);
  } catch (err) {
    console.error("[badge]", err && err.message);
    if (!manca(err)) return res.status(500).render("error", { message: "I badge non si caricano. Riprova tra poco.", error: { status: 500 } });
  }
  res.set("Cache-Control", "no-store");
  res.render("badge/bacheca", { FAMIGLIE, BADGE, stato, utente });
});

router.post("/badge/visti", isLoggedIn, async (req, res) => {
  const codici = Array.isArray(req.body.badge) ? req.body.badge.filter((b) => BADGE.has(b)) : [];
  try {
    await dao.segnaVisti(req.user.id, codici);
    res.json({ success: true });
  } catch (err) {
    console.error("[badge]", err && err.message);
    res.status(500).json({ error: "Non salvato. Riprova." });
  }
});

router.put("/badge/vetrina", isLoggedIn, validateVetrina, async (req, res) => {
  const { badge } = req.body;
  try {
    if (badge !== null && !BADGE.has(badge)) return res.status(404).json({ error: "Questo badge non esiste." });
    if (!(await dao.scegli(req.user.id, badge))) return res.status(403).json({ error: "Questo badge non l'hai ancora ottenuto." });
    res.json({ success: true });
  } catch (err) {
    console.error("[badge]", err && err.message);
    res.status(500).json({ error: "Non salvato. Riprova." });
  }
});

module.exports = router;
