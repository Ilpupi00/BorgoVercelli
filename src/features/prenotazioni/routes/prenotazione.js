const express = require("express");
const router = express.Router();
const daoPrenotazione = require("../services/dao-prenotazione");
const daoCampi = require("../services/dao-campi");
const db = require("../../../core/config/database");
const { isLoggedIn, isAdmin, canManageCampi } = require("../../../core/middlewares/auth");
const notifications = require("../../../shared/services/notifications");
const emailService = require("../../../shared/services/email-service");
const {
  validatePrenotazioneCheck,
  validatePrenotazioneCreate,
  validatePrenotazioneCarrello,
  validatePrenotazioneUpdate,
  validatePrenotazioneStato,
  validateDisponibilita,
  validateExportReport,
} = require("../../../core/middlewares/validators");
const daoSospensioni = require("../../users/services/dao-sospensioni");
const rateLimit = require("express-rate-limit");

const prenotazioneLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minuti
  max: 5, // max 5 richieste per IP
  message: { error: "Troppe richieste di prenotazione. Riprova più tardi." }
});

// Le prenotazioni contengono dati personali (codice fiscale, documento, telefono):
// le vede il proprietario, oppure chi gestisce i campi.
const isSelfOrCanManageCampi = (req, res, next) =>
  String(req.user.id) === String(req.params.userId)
    ? next()
    : canManageCampi(req, res, next);

// 1. Lista campi attivi
router.get("/campi", async (req, res) => {
  try {
    const campi = await daoPrenotazione.getCampiAttivi();
    res.json(campi);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Orari disponibili per un campo in una data
router.get("/campi/:id/disponibilita", validateDisponibilita, async (req, res) => {
  const campoId = req.params.id;
  const data = req.query.data;
  try {
    const disponibili = await daoPrenotazione.getDisponibilitaCampo(
      campoId,
      data
    );
    res.json(disponibili);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2b. Controlla disponibilità orario custom (prima di prenotare)
router.post("/prenotazioni/check", isLoggedIn, validatePrenotazioneCheck, async (req, res) => {
  const { campo_id, data, inizio, fine } = req.body;

  // Validazione anticipo minimo 2 ore
  try {
    const [oraH, oraM] = inizio.split(":").map(Number);
    const prenotazioneDate = new Date(data);
    prenotazioneDate.setHours(oraH, oraM, 0, 0);
    const now = new Date();
    const minTime = new Date(now.getTime() + 2 * 60 * 60 * 1000);

    if (prenotazioneDate < minTime) {
      return res.status(400).json({
        ok: false,
        message: "Devi prenotare con almeno 2 ore di anticipo",
      });
    }
  } catch (validationErr) {
    return res.status(400).json({
      ok: false,
      message: "Data o ora non valida",
    });
  }

  try {
    const result = await daoPrenotazione.checkOrarioCustom(
      campo_id,
      data,
      inizio,
      fine
    );
    res.json(result);
  } catch (err) {
    console.error("[CHECK ORARIO] Errore:", err);
    res.status(500).json({
      ok: false,
      message: "Errore server durante la verifica",
    });
  }
});

// 3. Prenota un campo
router.post("/prenotazioni", prenotazioneLimiter, isLoggedIn, validatePrenotazioneCreate, async (req, res) => {
  // Verifica stato utente
  if (req.user.isBannato && req.user.isBannato()) {
    return res.status(403).json({
      error: "Account bannato",
      type: "banned",
      message:
        "Non puoi effettuare prenotazioni perché il tuo account è stato bannato.",
    });
  }

  if (req.user.isSospeso && req.user.isSospeso()) {
    const moment = require("moment");
    const sospensione = await daoSospensioni.getByUtenteId(req.user.id);
    const dataFine = sospensione && sospensione.data_fine
      ? moment(sospensione.data_fine).format("DD/MM/YYYY HH:mm")
      : "Non specificato";
    const motivo = (sospensione && sospensione.motivo) || "Non specificato";
    return res.status(403).json({
      error: "Account sospeso",
      type: "suspended",
      message: `Non puoi effettuare prenotazioni perché il tuo account è sospeso fino al ${dataFine}. Motivo: ${motivo}`,
      dataFine: dataFine,
      motivo: motivo,
    });
  }

  const {
    campo_id,
    squadra_id,
    data_prenotazione,
    ora_inizio,
    ora_fine,
    tipo_attivita,
    note,
    telefono,
    codice_fiscale,
    tipo_documento,
    numero_documento,
  } = req.body;

  const isAdmin = req.user && (req.user.ruolo === "admin" || req.user.tipo_utente_id === 1);
  // L'utente della prenotazione viene dalla sessione: solo l'admin può prenotare per un altro utente
  const utente_id = isAdmin && req.body.utente_id ? req.body.utente_id : req.user.id;
  console.log(`[PRENOTAZIONE] Richiesta utente ${req.user.id}: campo ${campo_id}, ${data_prenotazione} ${ora_inizio}-${ora_fine}`);

  if (!isAdmin) {
    const turnstileResponse = req.body["cf-turnstile-response"];
    const turnstileSecret = process.env.TURNSTILE_SECRET_KEY || "1x0000000000000000000000000000000AA";

    if (!turnstileResponse) {
      return res.status(400).json({ error: "Verifica di sicurezza (Captcha) mancante." });
    }

    try {
      const cfVerify = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: turnstileSecret,
          response: turnstileResponse
        })
      });
      const cfData = await cfVerify.json();
      if (!cfData.success) {
        return res.status(403).json({ error: "Verifica di sicurezza fallita. Riprova." });
      }
    } catch (err) {
      console.error("[TURNSTILE] Errore verifica:", err);
      return res.status(500).json({ error: "Errore interno durante la verifica di sicurezza." });
    }
  }

  // Normalizza gli orari rimuovendo i secondi se presenti
  const ora_inizio_norm = ora_inizio.substring(0, 5);
  const ora_fine_norm = ora_fine.substring(0, 5);

  // Validazione ordine orari (inizio < fine)
  if (ora_inizio_norm >= ora_fine_norm) {
    return res.status(400).json({
      error: "Intervallo non valido",
      message: "L'orario di inizio deve essere precedente alla fine",
    });
  }

  // Validazione data e ora: deve essere almeno 2 ore nel futuro
  try {
    const [oraH, oraM] = ora_inizio_norm.split(":").map(Number);
    const prenotazioneDate = new Date(data_prenotazione);
    prenotazioneDate.setHours(oraH, oraM, 0, 0);
    const now = new Date();
    const minTime = new Date(now.getTime() + 2 * 60 * 60 * 1000); // 2 ore da adesso

    if (prenotazioneDate < minTime) {
      return res.status(400).json({
        error: "Orario non valido",
        message:
          "Le prenotazioni devono essere effettuate con almeno 2 ore di anticipo",
        minDateTime: minTime.toISOString(),
      });
    }
  } catch (validationErr) {
    console.error("[PRENOTAZIONE] Errore validazione data/ora:", validationErr);
    return res.status(400).json({ error: "Data o ora non valida" });
  }

  // Validazione server-side: controlla duplicati e sovrapposizioni
  try {
    console.log("[PRENOTAZIONE] Check disponibilità:", {
      campo_id,
      data_prenotazione,
      ora_inizio_norm,
      ora_fine_norm,
    });
    const checkResult = await daoPrenotazione.checkOrarioCustom(
      campo_id,
      data_prenotazione,
      ora_inizio_norm,
      ora_fine_norm
    );
    console.log("[PRENOTAZIONE] Risultato check:", checkResult);
    if (!checkResult.ok) {
      console.log("[PRENOTAZIONE] Conflitto rilevato:", checkResult.message);
      return res.status(409).json({
        error: checkResult.message,
        conflict: true,
      });
    }
  } catch (checkErr) {
    console.error("[PRENOTAZIONE] Errore controllo disponibilità:", checkErr);
    // Continua comunque, il vincolo DB catturerà eventuali conflitti
  }
  try {
    const result = await daoPrenotazione.prenotaCampo({
      campo_id,
      utente_id,
      squadra_id,
      data_prenotazione,
      ora_inizio: ora_inizio_norm,
      ora_fine: ora_fine_norm,
      tipo_attivita,
      note,
      telefono,
      codice_fiscale,
      tipo_documento,
      numero_documento,
    });
    if (result && result.error) {
      // Check if it's a constraint violation (exclusion constraint)
      if (
        result.error.includes("overlap") ||
        result.error.includes("sovrappo") ||
        result.error.includes("prenotazioni_no_overlap")
      ) {
        return res.status(409).json({
          error: "Orario si sovrappone a una prenotazione esistente",
          conflict: true,
        });
      }
      return res.status(409).json(result);
    }

    // Invia notifica push agli admin per nuova prenotazione
    try {
      const campo = await daoCampi.getCampoById(campo_id);
      const campoNome = campo ? campo.nome : `Campo ${campo_id}`;
      const dataFormatted = new Date(data_prenotazione).toLocaleDateString(
        "it-IT"
      );

      await notifications.queueNotificationForAdmins({
        title: "🔔 Nuova Prenotazione",
        body: `${campoNome} - ${dataFormatted} dalle ${ora_inizio} alle ${ora_fine}`,
        icon: "/assets/images/Logo.png",
        url: "/admin",
        tag: `prenotazione-${result.id}`,
        requireInteraction: true,
      });
      console.log("[PUSH] Notifica nuova prenotazione accodata per admin");
      // Invia anche una notifica di conferma all'utente che ha effettuato la prenotazione
      try {
        const bookingUserId =
          utente_id || (req.user && req.user.id) || result.utente_id;
        if (bookingUserId) {
          await notifications.queueNotificationForUsers([bookingUserId], {
            title: "✅ Prenotazione Effettuata",
            body: `Hai prenotato: ${campoNome} - ${dataFormatted} dalle ${ora_inizio} alle ${ora_fine}`,
            icon: "/assets/images/Logo.png",
            url: "/users/mie-prenotazioni",
            tag: `prenotazione-${result.id}-creata`,
            requireInteraction: true,
          });
          console.log(
            `[PUSH] Notifica conferma accodata per utente ${bookingUserId}`
          );
        } else {
          console.warn(
            "[PUSH] Impossibile inviare conferma all'utente: userId non disponibile"
          );
        }
      } catch (userPushErr) {
        console.error(
          "[PUSH] Errore invio notifica conferma all'utente:",
          userPushErr
        );
      }

      // Invia email di verifica prenotazione all'utente
      try {
        const userEmail = req.user && req.user.email;
        const userFullName = req.user
          ? `${req.user.nome || ""} ${req.user.cognome || ""}`.trim()
          : "Utente";
        const prenotazioneDetails = {
          campo_nome: campoNome,
          data_prenotazione: dataFormatted,
          ora_inizio: ora_inizio,
          ora_fine: ora_fine,
        };

        if (userEmail && result.token_verifica) {
          const baseUrl = process.env.BASE_URL || "http://localhost:3000";
          const verificationLink = `${baseUrl}/prenotazione/prenotazioni/verifica/${result.token_verifica}`;
          const cancelLink = `${baseUrl}/prenotazione/prenotazioni/annulla/${result.token_verifica}`;

          await emailService.sendPrenotazioneVerificationEmail(
            userEmail,
            userFullName,
            prenotazioneDetails,
            verificationLink,
            cancelLink
          );
          console.log("[EMAIL] Email di verifica prenotazione inviata all'utente");
        } else {
          console.warn("[EMAIL] Email utente o token_verifica mancanti. Non posso inviare l'email di conferma.");
        }
      } catch (emailErr) {
        console.error(
          "[EMAIL] Errore preparazione/invio email di verifica:",
          emailErr
        );
      }
    } catch (pushErr) {
      console.error("[PUSH] Errore invio notifica admin:", pushErr);
      // Non blocca la risposta se la notifica fallisce
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Carrello admin: più prenotazioni confermate insieme, tutte o nessuna.
router.post("/prenotazioni/carrello", isLoggedIn, isAdmin, validatePrenotazioneCarrello, async (req, res) => {
  const items = req.body.items.map((i) => ({
    ...i,
    ora_inizio: String(i.ora_inizio).slice(0, 5),
    ora_fine: String(i.ora_fine).slice(0, 5),
  }));
  const minTime = Date.now() + 2 * 60 * 60 * 1000;

  for (const [n, i] of items.entries()) {
    const pos = `Prenotazione ${n + 1}`;
    if (i.ora_inizio >= i.ora_fine) {
      return res.status(400).json({ error: `${pos}: l'orario di inizio deve essere precedente alla fine` });
    }
    const [h, m] = i.ora_inizio.split(":").map(Number);
    const inizio = new Date(i.data_prenotazione);
    inizio.setHours(h, m, 0, 0);
    if (isNaN(inizio.getTime()) || inizio.getTime() < minTime) {
      return res.status(400).json({ error: `${pos}: serve almeno 2 ore di anticipo` });
    }
    const doppia = items.findIndex((a, k) => k !== n && a.campo_id == i.campo_id &&
      a.data_prenotazione === i.data_prenotazione && a.ora_inizio < i.ora_fine && i.ora_inizio < a.ora_fine);
    if (doppia !== -1) {
      return res.status(409).json({ error: `${pos} e ${doppia + 1} si sovrappongono`, conflict: true });
    }
  }

  try {
    for (const [n, i] of items.entries()) {
      const check = await daoPrenotazione.checkOrarioCustom(i.campo_id, i.data_prenotazione, i.ora_inizio, i.ora_fine);
      if (!check.ok) {
        return res.status(409).json({ error: `Prenotazione ${n + 1}: ${check.message}`, conflict: true, indice: n });
      }
    }
    const result = await daoPrenotazione.prenotaCarrello(items, req.user.id);
    if (result.error) return res.status(409).json(result);
    res.status(201).json(result);
  } catch (err) {
    console.error("[CARRELLO] Errore:", err);
    res.status(500).json({ error: "Errore durante il salvataggio delle prenotazioni" });
  }
});

// Nuova route: Verifica Email
router.get("/prenotazioni/verifica/:token", async (req, res) => {
  try {
    const token = req.params.token;
    const prenotazione = await daoPrenotazione.getPrenotazioneByToken(token);
    
    if (!prenotazione) {
      return res.status(404).send("Token non valido, prenotazione non trovata o già gestita.");
    }

    const { success } = await daoPrenotazione.verifyPrenotazione(token);
    
    if (success) {
      // Invia notifica agli admin della nuova prenotazione confermata
      try {
        const campo = await daoCampi.getCampoById(prenotazione.campo_id);
        const campoNome = campo ? campo.nome : `Campo ${prenotazione.campo_id}`;
        const dataFormatted = new Date(prenotazione.data_prenotazione).toLocaleDateString("it-IT");
        await notifications.queueNotificationForAdmins({
          title: "🔔 Nuova Prenotazione Confermata",
          body: `${campoNome} - ${dataFormatted} dalle ${prenotazione.ora_inizio} alle ${prenotazione.ora_fine}`,
          icon: "/assets/images/Logo.png",
          url: "/admin",
          tag: `prenotazione-${prenotazione.id}`,
          requireInteraction: true,
        });
      } catch (pushErr) {
        console.error("[PUSH] Errore invio notifica admin in verifica email:", pushErr);
      }
      
      return res.send("<h2>Prenotazione confermata con successo!</h2><p>Puoi chiudere questa finestra.</p>");
    } else {
      return res.status(400).send("<h2>Errore</h2><p>Il token è scaduto o la prenotazione non è più in attesa.</p>");
    }
  } catch (err) {
    console.error("[VERIFICA] Errore:", err);
    res.status(500).send("Errore interno del server.");
  }
});

// Nuova route: Annulla Prenotazione da Email
router.get("/prenotazioni/annulla/:token", async (req, res) => {
  try {
    const token = req.params.token;
    const { success } = await daoPrenotazione.cancelPrenotazioneByToken(token);
    
    if (success) {
      return res.send("<h2>Prenotazione annullata.</h2><p>La tua richiesta di prenotazione è stata cancellata. Puoi chiudere questa finestra.</p>");
    } else {
      return res.status(400).send("<h2>Errore</h2><p>Impossibile annullare la prenotazione (potrebbe essere già stata confermata o annullata).</p>");
    }
  } catch (err) {
    console.error("[ANNULLA] Errore:", err);
    res.status(500).send("Errore interno del server.");
  }
});

// DEBUG: crea una prenotazione finta e invia le notifiche (no auth)
router.post("/prenotazioni/debug-create", isLoggedIn, isAdmin, async (req, res) => {
  const { campo_id, utente_id, data_prenotazione, ora_inizio, ora_fine } =
    req.body || {};
  if (!campo_id || !data_prenotazione || !ora_inizio || !ora_fine) {
    return res.status(400).json({ error: "Dati obbligatori mancanti" });
  }

  try {
    // Costruisci un oggetto prenotazione finto
    const fakeResult = {
      id: Math.floor(Math.random() * 1000000),
      utente_id: utente_id || null,
    };

    // Invia notifica admin (no DB lookup to avoid failures in debug mode)
    try {
      const campoNome = `Campo ${campo_id}`;
      const dataFormatted = new Date(data_prenotazione).toLocaleDateString(
        "it-IT"
      );

      await notifications.queueNotificationForAdmins({
        title: "🔔 Nuova Prenotazione (debug)",
        body: `${campoNome} - ${dataFormatted} dalle ${ora_inizio} alle ${ora_fine}`,
        icon: "/assets/images/Logo.png",
        url: "/admin",
        tag: `prenotazione-${fakeResult.id}`,
        requireInteraction: true,
      });
    } catch (pushErr) {
      console.error("[PUSH DEBUG] Errore invio notifica admin:", pushErr);
    }

    // Invia notifica utente (se presente utente_id)
    try {
      const bookingUserId = utente_id || null;
      if (bookingUserId) {
        await notifications.queueNotificationForUsers([bookingUserId], {
          title: "✅ Prenotazione Effettuata (debug)",
          body: `Hai prenotato: ${campo_id} - ${data_prenotazione} dalle ${ora_inizio} alle ${ora_fine}`,
          icon: "/assets/images/Logo.png",
          url: "/users/mie-prenotazioni",
          tag: `prenotazione-${fakeResult.id}-creata`,
          requireInteraction: true,
        });
      }
    } catch (userPushErr) {
      console.error("[PUSH DEBUG] Errore invio notifica utente:", userPushErr);
    }

    return res.json({ success: true, created: fakeResult });
  } catch (err) {
    console.error("[DEBUG CREATE] Errore:", err);
    return res.status(500).json({ error: err.message });
  }
});

// 4. Ottieni tutte le prenotazioni di un utente
router.get("/prenotazioni/user/:userId", isLoggedIn, isSelfOrCanManageCampi, async (req, res) => {
  const userId = req.params.userId;
  try {
    const prenotazioni = await daoPrenotazione.getPrenotazioniByUserId(userId);
    res.json(prenotazioni);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Ottieni prenotazione per ID
router.get("/prenotazioni/:id(\\d+)", isLoggedIn, async (req, res) => {
  const id = req.params.id;
  try {
    const prenotazione = await daoPrenotazione.getPrenotazioneById(id);
    if (!prenotazione)
      return res.status(404).json({ error: "Prenotazione non trovata" });
    if (String(prenotazione.utente_id) === String(req.user.id)) {
      return res.json(prenotazione);
    }
    canManageCampi(req, res, () => res.json(prenotazione));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Aggiorna stato prenotazione
router.patch("/prenotazioni/:id/stato", isLoggedIn, validatePrenotazioneStato, async (req, res) => {
  const id = req.params.id;
  const { stato } = req.body;

  console.log(
    `[ROUTE] PATCH /prenotazioni/${id}/stato - stato richiesto: ${stato}`
  );
  console.log(
    `[ROUTE] User:`,
    req.user
      ? `id=${req.user.id}, tipo=${req.user.tipo_utente_id}`
      : "NON AUTENTICATO"
  );

  try {
    // Recupera la prenotazione prima di modificarla
    const prenotazione = await daoPrenotazione.getPrenotazioneById(id);
    console.log(`[ROUTE] Prenotazione attuale:`, prenotazione);

    if (!prenotazione) {
      return res.status(404).json({ error: "Prenotazione non trovata" });
    }

    // Solo il proprietario o chi gestisce i campi può cambiare lo stato:
    // altrimenti un utente potrebbe annullare/riattivare la prenotazione di un altro
    // enumerando l'id (IDOR).
    if (String(prenotazione.utente_id) !== String(req.user.id)) {
      let canManage = false;
      canManageCampi(req, res, () => {
        canManage = true;
      });
      if (!canManage) return; // canManageCampi ha già risposto 403
    }

    // Verifica permessi per riattivazione
    if (stato === "in_attesa" || stato === "confermata") {
      if (
        prenotazione &&
        prenotazione.stato === "annullata" &&
        prenotazione.annullata_da === "admin"
      ) {
        // Solo gli admin possono riattivare prenotazioni annullate da admin
        const isAdmin = req.user && req.user.tipo_utente_id === 1;
        console.log(
          `[ROUTE] Tentativo riattivazione prenotazione annullata da admin. isAdmin=${isAdmin}`
        );
        if (!isAdmin) {
          return res.status(403).json({
            error: "Non autorizzato",
            message:
              "Non puoi riattivare una prenotazione annullata dall'amministratore",
          });
        }
      }
    }

    // Determina chi sta annullando (se applicabile)
    let annullata_da = null;
    if (stato === "annullata") {
      const isAdmin = req.user && req.user.tipo_utente_id === 1;
      annullata_da = isAdmin ? "admin" : "user";
      console.log(
        `[ROUTE] Annullamento da: ${annullata_da} (isAdmin=${isAdmin})`
      );
    }

    console.log(
      `[ROUTE] Chiamata DAO con: id=${id}, stato=${stato}, annullata_da=${annullata_da}`
    );
    const result = await daoPrenotazione.updateStatoPrenotazione(
      id,
      stato,
      annullata_da
    );
    console.log(`[ROUTE] Risultato DAO:`, result);

    // Se utente annulla, notifica gli admin
    if (stato === "annullata" && annullata_da === "user") {
      try {
        const campo = await daoCampi.getCampoById(prenotazione.campo_id);
        const campoNome = campo ? campo.nome : `Campo ${prenotazione.campo_id}`;
        const dataFormatted = new Date(
          prenotazione.data_prenotazione
        ).toLocaleDateString("it-IT");
        const oraInfo = `${prenotazione.ora_inizio} - ${prenotazione.ora_fine}`;

        await notifications.queueNotificationForAdmins({
          title: "❌ Prenotazione Annullata",
          body: `Utente ha annullato: ${campoNome} - ${dataFormatted} ${oraInfo}`,
          icon: "/assets/images/Logo.png",
          url: "/admin/prenotazioni",
          tag: `prenotazione-${id}-annullata-user`,
          requireInteraction: false,
        });
        console.log(`[PUSH] Notifica annullamento utente accodata per admin`);

        // Notifica anche l'utente di conferma annullamento
        await notifications.queueNotificationForUsers(
          [prenotazione.utente_id],
          {
            title: "❌ Prenotazione Annullata",
            body: `Hai annullato: ${campoNome} - ${dataFormatted} ${oraInfo}`,
            icon: "/assets/images/Logo.png",
            url: "/users/mie-prenotazioni",
            tag: `prenotazione-${id}-annullata-user-confirm`,
          }
        );
        console.log(
          `[PUSH] Notifica conferma annullamento accodata per utente ${prenotazione.utente_id}`
        );
      } catch (pushErr) {
        console.error(
          "[PUSH] Errore invio notifica annullamento utente:",
          pushErr
        );
      }
    }

    res.json(result);
  } catch (err) {
    console.error(`[ROUTE] Errore:`, err);
    res.status(500).json({ error: err.message });
  }
});

// 6. Aggiorna prenotazione
router.put("/prenotazioni/:id", isLoggedIn, validatePrenotazioneUpdate, async (req, res) => {
  const id = req.params.id;
  const {
    campo_id,
    squadra_id,
    data_prenotazione,
    ora_inizio,
    ora_fine,
    tipo_attivita,
    note,
    telefono,
    codice_fiscale,
    tipo_documento,
    numero_documento,
  } = req.body;

  // Verifica se l'utente è admin (dalla sessione, mai da un flag inviato dal client)
  const isAdmin = req.user && req.user.tipo_utente_id === 1;
  const modified_by_admin = isAdmin;

  console.log(
    `[UPDATE PRENOTAZIONE] ID: ${id}, isAdmin: ${isAdmin}, modified_by_admin flag: ${modified_by_admin}`
  );

  try {
    // Recupera prenotazione corrente per verificare lo stato e inviare notifiche
    const prenotazioneCorrente = await daoPrenotazione.getPrenotazioneById(id);

    if (!prenotazioneCorrente) {
      return res.status(404).json({ error: "Prenotazione non trovata" });
    }

    // Solo il proprietario o l'admin possono modificarla
    if (!isAdmin && String(prenotazioneCorrente.utente_id) !== String(req.user.id)) {
      return res.status(403).json({ error: "Non puoi modificare questa prenotazione" });
    }
    // Solo l'admin può assegnarla a un altro utente
    const utente_id = isAdmin && req.body.utente_id ? req.body.utente_id : prenotazioneCorrente.utente_id;

    // Determina se cambiare lo stato
    let nuovoStato = prenotazioneCorrente.stato;

    // Se l'utente (non admin) modifica una prenotazione confermata, riporta in attesa
    if (
      !isAdmin &&
      !modified_by_admin &&
      prenotazioneCorrente.stato === "confermata"
    ) {
      nuovoStato = "in_attesa";
      console.log(
        `[UPDATE PRENOTAZIONE] User modifica prenotazione confermata: stato cambiato da 'confermata' a 'in_attesa'`
      );
    }

    // Admin non cambia mai lo stato automaticamente
    if (isAdmin || modified_by_admin) {
      console.log(
        `[UPDATE PRENOTAZIONE] Admin modifica: stato rimane '${nuovoStato}'`
      );
    }

    // Aggiorna prenotazione
    const result = await daoPrenotazione.updatePrenotazione(id, {
      campo_id,
      utente_id,
      squadra_id,
      data_prenotazione,
      ora_inizio,
      ora_fine,
      tipo_attivita,
      note,
      telefono,
      codice_fiscale,
      tipo_documento,
      numero_documento,
    });

    // Se lo stato è cambiato (user ha modificato), aggiorna anche lo stato
    if (nuovoStato !== prenotazioneCorrente.stato) {
      await daoPrenotazione.updateStatoPrenotazione(id, nuovoStato, null);
    }

    // Invia notifiche
    try {
      const campo = await daoCampi.getCampoById(campo_id);
      const campoNome = campo ? campo.nome : `Campo ${campo_id}`;
      const dataFormatted = new Date(data_prenotazione).toLocaleDateString(
        "it-IT"
      );
      const oraInfo = `${ora_inizio} - ${ora_fine}`;

      if (isAdmin || modified_by_admin) {
        // Admin ha modificato: notifica utente
        await notifications.queueNotificationForUsers([utente_id], {
          title: "✏️ Prenotazione Modificata",
          body: `L'amministratore ha modificato la tua prenotazione: ${campoNome} - ${dataFormatted} ${oraInfo}`,
          icon: "/assets/images/Logo.png",
          url: "/users/mie-prenotazioni",
          tag: `prenotazione-${id}-modified-admin`,
          requireInteraction: true,
        });
        console.log(
          `[PUSH] Notifica modifica admin inviata a utente ${utente_id}`
        );
      } else {
        // User ha modificato: notifica admin che serve nuova approvazione
        await notifications.queueNotificationForAdmins({
          title: "🔄 Prenotazione Modificata - Richiesta Approvazione",
          body: `Utente ha modificato prenotazione (torna in attesa): ${campoNome} - ${dataFormatted} ${oraInfo}`,
          icon: "/assets/images/Logo.png",
          url: "/admin/prenotazioni",
          tag: `prenotazione-${id}-modified-user`,
          requireInteraction: true,
        });
        console.log(
          `[PUSH] Notifica modifica user inviata agli admin (richiesta approvazione)`
        );

        // Notifica anche l'utente che la prenotazione è tornata in attesa
        await notifications.queueNotificationForUsers([utente_id], {
          title: "⏳ Prenotazione In Attesa di Approvazione",
          body: `La tua modifica è stata salvata. La prenotazione è tornata in attesa di conferma: ${campoNome} - ${dataFormatted} ${oraInfo}`,
          icon: "/assets/images/Logo.png",
          url: "/users/mie-prenotazioni",
          tag: `prenotazione-${id}-modified-user-confirm`,
        });
        console.log(
          `[PUSH] Notifica conferma modifica inviata a utente ${utente_id}`
        );
      }
    } catch (pushErr) {
      console.error(
        "[PUSH] Errore invio notifiche modifica prenotazione:",
        pushErr
      );
    }

    res.json({ ...result, stato: nuovoStato });
  } catch (err) {
    // 23P01: vincolo prenotazioni_no_overlap
    if (err.code === "23P01") {
      return res.status(409).json({ error: "Il campo è già prenotato in questo orario" });
    }
    console.error("[UPDATE PRENOTAZIONE] Errore:", err);
    res.status(500).json({ error: err.message });
  }
});

// Elimina la propria prenotazione, oppure qualsiasi se si gestiscono i campi.
const isOwnerOrCanManageCampi = async (req, res, next) => {
  try {
    const prenotazione = await daoPrenotazione.getPrenotazioneById(req.params.id);
    if (!prenotazione) {
      return res.status(404).json({ error: "Prenotazione non trovata" });
    }
    req.prenotazione = prenotazione;
    if (String(prenotazione.utente_id) === String(req.user.id)) return next();
    return canManageCampi(req, res, next);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// 7. Elimina prenotazione (id numerico): finisce nel cestino dell'admin
// Se la prenotazione è attiva o confermata, deve prima essere annullata
router.delete("/prenotazioni/:id(\\d+)", isLoggedIn, isOwnerOrCanManageCampi, async (req, res) => {
  const id = req.params.id;
  try {
    const prenotazione = req.prenotazione;

    // Se la prenotazione è attiva (in_attesa o confermata), deve prima essere annullata
    if (
      prenotazione.stato === "in_attesa" ||
      prenotazione.stato === "confermata"
    ) {
      // Determina chi sta annullando
      const isAdmin = req.user && req.user.tipo_utente_id === 1;
      const annullata_da = isAdmin ? "admin" : "user";

      console.log(
        `[DELETE PRENOTAZIONE] Prenotazione ${id} attiva, annullamento automatico da ${annullata_da}`
      );

      // Annulla prima di eliminare
      await daoPrenotazione.updateStatoPrenotazione(
        id,
        "annullata",
        annullata_da
      );

      // Invia notifiche di annullamento
      try {
        const campo = await daoCampi.getCampoById(prenotazione.campo_id);
        const campoNome = campo ? campo.nome : `Campo ${prenotazione.campo_id}`;
        const dataFormatted = new Date(
          prenotazione.data_prenotazione
        ).toLocaleDateString("it-IT");
        const oraInfo = `${prenotazione.ora_inizio} - ${prenotazione.ora_fine}`;

        if (annullata_da === "admin") {
          // Admin ha annullato: notifica utente
          await notifications.queueNotificationForUsers(
            [prenotazione.utente_id],
            {
              title: "❌ Prenotazione Annullata ed Eliminata",
              body: `L'amministratore ha annullato ed eliminato: ${campoNome} - ${dataFormatted} ${oraInfo}`,
              icon: "/assets/images/Logo.png",
              url: "/users/mie-prenotazioni",
              tag: `prenotazione-${id}-deleted-admin`,
            }
          );
        } else {
          // Utente ha annullato: notifica admin
          await notifications.queueNotificationForAdmins({
            title: "❌ Prenotazione Annullata ed Eliminata",
            body: `Utente ha annullato ed eliminato: ${campoNome} - ${dataFormatted} ${oraInfo}`,
            icon: "/assets/images/Logo.png",
            url: "/admin/prenotazioni",
            tag: `prenotazione-${id}-deleted-user`,
          });
        }

        console.log(`[PUSH] Notifiche annullamento+eliminazione inviate`);
      } catch (pushErr) {
        console.error("[PUSH] Errore invio notifica annullamento:", pushErr);
      }
    }

    // Ora elimina la prenotazione
    const result = await daoPrenotazione.deletePrenotazione(id, req.user.id);
    console.log(
      `[DELETE PRENOTAZIONE] Prenotazione ${id} spostata nel cestino`
    );
    res.json({
      ...result,
      annullata:
        prenotazione.stato === "in_attesa" ||
        prenotazione.stato === "confermata",
    });
  } catch (err) {
    console.error("[DELETE PRENOTAZIONE] Errore:", err);
    res.status(500).json({ error: err.message });
  }
});

// 8. Controlla e aggiorna scadute
router.post("/prenotazioni/check-scadute", isLoggedIn, canManageCampi, async (req, res) => {
  try {
    const result = await daoPrenotazione.checkAndUpdateScadute();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 9. Elimina tutte le scadute
router.delete("/prenotazioni/scadute", isLoggedIn, canManageCampi, async (req, res) => {
  try {
    console.error(
      "[route prenotazioni] DELETE /prenotazioni/scadute invoked (route PID:",
      process.pid,
      ")"
    );

    // helper to run db.get with Promise
    const getCount = (sql) =>
      new Promise((resolve, reject) => {
        db.get(sql, [], (err, row) => {
          if (err) return reject(err);
          resolve((row && row.cnt) || 0);
        });
      });

    const before = await getCount(
      "SELECT COUNT(*) as cnt FROM PRENOTAZIONI WHERE stato = 'scaduta'"
    );
    console.error(
      `[route:${process.pid}] count scadute before route action: ${before}`
    );

    // Ensure scadute are marked first
    try {
      await daoPrenotazione.checkAndUpdateScadute();
    } catch (e) {
      console.error("[route] checkAndUpdateScadute error", e);
    }

    // Call DAO deletion (DAO logs internal before/after)
    let result;
    try {
      result = await daoPrenotazione.deleteScadute();
    } catch (e) {
      console.error("[route] dao.deleteScadute error", e);
      return res.status(500).json({ success: false, error: e.message });
    }

    console.error(
      `[route:${process.pid}] dao.deleteScadute returned: ${JSON.stringify(
        result
      )}`
    );

    const after = await getCount(
      "SELECT COUNT(*) as cnt FROM PRENOTAZIONI WHERE stato = 'scaduta'"
    );
    console.error(
      `[route:${process.pid}] count scadute after dao action: ${after}`
    );

    const count = result && (result.deleted || result.changes || 0);
    return res.json({
      success: !!(result && result.success),
      deleted: count,
      changes: count,
      before,
      after,
    });
  } catch (err) {
    console.error(
      "[route prenotazioni] Error in DELETE /prenotazioni/scadute:",
      err
    );
    res.status(500).json({ error: err.message });
  }
});

// 10. Ottieni prenotazioni per utente
router.get("/user/:userId", isLoggedIn, isSelfOrCanManageCampi, async (req, res) => {
  const userId = req.params.userId;
  try {
    const prenotazioni = await daoPrenotazione.getPrenotazioniByUserId(userId);
    res.json(prenotazioni);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DEBUG route (temporary) - list all prenotazioni
router.get("/prenotazioni/debug-list", isLoggedIn, isAdmin, async (req, res) => {
  db.all(
    `SELECT id, campo_id, data_prenotazione, ora_inizio, ora_fine, stato FROM PRENOTAZIONI ORDER BY id DESC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows || []);
    }
  );
});

// 11. Accetta automaticamente prenotazioni in attesa da più di 3 giorni
router.post("/prenotazioni/auto-accept", isLoggedIn, canManageCampi, async (req, res) => {
  try {
    const result = await daoPrenotazione.autoAcceptPendingBookings();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 12. Esporta report prenotazioni in Excel
router.get("/export-report", isLoggedIn, isAdmin, validateExportReport, async (req, res) => {
  const { dataInizio, dataFine, campo, stato } = req.query;

  try {
    const ExcelJS = require("exceljs");

    // Build query
    let query = `
            SELECT 
                p.id,
                p.data_prenotazione as data,
                p.ora_inizio,
                p.ora_fine,
                p.stato,
                p.telefono,
                p.tipo_documento,
                p.codice_fiscale,
                p.numero_documento,
                p.note,
                p.created_at,
                c.nome as campo_nome,
                u.nome as utente_nome,
                u.cognome as utente_cognome,
                u.email as utente_email
            FROM PRENOTAZIONI p
            JOIN CAMPI c ON p.campo_id = c.id
            LEFT JOIN UTENTI u ON p.utente_id = u.id
            WHERE p.data_prenotazione >= $1 
            AND p.data_prenotazione <= $2
        `;

    const params = [dataInizio, dataFine];
    let paramIndex = 3;

    if (campo) {
      query += ` AND p.campo_id = $${paramIndex}`;
      params.push(campo);
      paramIndex++;
    }

    if (stato) {
      query += ` AND p.stato = $${paramIndex}`;
      params.push(stato);
      paramIndex++;
    }

    query += ` ORDER BY p.data_prenotazione, p.ora_inizio`;

    const result = await db.query(query, params);
    const prenotazioni = result.rows;

    // Create workbook
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Prenotazioni");

    // Set properties
    workbook.creator = "Borgo Vercelli";
    workbook.created = new Date();

    // Define columns
    worksheet.columns = [
      { header: "ID", key: "id", width: 8 },
      { header: "Data", key: "data", width: 12 },
      { header: "Ora Inizio", key: "ora_inizio", width: 12 },
      { header: "Ora Fine", key: "ora_fine", width: 12 },
      { header: "Campo", key: "campo_nome", width: 20 },
      { header: "Stato", key: "stato", width: 15 },
      { header: "Utente Nome", key: "utente_nome", width: 18 },
      { header: "Utente Cognome", key: "utente_cognome", width: 18 },
      { header: "Email", key: "utente_email", width: 25 },
      { header: "Telefono", key: "telefono", width: 15 },
      { header: "Tipo Documento", key: "tipo_documento", width: 15 },
      { header: "Codice Fiscale", key: "codice_fiscale", width: 18 },
      { header: "N. Documento", key: "numero_documento", width: 18 },
      { header: "Note", key: "note", width: 30 },
      { header: "Data Creazione", key: "created_at", width: 20 },
    ];

    // Style header
    worksheet.getRow(1).font = { bold: true, size: 12 };
    worksheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF4472C4" },
    };
    worksheet.getRow(1).font.color = { argb: "FFFFFFFF" };
    worksheet.getRow(1).alignment = {
      vertical: "middle",
      horizontal: "center",
    };
    worksheet.getRow(1).height = 25;

    // Add data
    prenotazioni.forEach((p) => {
      const row = worksheet.addRow({
        id: p.id,
        data: p.data ? new Date(p.data).toLocaleDateString("it-IT") : "",
        ora_inizio: p.ora_inizio,
        ora_fine: p.ora_fine,
        campo_nome: p.campo_nome,
        stato: p.stato,
        utente_nome: p.utente_nome || "",
        utente_cognome: p.utente_cognome || "",
        utente_email: p.utente_email || "",
        telefono: p.telefono || "",
        tipo_documento: p.tipo_documento || "",
        codice_fiscale: p.codice_fiscale || "",
        numero_documento: p.numero_documento || "",
        note: p.note || "",
        created_at: p.created_at
          ? new Date(p.created_at).toLocaleString("it-IT")
          : "",
      });

      // Color code by status
      const statoColors = {
        confermata: "FFC6EFCE",
        in_attesa: "FFFFD966",
        annullata: "FFFFC7CE",
      };

      if (statoColors[p.stato]) {
        row.getCell("stato").fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: statoColors[p.stato] },
        };
      }
    });

    // Add borders
    worksheet.eachRow((row, rowNumber) => {
      row.eachCell((cell) => {
        cell.border = {
          top: { style: "thin" },
          left: { style: "thin" },
          bottom: { style: "thin" },
          right: { style: "thin" },
        };
      });
    });

    // Add summary at the bottom
    const summaryRow = worksheet.addRow([]);
    summaryRow.height = 5;

    const totalRow = worksheet.addRow([
      "TOTALE PRENOTAZIONI:",
      prenotazioni.length,
    ]);
    totalRow.font = { bold: true, size: 12 };
    totalRow.getCell(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE7E6E6" },
    };

    // Count by status
    const confermateCount = prenotazioni.filter(
      (p) => p.stato === "confermata"
    ).length;
    const attesaCount = prenotazioni.filter(
      (p) => p.stato === "in_attesa"
    ).length;
    const annullateCount = prenotazioni.filter(
      (p) => p.stato === "annullata"
    ).length;

    worksheet.addRow(["Confermate:", confermateCount]);
    worksheet.addRow(["In Attesa:", attesaCount]);
    worksheet.addRow(["Annullate:", annullateCount]);

    // Set response headers
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=Report_Prenotazioni_${dataInizio}_${dataFine}.xlsx`
    );

    // Write to response
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error("Errore generazione report:", err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
