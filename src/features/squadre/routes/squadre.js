"use strict";

const express = require("express");
const router = express.Router();
const daoSquadre = require("../services/dao-squadre");
const daoUser = require("../../users/services/dao-user");
const daoDirigenti = require("../services/dao-dirigenti-squadre");
const daoGalleria = require("../../galleria/services/dao-galleria");
const sqlite = require("../../../core/config/database");
const multer = require("multer");
const {
  isLoggedIn,
  isAdmin,
  isDirigente,
  isSquadraDirigente,
  isStaffOrAdmin,
} = require("../../../core/middlewares/auth");
const { uploadSquadra: upload } = require("../../../core/config/multer");
const {
  validateSquadra,
  validateSquadraAlias,
  validateAddDirigente,
  validateUpdateDirigente,
  validateGiocatore,
} = require("../../../core/middlewares/validators");

router.get("/getsquadre", async (req, res) => {
  try {
    const squadre = await daoSquadre.getSquadre();
    res.json(squadre || []);
  } catch (err) {
    console.error("Errore nel recupero delle squadre:", err);
    res.status(500).json({ error: "Errore nel caricamento delle squadre" });
  }
});

// Contiene le date di nascita, anche di minori: solo per lo staff
router.get("/getgiocatori", isLoggedIn, isStaffOrAdmin, (req, res) => {
  daoSquadre
    .getGiocatori()
    .then((giocatori) => {
      if (!giocatori || giocatori.length === 0) {
        console.warn("Nessun giocatore trovato");
        return res.json({ giocatori: [] });
      }
      res.json({ giocatori: giocatori });
    })
    .catch((err) => {
      console.error("Errore nel recupero dei giocatori:", err);
      res.status(500).json({ error: "Errore nel caricamento dei giocatori" });
    });
});

router.post("/createsquadra", isLoggedIn, isAdmin, validateSquadra, async (req, res) => {
  try {
    const { nome, annoFondazione, categoria } = req.body;
    const result = await daoSquadre.createSquadra(
      nome,
      parseInt(annoFondazione),
      categoria || null
    );
    res.status(201).json(result);
  } catch (err) {
    console.error("Errore creazione squadra:", err);
    res
      .status(500)
      .json({
        error: err.error || "Errore durante la creazione della squadra",
      });
  }
});

router.put(
  "/updatesquadra/:id",
  isLoggedIn,
  isAdmin,
  upload.single("foto"),
  validateSquadra,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { nome, annoFondazione, categoria } = req.body;

      let id_immagine = null;
      if (req.file) {
        id_immagine = await daoGalleria.uploadImmagine(req.file, "squadra");
      }

      await daoSquadre.updateSquadra(
        id,
        nome,
        parseInt(annoFondazione),
        id_immagine,
        categoria
      );
      res.json({ message: "Squadra aggiornata con successo" });
    } catch (err) {
      console.error("Errore aggiornamento squadra:", err);
      res
        .status(500)
        .json({
          error: err.error || "Errore durante l'aggiornamento della squadra",
        });
    }
  }
);

router.delete("/deletesquadra/:id", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    await daoSquadre.deleteSquadra(id);
    res.json({ message: "Squadra eliminata con successo" });
  } catch (err) {
    console.error("Errore eliminazione squadra:", err);
    res
      .status(500)
      .json({
        error: err.error || "Errore durante l'eliminazione della squadra",
      });
  }
});

// API per giocatori
router.post(
  "/creategiocatore",
  isLoggedIn,
  isAdmin,
  upload.single("foto"),
  async (req, res) => {
    try {
      const {
        nome,
        cognome,
        ruolo,
        numero_maglia,
        data_nascita,
        nazionalita,
        squadra_id,
      } = req.body;
      let immagineId = null;
      if (req.file) {
        immagineId = await daoGalleria.uploadImmagine(req.file, "giocatore");
      }
      const giocatore = await daoSquadre.createGiocatore({
        nome,
        cognome,
        ruolo,
        numero_maglia: parseInt(numero_maglia),
        data_nascita,
        nazionalita,
        squadra_id: parseInt(squadra_id),
        id_immagine: immagineId,
      });
      res.status(201).json(giocatore);
    } catch (err) {
      console.error("Errore creazione giocatore:", err);
      res
        .status(500)
        .json({ error: "Errore durante la creazione del giocatore" });
    }
  }
);

router.put(
  "/updategiocatore/:id",
  isLoggedIn,
  isAdmin,
  upload.single("foto"),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { nome, cognome, ruolo, numero_maglia, data_nascita, nazionalita } =
        req.body;
      let immagineId = null;
      if (req.file) {
        immagineId = await daoGalleria.uploadImmagine(req.file, "giocatore");
      }
      await daoSquadre.updateGiocatore(id, {
        nome,
        cognome,
        ruolo,
        numero_maglia: parseInt(numero_maglia),
        data_nascita,
        nazionalita,
        id_immagine: immagineId,
      });
      res.json({ message: "Giocatore aggiornato con successo" });
    } catch (err) {
      console.error("Errore aggiornamento giocatore:", err);
      res
        .status(500)
        .json({ error: "Errore durante l'aggiornamento del giocatore" });
    }
  }
);

router.delete("/deletegiocatore/:id", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    await daoSquadre.deleteGiocatore(id);
    res.json({ message: "Giocatore eliminato con successo" });
  } catch (err) {
    console.error("Errore eliminazione giocatore:", err);
    res
      .status(500)
      .json({ error: "Errore durante l'eliminazione del giocatore" });
  }
});

// API per dirigenti
router.post("/createdirigente", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const { utente_id, ruolo, data_nomina, data_scadenza, squadra_id } =
      req.body;
    const dirigente = await daoDirigenti.createDirigente({
      utente_id: parseInt(utente_id),
      ruolo,
      data_nomina,
      data_scadenza,
      squadra_id: parseInt(squadra_id),
    });
    res.status(201).json(dirigente);
  } catch (err) {
    console.error("Errore creazione dirigente:", err);
    res
      .status(500)
      .json({ error: "Errore durante la creazione del dirigente" });
  }
});

router.put("/updatedirigente/:id", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { utente_id, ruolo, data_nomina, data_scadenza } = req.body;
    const updateData = { ruolo, data_nomina, data_scadenza };
    if (utente_id) updateData.utente_id = parseInt(utente_id);
    await daoDirigenti.updateDirigente(id, updateData);
    res.json({ message: "Dirigente aggiornato con successo" });
  } catch (err) {
    console.error("Errore aggiornamento dirigente:", err);
    res
      .status(500)
      .json({ error: "Errore durante l'aggiornamento del dirigente" });
  }
});

router.delete("/deletedirigente/:id", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    await daoDirigenti.deleteDirigente(id);
    res.json({ message: "Dirigente eliminato con successo" });
  } catch (err) {
    console.error("Errore eliminazione dirigente:", err);
    res
      .status(500)
      .json({ error: "Errore durante l'eliminazione del dirigente" });
  }
});

router.put(
  "/squadre/:id(\\d{1,9})",
  isLoggedIn,
  isAdmin,
  upload.single("logo"),
  validateSquadraAlias,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { nome, anno, categoria } = req.body;
      let id_immagine = null;
      if (req.file) {
        id_immagine = await daoGalleria.uploadImmagine(req.file, "squadra");
      }
      await daoSquadre.updateSquadra(id, nome, parseInt(anno), id_immagine, categoria);
      res.json({ success: true, message: "Squadra aggiornata con successo" });
    } catch (err) {
      console.error("Errore aggiornamento squadra:", err);
      res
        .status(500)
        .json({
          error: err.error || "Errore durante l'aggiornamento della squadra",
        });
    }
  }
);

router.delete("/squadre/:id(\\d{1,9})", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    await daoSquadre.deleteSquadra(id);
    res.json({ success: true, message: "Squadra eliminata con successo" });
  } catch (err) {
    console.error("Errore eliminazione squadra:", err);
    res
      .status(500)
      .json({
        error: err.error || "Errore durante l'eliminazione della squadra",
      });
  }
});

// Rosa completa di date di nascita, anche di minori: solo per lo staff. La pagina pubblica è /squadre
router.get("/getsquadra/:id(\\d{1,9})", isLoggedIn, isStaffOrAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const squadra = await daoSquadre.getSquadraById(id);
    res.json(squadra);
  } catch (err) {
    console.error("Errore recupero squadra:", err);
    res
      .status(500)
      .json({ error: err.error || "Errore durante il recupero della squadra" });
  }
});

router.post("/squadre/:id(\\d{1,9})/dirigenti", isLoggedIn, isStaffOrAdmin, validateAddDirigente, async (req, res) => {
  try {
    const { id: squadraIdParam } = req.params;
    // Log request for debugging (will appear in server logs on Railway)
    console.debug(
      "[POST /squadre/:id/dirigenti] user=",
      req.user && req.user.id,
      "params=",
      req.params,
      "body=",
      req.body
    );

    // Support multiple possible field names and ensure numeric ids
    const rawUserId =
      req.body.userId || req.body.user_id || req.body.selectedUtenteId;
    const userId = rawUserId ? parseInt(rawUserId, 10) : null;
    const ruolo = req.body.ruolo || req.body.role;
    const data_nomina = req.body.data_nomina;
    const data_scadenza = req.body.data_scadenza;
    const squadra_id = squadraIdParam ? parseInt(squadraIdParam, 10) : null;

    if (!squadra_id || !Number.isInteger(squadra_id)) {
      console.warn(
        "[POST /squadre/:id/dirigenti] Missing or invalid squadra id:",
        squadraIdParam
      );
      return res.status(400).json({ error: "ID squadra non valido" });
    }

    // Verifica che l'utente esista (daoUser.getUserById può lanciare)
    let user;
    try {
      user = await daoUser.getUserById(userId);
    } catch (e) {
      console.warn(
        "[POST /squadre/:id/dirigenti] utente non trovato:",
        userId,
        e && e.error ? e.error : e
      );
      return res.status(404).json({ error: "Utente non trovato" });
    }

    // Aggiungi come dirigente
    try {
      const addResult = await daoDirigenti.addDirigente({
        utente_id: userId,
        squadra_id: squadra_id,
        ruolo: ruolo || "Dirigente",
        data_nomina: data_nomina,
        data_scadenza: data_scadenza,
      });

      // Recupera il dirigente completo per ritorno al client
      try {
        const sqlGetDir = `
                    SELECT ds.id, ds.utente_id, ds.squadra_id, ds.ruolo, ds.data_nomina, ds.data_scadenza, ds.attivo,
                           u.nome, u.cognome, u.email, i.url AS immagine
                    FROM DIRIGENTI_SQUADRE ds
                    JOIN UTENTI u ON ds.utente_id = u.id
                    LEFT JOIN IMMAGINI i ON i.entita_riferimento = 'utente' AND i.entita_id = u.id AND (i.ordine = 1 OR i.ordine IS NULL)
                    WHERE ds.id = ?
                `;
        sqlite.get(sqlGetDir, [addResult.id], (err2, dirigenteRow) => {
          if (err2) {
            console.error(
              "[POST /squadre/:id/dirigenti] Errore recupero dirigente creato:",
              err2
            );
            return res.json({
              success: true,
              message: "Dirigente aggiunto con successo",
            });
          }
          console.log(
            "[POST /squadre/:id/dirigenti] Dirigente DB row:",
            JSON.stringify(dirigenteRow, null, 2)
          );
          // Assicuriamoci di includere lo stato 'attivo' nella risposta
          const attivo =
            dirigenteRow && typeof dirigenteRow.attivo !== "undefined"
              ? dirigenteRow.attivo
              : null;
          return res.json({
            success: true,
            message: "Dirigente aggiunto con successo",
            dirigente: dirigenteRow,
            attivo,
          });
        });
      } catch (e) {
        // se fallisce il recupero, ritorna comunque successo
        console.error(
          "[POST /squadre/:id/dirigenti] Errore imprevisto recupero dirigente dopo add:",
          e
        );
        // Fallback: cerca per utente + squadra per verificare stato
        const fallbackSql = `SELECT * FROM DIRIGENTI_SQUADRE WHERE utente_id = ? AND squadra_id = ? AND ruolo = ? LIMIT 1`;
        sqlite.get(
          fallbackSql,
          [userId, squadra_id, ruolo || "Dirigente"],
          (fbErr, fbRow) => {
            if (fbErr) {
              console.error(
                "[POST /squadre/:id/dirigenti] Fallback query error:",
                fbErr
              );
              return res.json({
                success: true,
                message: "Dirigente aggiunto con successo",
              });
            }
            console.log(
              "[POST /squadre/:id/dirigenti] Fallback dirigente row:",
              JSON.stringify(fbRow, null, 2)
            );
            const attivo =
              fbRow && typeof fbRow.attivo !== "undefined"
                ? fbRow.attivo
                : null;
            return res.json({
              success: true,
              message: "Dirigente aggiunto con successo",
              dirigente: fbRow,
              attivo,
            });
          }
        );
      }
    } catch (err) {
      console.error(
        "[POST /squadre/:id/dirigenti] Errore DB aggiunta dirigente:",
        err
      );
      return res
        .status(500)
        .json({
          error:
            err && err.error
              ? err.error
              : "Errore durante l'aggiunta del dirigente",
        });
    }
  } catch (err) {
    console.error("[POST /squadre/:id/dirigenti] Unexpected error:", err);
    res
      .status(500)
      .json({
        error:
          err && err.error
            ? err.error
            : "Errore durante l'aggiunta del dirigente",
      });
  }
});

router.put(
  "/squadre/:id(\\d{1,9})/dirigenti/:managerId(\\d{1,9})",
  isLoggedIn,
  isStaffOrAdmin,
  validateUpdateDirigente,
  async (req, res) => {
    try {
      const { managerId } = req.params;
      const { ruolo, data_nomina, data_scadenza } = req.body;

      await daoDirigenti.updateDirigente(managerId, {
        ruolo: ruolo,
        data_nomina: data_nomina,
        data_scadenza: data_scadenza,
      });

      res.json({ success: true, message: "Dirigente aggiornato con successo" });
    } catch (err) {
      console.error("Errore aggiornamento dirigente:", err);
      res
        .status(500)
        .json({
          error: err.error || "Errore durante l'aggiornamento del dirigente",
        });
    }
  }
);

router.delete(
  "/squadre/:id(\\d{1,9})/dirigenti/:managerId(\\d{1,9})",
  isLoggedIn,
  isStaffOrAdmin,
  async (req, res) => {
    try {
      const { managerId } = req.params;
      await daoDirigenti.removeDirigente(managerId);
      res.json({ success: true, message: "Dirigente rimosso con successo" });
    } catch (err) {
      console.error("Errore rimozione dirigente:", err);
      res
        .status(500)
        .json({
          error: err.error || "Errore durante la rimozione del dirigente",
        });
    }
  }
);

// Ripristina un dirigente (annulla soft-delete)
router.post(
  "/squadre/:id(\\d{1,9})/dirigenti/:managerId(\\d{1,9})/restore",
  isLoggedIn,
  isStaffOrAdmin,
  async (req, res) => {
    try {
      const { managerId } = req.params;
      await daoDirigenti.restoreDirigente(managerId);
      res.json({
        success: true,
        message: "Dirigente ripristinato con successo",
      });
    } catch (err) {
      console.error("Errore ripristino dirigente:", err);
      res
        .status(500)
        .json({
          error: err.error || "Errore durante il ripristino del dirigente",
        });
    }
  }
);

// Route admin: ripristina TUTTI i dirigenti (setta attivo = 1 dove attivo = 0)
router.post(
  "/admin/dirigenti/restore-all",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const result = await daoDirigenti.restoreAllDirigenti();
      res.json({
        success: true,
        message: result.message,
        restored: result.changes,
      });
    } catch (err) {
      console.error("Errore ripristino massivo dirigenti:", err);
      res
        .status(500)
        .json({
          error:
            err.error || "Errore durante il ripristino massivo dei dirigenti",
        });
    }
  }
);

/** Chi gestisce una squadra non deve poter toccare i giocatori di un'altra cambiando il numero nell'indirizzo */
const giocatoreDellaSquadra = async (req, res, next) => {
  const g = await daoSquadre.getGiocatoreById(req.params.playerId).catch(() => null);
  if (g && String(g.squadra_id) === String(req.params.id)) return next();
  res.status(404).json({ error: "Giocatore non trovato in questa squadra" });
};

router.post(
  "/squadre/:id(\\d{1,9})/giocatori",
  isSquadraDirigente,
  upload.single("foto"),
  validateGiocatore,
  async (req, res) => {
    try {
      const { id } = req.params;
      const {
        nome,
        cognome,
        ruolo,
        numero_maglia,
        data_nascita,
        piede_preferito,
        nazionalita,
      } = req.body;

      let immagini_id = null;
      if (req.file) {
        immagini_id = await daoGalleria.uploadImmagine(req.file, "giocatore");
      }

      const giocatoreData = {
        nome,
        cognome,
        ruolo,
        numero_maglia: numero_maglia ? parseInt(numero_maglia) : null,
        data_nascita,
        piede_preferito,
        nazionalita,
        squadra_id: parseInt(id),
        immagini_id,
      };

      await daoSquadre.createGiocatore(giocatoreData);
      res.json({ success: true, message: "Giocatore aggiunto con successo" });
    } catch (err) {
      console.error("Errore aggiunta giocatore:", err);
      res
        .status(500)
        .json({
          error: err.error || "Errore durante l'aggiunta del giocatore",
        });
    }
  }
);

router.put(
  "/squadre/:id(\\d{1,9})/giocatori/:playerId(\\d{1,9})",
  isSquadraDirigente,
  giocatoreDellaSquadra,
  upload.single("foto"),
  validateGiocatore,
  async (req, res) => {
    try {
      const { playerId } = req.params;
      const {
        nome,
        cognome,
        ruolo,
        numero_maglia,
        data_nascita,
        piede_preferito,
        nazionalita,
      } = req.body;

      let immagini_id = null;
      if (req.file) {
        immagini_id = await daoGalleria.uploadImmagine(req.file, "giocatore");
      }

      const giocatoreData = {
        nome,
        cognome,
        ruolo,
        numero_maglia: numero_maglia ? parseInt(numero_maglia) : null,
        data_nascita,
        piede_preferito,
        nazionalita,
        immagini_id,
      };

      await daoSquadre.updateGiocatore(playerId, giocatoreData);
      res.json({ success: true, message: "Giocatore aggiornato con successo" });
    } catch (err) {
      console.error("Errore aggiornamento giocatore:", err);
      res
        .status(500)
        .json({
          error: err.error || "Errore durante l'aggiornamento del giocatore",
        });
    }
  }
);

router.delete(
  "/squadre/:id(\\d{1,9})/giocatori/:playerId(\\d{1,9})",
  isSquadraDirigente,
  giocatoreDellaSquadra,
  async (req, res) => {
    try {
      const { playerId } = req.params;
      await daoSquadre.deleteGiocatore(playerId);
      res.json({ success: true, message: "Giocatore rimosso con successo" });
    } catch (err) {
      console.error("Errore rimozione giocatore:", err);
      res
        .status(500)
        .json({
          error: err.error || "Errore durante la rimozione del giocatore",
        });
    }
  }
);

// API per ricerca utenti (per autocomplete dirigenti)
// Nota: permettiamo agli utenti autenticati la ricerca; il client può richiedere solo 'dirigenti' con il param role=dirigente
router.get("/api/search-users", isLoggedIn, isStaffOrAdmin, async (req, res) => {
  try {
    const { q, role } = req.query;
    if (!q || q.length < 2) {
      return res.json({ users: [] });
    }

    // Quando cerchiamo dirigenti da assegnare, vogliamo utenti che NON sono già dirigenti
    const onlyDirigenti = role !== "dirigente";
    const users = await daoUser.searchUsers(q, onlyDirigenti);
    res.json({ users: users || [] });
  } catch (err) {
    console.error("Errore ricerca utenti:", err);
    res.status(500).json({ error: "Errore durante la ricerca degli utenti" });
  }
});

// Vecchio indirizzo della pagina di modifica
router.get("/modifica_squadra", (req, res) =>
  res.redirect(/^\d+$/.test(req.query.id) ? `/squadre/gestione/${req.query.id}` : "/admin/squadre")
);

// Route per mostrare le squadre gestibili dal dirigente
router.get("/mie-squadre", isLoggedIn, isDirigente, async (req, res) => {
  try {
    const dirigenti = await daoDirigenti.getDirigenteByUserId(req.user.id);
    if (!Array.isArray(dirigenti) || dirigenti.length === 0) {
      return res.render("error", {
        message: "Non sei un dirigente di nessuna squadra",
        error: { status: 403 },
      });
    }
    // Se gestisce più squadre, reindirizza alla prima (puoi cambiare per mostrare una lista)
    const prima = dirigenti[0];
    const squadra = await daoSquadre.getSquadraById(prima.squadra_id);
    return res.redirect(`/squadre/gestione/${squadra.id}`);
  } catch (error) {
    console.error("Errore nel recupero delle squadre del dirigente:", error);
    res.status(500).render("error", {
      message: "Errore nel caricamento delle tue squadre",
      error: process.env.NODE_ENV === "development" ? error : {},
    });
  }
});

// Esporta il router per essere usato dall'app principale
module.exports = router;
