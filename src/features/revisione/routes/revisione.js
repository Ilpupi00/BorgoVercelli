"use strict";

/** Revisioni: cosa aspetta un admin, e quali redattori sono fidati. Solo admin. */

const express = require("express");
const revisione = require("../services/revisione");
const { isLoggedIn, isAdmin } = require("../../../core/middlewares/auth");
const { validateApprova, validateRimanda, validateFidato } = require("../../../core/middlewares/validators");

const router = express.Router();
const CAMBIATA = "Nel frattempo l'autore l'ha modificata o qualcun altro ha già deciso. Ricarica la pagina e rileggila.";

const gestisci = (lavoro) => async (req, res) => {
  try {
    await lavoro(req, res);
  } catch (err) {
    console.error("[revisione]", err && (err.message || err.error));
    const manca = err && ["42P01", "42703"].includes(err.code);
    const testo = manca ? "Le revisioni non sono ancora attive: va aggiornato il database." : "Qualcosa non ha funzionato. Riprova tra poco.";
    if (req.method === "GET") return res.status(manca ? 503 : 500).render("error", { message: testo, error: { status: manca ? 503 : 500 } });
    res.status(manca ? 503 : 500).json({ error: testo });
  }
};

router.get("/admin/revisioni", isLoggedIn, isAdmin, gestisci(async (req, res) => {
  const [coda, redattori] = await Promise.all([revisione.coda(), revisione.redattori()]);
  res.set("Cache-Control", "no-store");
  res.render("Contenuti/Revisioni.ejs", { user: req.user, coda, redattori });
}));

const BASE = "/admin/revisioni/:entita(notizia|evento)/:id(\\d{1,9})";

router.post(`${BASE}/approva`, isLoggedIn, isAdmin, validateApprova, gestisci(async (req, res) => {
  const { entita, id } = req.params;
  if (!(await revisione.approva(entita, id, req.body.versione))) return res.status(409).json({ error: CAMBIATA });
  res.json({ success: true });
}));

router.post(`${BASE}/rimanda`, isLoggedIn, isAdmin, validateRimanda, gestisci(async (req, res) => {
  const { entita, id } = req.params;
  if (!(await revisione.rimanda(entita, id, req.body.versione, req.body.nota))) return res.status(409).json({ error: CAMBIATA });
  res.json({ success: true });
}));

router.put("/admin/redattori/:id(\\d{1,9})/fidato", isLoggedIn, isAdmin, validateFidato, gestisci(async (req, res) => {
  if (!(await revisione.impostaFidato(req.params.id, req.body.fidato))) return res.status(404).json({ error: "Redattore non trovato." });
  res.json({ success: true });
}));

module.exports = router;
