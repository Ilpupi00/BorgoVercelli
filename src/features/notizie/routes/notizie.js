const express = require("express");
const router = express.Router();
const dao = require("../services/dao-notizie");
const daoPin = require("../services/dao-pin-notizie");
const daoGalleria = require("../../galleria/services/dao-galleria");
const daoAdmin = require("../../admin/services/dao-admin");
const {
  isLoggedIn,
  isAdminOrDirigente,
  isAdmin,
  canEditNotizia,
  isStaffOrAdmin,
} = require("../../../core/middlewares/auth");
const daoAllegati = require("../../allegati/services/dao-allegati");
const { pulisciHtml } = require("../../../shared/utils/html-sicuro");
const { puoVedereBozza } = require("../../../shared/utils/bozze");
const revisione = require("../../revisione/services/revisione");
const multer = require("multer");
const { upload } = require("../../../core/config/multer");
const {
  validateNotizia,
  handleValidationRender,
  handleValidation,
} = require("../../../core/middlewares/validators");

const puoCreare = revisione.seRedattore(isAdminOrDirigente);
const puoModificare = revisione.soloSuo("notizia", canEditNotizia);
const puoCambiareFile = revisione.soloSuo("notizia", canEditNotizia, { file: true });

function parseIdParam(param) {
  const id = parseInt(param, 10);
  return Number.isInteger(id) ? id : null;
}

// HTML: render list of news
router.get("/notizie/all", async (req, res) => {
  try {
    const rows = await dao.getNotizieFiltered({}, 0, 1000);
    const notizie = rows || [];
    res.render("notizie", { user: req.user, notizie });
  } catch (error) {
    console.error("Errore nel recupero delle notizie:", error);
    res
      .status(500)
      .render("error", { message: "Errore interno del server", error: {} });
  }
});

// API: paginated list with filters
router.get("/api/notizie", async (req, res) => {
  try {
    const rows = await dao.getNotizieFiltered({}, 0, 1000);
    res.json({ notizie: rows || [] });
  } catch (error) {
    console.error("Errore nel recupero delle notizie filtrate:", error);
    res.status(500).json({ error: "Errore nel caricamento delle notizie" });
  }
});

// API: get authors list
router.get("/api/notizie/authors", async (req, res) => {
  try {
    const authors = await dao.getNotizieAuthors();
    res.json({ authors: authors || [] });
  } catch (error) {
    console.error("Errore nel recupero degli autori:", error);
    res.status(500).json({ error: "Errore nel caricamento degli autori" });
  }
});

// API: all as JSON
router.get("/notizie", async (req, res) => {
  try {
    const rows = await dao.getNotizieFiltered({}, 0, 1000);
    res.json(rows || []);
  } catch (error) {
    console.error("Errore nel recupero delle notizie:", error);
    res.status(500).json({ error: "Errore nel caricamento delle notizie" });
  }
});

// HTML: view a single news
router.get("/notizia/:id", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (!id)
      return res
        .status(400)
        .render("error", {
          message: "ID notizia non valido",
          error: { status: 400 },
        });

    const notizia = await dao.getNotiziaById(id);
    // Una bozza non deve essere leggibile da chi ne indovina l'indirizzo
    if (!notizia || (!notizia.pubblicata && !puoVedereBozza(req, notizia.autore_id))) {
      return res
        .status(404)
        .render("error", {
          message: "Notizia non trovata",
          error: { status: 404 },
        });
    }

    // Incrementa il contatore delle visualizzazioni
    try {
      if (notizia.pubblicata) await dao.incrementVisualizzazioni(id);
    } catch (viewError) {
      // Non bloccare il rendering se l'incremento fallisce
      console.warn("Errore incremento visualizzazioni notizia:", viewError);
    }

    const allegati = await daoAllegati.elenco("notizia", id);
    res.render("visualizza_notizia", { notizia, allegati, revisione: notizia.pubblicata ? null : await revisione.trova("notizia", id) });
  } catch (error) {
    console.error("Errore nel caricamento della notizia:", error);
    res
      .status(500)
      .render("error", {
        message: "Errore nel caricamento della notizia",
        error: { status: 500 },
      });
  }
});

// API: get single news JSON
router.get("/api/notizia/:id", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (!id) return res.status(400).json({ error: "ID notizia non valido" });

    const notizia = await dao.getNotiziaById(id);
    if (!notizia || (!notizia.pubblicata && !puoVedereBozza(req, notizia.autore_id)))
      return res.status(404).json({ error: "Notizia non trovata" });
    res.json(notizia);
  } catch (error) {
    console.error("Errore nel recupero della notizia:", error);
    res.status(500).json({ error: "Errore nel caricamento della notizia" });
  }
});

// Personal news for the authenticated user
router.get("/notizie/mie", isLoggedIn, async (req, res) => {
  try {
    const notizie = await dao.getNotiziePersonali(req.user.id);
    res.json({ success: true, notizie: notizie || [] });
  } catch (error) {
    console.error("Errore nel recupero delle notizie personali:", error);
    res
      .status(500)
      .json({ success: false, error: "Errore nel caricamento delle notizie" });
  }
});

// Forms: create/edit
router.get("/crea-notizie", puoCreare, async (req, res) => {
  // Il redattore apre una notizia esistente solo dalla rotta che controlla se è sua
  if (req.query.id && req.user.tipo_utente_id === revisione.REDATTORE) return res.redirect(`/notizie/edit/${parseIdParam(req.query.id) || 0}`);
  try {
    const id = req.query.id;
    let notizia = null;
    if (id) notizia = await dao.getNotiziaById(id);
    const allegati = notizia ? await daoAllegati.elenco("notizia", notizia.id) : [];
    res.render("notizia", { user: req.user, notizia, allegati, error: null });
  } catch (error) {
    console.error("Errore nel caricamento del form notizia:", error);
    res.render("notizia", {
      user: req.user,
      notizia: null,
      error: "Errore nel caricamento della notizia",
    });
  }
});

// Create new news
router.post(
  "/notizie/nuova",
  puoCreare,
  isLoggedIn,
  upload.single("immagine"),
  ...validateNotizia(),
  handleValidationRender("notizia", (req) => ({ user: req.user, notizia: null })),
  async (req, res) => {
    try {
      const {
        titolo,
        contenuto,
        sottotitolo,
        immagine_principale_id,
        pubblicata,
        template,
      } = req.body;
      const templateName = "notizia";

      let immagineId = immagine_principale_id || null;
      if (req.file) {
        const url = "/uploads/" + req.file.filename;
        const result = await daoGalleria.insertImmagineNotizia(url, null, 1); // entita_id sarà null per ora
        immagineId = result.id;
      }

      const notiziaData = {
        titolo,
        contenuto: pulisciHtml(contenuto),
        sottotitolo: sottotitolo || "",
        immagine_principale_id: immagineId,
        autore_id: req.user ? req.user.id : 1, // default to user 1 if not logged in
      };
      const esito = await revisione.decidi("notizia", null, req.user, Boolean(pubblicata));
      notiziaData.pubblicata = esito.pubblica;

      const result = await dao.createNotizia(notiziaData);
      await esito.dopo(result.id, titolo);

      // Se abbiamo caricato un'immagine, aggiorniamo entita_id
      if (req.file && immagineId) {
        await daoGalleria.updateImmagineEntitaId(immagineId, result.id);
      }

      const vuoleJson = req.headers.accept && req.headers.accept.includes("application/json");
      if (vuoleJson) return res.json({ success: true, notiziaId: result.id });

      if (req.user.tipo_utente_id === 1) {
        res.redirect("/admin/notizie");
      } else {
        res.redirect("/profilo");
      }
    } catch (error) {
      console.error("Errore nella creazione della notizia:", error);
      res
        .status(500)
        .render("error", {
          message: "Errore nella creazione della notizia",
          error: {},
        });
    }
  }
);

// Update existing news
router.post(
  "/notizie/:id",
  canEditNotizia,
  upload.single("immagine"),
  ...validateNotizia(true),
  handleValidationRender("notizia", (req) => ({ user: req.user, notizia: null })),
  async (req, res) => {
    try {
      // Check if this is actually a PUT request (method override)
      if (req.body._method !== "PUT") {
        return res.status(405).json({ error: "Method not allowed" });
      }
      const id = parseIdParam(req.params.id);
      if (!id)
        return res
          .status(400)
          .render("error", {
            message: "ID notizia non valido",
            error: { status: 400 },
          });
      const {
        titolo,
        contenuto,
        sottotitolo,
        immagine_principale_id,
        pubblicata,
        template,
      } = req.body;
      const templateName = "notizia";

      let immagineId = immagine_principale_id || null;
      if (req.file) {
        // Se c'è una nuova immagine, elimina il file della vecchia
        if (immagine_principale_id) {
          const {
            deleteImageFile,
          } = require("../../../shared/utils/file-helper");
          const oldNotizia = await dao.getNotiziaById(id);
          if (oldNotizia && oldNotizia.immagine_url) {
            console.log(
              "[updateNotizia] Eliminazione file vecchio:",
              oldNotizia.immagine_url
            );
            deleteImageFile(oldNotizia.immagine_url);
          }
        }

        const url = "/uploads/" + req.file.filename;
        const result = await daoGalleria.insertImmagineNotizia(url, id, 1);
        immagineId = result.id;
      }

      const notiziaData = {
        titolo,
        contenuto: pulisciHtml(contenuto),
        sottotitolo: sottotitolo || "",
        immagine_principale_id: immagineId,
      };
      const esito = await revisione.decidi("notizia", id, req.user, Boolean(pubblicata));
      notiziaData.pubblicata = esito.pubblica;

      await dao.updateNotizia(id, notiziaData);
      await esito.dopo(id, titolo);
      if (req.user.tipo_utente_id === 1) {
        res.redirect("/admin/notizie");
      } else {
        res.redirect("/profilo");
      }
    } catch (error) {
      console.error("Errore nell'aggiornamento della notizia:", error);
      res
        .status(500)
        .render("error", {
          message: "Errore nell'aggiornamento della notizia",
          error: {},
        });
    }
  }
);

// Publish/unpublish
router.post("/notizia/:id/publish", isLoggedIn, isAdmin, async (req, res) => {
  try {
    // Check if this is actually a PUT request (method override)
    if (req.body._method !== "PUT") {
      return res.status(405).json({ error: "Method not allowed" });
    }
    const id = parseIdParam(req.params.id);
    if (!id)
      return res
        .status(400)
        .json({ success: false, error: "ID notizia non valido" });
    const { pubblicata } = req.body;
    const updateData = {
      pubblicata: pubblicata ? true : false,
    };
    await dao.updateNotizia(id, updateData);
    res.json({
      success: true,
      message: pubblicata ? "Notizia pubblicata" : "Notizia sospesa",
    });
  } catch (error) {
    console.error(
      "Errore nella pubblicazione/sospensione della notizia:",
      error
    );
    res.status(500).json({ success: false, error: "Errore nell'operazione" });
  }
});

// Delete
router.delete("/notizia/:id", isLoggedIn, revisione.soloSuo("notizia", isAdmin, { elimina: true }), async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (!id)
      return res
        .status(400)
        .json({ success: false, error: "ID notizia non valido" });

    const result = await dao.deleteNotiziaById(id);
    if (!result || !result.success) {
      return res
        .status(404)
        .json({ success: false, error: "Notizia non trovata" });
    }
    await daoAllegati.eliminaTutti("notizia", id);
    res.json({ success: true });
  } catch (error) {
    console.error("Errore nell'eliminazione della notizia:", error);
    res
      .status(500)
      .json({ success: false, error: "Errore interno del server" });
  }
});

// Copia una notizia in una nuova bozza (senza foto e documenti)
router.post("/notizia/:id/duplica", isLoggedIn, revisione.soloSuo("notizia", isAdminOrDirigente), async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    const notizia = id ? await dao.getNotiziaById(id) : null;
    if (!notizia) return res.status(404).json({ error: "Notizia non trovata" });
    const copia = await dao.createNotizia({
      titolo: `${notizia.titolo} (copia)`.slice(0, 255), sottotitolo: notizia.sottotitolo, contenuto: notizia.contenuto,
      immagine_principale_id: null, autore_id: req.user.id, pubblicata: false,
    });
    res.status(201).json({ success: true, url: `/notizie/edit/${copia.id}` });
  } catch (error) {
    console.error("Errore nella copia della notizia:", error);
    res.status(500).json({ error: "Copia non riuscita, riprova." });
  }
});

// Edit news
router.get("/notizie/edit/:id", puoModificare, async (req, res) => {
  const id = parseIdParam(req.params.id);
  if (!id)
    return res
      .status(400)
      .render("error", {
        message: "ID notizia non valido",
        error: { status: 400 },
      });
  // Si apre qui: /crea-notizie è chiusa a chi può modificare solo le proprie notizie
  try {
    const notizia = await dao.getNotiziaById(id);
    if (!notizia)
      return res.status(404).render("error", { message: "Notizia non trovata", error: { status: 404 } });
    const allegati = await daoAllegati.elenco("notizia", id);
    res.render("notizia", { user: req.user, notizia, allegati, error: null, revisione: await revisione.trova("notizia", id) });
  } catch (error) {
    console.error("Errore nel caricamento della notizia da modificare:", error);
    res.status(500).render("error", { message: "Errore nel caricamento della notizia", error: { status: 500 } });
  }
});

// Upload immagine per notizia
router.post(
  "/notizia/:id/upload-immagine",
  isLoggedIn,
  puoCambiareFile,
  (req, res, next) => {
    upload.single("immagine")(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res
            .status(400)
            .json({ error: "File troppo grande. Dimensione massima: 5MB" });
        }
      } else if (err) {
        return res
          .status(400)
          .json({
            error: err.message || "Errore durante il caricamento del file",
          });
      }
      next();
    });
  },
  puoCambiareFile, // di nuovo: durante un caricamento lento può essere stata approvata
  async (req, res) => {
    try {
      const notiziaId = parseIdParam(req.params.id);
      if (!notiziaId)
        return res.status(400).json({ error: "ID notizia non valido" });

      if (!req.file) {
        return res.status(400).json({ error: "Nessun file caricato" });
      }

      // Verifica che la notizia esista
      const notizia = await dao.getNotiziaById(notiziaId);
      if (!notizia) {
        return res.status(404).json({ error: "Notizia non trovata" });
      }

      // ⚠️ IMPORTANTE: Elimina la vecchia immagine prima di caricare la nuova
      // Questo evita accumulo di file inutilizzati nel volume persistente
      console.log("[UPLOAD NOTIZIA] 🗑️ Eliminazione immagini precedenti...");
      try {
        await daoAdmin.deleteImmaginiByEntita("notizia", notiziaId);
        console.log("[UPLOAD NOTIZIA] ✅ Immagini precedenti eliminate");
      } catch (deleteErr) {
        console.warn(
          "[UPLOAD NOTIZIA] ⚠️ Errore eliminazione immagini precedenti:",
          deleteErr
        );
        // Non blocca l'upload, continua comunque
      }

      // Crea il path dell'immagine
      const imageUrl = "/uploads/" + req.file.filename;

      // Inserisci l'immagine nella tabella IMMAGINI
      const risultato = await daoAdmin.insertImmagine(
        imageUrl,
        "notizia",
        "notizia",
        notiziaId,
        1
      );

      // Se possibile, aggiorna la colonna immagine_principale_id nella tabella NOTIZIE
      try {
        if (risultato && risultato.id) {
          await dao.setImmagineNotizia(notiziaId, risultato.id);
          console.log(
            "[UPLOAD NOTIZIA] ✅ immagine_principale_id impostata su NOTIZIE:",
            risultato.id
          );
        }
      } catch (setErr) {
        console.warn(
          "[UPLOAD NOTIZIA] ⚠️ Impossibile impostare immagine_principale_id su NOTIZIE:",
          setErr
        );
      }

      res.json({
        success: true,
        message: "Immagine caricata con successo",
        imageUrl: imageUrl,
      });
    } catch (error) {
      console.error("Errore upload immagine notizia:", error);

      // ⚠️ IMPORTANTE: Se l'upload fallisce, elimina il file caricato per evitare file orfani
      if (req.file && req.file.path) {
        const fs = require("fs");
        try {
          if (fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
            console.log(
              "[UPLOAD NOTIZIA] 🗑️ File temporaneo eliminato dopo errore:",
              req.file.path
            );
          }
        } catch (cleanupErr) {
          console.error(
            "[UPLOAD NOTIZIA] ⚠️ Impossibile eliminare file temporaneo:",
            cleanupErr
          );
        }
      }

      res
        .status(500)
        .json({ error: "Errore durante il caricamento dell'immagine" });
    }
  }
);

// Elimina immagine notizia
router.delete(
  "/notizia/:id/immagine",
  isLoggedIn,
  puoCambiareFile,
  async (req, res) => {
    try {
      const notiziaId = parseIdParam(req.params.id);
      if (!notiziaId)
        return res.status(400).json({ error: "ID notizia non valido" });

      // Elimina tutte le immagini associate alla notizia
      await daoAdmin.deleteImmaginiByEntita("notizia", notiziaId);

      res.json({
        success: true,
        message: "Immagine eliminata con successo",
      });
    } catch (error) {
      console.error("Errore eliminazione immagine notizia:", error);
      res
        .status(500)
        .json({ error: "Errore durante l'eliminazione dell'immagine" });
    }
  }
);

// ===================== PIN NOTIZIE (Redis) =====================

/**
 * POST /api/notizia/:id/pin
 * Toggle pin di una notizia per l'utente autenticato
 */
router.post("/api/notizia/:id/pin", isLoggedIn, isStaffOrAdmin, async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (!id) return res.status(400).json({ error: "ID notizia non valido" });

    const userId = req.user.id;
    const result = await daoPin.togglePin(userId, id);
    res.json({
      success: true,
      pinned: result.pinned,
      message: result.pinned ? "Notizia pinnata" : "Pin rimosso",
    });
  } catch (err) {
    console.error("[PIN] Errore togglePin:", err);
    res.status(500).json({ success: false, error: "Errore interno del server" });
  }
});

/**
 * GET /api/notizie/pinnate
 * Recupera le notizie pinnate dall'utente autenticato (con dati completi)
 */
router.get("/api/notizie/pinnate", isLoggedIn, isStaffOrAdmin, async (req, res) => {
  try {
    const userId = req.user.id;
    const pinnedIds = await daoPin.getPinnedIds(userId);

    if (!pinnedIds || pinnedIds.length === 0) {
      return res.json({ success: true, notizie: [] });
    }

    // Recupera dati completi per ogni notizia pinnata
    const notizie = await Promise.all(
      pinnedIds.map(async (nid) => {
        try {
          return await dao.getNotiziaById(parseInt(nid, 10));
        } catch {
          return null;
        }
      })
    );

    const validNotizie = notizie.filter((n) => n !== null && n.pubblicata === true);
    res.json({ success: true, notizie: validNotizie });
  } catch (err) {
    console.error("[PIN] Errore getPinnate:", err);
    res.status(500).json({ success: false, error: "Errore interno del server" });
  }
});

/**
 * GET /api/notizia/:id/pin/status
 * Controlla se la notizia è pinnata dall'utente corrente
 */
router.get(
  "/api/notizia/:id/pin/status",
  isLoggedIn,
  isStaffOrAdmin,
  async (req, res) => {
    try {
      const id = parseIdParam(req.params.id);
      if (!id) return res.status(400).json({ error: "ID notizia non valido" });

      const userId = req.user.id;
      const pinned = await daoPin.isPinned(userId, id);
      const globalCount = await daoPin.getNotiziaGlobalPins(id);
      res.json({ success: true, pinned, globalCount });
    } catch (err) {
      console.error("[PIN] Errore pinStatus:", err);
      res
        .status(500)
        .json({ success: false, error: "Errore interno del server" });
    }
  }
);

module.exports = router;
