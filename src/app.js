/**
 * @fileoverview File principale dell'applicazione Express
 * @description Configura l'applicazione Express, middleware, autenticazione Passport,
 * sessioni, route e gestione errori. Entry point per tutte le richieste HTTP.
 */

"use strict";

// Carica variabili d'ambiente dal file .env
require("dotenv").config();

// ==================== IMPORT MODULI ====================
// Moduli Express e middleware
const express = require("express");
const morgan = require("morgan"); // Logger HTTP
const path = require("path");
const methodOverride = require("method-override"); // Supporto per metodi HTTP PUT/DELETE
const cookieParser = require("cookie-parser");
let helmet;
try {
  helmet = require("helmet"); // Security headers
} catch (e) {
  console.warn("[APP] Modulo 'helmet' non trovato nei node_modules correnti. Verrà ignorato fino al prossimo rebuild.");
}
const rateLimit = require("express-rate-limit"); // Rate limiting

// Autenticazione e utenti
const userDao = require("./features/users/services/dao-user");
const passport = require("passport");
const LocalStrategy = require("passport-local").Strategy;
const session = require("express-session");

// Redis per sessioni e notifiche
const { RedisStore } = require("connect-redis");
const { redisClient, initRedis } = require("./core/config/redis");

// ==================== IMPORT ROUTE ====================
// Route condivise
const routes = require("./shared/routes/index");
const routesSession = require("./shared/routes/session");
const routesSendEmail = require("./shared/routes/email");
const routesSitemap = require("./shared/routes/sitemap");
const routesPagineForm = require("./shared/routes/pagine-form");
const routesPush = require("./shared/routes/push");

// Worker notifiche push integrato
const notificationsWorker = require("./server/workers/notifications-worker");

// Route features
const routesNotizie = require("./features/notizie/routes/notizie");
const routesEventi = require("./features/eventi/routes/eventi");
const routesRegistrazione = require("./features/auth/routes/login_register");
const routesOAuth = require("./features/auth/routes/oauth");
const routesRecensioni = require("./features/recensioni/routes/recensioni");
const routesSquadre = require("./features/squadre/routes/squadre");
const routesAreaSquadra = require("./features/squadre/routes/area-squadra");
const routesCalendario = require("./features/squadre/routes/calendario");
const routesTornei = require("./features/tornei/routes/tornei");
const routesRevisione = require("./features/revisione/routes/revisione");
const { inAttesa } = require("./features/revisione/services/revisione");
const routesBadge = require("./features/badge/routes/badge");
const routesOperazioni = require("./features/admin/routes/operazioni");
const routesGalleria = require("./features/galleria/routes/galleria");
const routesPrenotazione = require("./features/prenotazioni/routes/prenotazione");
const routesCalendarioCampi = require("./features/prenotazioni/routes/calendario-campi");
const routesAdmin = require("./features/admin/routes/admin");
const routesCampionati = require("./features/campionati/routes/campionati");
const routesUsers = require("./features/users/routes/users");
const routesChangelog = require("./features/changelog/routes/changelog");

// Route temi
const routesAdminTema = require("./features/admin/routes/admin-tema");
const routesApiTemaUser = require("./features/users/routes/api-tema-user");
const routesSicurezza = require("./features/users/routes/sicurezza");

// ==================== CONFIGURAZIONE PASSPORT ====================
/**
 * Strategia locale di Passport per autenticazione email/password
 * Utilizza il DAO utenti per verificare le credenziali
 */
passport.use(
  new LocalStrategy(
    { usernameField: "email", passwordField: "password" },
    function (email, password, done) {
      userDao
        .getUser(email, password)
        .then((user) => {
          if (user) return done(null, user);
          else return done(null, false, { message: "Invalid credentials" });
        })
        .catch((err) =>
          done(null, false, { message: err.error || "Login fallito" }),
        );
    },
  ),
);

/**
 * Serializza l'utente nella sessione: ID e versione, che cambia con la password.
 * Una sessione con versione diversa (o senza, se precedente) non vale più.
 */
const { versioneSessione } = require("./core/middlewares/jwt");
const { apriSessione } = require("./features/users/services/accessi");
const { limitaSessione } = require("./features/users/services/due-fattori");
passport.serializeUser(function (req, user, done) {
  limitaSessione(req, user)
    .then(() => apriSessione(req, user))
    .then(() => done(null, { id: user.id, v: versioneSessione(user) }), done);
});

/**
 * Deserializza l'utente dalla sessione (recupera l'oggetto completo)
 */
passport.deserializeUser(function (sessione, done) {
  if (!sessione?.id) return done(null, false);
  userDao
    .getUserById(sessione.id)
    .then((user) => {
      done(null, sessione.v === versioneSessione(user) ? user : false);
    })
    .catch((err) => {
      // Utente eliminato con sessione ancora aperta: torna anonimo invece di dare 500
      if (err && err.error === "User not found") return done(null, false);
      console.error("[PASSPORT] Errore deserializeUser:", err);
      done(err, null);
    });
});

// Inizializza strategie OAuth (Google, Facebook)
const { initOAuth } = require("./core/config/passport-oauth");
initOAuth();

// ==================== CREAZIONE APP EXPRESS ====================
const app = express();

// ==================== SECURITY HEADERS (Helmet) ====================
/**
 * Helmet aggiunge header HTTP di sicurezza:
 * - X-Frame-Options: SAMEORIGIN (anti-clickjacking)
 * - X-Content-Type-Options: nosniff
 * - Referrer-Policy: strict-origin-when-cross-origin
 * - X-XSS-Protection (legacy browsers)
 * - Strict-Transport-Security (HSTS) in produzione
 */
// CSP abilitato con direttive permissive ma sicure.
// Permette Quill editor, Chart.js, CDN Google Fonts, e foto OAuth proxy-ate localmente.
// Nessun 'unsafe-eval'; 'unsafe-inline' per script è limitato allo stretto necessario
// (Quill e altri library di terze parti richiedono stili inline).
// NOTA: se aggiungi nuovi CDN, aggiorna questa policy di conseguenza.
if (helmet) {
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          "default-src": ["'self'"],
          "script-src": [
            "'self'",
            "'unsafe-inline'",          // Richiesto da Quill e snippet inline legacy
            "https://cdn.jsdelivr.net",
            "https://cdnjs.cloudflare.com",
            "https://code.jquery.com",
            "https://cdn.datatables.net",
            "https://unpkg.com",
            "https://challenges.cloudflare.com", // Cloudflare Turnstile (captcha prenotazioni)
          ],
          "style-src": [
            "'self'",
            "'unsafe-inline'",          // Richiesto da Quill e stili dinamici
            "https://fonts.googleapis.com",
            "https://cdn.jsdelivr.net",
            "https://cdnjs.cloudflare.com",
            "https://cdn.datatables.net",
          ],
          "font-src": [
            "'self'",
            "https://cdn.jsdelivr.net",      // Richiesto da bootstrap-icons (.woff, .woff2)
            "https://fonts.gstatic.com",
            "https://cdnjs.cloudflare.com",
            "data:",
          ],
          "img-src": [
            "'self'",
            "data:",
            "blob:",
            "https:",                   // Le foto OAuth vengono proxiate localmente
          ],
          // shortcut: le view usano ~85 handler inline (onclick, onerror, onsubmit) che helmet
          // bloccherebbe con script-src-attr 'none'. Non indebolisce la policy perché script-src
          // ha già 'unsafe-inline'. Da togliere quando gli handler passano ad addEventListener.
          "script-src-attr": ["'unsafe-inline'"],
          "connect-src": ["'self'"],
          "media-src":   ["'self'", "blob:"],
          "object-src":  ["'none'"],
          "frame-src":   ["https://challenges.cloudflare.com"], // iframe di Turnstile
          "base-uri":    ["'self'"],
          "form-action": ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false, // Disabilitato per compatibilità con risorse esterne (immagini OAuth, ecc.)
    })
  );
}

// ==================== RATE LIMITING ====================
/**
 * Rate limiting su endpoint sensibili per prevenire brute-force e abusi
 */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minuti
  max: 20, // max 20 tentativi per finestra
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Troppi tentativi. Riprova tra 15 minuti." },
  // Rate limiting sempre attivo, anche in development, per evitare brute-force accidentali
});

const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 ora
  max: 10, // max 10 richieste per ora
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Troppi tentativi di reset password. Riprova tra un'ora." },
});

// Mantieni limitata la fiducia globale ai proxy loopback per non fidarti degli IP
// inoltrati da client esterni. Railway fornisce X-Forwarded-Proto all'edge;
// la sessione lo usa separatamente per impostare il cookie Secure.
app.set("trust proxy", "loopback");

// ==================== ROUTE PRINCIPALE ====================
/**
 * Redirect dalla root alla homepage
 */
app.get("/", (req, res) => {
  res.redirect("/homepage");
});

// Configura i middleware
app.use(express.json({ limit: "10mb" }));
// I link di reset, verifica e annullamento contengono un token: non deve finire nei log
morgan.token("url", (req) =>
  (req.originalUrl || req.url).replace(/(\/(?:reset-password|verifica|annulla)\/)[^/?]+/g, "$1***"),
);
app.use(morgan("tiny"));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(cookieParser());
app.use(
  methodOverride(function (req, res) {
    if (req.body && typeof req.body === "object" && "_method" in req.body) {
      var method = req.body._method;
      delete req.body._method;
      return method;
    }
  }),
);

// ==================== CONFIGURAZIONE MIDDLEWARE ====================

/**
 * Gestione del favicon
 * Serve il logo come favicon per evitare 404 nella console del browser
 */
app.get("/favicon.ico", function (req, res) {
  res.sendFile(path.join(__dirname, "public", "assets", "images", "app", "favicon-64.png"), { maxAge: "7d" });
});

// Legacy/default image fallbacks: always serve Campo.png for old default image paths
app.get(
  [
    "/images/default-news.jpg",
    "/assets/images/default-news.jpg",
    "/images/default-event.jpg",
    "/assets/images/default-event.jpg",
  ],
  function (req, res) {
    return res.sendFile(
      path.join(__dirname, "public", "assets", "images", "Campo.png"),
    );
  },
);

// File caricati dagli utenti: se uno viene aperto come pagina non può eseguire nulla
app.use(["/uploads", "/src/public/uploads"], (req, res, next) => {
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader("X-Content-Type-Options", "nosniff");
  next();
});

/**
 * Serve i file statici dalla cartella "public"
 * Include immagini, CSS, JavaScript lato client
 */
// Stemma e foto del campo sono in ogni pagina: a chi legge il formato webp si manda la copia leggera.
// Email e browser vecchi continuano a ricevere il png.
app.get(/^(?:\/assets)?\/images\/(Logo|Campo)\.png$/, (req, res, next) => {
  res.vary("Accept");
  if (!/image\/webp/.test(req.headers.accept || "")) return next();
  res.sendFile(path.join(__dirname, "public", "assets", "images", `${req.params[0]}.webp`), { maxAge: "7d" });
});

/**
 * Quanto il browser può tenere un file senza richiederlo: 30 giorni se l'indirizzo ha la versione (?v=),
 * 7 giorni per font e immagini del sito. Gli altri (service worker, script senza versione) si ricontrollano sempre.
 */
const cacheStatici = {
  setHeaders(res, file) {
    if (/[?&]v=[\w.]+/.test(res.req.originalUrl)) res.setHeader("Cache-Control", "public, max-age=2592000");
    else if (/[\\/]assets[\\/](?:fonts|images)[\\/]/.test(file)) res.setHeader("Cache-Control", "public, max-age=604800");
  },
};
app.use(express.static(path.join(__dirname, "public"), cacheStatici));
// Support legacy and shorthand image URLs: serve /images/* from public/assets/images
// This makes URLs like /images/default-news.jpg resolve to src/public/assets/images/default-news.jpg
app.use(
  "/images",
  express.static(path.join(__dirname, "public", "assets", "images"), cacheStatici),
);

// ==================== CONFIGURAZIONE SESSIONI ====================

/**
 * Configura sessione Express con Redis Store
 * - store: RedisStore per persistenza sessioni in Redis
 * - secret: chiave per firmare il cookie di sessione
 * - resave: non salva sessione se non modificata
 * - saveUninitialized: non salva sessioni vuote non autenticate
 * - cookie: secure: false in sviluppo, true in production con HTTPS
 */
// Blocca avvio se SESSION_SECRET non è impostato in produzione
if (process.env.NODE_ENV === "production" && !process.env.SESSION_SECRET) {
  throw new Error("[SECURITY] SESSION_SECRET non impostata: configura la variabile d'ambiente SESSION_SECRET in produzione.");
}
app.use(
  session({
    store: new RedisStore({ client: redisClient }),
    secret:
      process.env.SESSION_SECRET || "dev-only-secret-change-in-production",
    proxy: process.env.NODE_ENV === "production",
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: process.env.NODE_ENV === "production", // true solo con HTTPS
      httpOnly: true,
      maxAge: 1000 * 60 * 60 * 24 * 7, // 7 giorni
      sameSite: "lax",
    },
  }),
);

/**
 * Inizializza Passport per autenticazione
 * Gestisce login/logout e persistenza utente in sessione
 */
app.use(passport.initialize());
app.use(passport.session());

// Normalize req.user so routes can rely on consistent role fields
const normalizeUser = require("./core/middlewares/normalizeUser");
app.use(normalizeUser);

// Middleware Sistema Temi
const { loadTema } = require("./core/middlewares/middleware-tema");
app.use(loadTema);

// Stile delle feste (Natale, Pasqua, tricolore) sopra il tema: res.locals.festa
const { caricaFesta } = require("./shared/utils/festa-stagionale");
app.use(caricaFesta);

// Helper EJS globale: genera l'attributo data-theme="..." per il tag <html>
// Uso: <html lang="it" <%- htmlThemeAttr() %>>
app.locals.htmlThemeAttr = function() {
  // Questa funzione viene chiamata a runtime dai template;
  // res.locals.temaId è già popolato dal middleware loadTema
  // In contesto app.locals non abbiamo res, quindi usiamo una funzione
  // che verrà sovrascritto dalla versione res.locals nei template
  return '';
};

// Middleware che sovrascrive l'helper con la versione che conosce il tema corrente
app.use(function(req, res, next) {
  res.locals.htmlThemeAttr = function() {
    const id = res.locals.temaId || 'light';
    return `data-theme="${id}"`;
  };
  next();
});

// ==================== MIDDLEWARE AUTENTICAZIONE ====================

/**
 * Middleware JWT per funzionalità "Ricordami"
 * Ripristina automaticamente la sessione da token JWT se presente
 */
const { jwtAuth } = require("./core/middlewares/jwt");
app.use(jwtAuth);

// ==================== MIDDLEWARE GESTIONE AUTOMATICA ====================

/**
 * DAO per prenotazioni (usato per controlli automatici)
 */
const daoPrenotazione = require("./features/prenotazioni/services/dao-prenotazione");

const PRENOTAZIONI_RETENTION_DAYS = Number.parseInt(
  process.env.PRENOTAZIONI_RETENTION_DAYS || "14",
  10,
);
const PRENOTAZIONI_CLEANUP_INTERVAL_MS = Number.parseInt(
  process.env.PRENOTAZIONI_CLEANUP_INTERVAL_MS || `${24 * 60 * 60 * 1000}`,
  10,
);

/**
 * Timestamp dell'ultimo controllo automatico
 * @type {number|null}
 */
let lastAutoCheck = null;

/**
 * Middleware per gestione automatica periodica
 * Esegue ogni 5 minuti:
 * - Marcatura prenotazioni scadute
 * - Accettazione automatica prenotazioni in attesa da 3+ giorni
 * - Riattivazione sospensioni scadute
 */
app.use(async function (req, res, next) {
  const now = Date.now();

  // Esegui il controllo solo una volta ogni 5 minuti
  if (!lastAutoCheck || now - lastAutoCheck > 5 * 60 * 1000) {
    lastAutoCheck = now;

    // Esegui in background senza bloccare la richiesta corrente
    setImmediate(async () => {
      try {
        // 1. Marca come scadute le prenotazioni passate
        await daoPrenotazione.checkAndUpdateScadute();

        // 2. Accetta automaticamente prenotazioni in attesa da più di 3 giorni
        await daoPrenotazione.autoAcceptPendingBookings();

        // 3. Verifica e riattiva sospensioni scadute
        const daoSospensioni = require("./features/users/services/dao-sospensioni");
        await daoSospensioni.verificaSospensioniScadute();
      } catch (error) {
        console.error(
          "[AUTO-CHECK] Errore durante il controllo automatico:",
          error,
        );
      }
    });
  }
  next();
});

const cleanupPrenotazioniScadute = async () => {
  try {
    await daoPrenotazione.checkAndUpdateScadute();
    const result = await daoPrenotazione.deleteScaduteOlderThanDays(
      PRENOTAZIONI_RETENTION_DAYS,
    );
    console.log(
      `[AUTO-CLEANUP] Prenotazioni scadute eliminate: ${result.deleted || 0} (retention: ${PRENOTAZIONI_RETENTION_DAYS} giorni)`,
    );
  } catch (error) {
    console.error("[AUTO-CLEANUP] Errore pulizia prenotazioni scadute:", error);
  }
};

// Cestino prenotazioni: dopo 30 giorni le prenotazioni eliminate (con i loro
// dati personali) vengono cancellate definitivamente.
const cleanupCestinoPrenotazioni = async () => {
  try {
    const result = await daoPrenotazione.purgeCestino();
    if (result.deleted) {
      console.log(`[AUTO-CLEANUP] Cestino prenotazioni: ${result.deleted} eliminate definitivamente`);
    }
  } catch (error) {
    console.error("[AUTO-CLEANUP] Errore pulizia cestino prenotazioni:", error);
  }
};

const cleanupPushSubscriptions = async () => {
  try {
    await require("./shared/services/webpush").cleanupInvalidSubscriptions();
  } catch (error) {
    console.error("[AUTO-CLEANUP] Errore pulizia push subscriptions:", error);
  }
};

if (process.env.NODE_ENV !== 'test') {
  setImmediate(cleanupPrenotazioniScadute);
  setInterval(cleanupPrenotazioniScadute, PRENOTAZIONI_CLEANUP_INTERVAL_MS);
  setImmediate(cleanupCestinoPrenotazioni);
  setInterval(cleanupCestinoPrenotazioni, PRENOTAZIONI_CLEANUP_INTERVAL_MS);
  setImmediate(cleanupPushSubscriptions);
  setInterval(cleanupPushSubscriptions, PRENOTAZIONI_CLEANUP_INTERVAL_MS);
}

// ==================== MIDDLEWARE VARIABILI GLOBALI ====================

/**
 * Middleware per impostare variabili globali nei template EJS
 * Rende disponibili in tutte le views:
 * - isLogged: boolean se l'utente è autenticato
 * - user: oggetto utente corrente (o null)
 * - currentPath: percorso URL corrente
 * - imageUrl: URL immagine profilo dell'utente
 */
app.use(async function (req, res, next) {
  // Informazioni di autenticazione
  res.locals.isLogged = req.isAuthenticated ? req.isAuthenticated() : false;
  res.locals.user = req.user || null;
  res.locals.currentPath = req.path;

  // Recupera immagine profilo se l'utente è autenticato
  if (req.isAuthenticated() && req.user) {
    try {
      const imageUrl = await userDao.getImmagineProfiloByUserId(req.user.id);
      res.locals.imageUrl = imageUrl;
    } catch (error) {
      console.error("Errore nel recupero immagine profilo:", error);
      res.locals.imageUrl = null;
    }
    // Quanti contenuti dei redattori aspettano, per il menu admin
    if (req.method === "GET" && req.user.tipo_utente_id === 1 && req.path.startsWith("/admin"))
      res.locals.daApprovare = await inAttesa().catch((err) => {
        console.error("[revisione] conteggio non riuscito:", err && err.message);
        return 0;
      });
  }
  next();
});

// ==================== MONTAGGIO ROUTE ====================

/**
 * Monta tutte le route dell'applicazione
 * Organizzate per feature e funzionalità
 */
app.use("/", routes); // Homepage e pagine generiche

// Applica rate limiting agli endpoint sensibili (solo POST /session, non GET /session/user)
app.post("/session", loginLimiter);
app.use("/forgot-password", forgotPasswordLimiter);
app.use("/reset-password", forgotPasswordLimiter);

// Proxy immagini esterne (es. foto Google OAuth) per evitare blocchi browser/CSP
// Limitato a domini noti per prevenire SSRF
const ALLOWED_IMAGE_DOMAINS = [
  "lh3.googleusercontent.com",
  "lh4.googleusercontent.com",
  "lh5.googleusercontent.com",
  "lh6.googleusercontent.com",
  "graph.facebook.com",
  "platform-lookaside.fbsbx.com",
  "avatars.githubusercontent.com",
  "pbs.twimg.com",
];

app.get("/api/proxy-image", async (req, res) => {
  const url = req.query.url;
  if (!url || typeof url !== "string") return res.status(400).end();
  // Consenti solo URL https (sicurezza)
  if (!url.startsWith("https://")) return res.status(403).end();
  
  // Verifica che il dominio sia nella lista consentita (anti-SSRF)
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch (e) {
    return res.status(400).end();
  }
  if (!ALLOWED_IMAGE_DOMAINS.includes(parsedUrl.hostname)) {
    return res.status(403).end();
  }

  try {
    const https = require("https");
    const request = https.get(
      url,
      { headers: { "User-Agent": "Mozilla/5.0" } },
      (imgRes) => {
        if (imgRes.statusCode >= 400) return res.status(imgRes.statusCode).end();
        const ct = imgRes.headers["content-type"] || "image/jpeg";
        // Verifica che la risposta sia effettivamente un'immagine
        if (!ct.startsWith("image/")) return res.status(403).end();
        
        res.setHeader("Content-Type", ct);
        res.setHeader("Cache-Control", "public, max-age=86400"); // cache 24h
        res.setHeader("Access-Control-Allow-Origin", "*");
        imgRes.pipe(res);
      }
    );
    request.on("error", () => res.status(500).end());
    request.setTimeout(8000, () => {
      request.destroy();
      res.status(504).end();
    });
  } catch (e) {
    res.status(500).end();
  }
});
// Route debug navbar: solo in development locale
if (process.env.NODE_ENV !== "production" && !process.env.RAILWAY_ENVIRONMENT) {
  app.post("/__debug-navbar", express.json(), (req, res) => {
    try {
      console.log("[NAVBAR_DEBUG]", JSON.stringify(req.body, null, 2));
    } catch (e) {
      console.error("[NAVBAR_DEBUG] Error logging debug info", e);
    }
    res.sendStatus(200);
  });
}

app.use("/", routesSitemap); // Sitemap dinamica
app.use("/", routesPagineForm); // Moduli a pagina intera: prima dei router con /admin/.../:id
app.use("/", routesPush); // Web Push Notifications
app.use("/", routesNotizie); // Gestione notizie
app.use("/", require("./features/allegati/routes/allegati")); // Documenti di notizie ed eventi
app.use("/", routesEventi); // Gestione eventi
app.use("/", routesOperazioni); // Avvisi push e disconnessione utenti
app.use("/", routesTornei); // Tornei (gironi, partite) e iscritti agli eventi
app.use("/", routesRevisione); // Revisione dei contenuti dei redattori
app.use("/", routesBadge); // Badge degli utenti
app.use("/", routesRegistrazione); // Login e registrazione
app.use("/", routesOAuth); // OAuth (Google, Facebook, Apple)
app.use("/", routesSession); // Gestione sessioni
app.use("/", routesRecensioni); // Sistema recensioni
app.use("/", routesSendEmail); // Invio email
app.use("/", routesSquadre); // Gestione squadre
app.use("/", routesAreaSquadra); // Area allenatori: presenze, voti, note
app.use("/", routesCalendario); // Calendario pubblico di allenamenti e partite
app.use("/", routesGalleria); // Galleria immagini
app.use("/", routesCalendarioCampi); // Calendario dei campi per gli allenatori
app.use("/prenotazione", routesPrenotazione); // Sistema prenotazioni
app.use("/", routesAdmin); // Pannello amministrazione
app.use("/", routesChangelog); // Changelog (lettura pubblica, scrittura admin)
app.use("/admin", routesAdminTema); // Gestione temi admin
app.use("/api", routesApiTemaUser); // API temi user
app.use("/campionato", routesCampionati); // Gestione campionati
app.use("/users", routesUsers); // Profili utenti
app.use("/profilo/sicurezza", routesSicurezza); // Password, due passaggi, dispositivi

// ==================== GESTIONE FILE CARICATI ====================

/**
 * Determina il percorso degli upload in base all'ambiente
 * Railway: /data/uploads (volume persistente)
 * Locale: src/public/uploads (sviluppo)
 */
const uploadsPath = process.env.RAILWAY_ENVIRONMENT
  ? "/data/uploads"
  : path.join(__dirname, "public/uploads");

console.log("[APP] Serving uploads from:", uploadsPath);
console.log("[APP] RAILWAY_ENVIRONMENT:", process.env.RAILWAY_ENVIRONMENT);

/**
 * Serve file caricati dagli utenti al percorso pubblico '/uploads'
 */
app.use("/uploads", express.static(uploadsPath));

/**
 * Route legacy per compatibilità
 * Alcuni record DB o client vecchi potrebbero usare '/src/public/uploads/...'
 */
app.use("/src/public/uploads", express.static(uploadsPath));

// ==================== CONFIGURAZIONE TEMPLATE ENGINE ====================

/**
 * Configura EJS come motore di template
 */
app.set("view engine", "ejs");

/**
 * Configura directory multiple per le views
 * Organizzate per feature per seguire la struttura modulare del progetto
 */
app.set("views", [
  path.join(__dirname, "shared/views"), // Views condivise
  path.join(__dirname, "features/admin/views"), // Admin panel
  path.join(__dirname, "features/auth/views"), // Login/registrazione
  path.join(__dirname, "features/campionati/views"), // Campionati
  path.join(__dirname, "features/eventi/views"), // Eventi
  path.join(__dirname, "features/tornei/views"), // Tornei e iscritti
  path.join(__dirname, "features/badge/views"), // Badge degli utenti
  path.join(__dirname, "features/galleria/views"), // Galleria
  path.join(__dirname, "features/notizie/views"), // Notizie
  path.join(__dirname, "features/prenotazioni/views"), // Prenotazioni
  path.join(__dirname, "features/recensioni/views"), // Recensioni
  path.join(__dirname, "features/users/views"), // Sicurezza account
  path.join(__dirname, "features/squadre/views"), // Squadre
  path.join(__dirname, "features/changelog/views"), // Changelog
]);

// ==================== HELPER DATE (Europe/Rome, ora legale auto) ====================
/**
 * Funzioni accessibili in tutti i template EJS come: formatDate(val), formatDateTime(val)
 * Usano sempre il fuso Europe/Rome (CET/CEST, ora legale gestita dall’OS e da Intl)
 * Il runtime usa già TZ=Europe/Rome (impostato in www prima di qualsiasi require)
 */
const LOCALE_IT = 'it-IT';
const ROME_TZ   = { timeZone: 'Europe/Rome' };

// Formatta solo la data: es. 14/04/2026
// HTML di notizie/eventi: sempre filtrato prima di stamparlo con <%- %>
Object.assign(app.locals, require('./shared/utils/html-sicuro')); // pulisciHtml, testoSemplice
Object.assign(app.locals, require('./shared/utils/categorie-squadra')); // CATEGORIE, categoriaDi, formazione
app.locals.asd = require('./shared/utils/dati-asd'); // footer e informativa privacy

app.locals.formatDate = function(val) {
  if (!val) return 'N/D';
  try {
    return new Date(val).toLocaleDateString(LOCALE_IT, ROME_TZ);
  } catch { return String(val); }
};

// Formatta data e ora: es. 14/04/2026, 22:30
app.locals.formatDateTime = function(val) {
  if (!val) return 'N/D';
  try {
    return new Date(val).toLocaleString(LOCALE_IT, {
      ...ROME_TZ,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit'
    });
  } catch { return String(val); }
};

// Formatta solo l'ora: es. 22:30
app.locals.formatTime = function(val) {
  if (!val) return '';
  try {
    return new Date(val).toLocaleTimeString(LOCALE_IT, { ...ROME_TZ, hour: '2-digit', minute: '2-digit' });
  } catch { return String(val); }
};

// Formatta data estesa: es. lunedì 14 aprile 2026
app.locals.formatDateLong = function(val) {
  if (!val) return 'N/D';
  try {
    return new Date(val).toLocaleDateString(LOCALE_IT, {
      ...ROME_TZ,
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
  } catch { return String(val); }
};

console.log(`[APP] 🗓️  Timezone: ${process.env.TZ || 'non impostato'} | Ora locale: ${new Date().toLocaleString(LOCALE_IT, ROME_TZ)}`);

// ==================== GESTIONE ERRORI ====================

/**
 * Gestione 404 - Pagina non trovata
 * Differenzia tra richieste API (JSON) e pagine web (HTML)
 */
app.use(function (req, res, next) {
  // Per richieste API, restituisci JSON
  if (req.headers.accept && req.headers.accept.includes("application/json")) {
    res.status(404).json({ error: "Endpoint non trovato" });
  } else {
    // Per richieste web, mostra pagina di errore
    res.status(404);
    res.render("error", { message: "Pagina non trovata", error: { status: 404 } });
  }
});

/**
 * Fallback finale per route non gestite
 * Cattura qualsiasi richiesta che non sia stata gestita dai middleware precedenti
 */
app.use((req, res) => {
  res.statusCode = 404;
  res.end("Not Found");
});

// ==================== AVVIO WORKER NOTIFICHE ====================

/**
 * Avvia il worker per processare notifiche push in background
 * Il worker si avvia automaticamente dopo un breve delay per permettere
 * al server di completare l'inizializzazione
 */
if (process.env.NODE_ENV !== 'test') {
  setImmediate(async () => {
    try {
      console.log("[APP] 🚀 Avvio worker notifiche push...");
      await notificationsWorker.startWorker();
      console.log("[APP] ✅ Worker notifiche push avviato con successo");
    } catch (error) {
      console.error("[APP] ❌ Errore avvio worker notifiche:", error.message);
      console.error(
        "[APP] Le notifiche push non verranno processate automaticamente",
      );
    }
  });
}

/**
 * Gestione graceful shutdown del worker
 */
process.on("SIGTERM", async () => {
  console.log("[APP] Ricevuto SIGTERM, arresto worker notifiche...");
  await notificationsWorker.stopWorker();
});

process.on("SIGINT", async () => {
  console.log("[APP] Ricevuto SIGINT, arresto worker notifiche...");
  await notificationsWorker.stopWorker();
  process.exit(0);
});

// ==================== EXPORT ====================

module.exports = app;
