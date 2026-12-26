"use strict";

/**
 * @fileoverview Gestione dei tornei (squadre, gironi, calendario, risultati) e degli iscritti agli eventi.
 * Gestisce la dirigenza; ci si iscrive con il proprio account.
 */

const express = require("express");
const dao = require("../services/dao-tornei");
const daoIscritti = require("../services/dao-iscritti");
const daoEventi = require("../../eventi/services/dao-eventi");
const daoSquadre = require("../../squadre/services/dao-squadre");
const cal = require("../../../shared/utils/calendario-allenamenti");
const { componi, programma, FASI } = require("../../../shared/utils/torneo");
const { isLoggedIn, isStaffOrAdmin } = require("../../../core/middlewares/auth");
const { validateSquadreTorneo, validateCalendarioTorneo, validatePartitaTorneo, validateRegistro } = require("../../../core/middlewares/validators");

const router = express.Router();
const BASE = "/evento/:id(\\d{1,9})";
const gestione = [isLoggedIn, isStaffOrAdmin];

/** Carica l'evento in req.evento; `solo` limita la rotta ai tornei */
const conEvento = (solo) => async (req, res, next) => {
  const no = (stato, message) => (req.method === "GET" ? res.status(stato).render("error", { message, error: { status: stato } }) : res.status(stato).json({ error: message }));
  try {
    req.evento = await daoEventi.getEventoById(req.params.id);
    if (solo && req.evento.tipo_evento !== solo) return no(404, "Questo evento non è un torneo. Cambia il tipo dalla modifica dell'evento.");
    next();
  } catch (err) {
    if (err && err.error === "Event not found") return no(404, "Evento non trovato");
    console.error("[tornei]", err && (err.message || err.error));
    no(500, "Qualcosa non ha funzionato. Riprova tra poco.");
  }
};

const gestisci = (lavoro) => async (req, res) => {
  try {
    await lavoro(req, res);
  } catch (err) {
    console.error("[tornei]", err && (err.message || err.error));
    const manca = err && err.code === "42P01";
    const stato = manca ? 503 : 500;
    const testo = manca ? "I tornei non sono ancora attivi: va aggiornato il database." : "Qualcosa non ha funzionato. Riprova tra poco.";
    if (req.method === "GET") return res.status(stato).render("error", { message: testo, error: { status: stato } });
    res.status(stato).json({ error: testo });
  }
};

const pagina = (percorso, vista, solo, prepara) =>
  router.get(BASE + percorso, gestione, conEvento(solo), gestisci(async (req, res) => {
    const dati = await prepara(req, res);
    if (!dati) return;
    res.set("Cache-Control", "no-store");
    res.render(`torneo/${vista}`, { evento: req.evento, radice: `/evento/${req.evento.id}`, cal, FASI, user: req.user, isLoggedIn: true, ...dati });
  }));

/* ---------- Torneo ---------- */

pagina("/torneo", "squadre", "Torneo", async (req) => {
  const [t, squadre] = await Promise.all([dao.torneo(req.evento.id), daoSquadre.getSquadre()]);
  return { titolo: "Squadre e gironi", torneo: t || { finaliste: 0, terzo_posto: false, squadre: [], partite: [] }, nostre: squadre || [] };
});

router.put(`${BASE}/torneo`, gestione, validateSquadreTorneo, conEvento("Torneo"), gestisci(async (req, res) => {
  const { finaliste, terzo_posto, squadre } = req.body;
  await dao.salvaSquadre(req.evento.id, { finaliste, terzo_posto, squadre });
  res.json({ success: true, url: `/evento/${req.evento.id}/torneo/partite` });
}));

pagina("/torneo/partite", "partite", "Torneo", async (req, res) => {
  const t = await dao.torneo(req.evento.id);
  if (!t || !t.squadre.length) return void res.redirect(`/evento/${req.evento.id}/torneo`);
  const inizio = new Date(req.evento.data_inizio);
  return {
    titolo: "Partite e risultati", torneo: componi(t), squadre: t.squadre,
    proposta: {
      dal: inizio.toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" }),
      dalle: inizio.toLocaleTimeString("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" }),
      campi: [...new Set(t.partite.map((p) => p.campo).filter(Boolean))].sort(),
    },
  };
});

router.post(`${BASE}/torneo/calendario`, gestione, validateCalendarioTorneo, conEvento("Torneo"), gestisci(async (req, res) => {
  const t = await dao.torneo(req.evento.id);
  if (!t || !t.squadre.length) return res.status(409).json({ error: "Prima scrivi le squadre e i gironi." });
  const { dal, dalle, alle, durata, campi } = req.body;
  let partite;
  try {
    partite = programma({ ...t, dal, dalle, alle, durata, campi });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  await dao.salvaCalendario(req.evento.id, partite);
  res.json({ success: true });
}));

router.put(`${BASE}/torneo/partite/:partita(\\d{1,9})`, gestione, validatePartitaTorneo, conEvento("Torneo"), gestisci(async (req, res) => {
  const { data, ora, campo, gol_casa, gol_ospite, rigori_casa, rigori_ospite, casa_id, ospite_id } = req.body;
  const t = await dao.torneo(req.evento.id);
  const p = t && t.partite.find((x) => x.id === Number(req.params.partita));
  if (!p) return res.status(404).json({ error: "Partita non trovata: forse il calendario è stato rifatto." });
  if (p.fase !== "girone" && gol_casa !== undefined && gol_casa !== null) {
    const composta = componi({ ...t, partite: t.partite.map((x) => (x === p ? { ...x, casa_id, ospite_id } : x)) }).partite.find((x) => x.id === p.id);
    if (!composta.casa || !composta.ospite) return res.status(409).json({ error: "Non si sa ancora chi gioca: servono prima i risultati delle partite precedenti." });
  }
  const rigori = p.fase === "girone" ? {} : { rigori_casa, rigori_ospite };
  await dao.salvaPartita(req.evento.id, p.id, { data, ora, campo, gol_casa, gol_ospite, casa_id, ospite_id, ...rigori });
  res.json({ success: true });
}));

/* ---------- Iscritti ---------- */

pagina("/iscritti", "iscritti", null, async (req) => {
  const iscritti = await daoIscritti.elenco(req.evento.id);
  return { titolo: "Iscritti", iscritti };
});

router.put(`${BASE}/iscritti`, gestione, validateRegistro, conEvento(), gestisci(async (req, res) => {
  await daoIscritti.segna(req.evento.id, req.body.iscritti.map(({ id, stato }) => ({ id, stato })));
  res.json({ success: true });
}));

router.post(`${BASE}/iscrizione`, isLoggedIn, gestisci(async (req, res) => {
  const esito = await daoIscritti.iscrivi(req.params.id, req.user.id);
  if (esito === "ok") return res.status(201).json({ success: true });
  res.status(409).json({ error: esito === "piene" ? "I posti sono finiti." : "Le iscrizioni a questo evento sono chiuse." });
}));

router.delete(`${BASE}/iscrizione`, isLoggedIn, gestisci(async (req, res) => {
  if (await daoIscritti.cancella(req.params.id, req.user.id)) return res.json({ success: true });
  res.status(409).json({ error: "Non risulti iscritto, oppure l'evento è già iniziato." });
}));

module.exports = router;
