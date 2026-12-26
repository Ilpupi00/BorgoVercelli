"use strict";

/** Tutto quello che serve alla pagina del profilo. Una parte che non si legge resta vuota, il resto si apre. */

const db = require("../../../core/config/database");
const userDao = require("./dao-user");
const daoPreferenze = require("./dao-preferenze");
const daoDatiPersonali = require("./dao-dati-personali");
const dirigentiDao = require("../../squadre/services/dao-dirigenti-squadre");
const notizieDao = require("../../notizie/services/dao-notizie");
const eventiDao = require("../../eventi/services/dao-eventi");
const recensioniDao = require("../../recensioni/services/dao-recensioni");
const daoBadge = require("../../badge/services/dao-badge");

const RUOLI = ["Utente", "Admin", "Presidente", "Vice presidente", "Dirigente", "Segretario", "Gestore campo", "Redattore"];
/** Chi può creare notizie ed eventi e modificare questi ultimi; vice, dirigenti e segretari possono averne scritti prima */
const CREA = [1, 2, 7];
const AUTORI = [1, 2, 3, 4, 5, 7];
/** Le stesse pagine che ogni ruolo può aprire davvero */
const GESTIONE = [
  { href: "/admin", icona: "bi-speedometer2", testo: "Pannello admin", ruoli: [1] },
  { href: "/admin/prenotazioni", icona: "bi-calendar-check", testo: "Prenotazioni", ruoli: [2, 3, 5, 6] },
  { href: "/admin/campi", icona: "bi-geo-alt", testo: "Campi", ruoli: [2, 3, 5, 6] },
  { href: "/admin/squadre", icona: "bi-people", testo: "Squadre", ruoli: [2, 3, 5] },
  { href: "/admin/notizie", icona: "bi-newspaper", testo: "Notizie", ruoli: [2, 3, 5, 7] },
  { href: "/admin/eventi", icona: "bi-calendar-event", testo: "Eventi", ruoli: [2, 3, 5, 7] },
];

const oppure = (promessa, vuoto) =>
  promessa.catch((err) => {
    console.error("[profilo]", err && (err.message || err.error));
    return vuoto;
  });

/** Le prossime partite prenotate, dalla più vicina */
const prossime = async (utenteId) =>
  (await db.query(
    `SELECT p.id, p.stato, p.campo_id, c.nome AS campo, to_char(p.data_prenotazione, 'YYYY-MM-DD') AS giorno,
       to_char(p.ora_inizio, 'HH24:MI') AS inizio, to_char(p.ora_fine, 'HH24:MI') AS fine
     FROM PRENOTAZIONI p LEFT JOIN CAMPI c ON c.id = p.campo_id
     WHERE p.utente_id = $1 AND p.stato IN ('confermata', 'in_attesa')
       AND p.data_prenotazione + p.ora_fine > (NOW() AT TIME ZONE 'Europe/Rome')
     ORDER BY p.data_prenotazione, p.ora_inizio LIMIT 3`,
    [utenteId]
  )).rows;

async function leggi(id) {
  const utente = await userDao.getUserById(id);
  const ruolo = utente.tipo_utente_id;
  const crea = CREA.includes(ruolo);
  const scrive = AUTORI.includes(ruolo);
  const [imageUrl, preferenze, personali, numeri, partite, squadre, recensioni, badge, notizie, eventi] = await Promise.all([
    oppure(userDao.getImmagineProfiloByUserId(id), null),
    oppure(daoPreferenze.getByUtenteId(id), null),
    oppure(daoDatiPersonali.getByUtenteId(id), null),
    oppure(userDao.getUserStats(id), null),
    oppure(prossime(id), null),
    oppure(dirigentiDao.getDirigenteByUserId(id), []),
    oppure(recensioniDao.getRecensioniByUserId(id), []),
    oppure(daoBadge.situazione(id), null),
    scrive ? oppure(notizieDao.getNotiziePersonali(id), []) : [],
    scrive ? oppure(eventiDao.getEventiPersonali(id), []) : [],
  ]);
  const contenuti = [
    ...(notizie || []).map((n) => ({ tipo: "Notizia", titolo: n.titolo, online: Boolean(n.pubblicata), quando: n.data_pubblicazione || n.created_at, vedi: `/notizia/${n.id || n.N_id}`, modifica: `/notizie/edit/${n.id || n.N_id}` })),
    ...(eventi || []).map((e) => ({ tipo: "Evento", titolo: e.titolo, online: Boolean(e.pubblicato), quando: e.data_inizio, vedi: `/evento/${e.id}`, modifica: crea ? `/evento/crea-evento/${e.id}` : null })),
  ].sort((a, b) => a.online - b.online || new Date(b.quando || 0) - new Date(a.quando || 0));
  return {
    imageUrl,
    preferenze: preferenze || {},
    personali: personali || {},
    prenotate: Number(numeri && numeri.prenotazioni_totali) || 0,
    partite,
    squadre: [].concat(squadre || []).filter((s) => s.squadra_id),
    recensioni: recensioni || [],
    badge,
    contenuti,
    crea,
    ruolo: RUOLI[ruolo] || utente.tipo_utente_nome || "Utente",
    gestione: GESTIONE.filter((v) => v.ruoli.includes(ruolo)),
    utente,
  };
}

module.exports = { leggi };
