"use strict";

/**
 * @fileoverview Calendario dei campi per allenatori e direzione: chi si allena, dove e su quale parte.
 * Ogni allenatore occupa i campi solo per le sue squadre; la direzione per tutte. Il pubblico non entra:
 * per tutti c'è /calendario, con i soli orari delle squadre.
 */

const express = require("express");
const { body, query } = require("express-validator");
const dao = require("../services/dao-occupazioni");
const { isLoggedIn } = require("../../../core/middlewares/auth");
const { handleValidation } = require("../../../core/middlewares/validators");
const cal = require("../../../shared/utils/calendario-allenamenti");
const pc = require("../../../shared/utils/parti-campo");

const router = express.Router();
const UNA = "/campi/occupazioni/:id(\\d{1,9})";
const ORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const OCCUPATO = "In quell'orario il campo, o la parte che hai scelto, è già occupato.";

const errore = (req, res, stato, testo) =>
  req.method === "GET" && !(req.headers.accept || "").includes("application/json")
    ? res.status(stato).render("error", { message: testo, error: { status: stato } })
    : res.status(stato).json({ error: testo });

const gestisci = (lavoro) => async (req, res, next) => {
  try {
    await lavoro(req, res, next);
  } catch (err) {
    if (err.code === "23P01") return errore(req, res, 409, OCCUPATO);
    console.error("[calendario campi]", err.message);
    const manca = err.code === "42P01" || err.code === "42703";
    errore(req, res, manca ? 503 : 500, manca ? "Il calendario dei campi non è ancora attivo: va aggiornato il database." : "Qualcosa non ha funzionato. Riprova tra poco.");
  }
};

/** Entrano direzione, gestore campo (solo lettura) e allenatori con almeno una squadra */
const accesso = [isLoggedIn, gestisci(async (req, res, next) => {
  req.squadre = await dao.squadreDi(req.user);
  if (!req.squadre.length && ![...dao.DIREZIONE, 6].includes(req.user.tipo_utente_id)) return errore(req, res, 403, "Il calendario dei campi è riservato agli allenatori e alla direzione.");
  res.set("Cache-Control", "no-store");
  next();
})];
const sua = (req, squadraId) => req.squadre.some((s) => s.id === Number(squadraId));

const fineStagione = (data) => cal.sommaGiorni(`${Number(cal.inizioStagione(data).slice(0, 4)) + 1}-07-01`, -1);
const mostra = (res, req, vista, dati) => res.render(vista, { cal, pc, oggi: cal.oggi(), user: req.user, isLoggedIn: true, squadre: req.squadre, ...dati });

router.get("/campi/calendario", accesso, gestisci(async (req, res) => {
  const oggi = cal.oggi();
  const giorno = cal.dataValida(req.query.giorno) ? req.query.giorno : oggi;
  const lunedi = cal.sommaGiorni(giorno, 1 - cal.giornoSettimana(giorno));
  const [campi, occupazioni, pubbliche, senzaCampo] = await Promise.all([
    dao.campi(), dao.tra(lunedi, cal.sommaGiorni(lunedi, 6)), dao.pubbliche(giorno, giorno),
    giorno >= oggi && req.squadre.length ? dao.senzaCampo(req.squadre.map((s) => s.id), giorno) : [],
  ]);
  const delGiorno = occupazioni.filter((o) => o.data === giorno);
  mostra(res, req, "calendario-campi", {
    giorno, campi, senzaCampo, pubbliche,
    occupazioni: delGiorno.map((o) => ({ ...o, mia: sua(req, o.squadra_id) })),
    settimana: Array.from({ length: 7 }, (_, i) => {
      const data = cal.sommaGiorni(lunedi, i);
      return { data, squadre: new Set(occupazioni.filter((o) => o.data === data).map((o) => o.squadra_id)).size };
    }),
    ore: pc.fascia([...delGiorno, ...pubbliche], cal.giornoSettimana(giorno) > 5),
  });
}));

/** Cosa è già occupato in un giorno: lo usa il modulo mentre si sceglie */
router.get("/campi/stato", accesso, query("data").custom((v) => cal.dataValida(v)).withMessage("Data non valida."), handleValidation, gestisci(async (req, res) => {
  const [occupazioni, pubbliche] = await Promise.all([dao.tra(req.query.data, req.query.data), dao.pubbliche(req.query.data, req.query.data)]);
  res.json([
    ...occupazioni.map((o) => ({ id: o.id, campo: o.campo_id, da: o.ora_inizio, a: o.ora_fine, parti: o.parti, chi: o.squadra })),
    ...pubbliche.map((p) => ({ campo: p.campo_id, da: p.ora_inizio, a: p.ora_fine, parti: 15, chi: "Prenotato dal pubblico" })),
  ]);
}));

const testo = (v) => (typeof v === "string" ? v : "");
router.get("/campi/occupa", accesso, gestisci(async (req, res) => {
  if (!req.squadre.length) return errore(req, res, 403, "Puoi vedere il calendario, ma i campi li occupano gli allenatori e la direzione.");
  const q = req.query;
  const oggi = cal.oggi();
  const data = cal.dataValida(q.data) && q.data >= oggi ? q.data : oggi;
  const inizio = ORA.test(testo(q.da)) ? q.da : "18:00";
  const dopo = Math.min(pc.minuti(inizio) + 90, 23 * 60 + 59);
  const fine = ORA.test(testo(q.a)) && q.a > inizio ? q.a : `${String(Math.floor(dopo / 60)).padStart(2, "0")}:${String(dopo % 60).padStart(2, "0")}`;
  mostra(res, req, "occupa-campo", {
    campi: await dao.campi(), al: fineStagione(data),
    o: { id: null, squadra_id: Number(testo(q.squadra)) || null, campo_id: Number(testo(q.campo)) || null, data, ora_inizio: inizio, ora_fine: fine, parti: /^[1-4]$/.test(testo(q.parte)) ? 1 << (q.parte - 1) : 0 },
    ripeti: q.ripeti === "1",
  });
}));

/** L'occupazione dell'indirizzo, se la squadra è una di quelle che si gestiscono */
const conOccupazione = gestisci(async (req, res, next) => {
  req.occupazione = await dao.una(req.params.id);
  if (!req.occupazione) return errore(req, res, 404, "Questo orario non c'è più: forse è già stato liberato.");
  if (!sua(req, req.occupazione.squadra_id)) return errore(req, res, 403, "Puoi cambiare solo gli orari delle tue squadre.");
  next();
});

router.get(`${UNA}/modifica`, accesso, conOccupazione, gestisci(async (req, res) => {
  mostra(res, req, "occupa-campo", { campi: await dao.campi(), al: null, o: req.occupazione, ripeti: false });
}));

const intero = (campo, messaggio) => body(campo).isInt({ min: 1, max: 2147483647 }).withMessage(messaggio).toInt();
const valida = [
  intero("squadra_id", "Scegli la squadra."),
  intero("campo_id", "Scegli il campo."),
  body("data").custom((v) => cal.dataValida(v) && v >= cal.oggi() && v <= cal.sommaGiorni(cal.oggi(), 366)).withMessage("Scegli un giorno da oggi in poi."),
  body("ora_inizio").isString().bail().matches(ORA).withMessage("Scegli l'ora di inizio."),
  body("ora_fine").isString().bail().matches(ORA).withMessage("Scegli l'ora di fine.").bail()
    .custom((v, { req }) => v > req.body.ora_inizio).withMessage("L'ora di fine deve venire dopo quella di inizio."),
  body("parti").isArray({ min: 1, max: 4 }).withMessage("Tocca sul disegno la parte di campo che ti serve."),
  body("parti.*").isInt({ min: 1, max: 4 }).withMessage("Parte del campo non valida.").toInt(),
  body("al").optional({ values: "falsy" }).custom((v, { req }) => cal.dataValida(v) && v >= req.body.data && v <= cal.sommaGiorni(cal.oggi(), 366)).withMessage("Scegli fino a quando ripetere, al massimo un anno."),
  handleValidation,
  gestisci(async (req, res, next) => {
    const b = req.body;
    if (!sua(req, b.squadra_id)) return errore(req, res, 403, "Puoi occupare i campi solo per le tue squadre.");
    req.campo = (await dao.campi()).find((c) => c.id === b.campo_id);
    if (!req.campo) return errore(req, res, 404, "Campo non trovato.");
    if (b.parti.some((p) => p > req.campo.parti)) return errore(req, res, 400, "Questa parte del campo non esiste: ricarica la pagina.");
    b.parti = pc.inBit(b.parti);
    next();
  }),
];
const arrivo = (data) => `/campi/calendario?giorno=${data}`;

router.post("/campi/occupazioni", accesso, valida, gestisci(async (req, res) => {
  const d = req.body;
  const date = [];
  for (let g = d.data; g <= (d.al || d.data); g = cal.sommaGiorni(g, 7)) date.push(g);
  const occupate = await dao.conflitti(d, date);
  const libere = date.filter((g) => !occupate.includes(g));
  if (occupate.length && (d.salta !== true || !libere.length)) {
    return res.status(409).json({
      error: date.length === 1 ? OCCUPATO : `Già occupato in ${occupate.length === 1 ? "una settimana" : `${occupate.length} settimane`} su ${date.length}: ${occupate.slice(0, 6).map((g) => cal.dataEstesa(g, { day: "numeric", month: "long" })).join(", ")}${occupate.length > 6 ? "..." : ""}.`,
      restano: libere.length,
    });
  }
  await dao.crea(d, libere, req.user.id);
  // Il luogo è un di più: se non si salva, il campo resta occupato lo stesso
  if (d.al) await dao.scriviLuogo(d, req.campo).catch((err) => console.warn("[calendario campi] luogo non aggiornato:", err.message));
  res.status(201).json({ success: true, url: arrivo(libere[0]) });
}));

router.put(UNA, accesso, conOccupazione, valida, gestisci(async (req, res) => {
  if (!(await dao.sposta(req.occupazione.id, req.body))) return errore(req, res, 404, "Questo orario non c'è più: forse è già stato liberato.");
  res.json({ success: true, url: arrivo(req.body.data) });
}));

router.delete(UNA, accesso, conOccupazione, gestisci(async (req, res) => {
  await dao.libera(req.occupazione, req.query.dopo === "1");
  res.json({ success: true, url: arrivo(req.occupazione.data) });
}));

module.exports = router;
