const express = require("express");
const router = express.Router();
const ics = require("../../../shared/utils/ics");
const dao = require("../services/dao-eventi");
const daoSquadre = require("../../squadre/services/dao-squadre");
const daoCampi = require("../../prenotazioni/services/dao-campi");
const daoAdmin = require("../../admin/services/dao-admin");
const daoAllegati = require("../../allegati/services/dao-allegati");
const daoTornei = require("../../tornei/services/dao-tornei");
const daoIscritti = require("../../tornei/services/dao-iscritti");
const { componi, FASI } = require("../../../shared/utils/torneo");
const { pulisciHtml } = require("../../../shared/utils/html-sicuro");
const { puoVedereBozza } = require("../../../shared/utils/bozze");
const revisione = require("../../revisione/services/revisione");
const {
  isLoggedIn,
  isAdminOrDirigente,
} = require("../../../core/middlewares/auth");
const multer = require("multer");
const { upload } = require("../../../core/config/multer");
const {
  validateEvento,
} = require("../../../core/middlewares/validators");

const STAFF = [1, 2, 3, 5];
const puoCreare = revisione.seRedattore(isAdminOrDirigente);
const puoModificare = revisione.soloSuo("evento", isAdminOrDirigente);
const puoCambiareFile = revisione.soloSuo("evento", isAdminOrDirigente, { file: true });

/** Torneo e iscrizioni completano la pagina: se non si leggono, l'evento si apre lo stesso */
const facoltativo = (lettura) => lettura.catch((err) => {
  console.error("[evento] torneo o iscrizioni non disponibili:", err && err.message);
  return null;
});

// Route per eventi/all gestita dal router

router.get("/all", async (req, res) => {
  try {
    const eventi = await dao.getEventi();
    res.json({ eventi: eventi || [] });
  } catch (error) {
    console.error("Errore nel recupero degli eventi:", error);
    res.status(500).json({ error: "Errore interno del server" });
  }
});
router.get("/eventi", async (req, res) => {
  try {
    const eventi = await dao.getEventiPubblicati();
    res.render("eventi", { eventi: eventi || [] });
  } catch (error) {
    console.error("Errore nel recupero degli eventi pubblicati:", error);
    res.status(500).json({ error: "Errore interno del server" });
  }
});
// Route per creare/modificare un evento
router.get(
  "/evento/crea-evento",
  isLoggedIn,
  puoCreare,
  async (req, res) => {
    try {
      const squadre = await daoSquadre.getSquadre();
      const campi = (await daoCampi.getCampi(false)).filter((c) => c.visibile);

      res.render("evento", {
        user: req.user,
        evento: null,
        squadre,
        campi,
        error: null,
      });
    } catch (error) {
      console.error("Errore nel caricamento del form evento:", error);
      res.render("evento", {
        user: req.user,
        evento: null,
        squadre: [],
        campi: [],
        error: "Errore nel caricamento dell'evento",
      });
    }
  }
);

// Edit event - redirect to create form with id
router.get(
  "/evento/crea-evento/:id",
  isLoggedIn,
  puoModificare,
  async (req, res) => {
    try {
      const evento = await dao.getEventoById(req.params.id);
      const squadre = await daoSquadre.getSquadre();
      // Un evento può stare anche su un campo non prenotabile; quello già scelto resta in elenco anche se nascosto
      const campi = (await daoCampi.getCampi(false)).filter((c) => c.visibile || String(c.id) === String(evento.campo_id));

      res.render("evento", {
        user: req.user,
        evento: evento,
        squadre,
        campi,
        allegati: await daoAllegati.elenco("evento", evento.id),
        revisione: await revisione.trova("evento", evento.id),
      });
    } catch (error) {
      console.error(
        "Errore nel caricamento della pagina modifica evento:",
        error
      );
      res.status(500).json({ error: "Errore interno del server" });
    }
  }
);

router.post(
  "/evento/nuovo",
  isLoggedIn,
  puoCreare,
  ...validateEvento,
  async (req, res) => {
    try {
      const eventoData = {
        titolo: req.body.titolo,
        descrizione: pulisciHtml(req.body.descrizione),
        data_inizio: req.body.data_inizio,
        data_fine: req.body.data_fine || null,
        luogo: req.body.luogo,
        tipo_evento: req.body.tipo_evento,
        autore_id: req.user.id,
        squadra_id: req.body.squadra_id || null,
        campo_id: req.body.campo_id || null,
        max_partecipanti: req.body.max_partecipanti || null,
      };
      const esito = await revisione.decidi("evento", null, req.user, req.body.pubblicato === "true" || req.body.pubblicato === true);
      eventoData.pubblicato = esito.pubblica;

      const nuovoEvento = await dao.createEvento(eventoData);
      await esito.dopo(nuovoEvento.id, eventoData.titolo);
      const user = req.user;
      const redirectUrl =
        user.tipo_utente_id === 1 ? "/admin/eventi" : "/profilo";
      // If request comes from AJAX/fetch (expects JSON), return JSON so client can handle redirect
      if (
        req.xhr ||
        (req.headers && req.headers["x-requested-with"] === "XMLHttpRequest") ||
        (req.headers.accept && req.headers.accept.includes("application/json"))
      ) {
        return res.json({
          success: true,
          redirectUrl,
          eventoId: nuovoEvento.id,
        });
      }
      return res.redirect(redirectUrl);
    } catch (error) {
      console.error("Errore nella creazione dell'evento:", error);
      res.status(500).json({ error: "Errore interno del server" });
    }
  }
);

// Route per visualizzare un singolo evento
/** L'evento, se chi lo chiede può leggerlo: una bozza non si apre indovinandone l'indirizzo */
async function eventoLeggibile(req) {
  if (!/^\d{1,9}$/.test(req.params.id)) return null;
  const evento = await dao.getEventoById(req.params.id).catch((e) => {
    if (e && e.error === "Event not found") return null;
    throw e;
  });
  return evento && (evento.pubblicato || puoVedereBozza(req, evento.autore_id)) ? evento : null;
}

router.get("/evento/:id/calendario.ics", async (req, res) => {
  try {
    const evento = await eventoLeggibile(req);
    if (!evento) return res.status(404).render("error", { message: "Evento non trovato", error: { status: 404 } });
    ics.invia(res, `evento-${evento.id}`, {
      uid: `evento-${evento.id}`, titolo: evento.titolo, luogo: evento.luogo, inizio: ics.daData(new Date(evento.data_inizio)),
      fine: evento.data_fine && ics.daData(new Date(evento.data_fine)),
    });
  } catch (error) {
    console.error("Errore nel file calendario dell'evento:", error);
    res.status(500).render("error", { message: "Errore interno del server", error: { status: 500 } });
  }
});

router.get("/evento/:id", async (req, res) => {
  try {
    const evento = await eventoLeggibile(req);
    if (!evento) {
      return res.status(404).render("error", {
        message: "Evento non trovato",
        error: { status: 404 },
      });
    }

    const utente = req.isAuthenticated && req.isAuthenticated() ? req.user : null;
    const [allegati, torneo, iscrizione] = await Promise.all([
      daoAllegati.elenco("evento", evento.id),
      evento.tipo_evento === "Torneo" ? facoltativo(daoTornei.torneo(evento.id)) : null,
      evento.max_partecipanti ? facoltativo(daoIscritti.situazione(evento.id, utente && utente.id)) : null,
    ]);
    res.render("visualizza_evento", {
      evento, allegati, iscrizione, FASI, utente,
      revisione: evento.pubblicato ? null : await revisione.trova("evento", evento.id),
      torneo: torneo && torneo.squadre.length ? componi(torneo) : null,
      staff: Boolean(utente && STAFF.includes(utente.tipo_utente_id)),
    });
  } catch (error) {
    console.error("Errore nel recupero dell'evento:", error);
    res.status(500).render("error", {
      message: "Errore interno del server",
      error: { status: 500 },
    });
  }
});

// Update existing event
router.put("/evento/:id", isLoggedIn, puoModificare, ...validateEvento, async (req, res) => {
  try {
    const id = req.params.id;
    const eventoData = {
      titolo: req.body.titolo,
      descrizione: pulisciHtml(req.body.descrizione),
      data_inizio: req.body.data_inizio,
      data_fine: req.body.data_fine || null,
      luogo: req.body.luogo,
      tipo_evento: req.body.tipo_evento,
      autore_id: req.user.id,
      squadra_id: req.body.squadra_id || null,
      campo_id: req.body.campo_id || null,
      max_partecipanti: req.body.max_partecipanti || null,
    };
    const esito = await revisione.decidi("evento", id, req.user, req.body.pubblicato === "true" || req.body.pubblicato === true);
    eventoData.pubblicato = esito.pubblica;

    await dao.updateEvento(id, eventoData);
    await esito.dopo(id, eventoData.titolo);
    const user = req.user;
    const redirectUrl =
      user.tipo_utente_id === 1 ? "/admin/eventi" : "/profilo";
    if (
      req.xhr ||
      (req.headers && req.headers["x-requested-with"] === "XMLHttpRequest") ||
      (req.headers.accept && req.headers.accept.includes("application/json"))
    ) {
      return res.json({ success: true, redirectUrl });
    }
    return res.redirect(redirectUrl);
  } catch (error) {
    console.error("Errore nell'aggiornamento dell'evento:", error);
    res
      .status(500)
      .render("error", {
        message: "Errore nell'aggiornamento dell'evento",
        error: {},
      });
  }
});

// Copia un evento in una nuova bozza (senza foto e documenti), per quelli che si ripetono
router.post("/evento/:id/duplica", isLoggedIn, puoModificare, async (req, res) => {
  try {
    const { titolo, descrizione, luogo, tipo_evento, squadra_id, campo_id, max_partecipanti, data_inizio, data_fine } =
      await dao.getEventoById(req.params.id);
    const copia = await dao.createEvento({
      titolo: `${titolo} (copia)`.slice(0, 255), descrizione, luogo, tipo_evento, squadra_id, campo_id, max_partecipanti,
      data_inizio, data_fine, autore_id: req.user.id, pubblicato: false,
    });
    res.status(201).json({ success: true, url: `/evento/crea-evento/${copia.id}` });
  } catch (error) {
    if (error && error.error === "Event not found") return res.status(404).json({ error: "Evento non trovato" });
    console.error("Errore nella copia dell'evento:", error);
    res.status(500).json({ error: "Copia non riuscita, riprova." });
  }
});

// Route per eliminare un evento
router.delete(
  "/evento/:id",
  isLoggedIn,
  revisione.soloSuo("evento", isAdminOrDirigente, { elimina: true }),
  async (req, res) => {
    try {
      await dao.deleteEventoById(req.params.id);
      await daoAllegati.eliminaTutti("evento", req.params.id);
      res.json({ success: true, message: "Evento eliminato con successo" });
    } catch (error) {
      console.error("Errore nell'eliminazione dell'evento:", error);
      res
        .status(500)
        .json({
          success: false,
          error: "Errore nell'eliminazione dell'evento",
        });
    }
  }
);

router.get("/eventi/miei", isLoggedIn, async (req, res) => {
  try {
    const eventi = await dao.getEventiPersonali(req.user.id);
    res.set("Cache-Control", "no-cache, no-store, must-revalidate");
    res.set("Pragma", "no-cache");
    res.set("Expires", "0");
    res.json({ eventi: eventi || [] });
  } catch (error) {
    console.error("Errore nel recupero degli eventi personali:", error);
    res.status(500).json({ error: "Errore interno del server" });
  }
});

// Upload immagine per evento
router.post(
  "/evento/:id/upload-immagine",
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
  puoCambiareFile, // di nuovo: durante un caricamento lento può essere stato approvato
  async (req, res) => {
    try {
      const eventoId = req.params.id;
      console.log("[UPLOAD EVENTO] ID evento:", eventoId);

      if (!req.file) {
        console.log("[UPLOAD EVENTO] ❌ Nessun file ricevuto");
        return res.status(400).json({ error: "Nessun file caricato" });
      }

      console.log(
        "[UPLOAD EVENTO] ✅ File ricevuto:",
        req.file.filename,
        "Path:",
        req.file.path
      );

      // Verifica che l'evento esista
      const evento = await dao.getEventoById(eventoId);
      if (!evento) {
        console.log("[UPLOAD EVENTO] ❌ Evento non trovato:", eventoId);
        return res.status(404).json({ error: "Evento non trovato" });
      }

      // ⚠️ IMPORTANTE: Elimina la vecchia immagine prima di caricare la nuova
      // Questo evita accumulo di file inutilizzati nel volume persistente
      console.log("[UPLOAD EVENTO] 🗑️ Eliminazione immagini precedenti...");
      try {
        await daoAdmin.deleteImmaginiByEntita("evento", eventoId);
        console.log("[UPLOAD EVENTO] ✅ Immagini precedenti eliminate");
      } catch (deleteErr) {
        console.warn(
          "[UPLOAD EVENTO] ⚠️ Errore eliminazione immagini precedenti:",
          deleteErr
        );
        // Non blocca l'upload, continua comunque
      }

      // Crea il path dell'immagine
      const imageUrl = "/uploads/" + req.file.filename;
      console.log("[UPLOAD EVENTO] 📸 URL nuova immagine:", imageUrl);

      // Inserisci l'immagine nella tabella IMMAGINI
      const risultato = await daoAdmin.insertImmagine(
        imageUrl,
        "evento",
        "evento",
        eventoId,
        1
      );
      console.log("[UPLOAD EVENTO] ✅ Immagine salvata nel DB:", risultato);
      // Se possibile, aggiorna la colonna immagine_id nella tabella EVENTI
      try {
        if (risultato && risultato.id) {
          await dao.setImmagineEvento(eventoId, risultato.id);
          console.log(
            "[UPLOAD EVENTO] ✅ immagine_id impostata su EVENTI:",
            risultato.id
          );
        }
      } catch (setErr) {
        console.warn(
          "[UPLOAD EVENTO] ⚠️ Impossibile impostare immagine_id su EVENTI:",
          setErr
        );
      }

      res.json({
        success: true,
        message: "Immagine caricata con successo",
        imageUrl: imageUrl,
        imageId: risultato && risultato.id ? risultato.id : null,
      });
    } catch (error) {
      console.error("[UPLOAD EVENTO] ❌ Errore:", error);

      // ⚠️ IMPORTANTE: Se l'upload fallisce, elimina il file caricato per evitare file orfani
      if (req.file && req.file.path) {
        const fs = require("fs");
        try {
          if (fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
            console.log(
              "[UPLOAD EVENTO] 🗑️ File temporaneo eliminato dopo errore:",
              req.file.path
            );
          }
        } catch (cleanupErr) {
          console.error(
            "[UPLOAD EVENTO] ⚠️ Impossibile eliminare file temporaneo:",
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

// Elimina immagine evento
router.delete(
  "/evento/:id/immagine",
  isLoggedIn,
  puoCambiareFile,
  async (req, res) => {
    try {
      const eventoId = req.params.id;

      // Elimina tutte le immagini associate all'evento
      await daoAdmin.deleteImmaginiByEntita("evento", eventoId);

      res.json({
        success: true,
        message: "Immagine eliminata con successo",
      });
    } catch (error) {
      console.error("Errore eliminazione immagine evento:", error);
      res
        .status(500)
        .json({ error: "Errore durante l'eliminazione dell'immagine" });
    }
  }
);

module.exports = router;
