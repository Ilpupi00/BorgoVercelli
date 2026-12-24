"use strict";

const express = require("express");
const router = express.Router();
const passport = require("passport");
const getLoggedUser = require("../../core/middlewares/getUser");
const { generateToken, versioneSessione } = require("../../core/middlewares/jwt");
const crypto = require("crypto");
const { body } = require("express-validator");
const { redisClient } = require("../../core/config/redis");
const { handleValidation } = require("../../core/middlewares/validators");
const userDao = require("../../features/users/services/dao-user");
const dueFattori = require("../../features/users/services/due-fattori");
const { registraEvento, registraTentativo } = require("../../features/users/services/accessi");

// Login
router.post("/session", (req, res, next) => {
  passport.authenticate("local", (err, user, info) => {
    if (err) return next(err);
    if (!user) {
      registraTentativo(req.body.email, req);
      return res.status(401).json({ error: info?.message || "Login fallito" });
    }

    // Verifica stato utente prima del login
    if (user.isBannato && user.isBannato()) {
      return res.status(403).json({
        error: "Account bannato",
        type: "banned",
        message:
          "Il tuo account è stato bannato permanentemente. Contatta l'amministrazione per maggiori informazioni.",
      });
    }

    if (user.isSospeso && user.isSospeso()) {
      // Recupera dettagli sospensione dalla tabella dedicata
      const daoSospensioni = require("../../features/users/services/dao-sospensioni");
      return daoSospensioni.getByUtenteId(user.id).then((sospensione) => {
        // Verifica se la sospensione è scaduta
        if (sospensione && sospensione.data_fine && new Date(sospensione.data_fine) < new Date()) {
          // Sospensione scaduta, riattiva automaticamente
          daoSospensioni.revocaSospensioneBan(user.id).catch((err) => {
            console.error("Errore riattivazione automatica:", err);
          });
          // Continua con il login
          return doLogin(req, res, next, user);
        } else {
          const moment = require("moment");
          const dataFine = sospensione && sospensione.data_fine
            ? moment(sospensione.data_fine).format("DD/MM/YYYY HH:mm")
            : "Non specificato";
          return res.status(403).json({
            error: "Account sospeso",
            type: "suspended",
            message: `Il tuo account è temporaneamente sospeso fino al ${dataFine}. Motivo: ${
              (sospensione && sospensione.motivo) || "Non specificato"
            }`,
            dataFine: dataFine,
            motivo: (sospensione && sospensione.motivo) || "Non specificato",
          });
        }
      }).catch((err) => {
        console.error("Errore recupero sospensione:", err);
        return doLogin(req, res, next, user);
      });
    }

    doLogin(req, res, next, user);
  })(req, res, next);
});

/**
 * Password giusta: se l'utente ha la verifica in due passaggi l'accesso resta in attesa
 * del codice, altrimenti si completa subito
 */
async function doLogin(req, res, next, user) {
  try {
    if (await dueFattori.mettiInAttesa(req, user, "Password", !!req.body.remember)) {
      return res.status(401).json({ type: "2fa", error: "Inserisci il codice della verifica in due passaggi" });
    }
  } catch (err) {
    return next(err);
  }
  completaLogin(req, res, next, user, "Password", req.body.remember);
}

/** Secondo passaggio, dopo la password o dopo Google/Facebook/Apple */
router.post(
  "/session/2fa",
  body("codice").isString().trim().isLength({ min: 6, max: 20 }).withMessage("Codice non valido"),
  handleValidation,
  async (req, res, next) => {
    try {
      const attesa = req.session?.accesso2fa;
      const user = attesa && attesa.scade > Date.now() ? await userDao.getUserById(attesa.id) : null;
      if (!user || user.isBannato() || attesa.v !== versioneSessione(user)) {
        return res.status(401).json({ type: "ricomincia", error: "Tempo scaduto. Accedi di nuovo." });
      }
      const esito = await dueFattori.verifica(user.id, req.body.codice);
      if (esito !== "ok") {
        registraEvento(user.id, req, "codice_errato", attesa.metodo);
        return res.status(esito === "bloccato" ? 429 : 401).json({ error: dueFattori.MESSAGGI[esito] });
      }
      completaLogin(req, res, next, user, attesa.metodo, attesa.ricordami);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Helper: esegue il login effettivo dell'utente (dopo tutti i controlli)
 */
function completaLogin(req, res, next, user, metodo, ricordami) {
  req.metodoAccesso = metodo;
  if (ricordami) req.idRicordami = crypto.randomUUID();
  req.logIn(user, async (err) => {
      if (err) return next(err);

      // Log sessione salvata in Redis
      console.log(
        `[SESSION] 📝 Sessione creata per utente ${user.id} (${user.email})`
      );
      console.log(`[SESSION] 💾 Salvata in Redis con TTL: 7 giorni`);

      // Se l'utente ha selezionato "Ricordami", genera un JWT token
      if (ricordami) {
        const token = generateToken(user, req.idRicordami);
        // Imposta il cookie con il token JWT (valido 7 giorni)
        res.cookie("rememberToken", token, {
          maxAge: 7 * 24 * 60 * 60 * 1000, // 7 giorni
          httpOnly: true,
          secure: process.env.NODE_ENV === "production", // Solo HTTPS in produzione
          sameSite: "lax",
        });
      }

      // Controlla se l'utente ha già una subscription attiva
      let hasSubscription = false;
      try {
        const pushService = require("../services/webpush");
        const subscriptions = await pushService.loadSubscriptions();
        hasSubscription = Array.isArray(subscriptions) && subscriptions.some(
          (s) => String(s.userId) === String(user.id)
        );
      } catch (subErr) {
        console.error("[LOGIN] Errore verifica subscription:", subErr);
      }

      const sendLoginResponse = () =>
        res.status(200).json({
          message: "Login effettuato",
          showNotificationPrompt: !hasSubscription,
          tipo_utente_id: user.tipo_utente_id,
          isAdmin: user.tipo_utente_id === 1,
        });

      // Salva esplicitamente la sessione in Redis prima di rispondere al client,
      // evitando race condition sul redirect immediato verso /admin o /homepage
      if (req.session && typeof req.session.save === "function") {
        req.session.save((saveErr) => {
          if (saveErr) {
            console.error("[SESSION] ❌ Errore salvataggio sessione in Redis:", saveErr);
            return next(saveErr);
          }
          return sendLoginResponse();
        });
      } else {
        return sendLoginResponse();
      }
  });
}

// Logout
router.delete("/session", (req, res, next) => {
  const userId = req.user?.id || "unknown";

  req.logout(function (err) {
    if (err) return next(err);

    // Log sessione cancellata da Redis
    console.log(`[SESSION] 📝 Sessione cancellata per utente ${userId}`);
    console.log(`[SESSION] 🗑️  Rimossa da Redis`);

    // Rimuovi il token JWT se presente
    res.clearCookie("rememberToken");
    res.status(200).json({ message: "Logout effettuato" });
  });
});

// Rotta GET per evitare "Cannot GET /session"
router.get("/session", (req, res) => {
  res.status(405).json({ error: "Metodo non consentito" });
});

router.get("/session/user", getLoggedUser);

/**
 * Endpoint per ottenere statistiche sessioni Redis
 * Usato per debugging e monitoraggio
 * Requires: admin role
 */
router.get("/session/stats/redis", async (req, res) => {
  try {
    // Solo admin può accedere
    if (!req.user || !req.user.isAdmin) {
      return res.status(403).json({ error: "Non autorizzato" });
    }

    // Ottieni tutte le sessioni da Redis
    const sessionKeys = await redisClient.keys("sess:*");

    console.log(`[SESSION] 📊 Richiesta statistiche sessioni Redis`);
    console.log(`[SESSION] 📊 Sessioni attive: ${sessionKeys.length}`);

    // Leggi le sessioni
    const sessions = [];
    for (const key of sessionKeys) {
      try {
        const sessionData = await redisClient.get(key);
        if (sessionData) {
          const parsed = JSON.parse(sessionData);
          sessions.push({
            id: key.replace("sess:", ""),
            userId: parsed.passport?.user?.id || null,
            createdAt:
              new Date(parsed.cookie?.originalMaxAge).toISOString() || null,
          });
        }
      } catch (e) {
        console.error(
          `[SESSION] ❌ Errore parsing sessione ${key}:`,
          e.message
        );
      }
    }

    return res.status(200).json({
      success: true,
      totalSessions: sessionKeys.length,
      sessions: sessions,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error(
      "[SESSION] ❌ Errore recupero statistiche Redis:",
      error.message
    );
    return res.status(500).json({
      error: "Errore recupero statistiche sessioni",
      message: error.message,
    });
  }
});

/**
 * Endpoint per cancellare tutte le sessioni Redis
 * Usato per logout forzato di tutti gli utenti
 * Requires: admin role
 */
router.delete("/session/admin/clear-all", async (req, res) => {
  try {
    // Solo admin può accedere
    if (!req.user || !req.user.isAdmin) {
      return res.status(403).json({ error: "Non autorizzato" });
    }

    // Ottieni tutte le sessioni
    const sessionKeys = await redisClient.keys("sess:*");

    if (sessionKeys.length === 0) {
      return res.status(200).json({
        success: true,
        message: "Nessuna sessione da cancellare",
        clearedSessions: 0,
      });
    }

    // Cancella tutte le sessioni
    for (const key of sessionKeys) {
      await redisClient.del(key);
    }

    console.log(
      `[SESSION] 🗑️  Tutte le sessioni Redis cancellate (${sessionKeys.length} sessioni)`
    );

    return res.status(200).json({
      success: true,
      message: "Tutte le sessioni sono state cancellate",
      clearedSessions: sessionKeys.length,
    });
  } catch (error) {
    console.error(
      "[SESSION] ❌ Errore cancellazione sessioni Redis:",
      error.message
    );
    return res.status(500).json({
      error: "Errore cancellazione sessioni",
      message: error.message,
    });
  }
});

module.exports = router;
