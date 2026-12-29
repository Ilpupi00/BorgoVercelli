/**
 * Pagine con i moduli di inserimento e modifica (prima erano finestre).
 * Ogni rotta prepara i valori e descrive i campi; la vista è una sola (form-pagina.ejs)
 * e i dati partono verso gli endpoint già esistenti, che restano gli unici a validarli.
 */
"use strict";
const express = require("express");
const router = express.Router();
const { isLoggedIn, isAdmin, canManageCampi, isSquadraDirigente, isStaffOrAdmin } = require("../../core/middlewares/auth");
const userDao = require("../../features/users/services/dao-user");
const daoPreferenze = require("../../features/users/services/dao-preferenze");
const daoDatiPersonali = require("../../features/users/services/dao-dati-personali");
const recensioniDao = require("../../features/recensioni/services/dao-recensioni");
const squadreDao = require("../../features/squadre/services/dao-squadre");
const { CATEGORIE } = require("../utils/categorie-squadra");
const dirigentiDao = require("../../features/squadre/services/dao-dirigenti-squadre");
const galleriaDao = require("../../features/galleria/services/dao-galleria");
const campiDao = require("../../features/prenotazioni/services/dao-campi");
const prenotazioniDao = require("../../features/prenotazioni/services/dao-prenotazione");
const campionatiDao = require("../../features/campionati/services/dao-campionati");
const popsDao = require("../../features/admin/services/dao-pops");
const { PAGINE, DESTINATARI } = require("../utils/avvisi");

const CF = "[A-Za-z]{6}[0-9]{2}[A-Za-z][0-9]{2}[A-Za-z][0-9]{3}[A-Za-z]";
const TELEFONO = "\\+39\\s?[0-9]{9,10}";
const MESI = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
const TIPI_UTENTE = ["Utente", "Admin", "Presidente", "Vice Presidente", "Dirigente", "Segretario", "Gestore Campo", "Redattore"].map((nome, id) => ({ id, nome }));

const giorno = (d) => {
  if (!d) return "";
  if (!(d instanceof Date)) return String(d).slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const ora = (o) => String(o || "").slice(0, 5);
const opzioni = (...voci) => voci.map((v) => (Array.isArray(v) ? { valore: v[0], testo: v[1] } : { valore: v, testo: v }));
const nonTrovato = (res, message) => void res.status(404).render("error", { message, error: { status: 404 } });
/** Alcuni DAO rifiutano con { error } quando la riga non c'è: per la pagina è un 404, non un guasto. */
const oppureNull = (promessa) =>
  promessa.catch((err) => {
    if (/not found|non trovat/i.test((err && err.error) || "")) return null;
    throw err;
  });

/** `prepara` restituisce la descrizione della pagina, oppure null se ha già risposto lei. */
const pagina = (prepara) => async (req, res) => {
  try {
    const p = await prepara(req, res);
    if (p) res.render("form-pagina", { p: { metodo: "POST", formato: "json", salva: "Salva", ...p } });
  } catch (err) {
    console.error("Errore nel caricamento della pagina", req.path, err);
    res.status(500).render("error", { message: "Errore nel caricamento della pagina", error: { status: 500 } });
  }
};

/* ---------- Profilo ---------- */

router.get("/profilo/modifica", isLoggedIn, pagina(async (req) => {
  const utente = await userDao.getUserById(req.user.id);
  const preferenze = (await daoPreferenze.getByUtenteId(utente.id)) || {};
  const dati = (await daoDatiPersonali.getByUtenteId(utente.id)) || {};
  return {
    titolo: "I tuoi dati",
    sottotitolo: "Usiamo telefono ed email per avvisarti sulle tue prenotazioni.",
    indietro: "/profilo", indietroTesto: "Profilo",
    azione: "/profilo", metodo: "PUT", salva: "Salva i dati",
    sezioni: [
      { titolo: "Contatti", campi: [
        { nome: "nome", etichetta: "Nome", valore: utente.nome, obbligatorio: true, autocomplete: "given-name", meta: true },
        { nome: "cognome", etichetta: "Cognome", valore: utente.cognome, obbligatorio: true, autocomplete: "family-name", meta: true },
        { nome: "email", etichetta: "Email", tipo: "email", valore: utente.email, obbligatorio: true, autocomplete: "email", meta: true },
        { nome: "telefono", etichetta: "Telefono", tipo: "tel", valore: utente.telefono, obbligatorio: true, autocomplete: "tel", pattern: TELEFONO, esempio: "+39 333 1234567", errore: "Scrivi +39 e poi 9 o 10 cifre", meta: true },
      ] },
      { titolo: "Dati personali", nota: "Facoltativi: servono solo a compilare prima le prenotazioni.", campi: [
        { nome: "data_nascita", etichetta: "Data di nascita", tipo: "date", valore: giorno(dati.data_nascita), max: giorno(new Date()), autocomplete: "bday", meta: true },
        { nome: "codice_fiscale", etichetta: "Codice fiscale", valore: dati.codice_fiscale, pattern: CF, maiuscolo: true, max: 16, errore: "Il codice fiscale ha 16 caratteri", meta: true },
      ] },
      { titolo: "In campo", campi: [
        { nome: "ruolo_preferito", etichetta: "Ruolo preferito", tipo: "opzioni", valore: preferenze.ruolo_preferito || "", opzioni: opzioni(["portiere", "Portiere"], ["difensore", "Difensore"], ["centrocampista", "Centrocampista"], ["attaccante", "Attaccante"], ["", "Nessuno"]) },
        { nome: "piede_preferito", etichetta: "Piede preferito", tipo: "opzioni", valore: preferenze.piede_preferito || "", opzioni: opzioni(["destro", "Destro"], ["sinistro", "Sinistro"], ["ambidestro", "Ambidestro"], ["", "Nessuno"]) },
      ] },
    ],
  };
}));

router.get("/profilo/foto", isLoggedIn, pagina(async (req, res) => ({
  titolo: "Foto profilo",
  sottotitolo: "Si vede nel menu e accanto alle tue recensioni.",
  indietro: "/profilo", indietroTesto: "Profilo",
  azione: "/update-profile-pic", formato: "multipart", salva: "Carica la foto",
  sezioni: [{ titolo: "Nuova foto", nota: "JPEG, PNG, GIF, WebP o AVIF, fino a 5 MB.", campi: [
    { nome: "profilePic", etichetta: "Scegli una foto", tipo: "foto", tonda: true, obbligatorio: true, anteprima: res.locals.imageUrl || "" },
  ] }],
})));

router.get("/profilo/recensioni/:id(\\d+)", isLoggedIn, pagina(async (req, res) => {
  const recensione = (await recensioniDao.getRecensioniByUserId(req.user.id)).find((r) => String(r.id) === req.params.id);
  if (!recensione) return nonTrovato(res, "Recensione non trovata");
  return {
    titolo: "Modifica recensione",
    indietro: "/profilo", indietroTesto: "Profilo",
    azione: `/recensioni/${recensione.id}`, metodo: "PUT", salva: "Salva la recensione",
    sezioni: [{ titolo: "La tua opinione", campi: [
      { nome: "valutazione", etichetta: "Valutazione", tipo: "stelle", valore: recensione.valutazione, obbligatorio: true },
      { nome: "titolo", etichetta: "Titolo", valore: recensione.titolo, obbligatorio: true },
      { nome: "contenuto", etichetta: "Recensione", tipo: "area", valore: recensione.contenuto, obbligatorio: true, righe: 6 },
    ] }],
  };
}));

/* ---------- Utenti ---------- */

const campiUtente = async (u = {}) => {
  let tipi = [];
  try {
    tipi = await userDao.getTipiUtente();
  } catch (err) {
    console.error("Impossibile recuperare TIPI_UTENTE:", err);
  }
  return [
    { nome: "nome", etichetta: "Nome", valore: u.nome, obbligatorio: true, meta: true },
    { nome: "cognome", etichetta: "Cognome", valore: u.cognome, obbligatorio: true, meta: true },
    { nome: "email", etichetta: "Email", tipo: "email", valore: u.email, obbligatorio: true, meta: true },
    { nome: "telefono", etichetta: "Telefono", tipo: "tel", valore: u.telefono, meta: true },
    { nome: "tipo_utente_id", etichetta: "Ruolo sul sito", tipo: "scelta", valore: u.tipo_utente_id ?? 0, meta: true, opzioni: (tipi && tipi.length ? tipi : TIPI_UTENTE).map((t) => ({ valore: t.id, testo: t.nome })) },
  ];
};
const elencoUtenti = { indietro: "/admin/utenti", indietroTesto: "Utenti", admin: true };

router.get("/admin/utenti/nuovo", isLoggedIn, isAdmin, pagina(async () => ({
  ...elencoUtenti,
  titolo: "Nuovo utente",
  azione: "/admin/utenti", salva: "Crea utente",
  sezioni: [
    { titolo: "Dati", campi: await campiUtente() },
    { titolo: "Accesso", nota: "Comunicala tu alla persona: potrà cambiarla dal suo profilo.", campi: [
      { nome: "password", etichetta: "Password iniziale", tipo: "password", obbligatorio: true, min: 6, autocomplete: "new-password", aiuto: "Almeno 6 caratteri", meta: true },
    ] },
  ],
})));

/** Pagine su un utente esistente: lo carica una volta sola. */
const suUtente = (descrivi) => pagina(async (req, res) => {
  const utente = await oppureNull(userDao.getUserById(req.params.id));
  if (!utente) return nonTrovato(res, "Utente non trovato");
  return { ...elencoUtenti, ...(await descrivi(utente, `${utente.nome} ${utente.cognome}`)) };
});

router.get("/admin/utenti/:id(\\d+)/modifica", isLoggedIn, isAdmin, suUtente(async (u, nome) => ({
  titolo: nome, sottotitolo: "Dati e ruolo dell'utente.",
  azione: `/admin/utenti/${u.id}`, metodo: "PUT", salva: "Salva modifiche",
  altro: { href: `/admin/utenti/${u.id}/disconnetti`, testo: "Disconnetti da tutti i dispositivi" },
  sezioni: [{ titolo: "Dati", campi: await campiUtente(u) }],
})));

router.get("/admin/utenti/:id(\\d+)/disconnetti", isLoggedIn, isAdmin, suUtente((u, nome) => ({
  titolo: `Disconnetti ${nome}`,
  sottotitolo: "Esce da ogni telefono e computer e dovrà rientrare con la sua password. Utile se ha perso il telefono o qualcuno usa il suo account.",
  azione: `/api/admin/utenti/${u.id}/disconnetti`, salva: "Disconnetti ovunque", pericolo: true,
  sezioni: [],
})));

const motivo = (esempio) => ({ nome: "motivo", etichetta: "Motivo", tipo: "area", obbligatorio: true, righe: 4, esempio, aiuto: "Lo legge anche l'utente, nell'email di avviso." });

router.get("/admin/utenti/:id(\\d+)/sospendi", isLoggedIn, isAdmin, suUtente((u, nome) => ({
  titolo: `Sospendi ${nome}`, sottotitolo: "Non potrà entrare fino alla scadenza. Riceverà un'email di avviso.",
  azione: `/api/admin/utenti/${u.id}/sospendi`, salva: "Sospendi l'utente",
  altro: { href: `/admin/utenti/${u.id}/banna`, testo: "Blocca per sempre" },
  sezioni: [{ titolo: "Sospensione", campi: [
    { nome: "durataGiorni", etichetta: "Durata", tipo: "opzioni", obbligatorio: true, opzioni: opzioni([1, "1 giorno"], [3, "3 giorni"], [7, "1 settimana"], [14, "2 settimane"], [30, "1 mese"], [90, "3 mesi"], [180, "6 mesi"], [365, "1 anno"]) },
    motivo("Es. mancato rispetto delle regole del centro"),
  ] }],
})));

router.get("/admin/utenti/:id(\\d+)/banna", isLoggedIn, isAdmin, suUtente((u, nome) => ({
  titolo: `Blocca ${nome}`, sottotitolo: "Il blocco non ha scadenza: l'utente non potrà più entrare finché non lo riattivi tu.",
  azione: `/api/admin/utenti/${u.id}/banna`, salva: "Blocca l'utente", pericolo: true,
  altro: { href: `/admin/utenti/${u.id}/sospendi`, testo: "Sospendi solo per un periodo" },
  sezioni: [{ titolo: "Blocco", campi: [motivo("Es. violazioni ripetute dopo una sospensione")] }],
})));

/* ---------- Avvisi push ---------- */

router.get("/admin/avvisi", isLoggedIn, isAdmin, pagina(async () => ({
  titolo: "Invia un avviso",
  sottotitolo: "Arriva subito come notifica a chi le ha attivate. Una volta partito non si può ritirare.",
  indietro: "/admin", indietroTesto: "Pannello", admin: true, dopo: "/admin?avviso=inviato",
  azione: "/admin/avvisi", salva: "Invia l'avviso",
  sezioni: [
    { titolo: "Messaggio", campi: [
      { nome: "titolo", etichetta: "Titolo", obbligatorio: true, min: 3, max: 60, esempio: "Es. Campo chiuso per pioggia" },
      { nome: "testo", etichetta: "Testo", tipo: "area", obbligatorio: true, min: 3, max: 180, righe: 3, aiuto: "Al massimo 180 caratteri" },
      { nome: "pagina", etichetta: "Toccandolo si apre", tipo: "scelta", valore: "/homepage", opzioni: opzioni(...Object.entries(PAGINE)) },
    ] },
    { titolo: "A chi", nota: "Prova prima su di te: ti arriva se hai le notifiche attive.", campi: [
      { nome: "a", etichetta: "Destinatari", tipo: "opzioni", valore: "io", obbligatorio: true, opzioni: opzioni(...Object.entries(DESTINATARI)) },
    ] },
  ],
})));

/* ---------- Campi, prenotazioni ---------- */

router.get("/admin/campi/nuovo", isLoggedIn, canManageCampi, pagina(async () => ({
  titolo: "Nuovo campo", sottotitolo: "Dopo la creazione trovi già quattro orari di base, da sistemare in Gestisci orari.",
  indietro: "/admin/campi", indietroTesto: "Campi", admin: true,
  azione: "/admin/campi", formato: "multipart", salva: "Crea campo",
  sezioni: [
    { titolo: "Il campo", campi: [
      { nome: "nome", etichetta: "Nome", obbligatorio: true, meta: true },
      { nome: "indirizzo", etichetta: "Indirizzo", obbligatorio: true, meta: true },
      { nome: "dimensioni", etichetta: "Dimensioni", esempio: "100x60", meta: true },
      { nome: "capienza_pubblico", etichetta: "Posti per il pubblico", tipo: "number", min: 0, meta: true },
      { nome: "tipo_superficie", etichetta: "Superficie", tipo: "opzioni", valore: "Erba", opzioni: opzioni("Erba", "Sintetico", "Cemento", "Parquet") },
      { nome: "parti", etichetta: "Parti per gli allenamenti", tipo: "opzioni", valore: "1", opzioni: [{ valore: "1", testo: "Tutto il campo" }, { valore: "2", testo: "Due metà" }, { valore: "4", testo: "Quattro quarti" }] },
      { nome: "descrizione", etichetta: "Descrizione", tipo: "area" },
    ] },
    { titolo: "Servizi", campi: [
      { etichetta: "Cosa offre", tipo: "spunte", voci: [["illuminazione", "Illuminazione"], ["coperto", "Coperto"], ["spogliatoi", "Spogliatoi"], ["docce", "Docce"]].map(([nome, testo]) => ({ nome, testo })) },
    ] },
    { titolo: "Sul sito", nota: "Un campo visibile ma non prenotabile compare con l'invito a contattare la segreteria.", campi: [
      { nome: "visibile", etichetta: "Visibile sul sito", tipo: "interruttore", valore: true },
      { nome: "attivo", etichetta: "Prenotabile online", tipo: "interruttore", valore: true, aiuto: "Se il campo è nascosto non si può prenotare." },
    ] },
    { titolo: "Foto", campi: [{ nome: "immagine", etichetta: "Scegli una foto", tipo: "foto" }] },
  ],
})));

router.get("/admin/prenotazioni/:id(\\d+)/modifica", isLoggedIn, isAdmin, pagina(async (req, res) => {
  const p = await prenotazioniDao.getPrenotazioneById(req.params.id);
  if (!p) return nonTrovato(res, "Prenotazione non trovata");
  const campi = (await campiDao.getCampi(false)).filter((c) => c.attivo || String(c.id) === String(p.campo_id));
  // Le prenotazioni vecchie hanno il numero senza prefisso
  const tel = String(p.telefono || "").trim();
  return {
    titolo: `Prenotazione ${p.id}`,
    sottotitolo: `${[p.utente_nome, p.utente_cognome].filter(Boolean).join(" ") || "Utente eliminato"}: riceverà una notifica. Lo stato non cambia.`,
    indietro: "/admin/prenotazioni", indietroTesto: "Prenotazioni", admin: true,
    azione: `/prenotazione/prenotazioni/${p.id}`, metodo: "PUT", salva: "Salva modifiche",
    // Non si modificano qui, ma vanno rimandati per non cancellarli
    fissi: { utente_id: p.utente_id, squadra_id: p.squadra_id, tipo_attivita: p.tipo_attivita, modified_by_admin: true },
    sezioni: [
      { titolo: "Quando e dove", campi: [
        { nome: "campo_id", etichetta: "Campo", tipo: "opzioni", valore: p.campo_id, obbligatorio: true, opzioni: campi.map((c) => ({ valore: c.id, testo: c.nome })) },
        { nome: "data_prenotazione", etichetta: "Giorno", tipo: "date", valore: giorno(p.data_prenotazione), obbligatorio: true },
        { nome: "ora_inizio", etichetta: "Dalle", tipo: "time", valore: ora(p.ora_inizio), obbligatorio: true, meta: true },
        { nome: "ora_fine", etichetta: "Alle", tipo: "time", valore: ora(p.ora_fine), obbligatorio: true, dopo: "ora_inizio", meta: true },
      ] },
      { titolo: "Contatto", campi: [
        { nome: "telefono", etichetta: "Telefono", tipo: "tel", valore: /^\d[\d\s]{8,}$/.test(tel) ? `+39 ${tel.replace(/\s/g, "")}` : tel, obbligatorio: true, pattern: TELEFONO, esempio: "+39 333 1234567", errore: "Scrivi +39 e poi 9 o 10 cifre", senzaSpazi: true },
        { nome: "tipo_documento", etichetta: "Documento", tipo: "opzioni", valore: p.tipo_documento || "", nullo: true, opzioni: opzioni(["", "Nessuno"], ["CF", "Codice fiscale"], ["ID", "Documento d'identità"]) },
        { nome: "codice_fiscale", etichetta: "Codice fiscale", valore: p.codice_fiscale, obbligatorio: true, pattern: CF, maiuscolo: true, max: 16, errore: "Il codice fiscale ha 16 caratteri", se: ["tipo_documento", "CF"] },
        { nome: "numero_documento", etichetta: "Numero del documento", valore: p.numero_documento, obbligatorio: true, min: 5, maiuscolo: true, se: ["tipo_documento", "ID"] },
        { nome: "note", etichetta: "Note", tipo: "area", valore: p.note, nullo: true },
      ] },
    ],
  };
}));

/* ---------- Squadre ---------- */

router.get("/admin/squadre/nuova", isLoggedIn, isAdmin, pagina(async () => {
  const anno = new Date().getFullYear();
  return {
    titolo: "Nuova squadra", sottotitolo: "Logo, rosa e dirigenti si aggiungono dopo, dalla pagina della squadra.",
    indietro: "/admin/squadre", indietroTesto: "Squadre", admin: true,
    azione: "/createsquadra", salva: "Crea squadra",
    sezioni: [{ titolo: "La squadra", campi: [
      { nome: "nome", etichetta: "Nome", obbligatorio: true, esempio: "Es. Under 19", meta: true },
      { nome: "categoria", etichetta: "Categoria", tipo: "scelta", valore: "", meta: true, opzioni: opzioni(["", "Ricavala dal nome"], ...CATEGORIE.map((c) => [c.nome, `${c.nome}, ${c.inCampo} in campo`])) },
      { nome: "annoFondazione", etichetta: "Anno", tipo: "number", valore: anno, min: 1900, max: anno, obbligatorio: true, meta: true },
    ] }],
  };
}));

/** Pagine dentro una squadra: stessi permessi degli endpoint che salvano. */
const suSquadra = (descrivi) => [isLoggedIn, isSquadraDirigente, pagina(async (req, res) => {
  const squadra = await oppureNull(squadreDao.getSquadraById(req.params.id));
  if (!squadra) return nonTrovato(res, "Squadra non trovata");
  const p = await descrivi(squadra, req, res);
  return p && { indietro: `/squadre/gestione/${squadra.id}`, indietroTesto: squadra.nome, ...p };
})];

const paginaGiocatore = (squadra, g = {}, foto = "") => ({
  indietro: g.id ? `/squadre/gestione/${squadra.id}/giocatori/${g.id}/scheda` : `/squadre/gestione/${squadra.id}/rosa`, indietroTesto: g.id ? "Scheda" : "Rosa",
  titolo: g.id ? `${g.nome} ${g.cognome}` : "Nuovo giocatore", sottotitolo: squadra.nome,
  azione: `/squadre/${squadra.id}/giocatori${g.id ? `/${g.id}` : ""}`, metodo: g.id ? "PUT" : "POST", formato: "multipart",
  salva: g.id ? "Salva modifiche" : "Aggiungi alla rosa",
  sezioni: [
    { titolo: "Anagrafica", campi: [
      { nome: "nome", etichetta: "Nome", valore: g.nome, obbligatorio: true, meta: true },
      { nome: "cognome", etichetta: "Cognome", valore: g.cognome, obbligatorio: true, meta: true },
      { nome: "data_nascita", etichetta: "Data di nascita", tipo: "date", valore: giorno(g.data_nascita), max: giorno(new Date()), meta: true },
      { nome: "nazionalita", etichetta: "Nazionalità", valore: g.nazionalita, esempio: "Italiana", meta: true },
    ] },
    { titolo: "In campo", campi: [
      { nome: "ruolo", etichetta: "Ruolo", tipo: "opzioni", valore: g.ruolo, obbligatorio: true, opzioni: opzioni("Portiere", "Difensore", "Centrocampista", "Attaccante") },
      { nome: "numero_maglia", etichetta: "Numero di maglia", tipo: "number", valore: g.numero_maglia, min: 1, max: 99, meta: true },
      { nome: "piede_preferito", etichetta: "Piede preferito", tipo: "scelta", valore: g.piede_preferito || "", meta: true, opzioni: opzioni(["", "Non indicato"], "Destro", "Sinistro", "Ambidestro", ...(g.piede_preferito && !["Destro", "Sinistro", "Ambidestro"].includes(g.piede_preferito) ? [g.piede_preferito] : [])) },
    ] },
    { titolo: "Foto", nota: "Fino a 5 MB.", campi: [{ nome: "foto", etichetta: "Scegli una foto", tipo: "foto", tonda: true, anteprima: foto }] },
  ],
});

router.get("/squadre/gestione/:id(\\d+)/giocatori/nuovo", ...suSquadra((squadra) => paginaGiocatore(squadra)));

router.get("/squadre/gestione/:id(\\d+)/giocatori/:voce(\\d+)", ...suSquadra(async (squadra, req, res) => {
  const g = await oppureNull(squadreDao.getGiocatoreById(req.params.voce));
  if (!g || String(g.squadra_id) !== String(squadra.id)) return nonTrovato(res, "Giocatore non trovato");
  const foto = g.id_immagine ? await galleriaDao.getImmagineById(g.id_immagine) : null;
  return paginaGiocatore(squadra, g, foto && foto.url);
}));

const paginaDirigente = (squadra, d) => ({
  indietro: `/squadre/gestione/${squadra.id}/staff`, indietroTesto: "Staff",
  titolo: d ? `${d.nome} ${d.cognome}` : "Nuovo dirigente", sottotitolo: squadra.nome,
  azione: `/squadre/${squadra.id}/dirigenti${d ? `/${d.id}` : ""}`, metodo: d ? "PUT" : "POST",
  salva: d ? "Salva modifiche" : "Aggiungi allo staff",
  fissi: d ? { userId: d.utente_id } : {},
  sezioni: [
    ...(d ? [] : [{ titolo: "Persona", nota: "Deve essere già iscritta al sito.", campi: [
      { nome: "userId", etichetta: "Cerca per nome o cognome", tipo: "cerca", fonte: "/api/search-users?role=dirigente&q=", obbligatorio: true },
    ] }]),
    { titolo: "Incarico", campi: [
      { nome: "ruolo", etichetta: "Ruolo", tipo: "opzioni", valore: d && d.ruolo, obbligatorio: true, opzioni: opzioni("Presidente", "Vice Presidente", "Allenatore", "Vice Allenatore", "Dirigente", "Segretario", "Tesoriere") },
      { nome: "data_nomina", etichetta: "Dal", tipo: "date", valore: giorno(d && d.data_nomina), meta: true },
      { nome: "data_scadenza", etichetta: "Al", tipo: "date", valore: giorno(d && d.data_scadenza), meta: true, aiuto: "Vuoto se non c'è una scadenza" },
    ] },
  ],
});

router.get("/squadre/gestione/:id(\\d+)/dirigenti/nuovo", isLoggedIn, isStaffOrAdmin, ...suSquadra((squadra) => paginaDirigente(squadra)));

router.get("/squadre/gestione/:id(\\d+)/dirigenti/:voce(\\d+)", isLoggedIn, isStaffOrAdmin, ...suSquadra(async (squadra, req, res) => {
  const d = (await dirigentiDao.getDirigentiBySquadra(squadra.id)).find((x) => String(x.id) === req.params.voce);
  return d ? paginaDirigente(squadra, d) : nonTrovato(res, "Dirigente non trovato");
}));

router.get("/squadre/gestione/:id(\\d+)/impostazioni", isLoggedIn, isAdmin, ...suSquadra(async (squadra) => {
  const logo = squadra.id_immagine ? await galleriaDao.getImmagineById(squadra.id_immagine) : null;
  return {
    titolo: "Nome, categoria e logo", sottotitolo: squadra.nome,
    azione: `/squadre/${squadra.id}`, metodo: "PUT", formato: "multipart", salva: "Salva modifiche",
    sezioni: [
      { titolo: "La squadra", campi: [
        { nome: "nome", etichetta: "Nome", valore: squadra.nome, obbligatorio: true, meta: true },
        { nome: "categoria", etichetta: "Categoria", tipo: "scelta", valore: squadra.categoria || "", meta: true, opzioni: opzioni(["", "Ricavala dal nome"], ...CATEGORIE.map((c) => [c.nome, `${c.nome}, ${c.inCampo} in campo`])) },
        { nome: "anno", etichetta: "Anno", tipo: "number", valore: squadra.anno_fondazione, min: 1900, max: new Date().getFullYear(), obbligatorio: true, meta: true },
      ] },
      { titolo: "Logo", nota: "Fino a 5 MB.", campi: [{ nome: "logo", etichetta: "Scegli un logo", tipo: "foto", anteprima: logo && logo.url }] },
    ],
  };
}));

/* ---------- Galleria, popup, temi, campionati ---------- */

const elencoGalleria = { indietro: "/admin/galleria", indietroTesto: "Galleria", admin: true };

router.get("/admin/galleria/nuova", isLoggedIn, isAdmin, pagina(async () => ({
  ...elencoGalleria, titolo: "Nuova foto",
  azione: "/UploadImmagine", formato: "multipart", salva: "Pubblica la foto",
  sezioni: [{ titolo: "Foto", nota: "Fino a 5 MB.", campi: [
    { nome: "image", etichetta: "Scegli una foto", tipo: "foto", obbligatorio: true },
    { nome: "descrizione", etichetta: "Descrizione", tipo: "area", aiuto: "La leggono anche gli screen reader: di' cosa si vede." },
  ] }],
})));

router.get("/admin/galleria/:id(\\d+)/modifica", isLoggedIn, isAdmin, pagina(async (req, res) => {
  const foto = await galleriaDao.getImmagineById(req.params.id);
  if (!foto) return nonTrovato(res, "Foto non trovata");
  return {
    ...elencoGalleria, titolo: "Descrizione della foto", foto: foto.url,
    azione: `/UpdateImmagine/${foto.id}`, metodo: "PUT",
    sezioni: [{ titolo: "Descrizione", campi: [{ nome: "descrizione", etichetta: "Cosa si vede", tipo: "area", valore: foto.descrizione }] }],
  };
}));

const paginaPop = (pop = {}) => {
  const mese = (nome, etichetta) => ({ nome, etichetta, tipo: "scelta", valore: pop[nome] || "", nullo: true, obbligatorio: true, meta: true, se: ["tipo", "default"], opzioni: opzioni(["", "Mese"], ...MESI.map((m, i) => [i + 1, m])) });
  const numero = (nome, etichetta) => ({ nome, etichetta, tipo: "number", valore: pop[nome], min: 1, max: 31, obbligatorio: true, meta: true, se: ["tipo", "default"] });
  return {
    titolo: pop.id ? "Modifica popup" : "Nuovo popup", sottotitolo: "L'avviso che si apre a chi visita la homepage.",
    indietro: "/admin/pops", indietroTesto: "Popup", admin: true,
    azione: pop.id ? `/pop/${pop.id}` : "/pop", metodo: pop.id ? "PUT" : "POST", salva: pop.id ? "Salva modifiche" : "Crea popup",
    anteprima: "pop",
    sezioni: [
      { titolo: "Messaggio", campi: [
        { nome: "titolo", etichetta: "Titolo", valore: pop.titolo, obbligatorio: true, max: 255 },
        { nome: "messaggio", etichetta: "Testo", tipo: "area", valore: pop.messaggio, obbligatorio: true, max: 1000 },
      ] },
      { titolo: "Aspetto", campi: [
        { nome: "icona", etichetta: "Simbolo", valore: pop.icona || "📢", max: 10, aiuto: "Un'emoji" },
        { nome: "colore_primario", etichetta: "Primo colore", tipo: "color", valore: pop.colore_primario || "#3b82f6", meta: true },
        { nome: "colore_secondario", etichetta: "Secondo colore", tipo: "color", valore: pop.colore_secondario || "#1e40af", meta: true },
      ] },
      { titolo: "Quando appare", campi: [
        { nome: "tipo", etichetta: "Ripetizione", tipo: "opzioni", valore: pop.tipo || "custom", opzioni: opzioni(["custom", "Una volta sola"], ["default", "Ogni anno"]) },
        { nome: "data_inizio", etichetta: "Dal", tipo: "date", valore: giorno(pop.data_inizio), meta: true, se: ["tipo", "custom"] },
        { nome: "data_fine", etichetta: "Al", tipo: "date", valore: giorno(pop.data_fine), meta: true, se: ["tipo", "custom"] },
        numero("giorno_inizio", "Dal giorno"), mese("mese_inizio", "Mese di inizio"),
        numero("giorno_fine", "Al giorno"), mese("mese_fine", "Mese di fine"),
        { nome: "attivo", etichetta: "Attivo", tipo: "interruttore", valore: pop.id ? !!pop.attivo : true },
      ] },
    ],
  };
};

router.get("/admin/pops/nuovo", isLoggedIn, isAdmin, pagina(async () => paginaPop()));

router.get("/admin/pops/:id(\\d+)/modifica", isLoggedIn, isAdmin, pagina(async (req, res) => {
  // I popup di sistema non si modificano (lo rifiuta anche il salvataggio)
  const pop = (await popsDao.getAllPops()).find((x) => String(x.id) === req.params.id && !x.is_system);
  return pop ? paginaPop(pop) : nonTrovato(res, "Popup non trovato");
}));

router.get("/admin/temi/nuovo", isLoggedIn, isAdmin, pagina(async () => {
  const colore = (nome, etichetta, valore) => ({ nome, etichetta, tipo: "color", valore, meta: true });
  return {
    titolo: "Nuovo tema", sottotitolo: "Una volta creato lo attivi dalla pagina dei temi.",
    indietro: "/admin/temi", indietroTesto: "Temi", admin: true,
    azione: "/admin/temi/crea-personalizzato", salva: "Crea tema", prepara: "tema",
    sezioni: [
      { titolo: "Nome", campi: [
        { nome: "nome", etichetta: "Nome", obbligatorio: true, esempio: "Es. Tema estivo", meta: true },
        { nome: "slug", etichetta: "Nome breve", obbligatorio: true, pattern: "[a-z0-9\\-]+", errore: "Solo lettere minuscole, numeri e trattini", aiuto: "Si compila da solo", daNome: "nome", meta: true },
        { nome: "descrizione", etichetta: "Descrizione" },
      ] },
      { titolo: "Colori", campi: [
        colore("primario", "Principale", "#0d6efd"), colore("sfondo", "Sfondo", "#ffffff"), colore("superficie", "Riquadri", "#f8fafc"),
        colore("testo", "Testo", "#1e293b"), colore("menu", "Menu", "#0d6efd"), colore("piede", "Fondo pagina", "#1e293b"),
      ] },
    ],
  };
}));

router.get("/admin/campionati/:id(\\d+)/squadre/nuova", isLoggedIn, isAdmin, pagina(async (req, res) => {
  const campionato = await campionatiDao.getCampionatoById(req.params.id);
  if (!campionato) return nonTrovato(res, "Campionato non trovato");
  const numero = (nome, etichetta, min = 0) => ({ nome, etichetta, tipo: "number", valore: min, min, meta: true });
  return {
    titolo: "Aggiungi squadra", sottotitolo: `${campionato.nome} ${campionato.stagione}`,
    indietro: `/admin/campionati/${campionato.id}/modifica`, indietroTesto: campionato.nome, admin: true,
    azione: `/api/admin/campionati/${campionato.id}/squadre`, salva: "Aggiungi squadra",
    sezioni: [
      { titolo: "Squadra", campi: [
        { nome: "nome", etichetta: "Squadra", tipo: "scelta", valore: "", obbligatorio: true, opzioni: opzioni(["", "Scegli una squadra"], ...(await squadreDao.getSquadre()).map((s) => s.nome)) },
      ] },
      { titolo: "Classifica", campi: [
        numero("posizione", "Posizione", 1), numero("punti", "Punti"), numero("vinte", "Vinte"), numero("pareggiate", "Pareggiate"),
        numero("perse", "Perse"), numero("gol_fatti", "Gol fatti"), numero("gol_subiti", "Gol subiti"),
      ] },
    ],
  };
}));

module.exports = router;
