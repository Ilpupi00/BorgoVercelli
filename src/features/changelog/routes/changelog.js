"use strict";

/**
 * @fileoverview Changelog: lettura pubblica, scrittura solo per l'admin.
 */

const express = require("express");
const { marked } = require("marked");
const router = express.Router();
const dao = require("../services/dao-changelog");
const { isLoggedIn, isAdmin } = require("../../../core/middlewares/auth");
const { upload } = require("../../../core/config/multer");
const { pulisciHtml } = require("../../../shared/utils/html-sicuro");

const MAX_CONTENUTO = 20000;

// L'HTML scritto dentro al markdown passa comunque dal filtro del sito
const inHtml = (markdown) => pulisciHtml(marked.parse(markdown, { gfm: true }));

function dataValida(testo) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(testo)) return false;
  const data = new Date(`${testo}T00:00:00Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(testo);
}

function valida({ versione, data, contenuto }) {
  if (!dao.RE_VERSIONE.test(versione))
    return "Scrivi la versione come tre numeri separati da punti, per esempio 2.3.0.";
  if (!dataValida(data)) return "Scegli una data valida.";
  if (!contenuto) return "Scrivi cosa è cambiato in questa versione.";
  if (contenuto.length > MAX_CONTENUTO)
    return `Il testo è troppo lungo: massimo ${MAX_CONTENUTO} caratteri.`;
  return null;
}

const oggi = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });

async function mostraEditor(req, res, { stato = 200, ...dati } = {}) {
  const { versioni, tabellaPresente } = await dao.getVersioni();
  res.status(stato).render("changelog-admin", {
    user: req.user,
    versioni,
    tabellaPresente,
    modifica: false,
    form: { versione: "", data: oggi(), contenuto: "" },
    errore: null,
    anteprima: null,
    esito: null,
    ...dati,
  });
}

router.get("/changelog", async (req, res) => {
  try {
    const admin = !!req.user && req.user.tipo_utente_id === 1;
    const { versioni } = await dao.getVersioni();
    res.render("changelog", {
      versioni: versioni
        .map(({ versione, data, contenuto }) => ({
          versione,
          data,
          testo: admin ? contenuto : dao.togliSezioniAdmin(contenuto),
        }))
        .filter((v) => v.testo)
        .map(({ testo, ...v }) => ({ ...v, html: inHtml(testo) })),
      puoScrivere: admin,
    });
  } catch (err) {
    console.error("[CHANGELOG] Errore lettura:", err);
    res.status(500).render("error", {
      message: "Changelog non disponibile, riprova tra poco",
      error: { status: 500 },
    });
  }
});

router.get("/admin/changelog", isLoggedIn, isAdmin, async (req, res, next) => {
  try {
    const richiesta = String(req.query.versione || "");
    const { versioni } = await dao.getVersioni();
    const trovata = versioni.find((v) => v.versione === richiesta);
    const esiti = {
      salvata: "Versione salvata.",
      eliminata: "Testo del pannello eliminato.",
    };
    await mostraEditor(req, res, {
      ...(trovata && { form: trovata, modifica: true }),
      esito: Object.hasOwn(esiti, req.query.esito)
        ? esiti[req.query.esito]
        : null,
    });
  } catch (err) {
    next(err);
  }
});

router.post("/admin/changelog", isLoggedIn, isAdmin, async (req, res, next) => {
  try {
    const form = {
      versione: String(req.body.versione || "").trim(),
      data: String(req.body.data || "").trim(),
      contenuto: String(req.body.contenuto || "")
        .replace(/\r\n/g, "\n")
        .trim(),
    };
    const modifica = req.body.modifica === "1";

    if (req.body.azione === "anteprima")
      return await mostraEditor(req, res, {
        form,
        modifica,
        anteprima: inHtml(form.contenuto),
      });

    let errore = valida(form);
    if (!errore && !modifica) {
      const { versioni } = await dao.getVersioni();
      if (versioni.some((v) => v.versione === form.versione))
        errore = `La versione ${form.versione} esiste già: aprila dall'elenco per modificarla.`;
    }
    if (errore)
      return await mostraEditor(req, res, {
        stato: 400,
        form,
        modifica,
        errore,
      });

    await dao.salva({ ...form, autoreId: req.user.id });
    res.redirect(303, "/admin/changelog?esito=salvata");
  } catch (err) {
    next(err);
  }
});

// Solo il file: l'indirizzo finisce nel testo della versione, niente riga in IMMAGINI
router.post("/admin/changelog/immagine", isLoggedIn, isAdmin, (req, res) => {
  upload.single("immagine")(req, res, (err) => {
    if (err) {
      if (err.code && err.code !== "LIMIT_FILE_SIZE")
        console.error("[CHANGELOG] Errore caricamento immagine:", err);
      return res.status(400).json({
        errore:
          err.code === "LIMIT_FILE_SIZE"
            ? "L'immagine è troppo grande: massimo 5 MB."
            : err.code
              ? "Caricamento non riuscito, riprova."
              : err.message,
      });
    }
    if (!req.file)
      return res.status(400).json({ errore: "Scegli un'immagine." });
    res.status(201).json({ url: `/uploads/${req.file.filename}` });
  });
});

router.delete(
  "/admin/changelog/:versione",
  isLoggedIn,
  isAdmin,
  async (req, res, next) => {
    try {
      await dao.elimina(req.params.versione);
      res.redirect(303, "/admin/changelog?esito=eliminata");
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
