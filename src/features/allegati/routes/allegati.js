"use strict";

/**
 * @fileoverview Documenti di notizie ed eventi: caricamento, download, eliminazione.
 * Più le immagini inserite nel testo dalla pagina di scrittura.
 */

const express = require("express");
const path = require("path");
const multer = require("multer");
const dao = require("../services/dao-allegati");
const daoNotizie = require("../../notizie/services/dao-notizie");
const daoEventi = require("../../eventi/services/dao-eventi");
const { isLoggedIn, isAdminOrDirigente, canEditNotizia } = require("../../../core/middlewares/auth");
const { upload } = require("../../../core/config/multer");
const { puoVedereBozza, puoScrivere } = require("../../../shared/utils/bozze");
const { soloSuo } = require("../../revisione/services/revisione");

const router = express.Router();

const intero = (v) => (/^\d{1,9}$/.test(v) ? Number(v) : null);

const ENTITA = {
  notizia: { permesso: soloSuo("notizia", canEditNotizia, { file: true }), trova: (id) => daoNotizie.getNotiziaById(id), pubblica: (n) => n.pubblicata },
  evento: {
    permesso: soloSuo("evento", isAdminOrDirigente, { file: true }),
    trova: (id) => daoEventi.getEventoById(id).catch((e) => { if (e && e.error === "Event not found") return null; throw e; }),
    pubblica: (e) => e.pubblicato,
  },
};

const riceviDocumento = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: dao.MASSIMO_BYTE, files: 1 },
}).single("documento");

for (const [entita, { permesso, trova }] of Object.entries(ENTITA)) {
  router.post(
    `/allegati/${entita}/:id`,
    isLoggedIn,
    permesso,
    (req, res, next) =>
      riceviDocumento(req, res, (err) =>
        err
          ? res.status(400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "Il file è troppo grande: massimo 15 MB." : "Caricamento non riuscito, riprova." })
          : next()
      ),
    permesso, // di nuovo: durante un caricamento lento il contenuto può essere stato approvato
    async (req, res) => {
      try {
        const id = intero(req.params.id);
        if (!id || !(await trova(id))) return res.status(404).json({ error: "Contenuto non trovato" });
        if (!req.file) return res.status(400).json({ error: "Scegli un file." });
        // I browser mandano il nome in UTF-8 ma multer lo legge come latin1: gli accenti si rovinano
        const nome = Buffer.from(req.file.originalname, "latin1").toString("utf8");
        const errore = dao.problema(nome, req.file.buffer);
        if (errore) return res.status(400).json({ error: errore });
        if ((await dao.elenco(entita, id)).length >= dao.MASSIMO_FILE)
          return res.status(400).json({ error: `Puoi allegare al massimo ${dao.MASSIMO_FILE} documenti.` });
        const allegato = await dao.aggiungi({
          entita, entitaId: id, nome, contenuto: req.file.buffer, utenteId: req.user.id,
        });
        res.status(201).json({ success: true, allegato });
      } catch (err) {
        console.error("[ALLEGATI] Errore caricamento:", err);
        if (dao.tabellaMancante(err))
          return res.status(503).json({ error: "I documenti non sono ancora attivi: manca la tabella nel database." });
        res.status(500).json({ error: "Caricamento non riuscito, riprova." });
      }
    }
  );

  router.delete(`/allegati/${entita}/:id/:allegato`, isLoggedIn, permesso, async (req, res) => {
    try {
      const id = intero(req.params.id);
      const allegato = intero(req.params.allegato);
      if (!id || !allegato || !(await dao.elimina(entita, id, allegato)))
        return res.status(404).json({ error: "Documento non trovato" });
      res.json({ success: true });
    } catch (err) {
      console.error("[ALLEGATI] Errore eliminazione:", err);
      res.status(500).json({ error: "Eliminazione non riuscita, riprova." });
    }
  });
}

router.get("/allegati/:id", async (req, res, next) => {
  const nonTrovato = () =>
    res.status(404).render("error", { message: "Documento non trovato", error: { status: 404 } });
  try {
    const id = intero(req.params.id);
    const allegato = id && (await dao.trova(id));
    if (!allegato) return nonTrovato();
    const { trova, pubblica } = ENTITA[allegato.entita];
    const contenuto = await trova(allegato.entita_id);
    if (!contenuto || (!pubblica(contenuto) && !puoVedereBozza(req, contenuto.autore_id))) return nonTrovato();

    const est = dao.estensione(allegato.file);
    const modo = [".pdf", ".jpg", ".jpeg", ".png"].includes(est) && !("scarica" in req.query) ? "inline" : "attachment";
    res.set({
      "Content-Type": dao.TIPI[est].mime,
      "Content-Disposition": `${modo}; filename="documento${est}"; filename*=UTF-8''${encodeURIComponent(allegato.nome).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16))}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; object-src 'self'; style-src 'unsafe-inline'", // il lettore PDF del browser ha bisogno degli ultimi due
      // Una bozza ritirata non deve restare nelle cache condivise
      "Cache-Control": "private, no-cache",
    });
    res.sendFile(path.basename(allegato.file), { root: dao.CARTELLA, dotfiles: "allow", cacheControl: false }, (err) => {
      if (!err || res.headersSent) return;
      res.removeHeader("Content-Disposition");
      res.removeHeader("Content-Type");
      if (err.code === "ENOENT") return nonTrovato();
      next(err);
    });
  } catch (err) {
    next(err);
  }
});

/** Immagine messa dentro il testo: si salva come file, non come testo lunghissimo nel database */
router.post("/contenuti/immagine", isLoggedIn, puoScrivere, (req, res) => {
  upload.single("immagine")(req, res, (err) => {
    if (err)
      return res.status(400).json({
        error: err.code === "LIMIT_FILE_SIZE" ? "L'immagine è troppo grande: massimo 5 MB." : err.code ? "Caricamento non riuscito, riprova." : err.message,
      });
    if (!req.file) return res.status(400).json({ error: "Scegli un'immagine." });
    res.status(201).json({ url: `/uploads/${req.file.filename}` });
  });
});

module.exports = router;
