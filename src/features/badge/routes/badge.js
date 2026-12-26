"use strict";

/** Badge: la bacheca (pubblica come catalogo, personale per chi è entrato) e quello da mostrare accanto al nome */

const express = require("express");
const dao = require("../services/dao-badge");
const { REGOLE, METALLI, ICONE, BADGE } = require("../../../shared/utils/badge");
const { isLoggedIn, isAdmin } = require("../../../core/middlewares/auth");
const { validateVetrina, validateBadge, validateBadgeUtente } = require("../../../core/middlewares/validators");

const router = express.Router();

/** Prima della migrazione la bacheca si apre lo stesso, come catalogo */
const manca = (err) => ["42P01", "42703"].includes(err && err.code);

router.get("/badge", async (req, res) => {
  const utente = req.isAuthenticated && req.isAuthenticated() ? req.user : null;
  let stato = null;
  try {
    await dao.carica();
    if (utente) stato = await dao.situazione(utente.id);
  } catch (err) {
    console.error("[badge]", err && err.message);
    if (!manca(err)) return res.status(500).render("error", { message: "I badge non si caricano. Riprova tra poco.", error: { status: 500 } });
  }
  res.set("Cache-Control", "no-store");
  res.render("badge/bacheca", { REGOLE, BADGE, stato, utente });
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

/* ---------- Pannello admin: crea e modifica i badge ---------- */

const gestisci = (lavoro) => async (req, res) => {
  try {
    await lavoro(req, res);
  } catch (err) {
    console.error("[badge]", err && err.message);
    const stato = manca(err) ? 503 : 500;
    const testo = manca(err) ? "I badge non si possono ancora modificare: va aggiornato il database." : "Qualcosa non ha funzionato. Riprova tra poco.";
    if (req.method === "GET" && !req.path.endsWith("/cerca")) return res.status(stato).render("error", { message: testo, error: { status: stato } });
    res.status(stato).json({ error: testo });
  }
};
const NON_C_E = { error: "Questo badge non esiste più. Torna all'elenco." };
const UNO = "/admin/badge/:codice([a-z0-9-]{1,30})";
const vista = (res, nome, dati) => {
  res.set("Cache-Control", "no-store");
  res.render(`badge/${nome}`, { REGOLE, METALLI, ICONE, ...dati });
};

router.get("/admin/badge", isLoggedIn, isAdmin, gestisci(async (req, res) => vista(res, "admin-elenco", { user: req.user, badge: await dao.elenco() })));

router.get("/admin/badge/nuovo", isLoggedIn, isAdmin, gestisci(async (req, res) => vista(res, "admin-modifica", { user: req.user, b: null, persone: [], tutti: await dao.elenco() })));

router.post("/admin/badge", isLoggedIn, isAdmin, validateBadge, gestisci(async (req, res) => res.status(201).json({ codice: await dao.crea(req.body) })));

router.get(UNO, isLoggedIn, isAdmin, gestisci(async (req, res) => {
  const [b, persone, tutti] = await Promise.all([dao.trova(req.params.codice), dao.chiLoHa(req.params.codice), dao.elenco()]);
  if (!b) return res.status(404).render("error", { message: "Questo badge non esiste", error: { status: 404 } });
  vista(res, "admin-modifica", { user: req.user, b, persone, tutti });
}));

router.put(UNO, isLoggedIn, isAdmin, validateBadge, gestisci(async (req, res) => {
  if (!(await dao.modifica(req.params.codice, req.body))) return res.status(404).json(NON_C_E);
  res.json({ codice: req.params.codice });
}));

router.delete(UNO, isLoggedIn, isAdmin, gestisci(async (req, res) => {
  if (!(await dao.elimina(req.params.codice))) return res.status(404).json(NON_C_E);
  res.json({ success: true });
}));

router.get(`${UNO}/cerca`, isLoggedIn, isAdmin, gestisci(async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
  res.json({ users: q.length < 2 ? [] : await dao.cerca(req.params.codice, q) });
}));

router.post(`${UNO}/utenti`, isLoggedIn, isAdmin, validateBadgeUtente, gestisci(async (req, res) => {
  if (!(await dao.assegna(req.params.codice, req.body.utente_id))) return res.status(404).json({ error: "Non assegnato: la persona non c'è più, oppure questo badge si ottiene da solo." });
  res.status(201).json({ success: true });
}));

router.delete(`${UNO}/utenti/:utente(\\d{1,9})`, isLoggedIn, isAdmin, gestisci(async (req, res) => {
  if (!(await dao.togli(req.params.codice, req.params.utente))) return res.status(404).json({ error: "Non tolto: questa persona non lo ha più, oppure questo badge si ottiene da solo." });
  res.json({ success: true });
}));

module.exports = router;
