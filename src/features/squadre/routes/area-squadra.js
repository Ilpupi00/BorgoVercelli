"use strict";

/**
 * @fileoverview Area della squadra per allenatori e dirigenza: panoramica, foglio presenze,
 * appello con voti e note, giorni di allenamento, rosa, schede dei giocatori, staff.
 * Entra solo chi gestisce quella squadra (isSquadraDirigente): sono dati di minorenni.
 */

const express = require("express");
const dao = require("../services/dao-presenze");
const daoSquadre = require("../services/dao-squadre");
const daoDirigenti = require("../services/dao-dirigenti-squadre");
const { creaFoglioPresenze } = require("../services/report-presenze");
const { isLoggedIn, isSquadraDirigente } = require("../../../core/middlewares/auth");
const daoTornei = require("../../tornei/services/dao-tornei");
const { componi } = require("../../../shared/utils/torneo");
const { validateAppello, validateConvocati, validateOrari, validateNotaGiocatore } = require("../../../core/middlewares/validators");
const cal = require("../../../shared/utils/calendario-allenamenti");
const { categoriaDi } = require("../../../shared/utils/categorie-squadra");

const router = express.Router();
const BASE = "/squadre/gestione/:id(\\d{1,9})";
const DIREZIONE = [1, 2, 3, 5];

const nonTrovato = (res, message) => res.status(404).render("error", { message, error: { status: 404 } });

/** Errori comuni: se mancano le tabelle (migrazione non eseguita) lo dice, invece di un guasto generico */
const gestisci = (lavoro) => async (req, res) => {
  try {
    await lavoro(req, res);
  } catch (err) {
    console.error("[area squadra]", err && (err.message || err.error));
    const manca = err && err.code === "42P01";
    const testo = manca ? "L'area allenatori non è ancora attiva: va aggiornato il database." : "Qualcosa non ha funzionato. Riprova tra poco.";
    if (req.method === "GET") return res.status(manca ? 503 : 500).render("error", { message: testo, error: { status: manca ? 503 : 500 } });
    res.status(manca ? 503 : 500).json({ error: testo });
  }
};

/** Pagina dell'area: carica la squadra e quello che serve alla testata */
const pagina = (percorso, vista, prepara) =>
  router.get(BASE + percorso, isLoggedIn, isSquadraDirigente, gestisci(async (req, res) => {
    const squadra = await daoSquadre.getSquadraById(req.params.id);
    if (!squadra) return nonTrovato(res, "Squadra non trovata");
    const dati = await prepara(req, res, squadra);
    if (!dati) return;
    const direzione = DIREZIONE.includes(req.user.tipo_utente_id);
    const mie = direzione ? [] : await daoDirigenti.getDirigenteByUserId(req.user.id);
    const altre = [...new Map(mie.filter((d) => d.squadra_id && d.squadra_id !== squadra.id).map((d) => [d.squadra_id, d.squadra_nome])).entries()];
    res.set("Cache-Control", "no-store"); // voti e note non restano nella cache di un computer condiviso
    res.render(`area/${vista}`, {
      squadra, categoria: categoriaDi(squadra), direzione, altre, cal, oggi: cal.oggi(),
      radice: `/squadre/gestione/${squadra.id}`, user: req.user, isLoggedIn: true, ...dati,
    });
  }));

const perData = (a, b) => (a.data + a.ora_inizio).localeCompare(b.data + b.ora_inizio);

pagina("", "panoramica", async (req, res, squadra) => {
  const oggi = cal.oggi();
  const adesso = oggi + cal.oraAdesso();
  const dal = cal.inizioStagione(oggi);
  const fra2mesi = cal.sommaGiorni(oggi, 60);
  const [orari, sedute, rosa, eventi] = await Promise.all([
    dao.orari(squadra.id), dao.sedute(squadra.id, dal, fra2mesi), dao.riepilogo(squadra.id, dal), dao.eventi(squadra.id, cal.sommaGiorni(oggi, -21)),
  ]);
  const nuovi = eventi.filter((e) => !e.seduta_id && e.data <= fra2mesi).map((e) => ({ ...e, id: null, evento_id: e.id }));
  const finita = (s) => s.data + (s.ora_fine || s.ora_inizio) < adesso;
  const senzaAppello = sedute.filter((s) => !s.annullata && !s.segnati);
  const tutte = [...cal.previsti(orari, sedute, cal.sommaGiorni(oggi, -21), cal.sommaGiorni(oggi, 14)), ...senzaAppello, ...nuovi].sort(perData);
  return {
    titolo: "Panoramica", orari, rosa,
    prossimi: tutte.filter((s) => !finita(s)).slice(0, 4),
    daFare: rosa.length ? tutte.filter(finita).reverse() : [],
    fatte: sedute.filter((s) => !s.annullata && s.segnati),
  };
});

pagina("/presenze", "presenze", async (req, res, squadra) => {
  const oggi = cal.oggi();
  const m = cal.mese(/^20\d{2}-(0[1-9]|1[0-2])$/.test(req.query.mese) ? req.query.mese : oggi.slice(0, 7));
  const [sedute, caselle, rosa, orari] = await Promise.all([
    dao.sedute(squadra.id, m.dal, m.al), dao.caselle(squadra.id, m.dal, m.al), dao.riepilogo(squadra.id, cal.inizioStagione(m.dal)), dao.orari(squadra.id),
  ]);
  const previsti = cal.previsti(orari, sedute, m.dal, m.al).filter((s) => s.data <= oggi);
  return { titolo: "Foglio presenze", mese: m, rosa, caselle, colonne: [...sedute.filter((s) => !s.annullata), ...previsti].sort(perData), annullate: sedute.filter((s) => s.annullata) };
});

router.get(`${BASE}/presenze/excel`, isLoggedIn, isSquadraDirigente, gestisci(async (req, res) => {
  const squadra = await daoSquadre.getSquadraById(req.params.id);
  if (!squadra) return nonTrovato(res, "Squadra non trovata");
  const oggi = cal.oggi();
  const mese = /^20\d{2}-(0[1-9]|1[0-2])$/.test(req.query.mese) ? cal.mese(req.query.mese) : null;
  const [dal, al] = mese ? [mese.dal, mese.al] : [cal.inizioStagione(oggi), oggi];
  const [sedute, caselle, rosa] = await Promise.all([dao.sedute(squadra.id, dal, al), dao.caselle(squadra.id, dal, al), dao.riepilogo(squadra.id, dal)]);
  const wb = creaFoglioPresenze({ squadra, sedute: sedute.filter((s) => !s.annullata && s.segnati), caselle, rosa, dal, al });
  const nome = squadra.nome.normalize("NFD").replace(/[^\w]+/g, "_").replace(/^_+|_+$/g, "") || "squadra";
  res.set("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="Presenze_${nome}_${dal}_${al}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}));

/* ---------- Appello ---------- */

pagina("/appello/nuovo", "appello", async (req, res, squadra) => {
  const oggi = cal.oggi();
  const evento = /^\d{1,9}$/.test(req.query.evento) ? await dao.evento(squadra.id, req.query.evento) : null;
  if (req.query.evento && !evento) return void nonTrovato(res, "Evento non trovato");
  if (evento) {
    if (evento.seduta_id) return void res.redirect(`/squadre/gestione/${squadra.id}/appello/${evento.seduta_id}`);
    const { id, data, ora_inizio, ora_fine, luogo, titolo, tipo } = evento;
    return {
      titolo: "Appello", aperta: false, rosa: await dao.riepilogo(squadra.id, cal.inizioStagione(oggi)),
      seduta: { id: null, evento_id: id, data, ora_inizio, ora_fine, tipo, titolo: titolo.slice(0, 120), luogo: (luogo || "").slice(0, 120), presenze: [], convocati: [] },
    };
  }
  const data = cal.dataValida(req.query.data) ? req.query.data : oggi;
  const [orari, rosa, delGiorno] = await Promise.all([dao.orari(squadra.id), dao.riepilogo(squadra.id, cal.inizioStagione(oggi)), dao.sedute(squadra.id, data, data)]);
  // Appello già salvato (doppio clic, collegamento vecchio): si apre quello
  const salvata = req.query.ora && delGiorno.find((s) => s.ora_inizio === req.query.ora);
  if (salvata) return void res.redirect(`/squadre/gestione/${squadra.id}/appello/${salvata.id}`);
  const tipico = orari.find((o) => o.giorno === cal.giornoSettimana(data) && o.ora_inizio === req.query.ora);
  return {
    titolo: "Appello", rosa,
    seduta: { id: null, data, ora_inizio: "", ora_fine: "", luogo: "", ...tipico && { ora_inizio: tipico.ora_inizio, ora_fine: tipico.ora_fine, luogo: tipico.luogo }, tipo: req.query.tipo === "partita" ? "partita" : "allenamento", presenze: [], convocati: [] },
    aperta: !tipico,
  };
});

pagina("/appello/:seduta(\\d{1,9})", "appello", async (req, res, squadra) => {
  const [seduta, rosa] = await Promise.all([dao.seduta(squadra.id, req.params.seduta), dao.riepilogo(squadra.id, cal.inizioStagione(cal.oggi()))]);
  if (!seduta) return void nonTrovato(res, "Appello non trovato");
  return { titolo: "Appello", rosa, seduta, aperta: false };
});

const salvaAppello = gestisci(async (req, res) => {
  const { presenze = [], ...dati } = req.body;
  if (!req.params.seduta && dati.evento_id && !(await dao.evento(req.params.id, dati.evento_id))) return res.status(404).json({ error: "Evento non trovato." });
  try {
    const id = await dao.salvaAppello(Number(req.params.id), req.params.seduta ? Number(req.params.seduta) : null, dati, presenze, req.user.id);
    if (id) return res.json({ success: true, url: `/squadre/gestione/${req.params.id}/presenze?mese=${dati.data.slice(0, 7)}#s${id}` });
    if (req.params.seduta) return res.status(404).json({ error: "Appello non trovato: forse è stato eliminato." });
  } catch (err) {
    if (err.code !== "23505") throw err;
  }
  res.status(409).json({ error: "C'è già un appello salvato in quel giorno e a quell'ora. Aprilo dal foglio presenze." });
});
router.post(`${BASE}/appello`, isLoggedIn, isSquadraDirigente, validateAppello, salvaAppello);
router.put(`${BASE}/appello/:seduta(\\d{1,9})`, isLoggedIn, isSquadraDirigente, validateAppello, salvaAppello);

router.delete(`${BASE}/appello/:seduta(\\d{1,9})`, isLoggedIn, isSquadraDirigente, gestisci(async (req, res) => {
  if (!(await dao.eliminaSeduta(req.params.id, req.params.seduta))) return res.status(404).json({ error: "Appello non trovato." });
  res.json({ success: true, url: `/squadre/gestione/${req.params.id}/presenze` });
}));

/* ---------- Eventi e convocati ---------- */

pagina("/eventi", "eventi", async (req, res, squadra) => ({ titolo: "Eventi", eventi: await dao.eventi(squadra.id, cal.inizioStagione(cal.oggi())) }));

pagina("/eventi/:evento(\\d{1,9})/convocati", "convocati", async (req, res, squadra) => {
  const evento = await dao.evento(squadra.id, req.params.evento);
  if (!evento) return void nonTrovato(res, "Evento non trovato");
  const [rosa, seduta, torneo] = await Promise.all([
    dao.riepilogo(squadra.id, cal.inizioStagione(evento.data)), evento.seduta_id ? dao.seduta(squadra.id, evento.seduta_id) : null, daoTornei.torneo(evento.id),
  ]);
  const nostra = (s) => s && s.squadra_id === squadra.id;
  return { titolo: "Convocati", evento, rosa, scelti: seduta ? seduta.convocati : [], partite: torneo ? componi(torneo).partite.filter((p) => nostra(p.casa) || nostra(p.ospite)) : [] };
});

router.put(`${BASE}/eventi/:evento(\\d{1,9})/convocati`, isLoggedIn, isSquadraDirigente, validateConvocati, gestisci(async (req, res) => {
  const evento = await dao.evento(req.params.id, req.params.evento);
  if (!evento) return res.status(404).json({ error: "Evento non trovato." });
  try {
    await dao.salvaConvocati(Number(req.params.id), evento, req.body.giocatori, req.user.id);
  } catch (err) {
    if (err.code !== "23505") throw err;
    return res.status(409).json({ error: "Nel foglio presenze c'è già un appuntamento in quel giorno e a quell'ora. Spostalo o eliminalo, poi riprova." });
  }
  res.json({ success: true, url: `/squadre/gestione/${req.params.id}/eventi` });
}));

/* ---------- Giorni di allenamento ---------- */

pagina("/allenamenti", "allenamenti", async (req, res, squadra) => ({ titolo: "Allenamenti", orari: await dao.orari(squadra.id) }));

router.put(`${BASE}/allenamenti`, isLoggedIn, isSquadraDirigente, validateOrari, gestisci(async (req, res) => {
  if (!(await daoSquadre.getSquadraById(req.params.id))) return res.status(404).json({ error: "Squadra non trovata." });
  await dao.salvaOrari(Number(req.params.id), req.body.orari);
  res.json({ success: true, url: `/squadre/gestione/${req.params.id}` });
}));

/* ---------- Rosa, schede, staff ---------- */

pagina("/rosa", "rosa", async (req, res, squadra) => ({ titolo: "Rosa", rosa: await dao.riepilogo(squadra.id, cal.inizioStagione(cal.oggi())) }));

pagina("/staff", "staff", async (req, res, squadra) => ({ titolo: "Staff", staff: await dao.staff(squadra.id) }));

pagina("/giocatori/:voce(\\d{1,9})/scheda", "scheda", async (req, res, squadra) => {
  const dal = cal.inizioStagione(cal.oggi());
  const giocatore = (await dao.riepilogo(squadra.id, dal)).find((g) => String(g.id) === req.params.voce);
  if (!giocatore) return void nonTrovato(res, "Giocatore non trovato");
  const [storico, note] = await Promise.all([dao.storico(squadra.id, giocatore.id, dal), dao.note(giocatore.id)]);
  return { titolo: `${giocatore.nome} ${giocatore.cognome}`, giocatore, storico, note };
});

/** Il giocatore dell'indirizzo deve essere nella rosa della squadra che si gestisce */
const conGiocatore = gestisciPasso(async (req) => {
  const g = await daoSquadre.getGiocatoreById(req.params.voce).catch((e) => { if (e && e.error === "Giocatore non trovato") return null; throw e; });
  return Boolean(g) && String(g.squadra_id) === String(Number(req.params.id));
});
function gestisciPasso(controlla) {
  return async (req, res, next) => {
    try {
      if (await controlla(req)) return next();
      res.status(404).json({ error: "Giocatore non trovato." });
    } catch (err) {
      console.error("[area squadra]", err && (err.message || err.error));
      res.status(500).json({ error: "Qualcosa non ha funzionato. Riprova tra poco." });
    }
  };
}

const NOTE = `${BASE}/giocatori/:voce(\\d{1,9})/note`;
router.post(NOTE, isLoggedIn, isSquadraDirigente, validateNotaGiocatore, conGiocatore, gestisci(async (req, res) => {
  await dao.aggiungiNota(req.params.voce, req.user.id, req.body.testo);
  res.status(201).json({ success: true });
}));
router.delete(`${NOTE}/:nota(\\d{1,9})`, isLoggedIn, isSquadraDirigente, conGiocatore, gestisci(async (req, res) => {
  const tolta = await dao.eliminaNota(req.params.voce, req.params.nota, DIREZIONE.includes(req.user.tipo_utente_id) ? null : req.user.id);
  if (!tolta) return res.status(404).json({ error: "Puoi eliminare solo le note che hai scritto tu." });
  res.json({ success: true });
}));

module.exports = router;
