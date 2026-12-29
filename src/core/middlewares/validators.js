"use strict";

/**
 * Modulo centralizzato di validazione con express-validator.
 * Tutte le regole di validazione del sito sono definite qui.
 */
const { body, param, query, validationResult } = require("express-validator");
const { CATEGORIE } = require("../../shared/utils/categorie-squadra");
const { REGOLE, ICONE } = require("../../shared/utils/badge");
const { PAGINE, DESTINATARI } = require("../../shared/utils/avvisi");
const calendario = require("../../shared/utils/calendario-allenamenti");

// ============================================================
// Helper: middleware che controlla gli errori di validazione
// e ritorna 400 con la lista degli errori in formato JSON
// ============================================================

/**
 * Middleware generico per gestire gli errori di validazione.
 * Da usare come ultimo middleware nella catena di validazione.
 * Ritorna JSON con array di errori se la validazione fallisce.
 */
const handleValidation = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const formatted = errors.array().map((e) => ({
      field: e.path || e.param,
      message: e.msg,
    }));
    return res.status(400).json({ error: formatted[0].message, errors: formatted });
  }
  next();
};

/**
 * Versione di handleValidation che fa render di una view EJS
 * in caso di errore (utile per route che rispondono con HTML).
 * @param {string} viewName - Nome della view da renderizzare
 * @param {function} extraDataFn - Funzione (req) => oggetto di dati extra per la view
 */
const handleValidationRender = (viewName, extraDataFn) => {
  return (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const formatted = errors.array().map((e) => ({
        field: e.path || e.param,
        message: e.msg,
      }));
      if (req.headers?.accept?.includes("application/json"))
        return res.status(400).json({ error: formatted[0].message, errors: formatted });
      const extraData = typeof extraDataFn === "function" ? extraDataFn(req) : {};
      return res.status(400).render(viewName, {
        ...extraData,
        error: formatted[0].message,
        errors: formatted,
      });
    }
    next();
  };
};

// ============================================================
// REGOLE DI VALIDAZIONE PER AUTH (login, registrazione, profilo)
// ============================================================

/** POST /registrazione */
const validateRegistrazione = [
  body("nome")
    .trim()
    .notEmpty()
    .withMessage("Il nome è obbligatorio"),
  body("cognome")
    .trim()
    .notEmpty()
    .withMessage("Il cognome è obbligatorio"),
  body("email")
    .trim()
    .notEmpty()
    .withMessage("L'email è obbligatoria")
    .isEmail()
    .withMessage("Formato email non valido")
    .normalizeEmail(),
  body("password")
    .notEmpty()
    .withMessage("La password è obbligatoria")
    .isLength({ min: 6 })
    .withMessage("La password deve essere di almeno 6 caratteri"),
  body("telefono")
    .optional({ values: "falsy" })
    .trim(),
  handleValidation,
];

/** PUT /profilo */
const validateProfiloUpdate = [
  body("nome")
    .optional({ values: "falsy" })
    .trim()
    .notEmpty()
    .withMessage("Il nome non può essere vuoto"),
  body("cognome")
    .optional({ values: "falsy" })
    .trim()
    .notEmpty()
    .withMessage("Il cognome non può essere vuoto"),
  body("email")
    .optional({ values: "falsy" })
    .trim()
    .isEmail()
    .withMessage("Formato email non valido")
    .normalizeEmail(),
  body("telefono")
    .optional({ values: "undefined" })
    .trim(),
  body("ruolo_preferito")
    .optional({ values: "undefined" })
    .trim(),
  body("piede_preferito")
    .optional({ values: "undefined" })
    .trim(),
  body("data_nascita")
    .optional({ values: "falsy" })
    .isISO8601()
    .withMessage("Formato data non valido"),
  body("codice_fiscale")
    .optional({ values: "falsy" })
    .trim()
    .isLength({ min: 16, max: 16 })
    .withMessage("Il codice fiscale deve essere di 16 caratteri")
    .matches(/^[A-Z]{6}[0-9]{2}[A-Z][0-9]{2}[A-Z][0-9]{3}[A-Z]$/i)
    .withMessage("Formato codice fiscale non valido"),
  handleValidation,
];

/** POST /api/user/change-password */
const validateChangePassword = [
  body("currentPassword")
    .notEmpty()
    .withMessage("Password attuale e nuova password sono obbligatorie"),
  body("newPassword")
    .notEmpty()
    .withMessage("Password attuale e nuova password sono obbligatorie")
    .isLength({ min: 6 })
    .withMessage("La nuova password deve essere di almeno 6 caratteri"),
  handleValidation,
];

/** POST /forgot-password */
const validateForgotPassword = [
  body("email")
    .trim()
    .notEmpty()
    .withMessage("Email richiesta")
    .isEmail()
    .withMessage("Formato email non valido"),
  handleValidation,
];

/** POST /reset-password */
const validateResetPassword = [
  body("token")
    .notEmpty()
    .withMessage("Token e password richiesti"),
  body("password")
    .notEmpty()
    .withMessage("Token e password richiesti")
    .isLength({ min: 6 })
    .withMessage("La password deve essere di almeno 6 caratteri"),
  handleValidation,
];

// ============================================================
// REGOLE DI VALIDAZIONE PER USERS
// ============================================================

/** PUT /users/update */
const validateUserUpdate = [
  body("nome")
    .optional({ values: "falsy" })
    .trim()
    .notEmpty()
    .withMessage("Il nome non può essere vuoto"),
  body("cognome")
    .optional({ values: "falsy" })
    .trim()
    .notEmpty()
    .withMessage("Il cognome non può essere vuoto"),
  body("email")
    .optional({ values: "falsy" })
    .trim()
    .isEmail()
    .withMessage("Formato email non valido")
    .normalizeEmail(),
  body("telefono")
    .optional({ values: "undefined" })
    .trim(),
  body("data_nascita")
    .optional({ values: "falsy" })
    .isISO8601()
    .withMessage("Formato data non valido"),
  body("codice_fiscale")
    .optional({ values: "falsy" })
    .trim()
    .isLength({ min: 16, max: 16 })
    .withMessage("Il codice fiscale deve essere di 16 caratteri")
    .matches(/^[A-Z]{6}[0-9]{2}[A-Z][0-9]{2}[A-Z][0-9]{3}[A-Z]$/i)
    .withMessage("Formato codice fiscale non valido"),
  handleValidation,
];

// ============================================================
// REGOLE DI VALIDAZIONE PER PRENOTAZIONI
// ============================================================

/** Helper: validazione orario HH:MM */
const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)(:\d{2})?$/;
const cfPattern = /^[A-Z]{6}[0-9]{2}[A-Z][0-9]{2}[A-Z][0-9]{3}[A-Z]$/i;

/** POST /prenotazioni/check */
const validatePrenotazioneCheck = [
  body("campo_id")
    .notEmpty()
    .withMessage("Dati obbligatori mancanti: campo_id, data, inizio, fine"),
  body("data")
    .notEmpty()
    .withMessage("Dati obbligatori mancanti: campo_id, data, inizio, fine")
    .isISO8601()
    .withMessage("Data non valida"),
  body("inizio")
    .notEmpty()
    .withMessage("Dati obbligatori mancanti: campo_id, data, inizio, fine")
    .matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
    .withMessage("Formato orario non valido. Usa HH:MM"),
  body("fine")
    .notEmpty()
    .withMessage("Dati obbligatori mancanti: campo_id, data, inizio, fine")
    .matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
    .withMessage("Formato orario non valido. Usa HH:MM"),
  body("fine").custom((fine, { req }) => {
    if (req.body.inizio && fine && req.body.inizio >= fine) {
      throw new Error(
        "Intervallo non valido: l'orario di inizio deve essere precedente alla fine"
      );
    }
    return true;
  }),
  handleValidation,
];

/** Validazione documento di identità (condizionale) - da usare come chain */
const documentoValidation = [
  body("tipo_documento")
    .optional({ values: "falsy" })
    .isIn(["CF", "ID"])
    .withMessage(
      'Il tipo documento deve essere "CF" (Codice Fiscale) o "ID" (Documento Identità)'
    ),
  body("codice_fiscale").custom((val, { req }) => {
    if (req.body.tipo_documento === "CF") {
      if (!val || val.trim().length !== 16) {
        throw new Error(
          "Il codice fiscale deve essere esattamente 16 caratteri alfanumerici"
        );
      }
      if (!cfPattern.test(val.trim())) {
        throw new Error(
          "Il codice fiscale non rispetta il formato italiano standard"
        );
      }
    }
    return true;
  }),
  body("numero_documento").custom((val, { req }) => {
    if (req.body.tipo_documento === "ID") {
      if (!val || val.trim().length < 5) {
        throw new Error(
          "Il numero del documento deve contenere almeno 5 caratteri"
        );
      }
    }
    return true;
  }),
];

/** POST /prenotazioni */
const validatePrenotazioneCreate = [
  body("campo_id")
    .notEmpty()
    .withMessage("Dati obbligatori mancanti"),
  body("data_prenotazione")
    .notEmpty()
    .withMessage("Dati obbligatori mancanti"),
  body("ora_inizio")
    .notEmpty()
    .withMessage("Dati obbligatori mancanti")
    .matches(timeRegex)
    .withMessage("Formato orario non valido. Usa HH:MM"),
  body("ora_fine")
    .notEmpty()
    .withMessage("Dati obbligatori mancanti")
    .matches(timeRegex)
    .withMessage("Formato orario non valido. Usa HH:MM"),
  body("telefono")
    .trim()
    .notEmpty()
    .withMessage("Numero di telefono obbligatorio"),
  ...documentoValidation,
  handleValidation,
];

/** POST /prenotazioni/carrello (solo admin): da 1 a 20 prenotazioni insieme */
const validatePrenotazioneCarrello = [
  body("items")
    .isArray({ min: 1, max: 20 })
    .withMessage("Il carrello deve contenere da 1 a 20 prenotazioni"),
  body("items.*.campo_id").isInt({ min: 1 }).withMessage("Campo non valido"),
  body("items.*.data_prenotazione")
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage("Data non valida"),
  body("items.*.ora_inizio").matches(timeRegex).withMessage("Formato orario non valido. Usa HH:MM"),
  body("items.*.ora_fine").matches(timeRegex).withMessage("Formato orario non valido. Usa HH:MM"),
  body("items.*.telefono").trim().notEmpty().withMessage("Numero di telefono obbligatorio"),
  body("items.*.note").optional({ values: "null" }).isString().isLength({ max: 500 }),
  body("items.*.tipo_documento")
    .optional({ values: "falsy" })
    .isIn(["CF", "ID"])
    .withMessage('Il tipo documento deve essere "CF" o "ID"'),
  body("items.*").custom((item) => {
    if (item.tipo_documento === "CF" && !cfPattern.test(String(item.codice_fiscale || "").trim())) {
      throw new Error("Codice fiscale non valido");
    }
    if (item.tipo_documento === "ID" && String(item.numero_documento || "").trim().length < 5) {
      throw new Error("Numero documento non valido");
    }
    return true;
  }),
  handleValidation,
];

/** PUT /prenotazioni/:id */
const validatePrenotazioneUpdate = [
  param("id")
    .isInt()
    .withMessage("ID prenotazione non valido"),
  body("campo_id")
    .notEmpty()
    .withMessage("Devi selezionare un campo"),
  body("data_prenotazione")
    .trim()
    .notEmpty()
    .withMessage("Devi fornire una data per la prenotazione")
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage("La data deve essere nel formato YYYY-MM-DD (es: 2026-01-15)"),
  body("ora_inizio")
    .notEmpty()
    .withMessage("Devi fornire ora inizio e ora fine"),
  body("ora_fine")
    .notEmpty()
    .withMessage("Devi fornire ora inizio e ora fine"),
  body("telefono")
    .trim()
    .notEmpty()
    .withMessage("Devi fornire un numero di telefono")
    .matches(/^\+39\s?[0-9]{9,10}$/)
    .withMessage(
      "Il numero deve essere in formato: +39 seguito da 9-10 cifre (es: +39 3331234567)"
    ),
  ...documentoValidation,
  handleValidation,
];

/** PATCH /prenotazioni/:id/stato */
const validatePrenotazioneStato = [
  param("id")
    .isInt()
    .withMessage("ID prenotazione non valido"),
  body("stato")
    .notEmpty()
    .withMessage("Stato richiesto")
    .isIn(["in_attesa", "confermata", "annullata", "scaduta"])
    .withMessage("Stato non valido"),
  handleValidation,
];

/** GET /campi/:id/disponibilita */
const validateDisponibilita = [
  param("id")
    .isInt()
    .withMessage("ID campo non valido"),
  query("data")
    .notEmpty()
    .withMessage("Data richiesta"),
  handleValidation,
];

/** GET /prenotazione/export-report */
const validateExportReport = [
  query("dataInizio")
    .notEmpty()
    .withMessage("Data inizio e data fine sono obbligatorie")
    .bail()
    .isDate({ format: "YYYY-MM-DD", strictMode: true })
    .withMessage("Data inizio non valida"),
  query("dataFine")
    .notEmpty()
    .withMessage("Data inizio e data fine sono obbligatorie")
    .bail()
    .isDate({ format: "YYYY-MM-DD", strictMode: true })
    .withMessage("Data fine non valida")
    .bail()
    .custom((fine, { req }) => fine >= String(req.query.dataInizio))
    .withMessage("La data di fine deve essere uguale o successiva a quella di inizio"),
  query("campo").optional({ values: "falsy" }).isInt({ min: 1, max: 2147483647 }).withMessage("Campo non valido"),
  query("stato")
    .optional({ values: "falsy" })
    .isIn(["confermata", "in_attesa", "svolta", "annullata", "scaduta"])
    .withMessage("Stato non valido"),
  handleValidation,
];

// ============================================================
// REGOLE DI VALIDAZIONE PER NOTIZIE
// ============================================================

/** POST /notizie/nuova e POST /notizie/:id (update) */
const validateNotizia = (isUpdate = false) => {
  const rules = [
    body("titolo")
      .trim()
      .notEmpty()
      .withMessage("Titolo e contenuto sono obbligatori"),
    body("contenuto")
      .notEmpty()
      .withMessage("Titolo e contenuto sono obbligatori")
      .custom((val) => {
        if (val && Buffer.byteLength(val, "utf8") > 5 * 1024 * 1024) {
          throw new Error(
            "Il contenuto della notizia è troppo grande (max 5MB)."
          );
        }
        const textContent = val.replace(/<[^>]*>/g, "").trim();
        if (textContent.length < 1) {
          throw new Error(
            "Il contenuto della notizia deve contenere del testo effettivo"
          );
        }
        return true;
      }),
  ];
  return rules;
};

// ============================================================
// REGOLE DI VALIDAZIONE PER RECENSIONI
// ============================================================

/** POST /recensione */
const validateRecensioneCreate = [
  body("valutazione")
    .notEmpty()
    .withMessage("Dati mancanti")
    .isInt({ min: 1, max: 5 })
    .withMessage("La valutazione deve essere tra 1 e 5"),
  body("titolo")
    .trim()
    .notEmpty()
    .withMessage("Dati mancanti"),
  body("contenuto")
    .trim()
    .notEmpty()
    .withMessage("Dati mancanti"),
  body("entita_tipo")
    .trim()
    .notEmpty()
    .withMessage("Dati mancanti"),
  body("entita_id")
    .notEmpty()
    .withMessage("Dati mancanti"),
  handleValidation,
];

/** PUT /recensioni/:id */
const validateRecensioneUpdate = [
  param("id")
    .isInt()
    .withMessage("ID recensione non valido"),
  body("valutazione")
    .notEmpty()
    .withMessage("Dati mancanti")
    .isInt({ min: 1, max: 5 })
    .withMessage("La valutazione deve essere tra 1 e 5"),
  body("titolo")
    .trim()
    .notEmpty()
    .withMessage("Dati mancanti"),
  body("contenuto")
    .trim()
    .notEmpty()
    .withMessage("Dati mancanti"),
  handleValidation,
];

// ============================================================
// REGOLE DI VALIDAZIONE PER SQUADRE
// ============================================================

/** Categoria della squadra: facoltativa, solo tra quelle previste */
const categoriaSquadra = body("categoria")
  .optional({ values: "falsy" })
  .isIn(CATEGORIE.map((c) => c.nome))
  .withMessage("Categoria non valida");

/** POST /createsquadra e PUT /updatesquadra/:id */
const validateSquadra = [
  body("nome")
    .trim()
    .notEmpty()
    .withMessage("Nome e anno fondazione sono obbligatori"),
  body("annoFondazione")
    .notEmpty()
    .withMessage("Nome e anno fondazione sono obbligatori")
    .isInt()
    .withMessage("Anno fondazione deve essere un numero"),
  categoriaSquadra,
  handleValidation,
];

/** PUT /squadre/:id (alias update) */
const validateSquadraAlias = [
  body("nome")
    .trim()
    .notEmpty()
    .withMessage("Nome e anno fondazione sono obbligatori"),
  body("anno")
    .notEmpty()
    .withMessage("Nome e anno fondazione sono obbligatori")
    .isInt()
    .withMessage("Anno fondazione deve essere un numero"),
  categoriaSquadra,
  handleValidation,
];

/** Area allenatori: appello, giorni di allenamento, note */
const ORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const oraDopo = (fine, inizio) => {
  if (fine <= inizio) throw new Error("L'ora di fine deve venire dopo quella di inizio.");
  return true;
};
const testoBreve = (campo, massimo, etichetta) =>
  body(campo).optional({ values: "falsy" }).isString().bail().trim().isLength({ max: massimo }).withMessage(`${etichetta}: al massimo ${massimo} caratteri.`);
const validateAppello = [
  body("data").isString().bail().custom((v) => calendario.dataValida(v) && v >= "2000-01-01" && v <= calendario.sommaGiorni(calendario.oggi(), 366)).withMessage("Scegli una data valida."),
  body("ora_inizio").isString().bail().matches(ORA).withMessage("Scegli l'ora di inizio."),
  body("ora_fine").optional({ values: "falsy" }).isString().bail().matches(ORA).withMessage("L'ora di fine non è valida.").bail().custom((v, { req }) => oraDopo(v, req.body.ora_inizio)),
  body("tipo").isIn(Object.keys(calendario.TIPI)).withMessage("Scegli allenamento, partita o evento."),
  body("evento_id").optional({ values: "falsy" }).isInt({ min: 1, max: 2147483647 }).withMessage("Evento non valido.").toInt(),
  body("annullata").optional().isBoolean({ strict: true }).withMessage("Valore non valido."),
  testoBreve("titolo", 120, "Titolo"),
  testoBreve("luogo", 120, "Luogo"),
  testoBreve("note", 2000, "Appunti"),
  body("presenze").optional().isArray({ max: 100 }).withMessage("Elenco delle presenze non valido."),
  body("presenze.*.id").isInt({ min: 1, max: 2147483647 }).withMessage("Giocatore non valido.").toInt(),
  body("presenze.*.stato").isIn(Object.keys(calendario.STATI)).withMessage("Presenza non valida."),
  body("presenze.*.voto").optional({ values: "null" }).custom((v) => typeof v === "number" && v >= 1 && v <= 10 && Number.isInteger(v * 2)).withMessage("Il voto va da 1 a 10, anche con il mezzo."),
  body("presenze.*.nota").optional({ values: "falsy" }).isString().bail().trim().isLength({ max: 300 }).withMessage("Nota: al massimo 300 caratteri."),
  body("presenze").custom((v) => !Array.isArray(v) || new Set(v.map((p) => p && p.id)).size === v.length).withMessage("Un giocatore compare due volte."),
  handleValidation,
];
const ID = { min: 1, max: 2147483647 };
const validateConvocati = [
  body("giocatori").isArray({ max: 100 }).withMessage("Elenco dei convocati non valido."),
  body("giocatori.*").isInt(ID).withMessage("Giocatore non valido.").toInt(),
  handleValidation,
];

/* ---------- Tornei e iscritti ---------- */
const nomiDiversi = (v) => !Array.isArray(v) || new Set(v.map((s) => String(s && s.nome).trim().toLowerCase())).size === v.length;
const validateSquadreTorneo = [
  body("finaliste").isIn([0, 2, 4, 8, 16]).withMessage("Scegli quante squadre passano alla fase finale.").toInt(),
  body("terzo_posto").isBoolean({ strict: true }).withMessage("Valore non valido."),
  body("squadre").isArray({ min: 2, max: 32 }).withMessage("Servono da 2 a 32 squadre."),
  body("squadre.*.id").optional({ values: "falsy" }).isInt(ID).withMessage("Squadra non valida.").toInt(),
  body("squadre.*.nome").isString().bail().trim().isLength({ min: 1, max: 80 }).withMessage("Scrivi il nome di ogni squadra, al massimo 80 caratteri."),
  body("squadre.*.girone").isString().bail().matches(/^[A-H]$/).withMessage("Scegli il girone di ogni squadra."),
  body("squadre.*.squadra_id").optional({ values: "falsy" }).isInt(ID).withMessage("Squadra non valida.").toInt(),
  body("squadre").custom(nomiDiversi).withMessage("Due squadre hanno lo stesso nome."),
  body("squadre").custom((v) => {
    const quante = (girone) => v.filter((s) => s && s.girone === girone).length;
    if (Array.isArray(v) && v.some((s) => s && quante(s.girone) < 2)) throw new Error("In ogni girone servono almeno 2 squadre.");
    return true;
  }),
  body("finaliste").custom((n, { req }) => {
    const squadre = Array.isArray(req.body.squadre) ? req.body.squadre : [];
    const gironi = new Set(squadre.map((s) => s && s.girone));
    const dirette = Math.floor(n / gironi.size);
    const corte = [...gironi].filter((g) => squadre.filter((s) => s.girone === g).length < dirette + (n % gironi.size ? 1 : 0));
    if (n && corte.length) throw new Error(`Il girone ${corte[0]} ha troppo poche squadre per una fase finale a ${n}.`);
    return true;
  }),
  handleValidation,
];
const validateCalendarioTorneo = [
  body("dal").isString().bail().custom(calendario.dataValida).withMessage("Scegli il primo giorno."),
  body(["dalle", "alle"]).isString().bail().matches(ORA).withMessage("Scegli l'orario di inizio e di fine."),
  body("alle").custom((v, { req }) => oraDopo(v, String(req.body.dalle))),
  body("durata").isInt({ min: 5, max: 240 }).withMessage("Minuti per partita: da 5 a 240.").toInt(),
  body("campi").isArray({ min: 1, max: 12 }).withMessage("Scrivi almeno un campo, al massimo 12."),
  body("campi.*").isString().bail().trim().isLength({ min: 1, max: 80 }).withMessage("Nome del campo: al massimo 80 caratteri."),
  body("campi").custom((v) => !Array.isArray(v) || new Set(v).size === v.length).withMessage("Due campi hanno lo stesso nome."),
  handleValidation,
];
const gol = (campo) => body(campo).optional({ values: "null" }).custom((v) => Number.isInteger(v) && v >= 0 && v <= 99).withMessage("I gol vanno da 0 a 99.");
const insieme = (a, b, testo) => body(a).custom((v, { req }) => (v ?? null) === null === ((req.body[b] ?? null) === null)).withMessage(testo);
const validatePartitaTorneo = [
  body("data").optional({ values: "falsy" }).isString().bail().custom(calendario.dataValida).withMessage("Data non valida."),
  body("ora").optional({ values: "falsy" }).isString().bail().matches(ORA).withMessage("Ora non valida."),
  testoBreve("campo", 80, "Campo"),
  ...["gol_casa", "gol_ospite", "rigori_casa", "rigori_ospite"].map(gol),
  insieme("gol_casa", "gol_ospite", "Scrivi i gol di tutte e due le squadre."),
  insieme("rigori_casa", "rigori_ospite", "Scrivi i rigori di tutte e due le squadre."),
  body("rigori_casa").custom((v, { req }) => (v ?? null) === null || ((req.body.gol_casa ?? null) !== null && req.body.gol_casa === req.body.gol_ospite && v !== req.body.rigori_ospite)).withMessage("I rigori servono solo se la partita finisce pari, e non possono finire pari."),
  body(["casa_id", "ospite_id"]).optional({ values: "falsy" }).isInt(ID).withMessage("Squadra non valida.").toInt(),
  body("casa_id").custom((v, { req }) => !v || Number(v) !== Number(req.body.ospite_id)).withMessage("Una squadra non può giocare contro se stessa."),
  handleValidation,
];
const validateRegistro = [
  body("iscritti").isArray({ max: 5000 }).withMessage("Elenco non valido."),
  body("iscritti.*.id").isInt(ID).withMessage("Iscritto non valido.").toInt(),
  body("iscritti.*.stato").isIn(["iscritto", "presente", "assente"]).withMessage("Valore non valido."),
  handleValidation,
];

const validateOrari = [
  body("orari").isArray({ max: 14 }).withMessage("Elenco dei giorni non valido."),
  body("orari.*.giorno").isInt({ min: 1, max: 7 }).withMessage("Giorno non valido.").toInt(),
  body("orari.*.ora_inizio").isString().bail().matches(ORA).withMessage("Scegli l'ora di inizio di ogni giorno."),
  body("orari.*.ora_fine").isString().bail().matches(ORA).withMessage("Scegli l'ora di fine di ogni giorno."),
  body("orari.*.luogo").optional({ values: "falsy" }).isString().bail().trim().isLength({ max: 120 }).withMessage("Luogo: al massimo 120 caratteri."),
  body("orari").custom((v) => !Array.isArray(v) || v.every((o) => o && oraDopo(o.ora_fine, o.ora_inizio))),
  body("orari").custom((v) => !Array.isArray(v) || new Set(v.map((o) => o && `${o.giorno} ${o.ora_inizio}`)).size === v.length).withMessage("Due allenamenti hanno lo stesso giorno e la stessa ora."),
  handleValidation,
];
const validateNotaGiocatore = [
  body("testo").isString().bail().trim().isLength({ min: 1, max: 2000 }).withMessage("Scrivi una nota, al massimo 2000 caratteri."),
  handleValidation,
];

/** POST /squadre/:id/dirigenti */
const validateAddDirigente = [
  body("userId")
    .optional()
    .isInt()
    .withMessage("ID utente deve essere numerico"),
  body("user_id")
    .optional()
    .isInt()
    .withMessage("ID utente deve essere numerico"),
  body("selectedUtenteId")
    .optional()
    .isInt()
    .withMessage("ID utente deve essere numerico"),
  // Validazione custom: almeno uno dei campi userId deve essere presente
  body().custom((value, { req }) => {
    const rawUserId =
      req.body.userId || req.body.user_id || req.body.selectedUtenteId;
    if (!rawUserId) {
      throw new Error("ID utente è obbligatorio e deve essere numerico");
    }
    const parsed = parseInt(rawUserId, 10);
    if (!Number.isInteger(parsed)) {
      throw new Error("ID utente è obbligatorio e deve essere numerico");
    }
    return true;
  }),
  handleValidation,
];

/** PUT /squadre/:id/dirigenti/:managerId */
const validateUpdateDirigente = [
  param("managerId")
    .isInt()
    .withMessage("ID dirigente non valido"),
  body("ruolo")
    .trim()
    .notEmpty()
    .withMessage("Il ruolo è obbligatorio"),
  handleValidation,
];

/** POST /squadre/:id/giocatori e PUT /squadre/:id/giocatori/:playerId */
const validateGiocatore = [
  body("nome")
    .trim()
    .notEmpty()
    .withMessage("Nome e cognome sono obbligatori"),
  body("cognome")
    .trim()
    .notEmpty()
    .withMessage("Nome e cognome sono obbligatori"),
  body("numero_maglia")
    .optional({ values: "falsy" })
    .isInt()
    .withMessage("Il numero maglia deve essere un numero"),
  handleValidation,
];

// ============================================================
// REGOLE DI VALIDAZIONE PER EVENTI
// ============================================================

/** POST /evento/nuovo e PUT /evento/:id */
const validateEvento = [
  body("titolo")
    .trim()
    .notEmpty()
    .withMessage("Il titolo è obbligatorio"),
  body("data_inizio")
    .notEmpty()
    .withMessage("La data di inizio è obbligatoria"),
  body("luogo")
    .optional({ values: "falsy" })
    .trim(),
  body("tipo_evento")
    .optional({ values: "falsy" })
    .trim(),
  body("max_partecipanti")
    .optional({ values: "falsy" })
    .isInt({ min: 0 })
    .withMessage("Il numero massimo di partecipanti deve essere un numero positivo"),
  handleValidation,
];

// ============================================================
// REGOLE DI VALIDAZIONE PER ADMIN
// ============================================================

/** POST /admin/utenti */
const validateAdminCreateUser = [
  body("nome")
    .trim()
    .notEmpty()
    .withMessage("Nome, cognome, email e password sono obbligatori"),
  body("cognome")
    .trim()
    .notEmpty()
    .withMessage("Nome, cognome, email e password sono obbligatori"),
  body("email")
    .trim()
    .notEmpty()
    .withMessage("Nome, cognome, email e password sono obbligatori")
    .isEmail()
    .withMessage("Formato email non valido")
    .normalizeEmail(),
  body("password")
    .notEmpty()
    .withMessage("Nome, cognome, email e password sono obbligatori")
    .isLength({ min: 6 })
    .withMessage("La password deve essere di almeno 6 caratteri"),
  body("telefono")
    .optional({ values: "falsy" })
    .trim(),
  body("tipo_utente_id")
    .optional({ values: "falsy" })
    .isInt()
    .withMessage("Tipo utente non valido"),
  handleValidation,
];

/** PUT /admin/utenti/:id */
const validateAdminUpdateUser = [
  param("id")
    .isInt()
    .withMessage("ID utente non valido"),
  body("nome")
    .optional({ values: "falsy" })
    .trim(),
  body("cognome")
    .optional({ values: "falsy" })
    .trim(),
  body("email")
    .optional({ values: "falsy" })
    .trim()
    .isEmail()
    .withMessage("Formato email non valido")
    .normalizeEmail(),
  body("tipo_utente_id")
    .optional({ values: "falsy" })
    .isInt()
    .withMessage("Tipo utente non valido"),
  handleValidation,
];

/** POST /api/admin/utenti/:id/sospendi */
const validateSospendiUtente = [
  param("id")
    .isInt()
    .withMessage("ID utente non valido"),
  body("motivo")
    .trim()
    .notEmpty()
    .withMessage("Motivo e durata sono obbligatori"),
  body("durataGiorni")
    .notEmpty()
    .withMessage("Motivo e durata sono obbligatori")
    .isInt({ min: 1 })
    .withMessage("La durata deve essere almeno 1 giorno"),
  handleValidation,
];

/** POST /api/admin/utenti/:id/banna */
const validateBannaUtente = [
  param("id")
    .isInt()
    .withMessage("ID utente non valido"),
  body("motivo")
    .trim()
    .notEmpty()
    .withMessage("Il motivo è obbligatorio"),
  handleValidation,
];

/** POST /admin/campi/:id/orari */
const validateAddOrario = [
  param("id")
    .isInt()
    .withMessage("ID campo non valido"),
  body("ora_inizio")
    .notEmpty()
    .withMessage("Ora inizio è obbligatoria")
    .matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
    .withMessage("Formato ora inizio non valido (HH:MM)"),
  body("ora_fine")
    .notEmpty()
    .withMessage("Ora fine è obbligatoria")
    .matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
    .withMessage("Formato ora fine non valido (HH:MM)"),
  body("giorno_settimana")
    .optional({ values: "falsy" })
    .isInt({ min: 0, max: 6 })
    .withMessage("Giorno della settimana non valido (0-6)"),
  handleValidation,
];

/** PUT /admin/campi/modifica/:id */
const validateCampoModifica = [
  param("id")
    .isInt()
    .withMessage("ID campo non valido"),
  body("nome")
    .trim()
    .notEmpty()
    .withMessage("Il nome del campo è obbligatorio"),
  body("capienza_pubblico")
    .optional({ values: "falsy" })
    .isInt({ min: 0 })
    .withMessage("La capienza deve essere un numero positivo"),
  body("parti")
    .optional()
    .isIn(["1", "2", "4", 1, 2, 4])
    .withMessage("Un campo si divide in 1, 2 o 4 parti"),
  handleValidation,
];

/** POST /api/admin/campionati */
const validateCampionato = [
  body("nome")
    .trim()
    .notEmpty()
    .withMessage("Il nome del campionato è obbligatorio"),
  body("stagione")
    .optional({ values: "falsy" })
    .trim(),
  body("categoria")
    .optional({ values: "falsy" })
    .trim(),
  handleValidation,
];

// ============================================================
// REGOLE DI VALIDAZIONE PER EMAIL
// ============================================================

/** POST /send-email */
const validateSendEmail = [
  body("name")
    .trim()
    .notEmpty()
    .withMessage("Tutti i campi sono obbligatori."),
  body("email")
    .trim()
    .notEmpty()
    .withMessage("Tutti i campi sono obbligatori.")
    .isEmail()
    .withMessage("Formato email non valido"),
  body("subject")
    .trim()
    .notEmpty()
    .withMessage("Tutti i campi sono obbligatori."),
  body("message")
    .trim()
    .notEmpty()
    .withMessage("Tutti i campi sono obbligatori."),
  handleValidation,
];

// ============================================================
// REVISIONI, REDATTORI E BADGE
// ============================================================

const versione = body("versione").isInt({ min: 1, max: 2147483647 }).withMessage("Ricarica la pagina e riprova").toInt();
/** POST /admin/revisioni/:entita/:id/approva */
const validateApprova = [versione, handleValidation];
/** POST /admin/revisioni/:entita/:id/rimanda */
const validateRimanda = [
  versione,
  body("nota").isString().bail().trim().isLength({ min: 3, max: 1000 }).withMessage("Scrivi cosa va corretto (al massimo 1000 caratteri)"),
  handleValidation,
];
/** PUT /admin/redattori/:id/fidato */
const validateFidato = [body("fidato").isBoolean({ strict: true }).withMessage("Valore non valido"), handleValidation];
/** PUT /badge/vetrina: null toglie il badge dal nome */
const validateVetrina = [
  body("badge").custom((v) => v === null || (typeof v === "string" && /^[a-z0-9-]{1,30}$/.test(v))).withMessage("Badge non valido"),
  handleValidation,
];

const testoBadge = (campo, max, cosa) =>
  body(campo).isString().bail().trim().isLength({ min: 2, max }).withMessage(`${cosa}: da 2 a ${max} caratteri`);
/** POST /admin/badge e PUT /admin/badge/:codice */
const validateBadge = [
  testoBadge("nome", 40, "Nome"),
  testoBadge("serie", 40, "Serie"),
  testoBadge("come", 120, "Come si ottiene"),
  body("icona").custom((v) => ICONE.includes(v)).withMessage("Scegli un'icona dall'elenco"),
  body("metallo").isInt({ min: 1, max: 3 }).withMessage("Scegli bronzo, argento o oro").toInt(),
  body("conta").custom((v) => typeof v === "string" && Object.hasOwn(REGOLE, v)).withMessage("Scegli come si ottiene"),
  body("soglia").isInt({ min: 1, max: 9999 }).withMessage("Il numero da raggiungere va da 1 a 9999").toInt(),
  body("attivo").isBoolean({ strict: true }).withMessage("Valore non valido"),
  handleValidation,
];
/** POST /admin/avvisi */
const validateAvviso = [
  body("titolo").isString().bail().trim().isLength({ min: 3, max: 60 }).withMessage("Titolo: da 3 a 60 caratteri"),
  body("testo").isString().bail().trim().isLength({ min: 3, max: 180 }).withMessage("Messaggio: da 3 a 180 caratteri"),
  body("pagina").custom((v) => typeof v === "string" && Object.hasOwn(PAGINE, v)).withMessage("Scegli la pagina dall'elenco"),
  body("a").custom((v) => typeof v === "string" && Object.hasOwn(DESTINATARI, v)).withMessage("Scegli a chi mandarlo"),
  handleValidation,
];
/** POST /admin/badge/:codice/utenti */
const validateBadgeUtente = [body("utente_id").isInt({ min: 1, max: 2147483647 }).withMessage("Scegli una persona dall'elenco").toInt(), handleValidation];

// ============================================================
// ESPORTAZIONE
// ============================================================

module.exports = {
  handleValidation,
  handleValidationRender,
  // Auth
  validateRegistrazione,
  validateProfiloUpdate,
  validateChangePassword,
  validateForgotPassword,
  validateResetPassword,
  // Users
  validateUserUpdate,
  // Prenotazioni
  validatePrenotazioneCheck,
  validatePrenotazioneCreate,
  validatePrenotazioneCarrello,
  validatePrenotazioneUpdate,
  validatePrenotazioneStato,
  validateDisponibilita,
  validateExportReport,
  // Notizie
  validateNotizia,
  // Recensioni
  validateRecensioneCreate,
  validateRecensioneUpdate,
  // Squadre
  validateSquadra,
  validateSquadraAlias,
  validateAddDirigente,
  validateUpdateDirigente,
  validateGiocatore,
  validateAppello,
  validateConvocati,
  validateSquadreTorneo,
  validateCalendarioTorneo,
  validatePartitaTorneo,
  validateRegistro,
  validateOrari,
  validateNotaGiocatore,
  // Eventi
  validateEvento,
  // Admin
  validateAdminCreateUser,
  validateAdminUpdateUser,
  validateSospendiUtente,
  validateBannaUtente,
  validateAddOrario,
  validateCampoModifica,
  validateCampionato,
  // Revisioni, redattori, badge
  validateApprova,
  validateRimanda,
  validateFidato,
  validateVetrina,
  validateBadge,
  validateBadgeUtente,
  validateAvviso,
  // Email
  validateSendEmail,
};
