"use strict";

/** Admin: avvisi push scritti a mano e uscita forzata di un utente. Le pagine sono in pagine-form.js. */

const express = require("express");
const { isLoggedIn, isAdmin } = require("../../../core/middlewares/auth");
const { validateAvviso } = require("../../../core/middlewares/validators");
const notifiche = require("../../../shared/services/notifications");
const { invalidaAccessi } = require("../../users/services/accessi");
const operazioni = require("../services/operazioni");

const router = express.Router();

router.post("/admin/avvisi", isLoggedIn, isAdmin, validateAvviso, async (req, res) => {
  try {
    const { titolo, testo, pagina, a } = req.body;
    const avviso = { title: titolo, body: testo, url: pagina, tag: `avviso-${Date.now()}` };
    const esito = a === "tutti"
      ? await notifiche.queueNotificationForAll(avviso)
      : await notifiche.queueNotificationForUsers(a === "io" ? [req.user.id] : await operazioni.staff(), avviso);
    if (!esito.success) throw new Error(esito.error);
    res.json({ success: true });
  } catch (err) {
    console.error("[avvisi]", err.message);
    res.status(500).json({ error: "L'avviso non è partito. Riprova tra poco." });
  }
});

router.post("/api/admin/utenti/:id(\\d{1,9})/disconnetti", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const { rowCount } = await invalidaAccessi(req.params.id);
    if (!rowCount) return res.status(404).json({ error: "Utente non trovato" });
    res.json({ success: true });
  } catch (err) {
    console.error("[disconnetti]", err.message);
    res.status(500).json({ error: "Non è stato possibile disconnettere l'utente. Riprova." });
  }
});

module.exports = router;
