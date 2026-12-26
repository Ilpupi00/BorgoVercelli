"use strict";

/**
 * @fileoverview Revisione di notizie ed eventi scritti dai redattori.
 * Un redattore nuovo non pubblica: manda in revisione e decide un admin.
 * Un redattore fidato pubblica da solo. Ognuno lavora solo sui propri contenuti.
 * @module features/revisione/services/revisione
 */

const fs = require("fs");
const db = require("../../../core/config/database");
const notifications = require("../../../shared/services/notifications");
const daoNotizie = require("../../notizie/services/dao-notizie");
const daoEventi = require("../../eventi/services/dao-eventi");

const REDATTORE = 7;
const NON_SUO = { notizia: "Questa notizia non è tua: puoi lavorare solo su quelle che scrivi.", evento: "Questo evento non è tuo: puoi lavorare solo su quelli che scrivi." };

const righe = async (sql, parametri) => (await db.query(sql, parametri)).rows;

/** Prima della migrazione il sito deve continuare a funzionare come prima */
const facoltativa = (lettura, vuoto) => lettura.catch((err) => {
  if (err.code === "42P01") return vuoto;
  throw err;
});

const daApprovare = (u) => Boolean(u && u.tipo_utente_id === REDATTORE && !u.fidato);

const carica = {
  notizia: (id) => daoNotizie.getNotiziaById(id),
  evento: (id) => daoEventi.getEventoById(id).catch((e) => { if (e && e.error === "Event not found") return null; throw e; }),
};
const pubblica = (entita, c) => Boolean(entita === "notizia" ? c.pubblicata : c.pubblicato);

const trova = async (entita, id) =>
  (await facoltativa(righe("SELECT stato, nota, versione FROM REVISIONI WHERE entita = $1 AND entita_id = $2", [entita, id]), []))[0] || null;

/** Stato di ogni contenuto in revisione: { id: { stato, nota } } */
const stati = async (entita) =>
  Object.fromEntries((await facoltativa(righe("SELECT entita_id, stato, nota FROM REVISIONI WHERE entita = $1", [entita]), [])).map((r) => [r.entita_id, r]));

const nuovaVersione = (entita, id) => righe("UPDATE REVISIONI SET versione = versione + 1 WHERE entita = $1 AND entita_id = $2", [entita, id]);

const togli = (entita, id) => facoltativa(righe("DELETE FROM REVISIONI WHERE entita = $1 AND entita_id = $2", [entita, id]), []);

/** Mette in attesa. Gli admin ricevono una notifica solo la prima volta, non a ogni salvataggio */
async function invia(entita, id, utente, titolo) {
  const prima = await trova(entita, id);
  await db.query(
    `INSERT INTO REVISIONI (entita, entita_id, stato) VALUES ($1, $2, 'attesa')
     ON CONFLICT (entita, entita_id) DO UPDATE SET stato = 'attesa', versione = REVISIONI.versione + 1,
       inviata_il = CASE WHEN REVISIONI.stato = 'attesa' THEN REVISIONI.inviata_il ELSE NOW() END`,
    [entita, id]);
  if (prima && prima.stato === "attesa") return;
  await avvisa(() => notifications.queueNotificationForAdmins({
    title: "Da approvare", body: `${utente.nome} ${utente.cognome}: ${titolo}`.slice(0, 180), icon: "/assets/images/Logo.png", url: "/admin/revisioni", tag: `revisione-${entita}-${id}`,
  }));
}

/** Una notifica che non parte non deve far fallire il salvataggio */
const avvisa = (manda) => Promise.resolve().then(manda).catch((err) => console.error("[revisione] notifica non inviata:", err && err.message));

/**
 * Decide se quello che si sta salvando va online.
 * @returns {{pubblica: boolean, dopo: (id: number, titolo: string) => Promise}} `dopo` si chiama a salvataggio riuscito
 */
async function decidi(entita, id, utente, chiede) {
  if (daApprovare(utente)) {
    // Prima di scrivere: chi sta leggendo la versione vecchia non deve poterla approvare a metà salvataggio
    if (id) await nuovaVersione(entita, id);
    return {
      pubblica: false, stato: chiede ? "attesa" : undefined,
      dopo: (nuovo, titolo) => chiede ? invia(entita, nuovo, utente, titolo)
        : righe("DELETE FROM REVISIONI WHERE entita = $1 AND entita_id = $2 AND stato = 'attesa'", [entita, nuovo]),
    };
  }
  const riga = id && utente.tipo_utente_id !== 1 && utente.tipo_utente_id !== REDATTORE ? await trova(entita, id) : null;
  if (riga) return { pubblica: false, stato: riga.stato, dopo: () => nuovaVersione(entita, id) };
  return { pubblica: chiede, dopo: (nuovo) => (chiede ? togli(entita, nuovo) : null) };
}

const no = (req, res, stato, testo) => {
  if (req.file && req.file.path) fs.unlink(req.file.path, () => {}); // foto rifiutata: non resta sul disco
  return req.method === "GET" && !(req.headers.accept || "").includes("application/json")
    ? res.status(stato).render("error", { message: testo, error: { status: stato } })
    : res.status(stato).json({ error: testo });
};

const seRedattore = (altri) => (req, res, next) =>
  req.isAuthenticated && req.isAuthenticated() && req.user.tipo_utente_id === REDATTORE ? next() : altri(req, res, next);

/** Il redattore passa solo se il contenuto è suo; per gli altri ruoli decide `altri` */
const soloSuo = (entita, altri, { elimina = false, file = false } = {}) => async (req, res, next) => {
  const u = req.isAuthenticated && req.isAuthenticated() ? req.user : null;
  if (!u || u.tipo_utente_id !== REDATTORE) return altri(req, res, next);
  try {
    const contenuto = /^\d{1,9}$/.test(req.params.id) ? await carica[entita](req.params.id) : null;
    if (!contenuto || String(contenuto.autore_id) !== String(u.id)) return no(req, res, 403, NON_SUO[entita]);
    if (daApprovare(u) && pubblica(entita, contenuto) && (elimina || file))
      return no(req, res, 409, elimina ? "È già online: per toglierlo chiedi a un admin." : "È già online: salva prima il testo, così torna in revisione, poi cambia foto e documenti.");
    // Foto e documenti fanno parte di ciò che l'admin legge
    if (file && daApprovare(u)) await nuovaVersione(entita, req.params.id);
    next();
  } catch (err) {
    console.error("[revisione]", err && (err.message || err.error));
    no(req, res, 500, "Qualcosa non ha funzionato. Riprova tra poco.");
  }
};

/** Il pulsante Pubblica/Ritira degli elenchi: ciò che è in revisione lo sblocca solo un admin */
const puoPubblicare = (entita) => async (req, res, next) => {
  try {
    if (req.user.tipo_utente_id === REDATTORE) return no(req, res, 403, "Pubblica dalla pagina di scrittura.");
    if (req.user.tipo_utente_id === 1) await togli(entita, req.params.id);
    else if (await trova(entita, req.params.id)) return no(req, res, 403, "È in revisione: può pubblicarlo solo un admin.");
    next();
  } catch (err) {
    console.error("[revisione]", err && err.message);
    no(req, res, 500, "Qualcosa non ha funzionato. Riprova tra poco.");
  }
};

/* ---------- Pagina delle revisioni ---------- */

const coda = () =>
  righe(
    `SELECT r.entita, r.entita_id AS id, r.versione, r.inviata_il, r.stato, r.nota, COALESCE(n.titolo, e.titolo) AS titolo,
            COALESCE(n.contenuto, e.descrizione) AS testo, e.data_inizio, e.luogo, u.nome, u.cognome, u.id AS autore_id, i.url AS foto,
            (SELECT COUNT(*) FROM ALLEGATI a WHERE a.entita = r.entita AND a.entita_id = r.entita_id)::int AS documenti
     FROM REVISIONI r
     LEFT JOIN NOTIZIE n ON r.entita = 'notizia' AND n.id = r.entita_id
     LEFT JOIN EVENTI e ON r.entita = 'evento' AND e.id = r.entita_id
     LEFT JOIN UTENTI u ON u.id = COALESCE(n.autore_id, e.autore_id)
     LEFT JOIN LATERAL (SELECT url FROM IMMAGINI WHERE entita_riferimento = r.entita AND entita_id = r.entita_id ORDER BY ordine LIMIT 1) i ON TRUE
     WHERE COALESCE(n.id, e.id) IS NOT NULL -- i contenuti eliminati non compaiono
     ORDER BY r.stato, r.inviata_il`
  );

const inAttesa = async () => (await facoltativa(righe(
  `SELECT COUNT(*)::int AS n FROM REVISIONI r WHERE stato = 'attesa' AND (EXISTS (SELECT 1 FROM NOTIZIE n WHERE r.entita = 'notizia' AND n.id = r.entita_id)
     OR EXISTS (SELECT 1 FROM EVENTI e WHERE r.entita = 'evento' AND e.id = r.entita_id))`), [{ n: 0 }]))[0].n;

const redattori = () =>
  righe(
    `SELECT u.id, u.nome, u.cognome, u.fidato,
            (SELECT COUNT(*) FROM NOTIZIE n WHERE n.autore_id = u.id AND n.pubblicata)::int + (SELECT COUNT(*) FROM EVENTI e WHERE e.autore_id = u.id AND e.pubblicato)::int AS pubblicati
     FROM UTENTI u WHERE u.tipo_utente_id = ${REDATTORE} ORDER BY u.cognome, u.nome`
  );

/** Chi smette di essere redattore perde la fiducia: se torna, ricomincia dalla revisione */
const togliFidato = (id) =>
  righe(`UPDATE UTENTI SET fidato = FALSE WHERE id = $1 AND fidato AND tipo_utente_id IS DISTINCT FROM ${REDATTORE}`, [id]).catch((err) => { if (err.code !== "42703") throw err; });

const impostaFidato = async (id, fidato) =>
  (await db.query(`UPDATE UTENTI SET fidato = $2 WHERE id = $1 AND tipo_utente_id = ${REDATTORE}`, [id, fidato])).rowCount > 0;

const ONLINE = {
  notizia: "UPDATE NOTIZIE SET pubblicata = TRUE, data_pubblicazione = COALESCE(data_pubblicazione, NOW()), updated_at = NOW()",
  evento: "UPDATE EVENTI SET pubblicato = TRUE, updated_at = NOW()",
};

/** Approva solo la versione letta: se l'autore l'ha cambiata nel frattempo restituisce null */
async function approva(entita, id, versione) {
  const [c] = await righe(
    `WITH ok AS (DELETE FROM REVISIONI WHERE entita = $1 AND entita_id = $2 AND versione = $3 AND stato = 'attesa' RETURNING entita_id)
     ${ONLINE[entita]} WHERE id = (SELECT entita_id FROM ok) RETURNING autore_id, titolo`,
    [entita, id, versione]);
  if (c && c.autore_id) await avvisa(() => notifications.queueNotificationForUsers([c.autore_id], { title: "Approvato, è online", body: c.titolo, icon: "/assets/images/Logo.png", url: `/${entita}/${id}`, tag: `revisione-${entita}-${id}` }));
  return c || null;
}

async function rimanda(entita, id, versione, nota) {
  const [r] = await righe("UPDATE REVISIONI SET stato = 'correggere', nota = $4 WHERE entita = $1 AND entita_id = $2 AND versione = $3 AND stato = 'attesa' RETURNING entita_id", [entita, id, versione, nota]);
  if (!r) return null;
  const c = await carica[entita](id);
  if (c && c.autore_id) await avvisa(() => notifications.queueNotificationForUsers([c.autore_id], { title: "Da correggere", body: `${c.titolo}: ${nota}`.slice(0, 180), icon: "/assets/images/Logo.png", url: entita === "notizia" ? `/notizie/edit/${id}` : `/evento/crea-evento/${id}`, tag: `revisione-${entita}-${id}` }));
  return c;
}

module.exports = { REDATTORE, daApprovare, trova, stati, togli, decidi, seRedattore, soloSuo, puoPubblicare, coda, inAttesa, redattori, impostaFidato, togliFidato, approva, rimanda };
