"use strict";
// importa i moduli necessari
const express = require("express");
const router = express.Router();
const path = require("path");
const { upload } = require("../../../core/config/multer");
const {
  isLoggedIn,
  isAdmin,
  isAdminOrDirigente,
  isStaffOrAdmin,
  canManageCampi,
  canEditNotizia,
} = require("../../../core/middlewares/auth");
const { pulisciHtml } = require("../../../shared/utils/html-sicuro");
const daoAllegati = require("../../allegati/services/dao-allegati");
const revisione = require("../../revisione/services/revisione");
const {
  handleValidation,
  validateNotizia,
  validateAdminCreateUser,
  validateAdminUpdateUser,
  validateSospendiUtente,
  validateBannaUtente,
  validateAddOrario,
  validateCampoModifica,
  validateCampionato,
} = require("../../../core/middlewares/validators");
const userDao = require("../../users/services/dao-user");
const daoSospensioni = require("../../users/services/dao-sospensioni");
const daoPreferenze = require("../../users/services/dao-preferenze");
const daoDatiPersonali = require("../../users/services/dao-dati-personali");
const notizieDao = require("../../notizie/services/dao-notizie");
const eventiDao = require("../../eventi/services/dao-eventi");
const galleriDao = require("../../galleria/services/dao-galleria");
const squadreDao = require("../../squadre/services/dao-squadre");
const campiDao = require("../../prenotazioni/services/dao-campi");
const recensioniDao = require("../../recensioni/services/dao-recensioni");
const prenotazioniDao = require("../../prenotazioni/services/dao-prenotazione");
const dirigenteDao = require("../../squadre/services/dao-dirigenti-squadre");
const campionatiDao = require("../../campionati/services/dao-campionati");
const adminDao = require("../services/dao-admin");
const popsDao = require("../services/dao-pops");
const notifications = require("../../../shared/services/notifications");
const emailService = require("../../../shared/services/email-service");

/**
 * Admin Routes per la gestione del sito
 */
router.get("/admin", isLoggedIn, isAdmin, async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).send("User not authenticated");
    }
    // Temporaneamente disabilitato per evitare errori di recupero squadra
    // const imageUrl = await userDao.getImmagineProfiloByUserId(req.user.id);
    const imageUrl = req.user.immagine_profilo || null;
    res.render("admin.ejs", { user: req.user, imageUrl });
  } catch (err) {
    console.error("Errore nel caricamento della pagina admin:", err);
    res.status(500).send("Errore interno del server");
  }
});

/** Lo staff vede tutto, il redattore solo ciò che ha scritto */
const suoi = (req, voci) => (req.user.tipo_utente_id === revisione.REDATTORE ? voci.filter((v) => String(v.autore_id) === String(req.user.id)) : voci);

/**
 * Routes per aprire la pagina di gestione notizie
 */
router.get("/admin/notizie", isLoggedIn, revisione.seRedattore(isStaffOrAdmin), async (req, res) => {
  try {
    const [notizie, documenti, revisioni] = await Promise.all([notizieDao.getNotizie(), daoAllegati.conteggi("notizia"), revisione.stati("notizia")]);
    res.render("Contenuti/Gestione_Notizie.ejs", { user: req.user, notizie: suoi(req, notizie), documenti, revisioni });
  } catch (err) {
    console.error("Errore nel caricamento delle notizie:", err);
    res.status(500).send("Errore interno del server");
  }
});

/**
 * Routes per aprire la pagina di gestione eventi
 */
router.get("/admin/eventi", isLoggedIn, revisione.seRedattore(isStaffOrAdmin), async (req, res) => {
  try {
    const [eventi, documenti, revisioni] = await Promise.all([eventiDao.getEventiAll(), daoAllegati.conteggi("evento"), revisione.stati("evento")]);
    res.render("Contenuti/Gestione_Eventi.ejs", { user: req.user, eventi: suoi(req, eventi), documenti, revisioni });
  } catch (err) {
    console.error("Errore nel caricamento degli eventi:", err);
    res.status(500).send("Errore interno del server");
  }
});

// Route per pubblicare/sospendere un evento
router.put(
  "/evento/:id/publish",
  isLoggedIn,
  isStaffOrAdmin,
  revisione.puoPubblicare("evento"),
  async (req, res) => {
    try {
      await eventiDao.togglePubblicazioneEvento(req.params.id);
      const evento = await eventiDao.getEventoById(req.params.id);
      const isPubblicato = evento.pubblicato;
      const message = isPubblicato
        ? "Evento pubblicato con successo"
        : "Evento sospeso con successo";
      res.json({ success: true, message, pubblicato: isPubblicato });
    } catch (error) {
      console.error("Errore nel toggle pubblicazione evento:", error);
      res.status(500).json({
        success: false,
        error: "Errore nel cambio stato pubblicazione",
      });
    }
  }
);

// Route per aggiornare una notizia
router.put("/notizia/:id", isLoggedIn, revisione.soloSuo("notizia", canEditNotizia), ...validateNotizia(true), handleValidation, async (req, res) => {
  try {
    const esito = await revisione.decidi("notizia", req.params.id, req.user, req.body.pubblicato === "true" || req.body.pubblicato === true);
    const pubblicata = esito.pubblica;
    const notiziaData = {
      titolo: req.body.titolo,
      sottotitolo: req.body.sottotitolo || null,
      contenuto: pulisciHtml(req.body.contenuto),
      immagine_principale_id: req.body.immagine_principale_id || null,
      autore_id: req.user.id,
      pubblicata: pubblicata ? true : false,
      data_pubblicazione: pubblicata ? new Date().toISOString() : null,
    };

    await notizieDao.updateNotizia(req.params.id, notiziaData);
    await esito.dopo(req.params.id, notiziaData.titolo);
    res.json({ success: true, message: "Notizia aggiornata con successo" });
  } catch (error) {
    console.error("Errore nell'aggiornamento della notizia:", error);
    res.status(500).json({
      success: false,
      error: "Errore nell'aggiornamento della notizia",
    });
  }
});

// Route per eliminare una notizia
router.delete("/notizia/:id", isLoggedIn, canEditNotizia, async (req, res) => {
  try {
    const result = await notizieDao.deleteNotiziaById(req.params.id);
    if (!result || !result.success) {
      return res
        .status(404)
        .json({ success: false, error: "Notizia non trovata" });
    }
    res.json({ success: true, message: "Notizia eliminata con successo" });
  } catch (error) {
    console.error("Errore nell'eliminazione della notizia:", error);
    res.status(500).json({
      success: false,
      error: "Errore nell'eliminazione della notizia",
    });
  }
});

// Route per pubblicare/sospendere una notizia
router.put(
  "/notizia/:id/publish",
  isLoggedIn,
  canEditNotizia,
  revisione.puoPubblicare("notizia"),
  async (req, res) => {
    try {
      await notizieDao.togglePubblicazioneNotizia(req.params.id);
      const notizia = await notizieDao.getNotiziaById(req.params.id);
      if (!notizia)
        return res
          .status(404)
          .json({ success: false, error: "Notizia non trovata" });
      const isPubblicato = notizia.pubblicata;
      const message = isPubblicato
        ? "Notizia pubblicata con successo"
        : "Notizia sospesa con successo";
      res.json({ success: true, message, pubblicato: isPubblicato });
    } catch (error) {
      console.error("Errore nel toggle pubblicazione notizia:", error);
      res.status(500).json({
        success: false,
        error: "Errore nel cambio stato pubblicazione",
      });
    }
  }
);

router.get("/admin/galleria", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const immagini = await galleriDao.getImmagini();
    res.render("Contenuti/Gestione_Galleria.ejs", { user: req.user, immagini });
  } catch (err) {
    console.error("Errore nel caricamento della galleria:", err);
    res.status(500).send("Errore interno del server");
  }
});

router.get("/admin/squadre", isLoggedIn, isStaffOrAdmin, async (req, res) => {
  try {
    const squadre = await squadreDao.getSquadre();
    res.render("Contenuti/Gestione_Squadre.ejs", { user: req.user, squadre });
  } catch (err) {
    console.error("Errore nel caricamento delle squadre:", err);
    res.status(500).send("Errore interno del server");
  }
});

router.get("/admin/utenti", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const utenti = await userDao.getAllUsers();
    // Arricchisci utenti sospesi/bannati con dati sospensione
    for (const u of utenti) {
      if (u.stato === "sospeso" || u.stato === "bannato") {
        try {
          const sosp = await daoSospensioni.getByUtenteId(u.id);
          if (sosp) {
            u.motivo_sospensione = sosp.motivo;
            u.data_inizio_sospensione = sosp.data_inizio;
            u.data_fine_sospensione = sosp.data_fine;
          }
        } catch (e) {
          /* ignora */
        }
      }
    }
    // Recupera i tipi utente per popolare i select nella UI
    let tipiUtente = [];
    try {
      tipiUtente = await userDao.getTipiUtente();
    } catch (e) {
      console.error("Impossibile recuperare TIPI_UTENTE:", e);
    }
    res.render("Contenuti/Gestore_Utenti.ejs", {
      user: req.user,
      utenti,
      tipiUtente,
    });
  } catch (err) {
    console.error("Errore nel caricamento degli utenti:", err);
    res.status(500).send("Errore interno del server");
  }
});

router.get("/admin/recensioni", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const recensioni = await recensioniDao.getAllRecensioni();
    res.render("Contenuti/Gestione_Recensioni.ejs", {
      user: req.user,
      recensioni,
    });
  } catch (err) {
    console.error("Errore nel caricamento delle recensioni:", err);
    res.status(500).send("Errore interno del server");
  }
});

router.get("/admin/recensioni/:id", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const recensione = await recensioniDao.getRecensioneById(req.params.id);
    if (!recensione) {
      return res.status(404).json({ error: "Recensione non trovata" });
    }
    res.json(recensione);
  } catch (err) {
    console.error("Errore nel caricamento della recensione:", err);
    res.status(500).json({ error: "Errore interno del server" });
  }
});

router.put(
  "/admin/recensioni/:id/toggle",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const { visibile } = req.body;
      await recensioniDao.updateRecensioneVisibile(req.params.id, visibile);
      res.json({ success: true });
    } catch (err) {
      console.error("Errore nell'aggiornamento della visibilità:", err);
      res.status(500).json({ error: "Errore interno del server" });
    }
  }
);

router.delete(
  "/admin/recensioni/:id",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      await recensioniDao.deleteRecensioneAdmin(req.params.id);
      res.json({ success: true });
    } catch (err) {
      console.error("Errore nell'eliminazione della recensione:", err);
      res.status(500).json({ error: "Errore interno del server" });
    }
  }
);

// Route per ottenere i dettagli di un utente (API JSON)
router.get("/api/admin/utenti/:id", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const userId = req.params.id;
    const utente = await userDao.getUserById(userId);
    const imageUrl = await userDao.getImmagineProfiloByUserId(userId);
    utente.immagine_profilo = imageUrl;

    // Arricchisci con dati dalle tabelle separate
    try {
      const sospensione = await daoSospensioni.getByUtenteId(userId);
      if (sospensione) {
        utente.motivo_sospensione = sospensione.motivo;
        utente.data_inizio_sospensione = sospensione.data_inizio;
        utente.data_fine_sospensione = sospensione.data_fine;
      }
    } catch (e) {
      /* nessuna sospensione */
    }
    try {
      const pref = await daoPreferenze.getByUtenteId(userId);
      if (pref) {
        utente.ruolo_preferito = pref.ruolo_preferito;
        utente.piede_preferito = pref.piede_preferito;
      }
    } catch (e) {
      /* nessuna preferenza */
    }
    try {
      const dati = await daoDatiPersonali.getByUtenteId(userId);
      if (dati) {
        utente.data_nascita = dati.data_nascita;
        utente.codice_fiscale = dati.codice_fiscale;
      }
    } catch (e) {
      /* nessun dato personale */
    }

    res.json(utente);
  } catch (err) {
    console.error("Errore nel caricamento dei dettagli utente:", err);
    res.status(500).json({ error: "Errore interno del server" });
  }
});

// Route per ottenere i dettagli di un utente (backward compatibility)
router.get("/admin/utenti/:id", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const userId = req.params.id;
    const utente = await userDao.getUserById(userId);
    const imageUrl = await userDao.getImmagineProfiloByUserId(userId);
    utente.immagine_profilo = imageUrl;

    // Arricchisci con dati dalle tabelle separate
    try {
      const sospensione = await daoSospensioni.getByUtenteId(userId);
      if (sospensione) {
        utente.motivo_sospensione = sospensione.motivo;
        utente.data_inizio_sospensione = sospensione.data_inizio;
        utente.data_fine_sospensione = sospensione.data_fine;
      }
    } catch (e) {
      /* nessuna sospensione */
    }
    try {
      const pref = await daoPreferenze.getByUtenteId(userId);
      if (pref) {
        utente.ruolo_preferito = pref.ruolo_preferito;
        utente.piede_preferito = pref.piede_preferito;
      }
    } catch (e) {
      /* nessuna preferenza */
    }
    try {
      const dati = await daoDatiPersonali.getByUtenteId(userId);
      if (dati) {
        utente.data_nascita = dati.data_nascita;
        utente.codice_fiscale = dati.codice_fiscale;
      }
    } catch (e) {
      /* nessun dato personale */
    }

    res.json(utente);
  } catch (err) {
    console.error("Errore nel caricamento dei dettagli utente:", err);
    res.status(500).json({ error: "Errore interno del server" });
  }
});

// Route per creare un nuovo utente
router.post(
  "/admin/utenti",
  isLoggedIn,
  isAdmin,
  validateAdminCreateUser,
  async (req, res) => {
    try {
      const { nome, cognome, email, telefono, tipo_utente_id, password } =
        req.body;
      if (await userDao.getUserByEmail(email)) {
        return res.status(409).json({ error: "Email già registrata" });
      }
      // createUser crea sempre un utente semplice: il ruolo scelto dall'admin si assegna dopo
      await userDao.createUser({ nome, cognome, email, telefono, password });
      const ruolo = Number(tipo_utente_id) || 0;
      if (ruolo) {
        const creato = await userDao.getUserByEmail(email);
        await userDao.updateUser(creato.id, { tipo_utente_id: ruolo });
      }
      res.json({ message: "Utente creato con successo" });
    } catch (err) {
      console.error("Errore nella creazione dell'utente:", err);
      res.status(500).json({ error: "Errore interno del server" });
    }
  }
);

// Route per modificare un utente
router.put(
  "/admin/utenti/:id",
  isLoggedIn,
  isAdmin,
  validateAdminUpdateUser,
  async (req, res) => {
    try {
      const userId = req.params.id;
      const { nome, cognome, email, telefono, tipo_utente_id } = req.body;
      const fields = { nome, cognome, email, telefono, tipo_utente_id };
      await userDao.updateUser(userId, fields);
      if (tipo_utente_id !== undefined) await revisione.togliFidato(userId);
      res.json({ message: "Utente aggiornato con successo" });
    } catch (err) {
      console.error("Errore nell'aggiornamento dell'utente:", err);
      res.status(500).json({ error: "Errore interno del server" });
    }
  }
);

// Route per eliminare un utente
router.delete("/admin/utenti/:id", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const userId = req.params.id;
    await userDao.deleteUser(userId);
    res.json({ message: "Utente eliminato con successo" });
  } catch (err) {
    console.error("Errore nell'eliminazione dell'utente:", err);
    res.status(500).json({ error: "Errore interno del server" });
  }
});

router.get("/admin/statistiche", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const statistiche = await userDao.getStatistiche();
    // Calcola variazioni reali per le metriche principali
    const now = new Date();
    const startCurrent = new Date(now.getFullYear(), now.getMonth(), 1);
    const startNext = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const startPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const toIso = (d) => d.toISOString();

    // Notizie: pubblicate nel mese corrente vs mese precedente
    const notizieCurrentRaw = await adminDao.countNotiziePubblicate(
      toIso(startCurrent),
      toIso(startNext)
    );
    const notiziePrevRaw = await adminDao.countNotiziePubblicate(
      toIso(startPrev),
      toIso(startCurrent)
    );
    const toSafeNumber = (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    };
    const notizieCurrent = toSafeNumber(notizieCurrentRaw);
    const notiziePrev = toSafeNumber(notiziePrevRaw);

    // Eventi: pubblicati nel mese corrente vs mese precedente (usa data_pubblicazione)
    const eventiCurrentRaw = await adminDao.countEventiPubblicati(
      toIso(startCurrent),
      toIso(startNext)
    );
    const eventiPrevRaw = await adminDao.countEventiPubblicati(
      toIso(startPrev),
      toIso(startCurrent)
    );
    const eventiCurrent = toSafeNumber(eventiCurrentRaw);
    const eventiPrev = toSafeNumber(eventiPrevRaw);

    // Variazioni utenti - usa tendenzeMensili se presente
    let utentiVar = null;
    if (
      statistiche &&
      Array.isArray(statistiche.tendenzeMensili) &&
      statistiche.tendenzeMensili.length >= 2
    ) {
      const arr = statistiche.tendenzeMensili;
      const last = arr[arr.length - 1];
      const prev = arr[arr.length - 2];
      const calc = (cur, prv) => {
        const a = toSafeNumber(cur || 0);
        const b = toSafeNumber(prv || 0);
        const delta = a - b;
        const pct = b !== 0 ? Math.round((delta / b) * 100) : null;
        const direction = delta > 0 ? "up" : delta < 0 ? "down" : "neutral";
        return { delta, pct, direction };
      };
      utentiVar = calc(last.nuovi_utenti || 0, prev.nuovi_utenti || 0);
    }

    const calcSimpleVar = (cur, prev) => {
      const a = toSafeNumber(cur || 0);
      const b = toSafeNumber(prev || 0);
      const delta = a - b;
      const pct = b !== 0 ? Math.round((delta / b) * 100) : null;
      const direction = delta > 0 ? "up" : delta < 0 ? "down" : "neutral";
      return { delta, pct, direction };
    };

    const notizieVar = calcSimpleVar(notizieCurrent, notiziePrev);
    const eventiVar = calcSimpleVar(eventiCurrent, eventiPrev);

    const variazioni = {
      utenti: utentiVar,
      notizie: notizieVar,
      eventi: eventiVar,
    };

    res.render("Contenuti/Statistiche.ejs", {
      user: req.user,
      statistiche,
      variazioni,
    });
  } catch (err) {
    console.error("Errore nel caricamento delle statistiche:", err);
    res.status(500).send("Errore interno del server");
  }
});

// Route per la gestione prenotazioni
router.get(
  "/admin/prenotazioni",
  isLoggedIn,
  canManageCampi,
  async (req, res) => {
    try {
      const prenotazioni = await prenotazioniDao.getAllPrenotazioni();
      res.render("Contenuti/Gestione_Prenotazione.ejs", {
        user: req.user,
        prenotazioni,
      });
    } catch (err) {
      console.error("Errore nel caricamento delle prenotazioni:", err);
      res.status(500).send("Errore interno del server");
    }
  }
);

// Route per confermare una prenotazione
router.put(
  "/admin/prenotazioni/:id/conferma",
  isLoggedIn,
  canManageCampi,
  async (req, res) => {
    try {
      const id = req.params.id;
      const prenotazione = await prenotazioniDao.getPrenotazioneById(id);
      if (!prenotazione) {
        return res
          .status(404)
          .json({ success: false, error: "Prenotazione non trovata" });
      }

      // usa l'API esistente del DAO per aggiornare lo stato
      const result = await prenotazioniDao.updateStatoPrenotazione(
        id,
        "confermata",
        null
      );
      if (result && result.success) {
        // Invia notifica all'utente
        try {
          const campo = await campiDao.getCampoById(prenotazione.campo_id);
          const campoNome = campo
            ? campo.nome
            : `Campo ${prenotazione.campo_id}`;
          const dataFormatted = new Date(
            prenotazione.data_prenotazione
          ).toLocaleDateString("it-IT");
          const oraInfo = `${prenotazione.ora_inizio} - ${prenotazione.ora_fine}`;

          await notifications.queueNotificationForUsers(
            [prenotazione.utente_id],
            {
              title: "✅ Prenotazione Confermata",
              body: `${campoNome} - ${dataFormatted} ${oraInfo}`,
              icon: "/assets/images/Logo.png",
              url: "/users/mie-prenotazioni",
              tag: `prenotazione-${id}-confermata`,
              requireInteraction: true,
            }
          );
          console.log(
            `[ADMIN] Notifica conferma accodata per utente ${prenotazione.utente_id}`
          );

          // Invia email di conferma all'utente
          try {
            const utenteData = await userDao.getUserById(
              prenotazione.utente_id
            );
            if (utenteData && utenteData.email) {
              const nomeCognome = `${utenteData.nome || ""} ${
                utenteData.cognome || ""
              }`.trim();
              emailService
                .SendPrenotazioneConfermataEmail(
                  utenteData.email,
                  nomeCognome,
                  {
                    dataOra: `${dataFormatted} ${oraInfo}`,
                    attivita: prenotazione.tipo_attivita || campoNome,
                    luogo: campoNome,
                  }
                )
                .then(() =>
                  console.log(
                    `[EMAIL] Email prenotazione confermata inviata a ${utenteData.email}`
                  )
                )
                .catch((err) =>
                  console.error("[EMAIL] Errore invio email conferma:", err)
                );
            }
          } catch (emailErr) {
            console.error(
              "[ADMIN] Errore preparazione email conferma:",
              emailErr
            );
          }
        } catch (pushErr) {
          console.error("[ADMIN] Errore invio notifica conferma:", pushErr);
        }
        return res.json({
          success: true,
          message: "Prenotazione confermata con successo",
        });
      }
      res.status(500).json({
        success: false,
        error: "Impossibile confermare la prenotazione",
      });
    } catch (err) {
      console.error("Errore nella conferma della prenotazione:", err);
      res
        .status(500)
        .json({ success: false, error: "Errore interno del server" });
    }
  }
);

// Route per eliminare le prenotazioni scadute (admin) - DEVE STARE PRIMA di /:id
router.delete(
  "/admin/prenotazioni/elimina-scadute",
  isLoggedIn,
  canManageCampi,
  async (req, res) => {
    try {
      const retentionDays = Number.parseInt(
        process.env.PRENOTAZIONI_RETENTION_DAYS || "14",
        10
      );
      // Assicura che le prenotazioni scadute siano marcate
      try {
        await prenotazioniDao.checkAndUpdateScadute();
      } catch (e) {
        console.error("checkAndUpdateScadute error", e);
      }
      const result = await prenotazioniDao.deleteScaduteOlderThanDays(
        retentionDays
      );
      return res.json({
        success: true,
        deleted: result.deleted || result.changes || 0,
        retentionDays,
      });
    } catch (err) {
      console.error(
        "Errore nell'eliminazione delle prenotazioni scadute:",
        err
      );
      res
        .status(500)
        .json({ success: false, error: "Errore interno del server" });
    }
  }
);

// ==================== CESTINO PRENOTAZIONI (solo admin) ====================
// Le prenotazioni eliminate restano qui 30 giorni, poi la pulizia automatica
// le cancella. Contengono dati personali: solo l'amministratore (tipo 1).

router.get(
  "/admin/prenotazioni/cestino",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const elementi = await prenotazioniDao.getCestino();
      res.json({
        success: true,
        retentionDays: prenotazioniDao.CESTINO_RETENTION_DAYS,
        elementi,
      });
    } catch (err) {
      console.error("Errore nel caricamento del cestino prenotazioni:", err);
      res
        .status(500)
        .json({ success: false, error: "Errore interno del server" });
    }
  }
);

router.post(
  "/admin/prenotazioni/cestino/:id(\\d+)/ripristina",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const result = await prenotazioniDao.ripristinaDalCestino(
        Number(req.params.id)
      );
      if (!result.success) {
        return res
          .status(404)
          .json({ success: false, error: "Elemento non trovato nel cestino" });
      }
      res.json({ success: true, prenotazioneId: result.prenotazioneId });
    } catch (err) {
      // 23P01: l'orario è stato prenotato da qualcun altro nel frattempo
      // 23503: il campo o l'utente della prenotazione non esiste più
      if (err && (err.code === "23P01" || err.code === "23503")) {
        return res.status(409).json({
          success: false,
          error:
            err.code === "23P01"
              ? "L'orario è già occupato da un'altra prenotazione: non si può ripristinare."
              : "Il campo o l'utente di questa prenotazione non esiste più.",
        });
      }
      console.error("Errore nel ripristino dal cestino:", err);
      res
        .status(500)
        .json({ success: false, error: "Errore interno del server" });
    }
  }
);

router.delete(
  "/admin/prenotazioni/cestino/:id(\\d+)",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const result = await prenotazioniDao.eliminaDalCestino(
        Number(req.params.id)
      );
      if (!result.success) {
        return res
          .status(404)
          .json({ success: false, error: "Elemento non trovato nel cestino" });
      }
      res.json({ success: true });
    } catch (err) {
      console.error("Errore nell'eliminazione definitiva dal cestino:", err);
      res
        .status(500)
        .json({ success: false, error: "Errore interno del server" });
    }
  }
);

// Route per eliminare una prenotazione (finisce nel cestino)
router.delete(
  "/admin/prenotazioni/:id",
  isLoggedIn,
  canManageCampi,
  async (req, res) => {
    try {
      const id = req.params.id;
      const result = await prenotazioniDao.deletePrenotazione(id, req.user.id);
      if (result && result.success) {
        return res.json({
          success: true,
          message: "Prenotazione eliminata con successo",
        });
      }
      res.status(500).json({
        success: false,
        error: "Impossibile eliminare la prenotazione",
      });
    } catch (err) {
      console.error("Errore nell'eliminazione della prenotazione:", err);
      res
        .status(500)
        .json({ success: false, error: "Errore interno del server" });
    }
  }
);

// Route per annullare una prenotazione
router.put(
  "/admin/prenotazioni/:id/annulla",
  isLoggedIn,
  canManageCampi,
  async (req, res) => {
    try {
      const id = req.params.id;
      const prenotazione = await prenotazioniDao.getPrenotazioneById(id);
      if (!prenotazione) {
        return res
          .status(404)
          .json({ success: false, error: "Prenotazione non trovata" });
      }

      // Admin annulla - imposta annullata_da = 'admin'
      const result = await prenotazioniDao.updateStatoPrenotazione(
        id,
        "annullata",
        "admin"
      );
      if (result && result.success) {
        // Invia notifica all'utente
        try {
          const campo = await campiDao.getCampoById(prenotazione.campo_id);
          const campoNome = campo
            ? campo.nome
            : `Campo ${prenotazione.campo_id}`;
          const dataFormatted = new Date(
            prenotazione.data_prenotazione
          ).toLocaleDateString("it-IT");
          const oraInfo = `${prenotazione.ora_inizio} - ${prenotazione.ora_fine}`;

          await notifications.queueNotificationForUsers(
            [prenotazione.utente_id],
            {
              title: "❌ Prenotazione Annullata",
              body: `L'amministratore ha annullato: ${campoNome} - ${dataFormatted} ${oraInfo}`,
              icon: "/assets/images/Logo.png",
              url: "/users/mie-prenotazioni",
              tag: `prenotazione-${id}-annullata-admin`,
              requireInteraction: true,
            }
          );
          console.log(
            `[ADMIN] Notifica annullamento accodata per utente ${prenotazione.utente_id}`
          );
        } catch (pushErr) {
          console.error("[ADMIN] Errore invio notifica annullamento:", pushErr);
        }
        return res.json({
          success: true,
          message: "Prenotazione annullata con successo",
        });
      }
      res.status(500).json({
        success: false,
        error: "Impossibile annullare la prenotazione",
      });
    } catch (err) {
      console.error("Errore nell'annullamento della prenotazione:", err);
      res
        .status(500)
        .json({ success: false, error: "Errore interno del server" });
    }
  }
);

// Route per riattivare una prenotazione (es. da annullata -> in_attesa)
router.put(
  "/admin/prenotazioni/:id/riattiva",
  isLoggedIn,
  canManageCampi,
  async (req, res) => {
    try {
      const id = req.params.id;
      // Riattivazione - annullata_da viene resettato a NULL automaticamente dal DAO
      const result = await prenotazioniDao.updateStatoPrenotazione(
        id,
        "in_attesa",
        null
      );
      if (result && result.success) {
        return res.json({
          success: true,
          message: "Prenotazione riattivata con successo",
        });
      }
      res.status(500).json({
        success: false,
        error: "Impossibile riattivare la prenotazione",
      });
    } catch (err) {
      console.error("Errore nella riattivazione della prenotazione:", err);
      res
        .status(500)
        .json({ success: false, error: "Errore interno del server" });
    }
  }
);

// Endpoint per refresh dati statistiche (JSON)
router.get("/admin/statistiche/data", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const statistiche = await userDao.getStatistiche();
    res.json(statistiche);
  } catch (err) {
    console.error("Errore nel refresh delle statistiche:", err);
    res.status(500).json({ error: "Errore interno del server" });
  }
});

// Endpoint per esportare statistiche in Excel
const ExportStatisticheController = require("../controllers/ExportStatisticheController");
router.get(
  "/admin/statistiche/export/excel",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    await ExportStatisticheController.esportaExcel(req, res);
  }
);

// Route per gestire orari campi
router.get(
  "/admin/campi/:id/orari",
  isLoggedIn,
  canManageCampi,
  async (req, res) => {
    try {
      const campoId = req.params.id;
      const orariDefault = await campiDao.getOrariCampo(campoId, null);
      const giorniSettimana = [];
      for (let i = 0; i < 7; i++) {
        const orariGiorno = await campiDao.getOrariCampo(campoId, i);
        giorniSettimana.push({
          giorno: i,
          nome: [
            "Domenica",
            "Lunedì",
            "Martedì",
            "Mercoledì",
            "Giovedì",
            "Venerdì",
            "Sabato",
          ][i],
          orari: orariGiorno,
        });
      }
      const campo = await campiDao.getCampoById(campoId);
      res.render("Contenuti/Gestione_Orari_Campi.ejs", {
        user: req.user,
        campo,
        orariDefault,
        giorniSettimana,
      });
    } catch (err) {
      console.error("Errore nel caricamento degli orari campi:", err);
      res.status(500).send("Errore interno del server");
    }
  }
);

router.post(
  "/admin/campi/:id/orari",
  isLoggedIn,
  canManageCampi,
  validateAddOrario,
  async (req, res) => {
    try {
      const campoId = req.params.id;
      const { giorno_settimana, ora_inizio, ora_fine } = req.body;
      await campiDao.addOrarioCampo(
        campoId,
        giorno_settimana || null,
        ora_inizio,
        ora_fine
      );
      // Se la richiesta è AJAX (fetch dal frontend) rispondiamo con JSON anziché redirect
      if (
        req.xhr ||
        req.headers["x-requested-with"] === "XMLHttpRequest" ||
        (req.headers.accept && req.headers.accept.includes("application/json"))
      ) {
        return res.json({ success: true });
      }

      res.redirect(`/admin/campi/${campoId}/orari`);
    } catch (err) {
      console.error(
        "Errore nell'aggiunta orario:",
        err && err.stack ? err.stack : err
      );
      console.error("Request body:", req.body);
      const errMsg =
        err && err.message ? err.message : "Errore interno del server";
      if (
        req.xhr ||
        req.headers["x-requested-with"] === "XMLHttpRequest" ||
        (req.headers.accept && req.headers.accept.includes("application/json"))
      ) {
        return res.status(500).json({ error: errMsg });
      }
      res.status(500).send(errMsg);
    }
  }
);

router.put(
  "/admin/campi/orari/:id",
  isLoggedIn,
  canManageCampi,
  async (req, res) => {
    try {
      const orarioId = req.params.id;
      const { ora_inizio, ora_fine, attivo } = req.body;
      await campiDao.updateOrarioCampoPartial(orarioId, {
        ora_inizio,
        ora_fine,
        attivo,
      });
      res.json({ success: true });
    } catch (err) {
      console.error("Errore nell'aggiornamento orario:", err);
      res.status(500).json({ error: err.message });
    }
  }
);

router.delete(
  "/admin/campi/orari/:id",
  isLoggedIn,
  canManageCampi,
  async (req, res) => {
    try {
      const orarioId = req.params.id;
      await campiDao.deleteOrarioCampo(orarioId);
      res.json({ success: true });
    } catch (err) {
      console.error("Errore nella cancellazione orario:", err);
      res.status(500).json({ error: err.message });
    }
  }
);

// Route per la gestione campi
router.get("/admin/campi", isLoggedIn, canManageCampi, async (req, res) => {
  try {
    const campi = await campiDao.getCampi(false); // false = mostra anche campi inattivi per admin
    res.render("Contenuti/Gestione_Campi.ejs", { user: req.user, campi });
  } catch (err) {
    console.error("Errore nel caricamento dei campi:", err);
    res.status(500).send("Errore interno del server");
  }
});

// Route per creare un nuovo campo
router.post(
  "/admin/campi",
  isLoggedIn,
  canManageCampi,
  upload.single("immagine"),
  async (req, res) => {
    try {
      const campoData = req.body;
      const result = await campiDao.createCampo(campoData);
      await campiDao.impostaVisibile(result.id, campoData.visibile == "1");

      // Se c'è un'immagine, salvala nella tabella IMMAGINI
      if (req.file) {
        const imageUrl = "/uploads/" + req.file.filename;
        await adminDao.insertImmagine(imageUrl, "Campo", "Campo", result.id, 1);
      }

      // Dopo aver creato il campo, aggiungi orari di default
      const orariDefault = [
        { ora_inizio: "16:00", ora_fine: "17:00" },
        { ora_inizio: "18:00", ora_fine: "19:00" },
        { ora_inizio: "20:00", ora_fine: "21:00" },
        { ora_inizio: "21:00", ora_fine: "22:00" },
      ];
      for (const orario of orariDefault) {
        await campiDao.addOrarioCampo(
          result.id,
          null,
          orario.ora_inizio,
          orario.ora_fine
        );
      }
      res.redirect("/admin/campi");
    } catch (err) {
      console.error("Errore nella creazione del campo:", err);
      res.status(500).send("Errore interno del server");
    }
  }
);

//router per cancellare il campo
router.delete(
  "/admin/campi/elimina/:id",
  isLoggedIn,
  canManageCampi,
  async (req, res) => {
    try {
      const campoId = req.params.id;
      await campiDao.deleteCampo(campoId);
      res.json({ success: true, message: "Campo eliminato con successo" });
    } catch (err) {
      console.error("Errore nell'eliminazione del campo:", err);
      res.status(500).json({ error: "Errore nell'eliminazione del campo" });
    }
  }
);

// Route per ottenere i dettagli di un singolo campo (JSON)
router.get("/admin/campi/:id", isLoggedIn, canManageCampi, async (req, res) => {
  try {
    const campoId = req.params.id;
    const campo = await campiDao.getCampoById(campoId);
    res.json({ success: true, campo });
  } catch (err) {
    console.error("Errore nel recupero del campo:", err);
    res
      .status(500)
      .json({ success: false, error: "Errore nel recupero del campo" });
  }
});

/**
 * Route per modificare un campo
 */
router.put(
  "/admin/campi/modifica/:id",
  isLoggedIn,
  canManageCampi,
  upload.single("immagine"),
  validateCampoModifica,
  async (req, res) => {
    try {
      const campoId = req.params.id;
      const campoData = req.body;
      console.log("Dati ricevuti per la modifica del campo:", campoData);

      // Sanitize input data con express-validator già applicato
      campoData.nome =
        typeof campoData.nome === "string" ? campoData.nome.trim() : "";
      campoData.indirizzo =
        typeof campoData.indirizzo === "string"
          ? campoData.indirizzo.trim()
          : "";
      campoData.tipo_superficie =
        typeof campoData.tipo_superficie === "string"
          ? campoData.tipo_superficie.trim()
          : "";
      campoData.dimensioni =
        typeof campoData.dimensioni === "string"
          ? campoData.dimensioni.trim()
          : "";
      campoData.descrizione =
        typeof campoData.descrizione === "string"
          ? campoData.descrizione.trim()
          : "";
      campoData.capienza_pubblico = parseInt(campoData.capienza_pubblico) || 0;
      campoData.illuminazione = campoData.illuminazione == "1" ? 1 : 0;
      campoData.coperto = campoData.coperto == "1" ? 1 : 0;
      campoData.spogliatoi = campoData.spogliatoi == "1" ? 1 : 0;
      campoData.docce = campoData.docce == "1" ? 1 : 0;
      campoData.attivo = campoData.attivo == "1" ? 1 : 0;

      // Get current campo to compare
      const currentCampo = await campiDao.getCampoById(campoId);

      // Build update data only for changed fields
      const updateData = {};
      if (campoData.nome !== currentCampo.nome)
        updateData.nome = campoData.nome;
      if (campoData.indirizzo !== currentCampo.indirizzo)
        updateData.indirizzo = campoData.indirizzo;
      if (campoData.tipo_superficie !== currentCampo.tipo_superficie)
        updateData.tipo_superficie = campoData.tipo_superficie;
      if (campoData.dimensioni !== currentCampo.dimensioni)
        updateData.dimensioni = campoData.dimensioni;
      if (campoData.capienza_pubblico !== currentCampo.capienza_pubblico)
        updateData.capienza_pubblico = campoData.capienza_pubblico;
      if (campoData.descrizione !== currentCampo.descrizione)
        updateData.descrizione = campoData.descrizione;
      if (campoData.illuminazione !== currentCampo.illuminazione)
        updateData.illuminazione = campoData.illuminazione;
      if (campoData.coperto !== currentCampo.coperto)
        updateData.coperto = campoData.coperto;
      if (campoData.spogliatoi !== currentCampo.spogliatoi)
        updateData.spogliatoi = campoData.spogliatoi;
      if (campoData.docce !== currentCampo.docce)
        updateData.docce = campoData.docce;
      if (campoData.attivo !== currentCampo.attivo)
        updateData.attivo = campoData.attivo;

      // Only update if there are changes
      const updated = Object.keys(updateData).length > 0;
      if (updated) {
        await campiDao.updateCampo(campoId, updateData);
      }
      if (campoData.visibile !== undefined) await campiDao.impostaVisibile(campoId, campoData.visibile == "1");

      // Se c'è un'immagine, aggiorna o inserisci nella tabella IMMAGINI
      if (req.file) {
        const imageUrl = "/uploads/" + req.file.filename;

        // Prima, elimina eventuali immagini esistenti per questo campo
        await adminDao.deleteImmaginiByEntita("Campo", campoId);

        // Poi inserisci la nuova immagine
        await adminDao.insertImmagine(imageUrl, "Campo", "Campo", campoId, 1);
      }

      res.json({ success: true, updated });
    } catch (err) {
      console.error("Errore nella modifica del campo:", err);
      res.status(500).json({ error: "Errore nella modifica del campo" });
    }
  }
);

// Route per il profilo admin
router.get("/admin/profilo", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const user = await userDao.getUserById(req.user.id);
    const imageUrl = await userDao.getImmagineProfiloByUserId(user.id);
    // const giocatore = await userDao.getGiocatoreByUserId(user.id);
    const giocatore = null; // Temporaneamente disabilitato per incompatibilità schema DB
    let dirigente = null;
    try {
      dirigente = await dirigenteDao.getDirigenteByUserId(user.id);
    } catch (dirErr) {
      console.error("Errore recupero dirigente:", dirErr);
    }

    // Recupera preferenze sportive dalla tabella dedicata
    try {
      const preferenze = await daoPreferenze.getByUtenteId(user.id);
      user.ruolo_preferito = (preferenze && preferenze.ruolo_preferito) || "";
      user.piede_preferito = (preferenze && preferenze.piede_preferito) || "";
    } catch (e) {
      console.error("Errore recupero preferenze:", e);
      user.ruolo_preferito = "";
      user.piede_preferito = "";
    }

    // Recupera dati personali (data_nascita, codice_fiscale)
    try {
      const datiP = await daoDatiPersonali.getByUtenteId(user.id);
      // Normalizza data_nascita a stringa "YYYY-MM-DD" (pg può restituire oggetto Date)
      const rawDateAdmin = (datiP && datiP.data_nascita) || null;
      user.data_nascita =
        rawDateAdmin instanceof Date
          ? rawDateAdmin.toISOString().split("T")[0]
          : rawDateAdmin
          ? String(rawDateAdmin).split("T")[0]
          : "";
      user.codice_fiscale = (datiP && datiP.codice_fiscale) || "";
    } catch (e) {
      console.error("Errore recupero dati personali:", e);
      user.data_nascita = "";
      user.codice_fiscale = "";
    }

    // Recupera statistiche e attività recenti
    let stats = {
      prenotazioni_totali: 0,
      recensioni_totali: 0,
      prenotazioni_mese: 0,
      recensioni_mese: 0,
    };
    let activity = { prenotazioni: [], recensioni: [] };

    try {
      stats = (await userDao.getUserStats(user.id)) || stats;
    } catch (statsErr) {
      console.error("Errore recupero statistiche:", statsErr);
    }

    try {
      activity = (await userDao.getUserRecentActivity(user.id)) || activity;
    } catch (activityErr) {
      console.error("Errore recupero attività:", activityErr);
    }

    // Recupera notizie ed eventi personali per dirigenti e admin
    let notiziePersonali = [];
    let eventiPersonali = [];
    const isDirigenteArray = Array.isArray(dirigente)
      ? dirigente.length > 0
      : !!dirigente;
    if (isDirigenteArray || user.isAdmin) {
      try {
        notiziePersonali = await notizieDao.getNotiziePersonali(user.id);
      } catch (err) {
        console.error("Errore recupero notizie personali:", err);
      }
      try {
        eventiPersonali = await eventiDao.getEventiPersonali(user.id);
      } catch (err) {
        console.error("Errore recupero eventi personali:", err);
      }
    }

    res.render("profilo", {
      user,
      imageUrl,
      giocatore,
      dirigente,
      stats,
      activity,
      notiziePersonali,
      eventiPersonali,
      isLogged: true,
    });
  } catch (err) {
    console.error("Errore nel caricamento del profilo admin:", err);
    res.status(500).render("error", {
      error: { message: "Errore nel caricamento del profilo" },
    });
  }
});

// Route per la gestione campionati
router.get("/admin/campionati", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const campionati = await campionatiDao.getAllCampionati();
    res.render("Contenuti/Gestione_Campionati.ejs", {
      user: req.user,
      campionati,
    });
  } catch (err) {
    console.error("Errore nel caricamento dei campionati:", err);
    res.status(500).send("Errore interno del server");
  }
});

// Route per la pagina di creazione campionato
router.get("/admin/campionati/nuovo", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const squadre = await squadreDao.getSquadre();
    res.render("Contenuti/Crea_Campionato.ejs", {
      user: req.user,
      squadre: squadre,
    });
  } catch (err) {
    console.error("Errore nel caricamento della pagina:", err);
    res.status(500).render("error", {
      message: "Errore nel caricamento della pagina",
      error: { status: 500 },
    });
  }
});

// Route per la pagina di modifica campionato
router.get(
  "/admin/campionati/:id/modifica",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const id = req.params.id;
      const campionato = await campionatiDao.getCampionatoById(id);

      if (!campionato) {
        return res.status(404).render("error", {
          message: "Campionato non trovato",
          error: { status: 404 },
        });
      }

      // Carica tutte le squadre disponibili per il dropdown
      const squadre = await squadreDao.getSquadre();

      res.render("Contenuti/Modifica_Campionato.ejs", {
        user: req.user,
        campionato: campionato,
        squadre: squadre,
      });
    } catch (err) {
      console.error("Errore nel caricamento del campionato:", err);
      res.status(500).render("error", {
        message: "Errore nel caricamento del campionato",
        error: { status: 500 },
      });
    }
  }
);

// API Routes per campionati
router.get("/api/admin/campionati", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const campionati = await campionatiDao.getAllCampionati();

    // Conta squadre per ogni campionato
    const campionatiWithStats = await Promise.all(
      campionati.map(async (c) => {
        // Query per contare squadre nel campionato
        const squadreCount = await adminDao.countSquadreByCampionato(c.id);

        return {
          id: c.id,
          nome: c.nome,
          stagione: c.stagione,
          categoria: c.categoria,
          fonte_esterna_id: c.fonte_esterna_id,
          url_fonte: c.url_fonte,
          // Postgres restituisce un booleano; 1 resta per i dati legacy.
          is_active: c.attivo === true || c.attivo === 1,
          stato: c.attivo === true || c.attivo === 1 ? "attivo" : "inattivo",
          tipo: c.categoria || "generico",
          numero_squadre: Number(squadreCount) || 0, // COUNT arriva come stringa
          partite_programmate: 0, // Placeholder
          data_inizio: c.created_at,
          created_at: c.created_at,
          updated_at: c.updated_at,
          promozione_diretta: c.promozione_diretta,
          playoff_start: c.playoff_start,
          playoff_end: c.playoff_end,
          playout_start: c.playout_start,
          playout_end: c.playout_end,
          retrocessione_diretta: c.retrocessione_diretta,
        };
      })
    );

    res.json({ championships: campionatiWithStats });
  } catch (err) {
    console.error("Errore nel recupero dei campionati:", err);
    res.status(500).json({ error: "Errore nel recupero dei campionati" });
  }
});

router.post(
  "/api/admin/campionati",
  isLoggedIn,
  isAdmin,
  validateCampionato,
  async (req, res) => {
    try {
      const campionatoData = {
        nome: req.body.nome,
        stagione: req.body.stagione || new Date().getFullYear().toString(),
        categoria: req.body.categoria,
        fonte_esterna_id: req.body.fonte_esterna_id,
        url_fonte: req.body.url_fonte,
        attivo: req.body.is_active || false,
      };

      const result = await campionatiDao.createCampionato(campionatoData);
      res.status(201).json(result);
    } catch (err) {
      console.error("Errore nella creazione del campionato:", err);
      res
        .status(500)
        .json({ error: err.error || "Errore nella creazione del campionato" });
    }
  }
);

router.put(
  "/api/admin/campionati/:id",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const id = req.params.id;
      const campionatoData = {
        nome: req.body.nome,
        stagione: req.body.stagione,
        categoria: req.body.categoria,
        fonte_esterna_id: req.body.fonte_esterna_id,
        url_fonte: req.body.url_fonte,
        attivo: req.body.is_active,
      };

      const result = await campionatiDao.updateCampionato(id, campionatoData);
      res.json(result);
    } catch (err) {
      console.error("Errore nell'aggiornamento del campionato:", err);
      res.status(500).json({
        error: err.error || "Errore nell'aggiornamento del campionato",
      });
    }
  }
);

router.delete(
  "/api/admin/campionati/:id",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const id = req.params.id;
      const result = await campionatiDao.deleteCampionato(id);
      res.json(result);
    } catch (err) {
      console.error("Errore nell'eliminazione del campionato:", err);
      res.status(500).json({
        error: err.error || "Errore nell'eliminazione del campionato",
      });
    }
  }
);

router.patch(
  "/api/admin/campionati/:id/toggle",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const id = req.params.id;
      const isActive = req.body.is_active;
      const result = await campionatiDao.toggleCampionatoStatus(id, isActive);
      res.json(result);
    } catch (err) {
      console.error("Errore nel toggle dello stato del campionato:", err);
      res.status(500).json({
        error: err.error || "Errore nel toggle dello stato del campionato",
      });
    }
  }
);

// API Routes per gestione squadre campionato
router.get(
  "/api/admin/campionati/:id/squadre",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const id = req.params.id;
      const squadre = await campionatiDao.getSquadreByCampionatoId(id);
      res.json({ squadre });
    } catch (err) {
      console.error("Errore nel recupero delle squadre:", err);
      res
        .status(500)
        .json({ error: err.error || "Errore nel recupero delle squadre" });
    }
  }
);

router.post(
  "/api/admin/campionati/:id/squadre",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const id = req.params.id;
      const squadraData = req.body;
      const result = await campionatiDao.addSquadraCampionato(id, squadraData);
      res.status(201).json(result);
    } catch (err) {
      console.error("Errore nell'aggiunta della squadra:", err);
      res
        .status(500)
        .json({ error: err.error || "Errore nell'aggiunta della squadra" });
    }
  }
);

router.delete(
  "/api/admin/campionati/:id/squadre/:nome",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const id = req.params.id;
      const nome = decodeURIComponent(req.params.nome);
      const result = await campionatiDao.removeSquadraCampionato(id, nome);
      res.json(result);
    } catch (err) {
      console.error("Errore nella rimozione della squadra:", err);
      res
        .status(500)
        .json({ error: err.error || "Errore nella rimozione della squadra" });
    }
  }
);

router.put(
  "/api/admin/campionati/:id/squadre/:nome",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const id = req.params.id;
      const nome = decodeURIComponent(req.params.nome);
      const squadraData = req.body;
      const result = await campionatiDao.updateSquadraCampionato(
        id,
        nome,
        squadraData
      );
      res.json(result);
    } catch (err) {
      console.error("Errore nell'aggiornamento della squadra:", err);
      res.status(500).json({
        error: err.error || "Errore nell'aggiornamento della squadra",
      });
    }
  }
);

// ==================== GESTIONE SOSPENSIONE/BAN UTENTI ====================

// Route per sospendere un utente
router.post(
  "/api/admin/utenti/:id/sospendi",
  isLoggedIn,
  isAdmin,
  validateSospendiUtente,
  async (req, res) => {
    try {
      const userId = req.params.id;
      const { motivo, durataGiorni } = req.body;

      // Calcola data fine sospensione
      const moment = require("moment");
      const dataFine = moment()
        .add(parseInt(durataGiorni), "days")
        .format("YYYY-MM-DD HH:mm:ss");

      // Recupera dati utente
      const utente = await userDao.getUserById(userId);

      // Sospendi utente
      await daoSospensioni.sospendiUtente(
        userId,
        req.user.id,
        motivo,
        dataFine
      );

      // Invia email
      try {
        await emailService.sendSospensioneEmail(
          utente.email,
          `${utente.nome} ${utente.cognome}`,
          motivo,
          dataFine
        );
      } catch (emailErr) {
        console.error("Errore invio email sospensione:", emailErr);
        // Continua comunque, la sospensione è stata applicata
      }

      res.json({
        success: true,
        message: "Utente sospeso con successo",
        dataFine: dataFine,
      });
    } catch (err) {
      console.error("Errore nella sospensione:", err);
      res.status(500).json({
        success: false,
        error: err.error || "Errore nella sospensione dell'utente",
      });
    }
  }
);

// Route per bannare un utente
router.post(
  "/api/admin/utenti/:id/banna",
  isLoggedIn,
  isAdmin,
  validateBannaUtente,
  async (req, res) => {
    try {
      const userId = req.params.id;
      const { motivo } = req.body;

      // Recupera dati utente
      const utente = await userDao.getUserById(userId);

      // Banna utente
      await daoSospensioni.bannaUtente(userId, req.user.id, motivo);

      // Invia email
      try {
        await emailService.sendBanEmail(
          utente.email,
          `${utente.nome} ${utente.cognome}`,
          motivo
        );
      } catch (emailErr) {
        console.error("Errore invio email ban:", emailErr);
        // Continua comunque, il ban è stato applicato
      }

      res.json({
        success: true,
        message: "Utente bannato con successo",
      });
    } catch (err) {
      console.error("Errore nel ban:", err);
      res.status(500).json({
        success: false,
        error: err.error || "Errore nel ban dell'utente",
      });
    }
  }
);

// Route per revocare sospensione/ban
router.post(
  "/api/admin/utenti/:id/revoca",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const userId = req.params.id;

      // Recupera dati utente
      const utente = await userDao.getUserById(userId);

      // Revoca sospensione/ban
      await daoSospensioni.revocaSospensioneBan(userId);

      // Invia email
      try {
        await emailService.sendRevocaEmail(
          utente.email,
          `${utente.nome} ${utente.cognome}`
        );
      } catch (emailErr) {
        console.error("Errore invio email revoca:", emailErr);
        // Continua comunque, la revoca è stata applicata
      }

      res.json({
        success: true,
        message: "Sospensione/Ban revocato con successo",
      });
    } catch (err) {
      console.error("Errore nella revoca:", err);
      res.status(500).json({
        success: false,
        error: err.error || "Errore nella revoca",
      });
    }
  }
);

// Route per ottenere lo stato di un utente
router.get(
  "/api/admin/utenti/:id/stato",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const userId = req.params.id;
      const stato = await daoSospensioni.getStatoUtente(userId);
      res.json({ success: true, stato });
    } catch (err) {
      console.error("Errore nel recupero stato:", err);
      res.status(500).json({
        success: false,
        error: err.error || "Errore nel recupero dello stato",
      });
    }
  }
);

router.get("/admin/utenti", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const utenti = await userDao.getAllUsers();
    // Arricchisci utenti sospesi/bannati con dati sospensione
    for (const u of utenti) {
      if (u.stato === "sospeso" || u.stato === "bannato") {
        try {
          const sosp = await daoSospensioni.getByUtenteId(u.id);
          if (sosp) {
            u.motivo_sospensione = sosp.motivo;
            u.data_inizio_sospensione = sosp.data_inizio;
            u.data_fine_sospensione = sosp.data_fine;
          }
        } catch (e) {
          /* ignora */
        }
      }
    }
    let tipiUtente = [];
    try {
      tipiUtente = await userDao.getTipiUtente();
    } catch (e) {
      console.error("Impossibile recuperare TIPI_UTENTE:", e);
    }
    res.render("Contenuti/Gestore_Utenti.ejs", {
      user: req.user,
      utenti,
      tipiUtente,
    });
  } catch (err) {
    console.error("Errore nel caricamento degli utenti:", err);
    res.status(500).send("Errore interno del server");
  }
});

router.get(
  "/prenotazione/calendario",
  isLoggedIn,
  isAdmin,
  async (req, res) => {
    try {
      const daoPrenotazione = require("../../prenotazioni/services/dao-prenotazione");
      // Alla pagina vanno solo i dati che mostra: niente documenti d'identità né email.
      const prenotazioni = (await daoPrenotazione.getPrenotazioniCalendario()).map((p) => ({
        id: p.id,
        campo_id: p.campo_id,
        campo: p.campo_nome,
        data: p.data,
        ora_inizio: p.ora_inizio,
        ora_fine: p.ora_fine,
        stato: p.stato,
        utente: [p.utente_nome, p.utente_cognome].filter(Boolean).join(" "),
        squadra: p.squadra_nome,
        attivita: p.tipo_attivita,
        telefono: p.telefono,
        note: p.note,
      }));

      // Recupera tutti i campi attivi per i filtri
      const daoCampi = require("../../prenotazioni/services/dao-campi");
      const campi = await daoCampi.getCampi(true);

      // Renderizza la view `calendario.ejs` presente in `src/features/prenotazioni/views`
      res.render("calendario", {
        prenotazioni: prenotazioni,
        campi: campi,
        user: req.user,
      });
    } catch (err) {
      console.error("Errore nel caricamento del calendario prenotazioni:", err);
      res.status(500).send("Errore interno del server");
    }
  }
);

// ═══════════════════════════════════════════════════════
// POPS — Popup periodici gestiti dall'admin
// ═══════════════════════════════════════════════════════

/**
 * Pagina admin: lista di tutti i POPS
 */
router.get("/admin/pops", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const pops = await popsDao.getAllPops();
    res.render("Contenuti/Gestione_Pops.ejs", { user: req.user, pops });
  } catch (err) {
    console.error("Errore nel caricamento dei POPS:", err);
    res.status(500).send("Errore interno del server");
  }
});

/**
 * API pubblica: restituisce i POPS attivi oggi (usata dalla homepage)
 */
router.get("/api/pops/attivi", async (req, res) => {
  try {
    const pops = await popsDao.getPopsAttivi();
    res.json({ pops });
  } catch (err) {
    console.error("Errore nel recupero POPS attivi:", err);
    res.status(500).json({ error: "Errore nel recupero POPS" });
  }
});

/**
 * Crea un nuovo POP
 */
router.post("/pop", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const data = {
      titolo:            req.body.titolo,
      messaggio:         req.body.messaggio,
      icona:             req.body.icona             || "📢",
      colore_primario:   req.body.colore_primario   || "#3b82f6",
      colore_secondario: req.body.colore_secondario || "#1e40af",
      tipo:              req.body.tipo              || "custom",
      giorno_inizio:     req.body.giorno_inizio     ? parseInt(req.body.giorno_inizio)  : null,
      mese_inizio:       req.body.mese_inizio       ? parseInt(req.body.mese_inizio)    : null,
      giorno_fine:       req.body.giorno_fine       ? parseInt(req.body.giorno_fine)    : null,
      mese_fine:         req.body.mese_fine         ? parseInt(req.body.mese_fine)      : null,
      data_inizio:       req.body.data_inizio       || null,
      data_fine:         req.body.data_fine         || null,
      attivo:            req.body.attivo !== "false" && req.body.attivo !== false,
      autore_id:         req.user.id,
    };

    if (!data.titolo || !data.messaggio) {
      return res.status(400).json({ success: false, error: "Titolo e messaggio sono obbligatori" });
    }

    const result = await popsDao.createPop(data);
    res.json({ success: true, message: "POP creato con successo", id: result.id });
  } catch (err) {
    console.error("Errore creazione POP:", err);
    res.status(500).json({ success: false, error: err.error || "Errore interno" });
  }
});

/**
 * Aggiorna un POP esistente
 */
router.put("/pop/:id", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const data = {
      titolo:            req.body.titolo,
      messaggio:         req.body.messaggio,
      icona:             req.body.icona             || "📢",
      colore_primario:   req.body.colore_primario   || "#3b82f6",
      colore_secondario: req.body.colore_secondario || "#1e40af",
      tipo:              req.body.tipo              || "custom",
      giorno_inizio:     req.body.giorno_inizio     ? parseInt(req.body.giorno_inizio)  : null,
      mese_inizio:       req.body.mese_inizio       ? parseInt(req.body.mese_inizio)    : null,
      giorno_fine:       req.body.giorno_fine       ? parseInt(req.body.giorno_fine)    : null,
      mese_fine:         req.body.mese_fine         ? parseInt(req.body.mese_fine)      : null,
      data_inizio:       req.body.data_inizio       || null,
      data_fine:         req.body.data_fine         || null,
      attivo:            req.body.attivo !== "false" && req.body.attivo !== false,
    };

    await popsDao.updatePop(id, data);
    res.json({ success: true, message: "POP aggiornato con successo" });
  } catch (err) {
    console.error("Errore aggiornamento POP:", err);
    res.status(500).json({ success: false, error: err.error || "Errore interno" });
  }
});

/**
 * Attiva / disattiva un POP
 */
router.put("/pop/:id/toggle", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const result = await popsDao.togglePop(id);
    res.json({ success: true, attivo: result.attivo });
  } catch (err) {
    console.error("Errore toggle POP:", err);
    res.status(500).json({ success: false, error: err.error || "Errore interno" });
  }
});

/**
 * Elimina un POP
 */
router.delete("/pop/:id", isLoggedIn, isAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    await popsDao.deletePop(id);
    res.json({ success: true, message: "POP eliminato" });
  } catch (err) {
    console.error("Errore eliminazione POP:", err);
    res.status(500).json({ success: false, error: err.error || "Errore interno" });
  }
});

module.exports = router;
