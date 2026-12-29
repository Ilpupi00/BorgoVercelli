"use strict";

/** @fileoverview Calendario pubblico: allenamenti e partite delle squadre, una settimana alla volta. */

const express = require("express");
const dao = require("../services/dao-calendario");
const cal = require("../../../shared/utils/calendario-allenamenti");

const router = express.Router();
const TIPI = { allenamenti: "allenamento", partite: "partita" };

router.get("/calendario", async (req, res) => {
  try {
    const oggi = cal.oggi();
    const chiesto = req.query.giorno;
    // Un anno avanti e uno indietro: oltre, i motori di ricerca sfoglierebbero settimane vuote all'infinito
    const giorno = cal.dataValida(chiesto) && Math.abs(new Date(chiesto) - new Date(oggi)) < 366 * 864e5 ? chiesto : oggi;
    const lunedi = cal.sommaGiorni(giorno, 1 - cal.giornoSettimana(giorno));
    const { squadre, impegni } = await dao.impegni(lunedi, cal.sommaGiorni(lunedi, 6));
    const squadra = squadre.find((s) => String(s.id) === req.query.squadra) || null;
    const mostra = Object.hasOwn(TIPI, String(req.query.mostra)) ? String(req.query.mostra) : null;
    const scelti = impegni.filter((i) => (!squadra || i.squadre.includes(squadra.id)) && (!mostra || i.tipo === TIPI[mostra]));
    res.render("calendario-pubblico", {
      cal, oggi, lunedi, squadre, squadra, mostra, quanti: scelti.length,
      giorni: Array.from({ length: 7 }, (_, n) => cal.sommaGiorni(lunedi, n)).map((data) => ({ data, impegni: scelti.filter((i) => i.data === data) })),
      user: req.user, isLogged: Boolean(req.isAuthenticated && req.isAuthenticated()),
    });
  } catch (err) {
    console.error("[calendario]", err.message);
    res.status(500).render("error", { message: "Il calendario non si è caricato. Riprova tra poco.", error: { status: 500 } });
  }
});

module.exports = router;
