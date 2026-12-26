"use strict";

/**
 * @fileoverview I badge degli utenti: quali esistono e quando si ottengono.
 * L'elenco vero sta nella tabella BADGE e si modifica da /admin/badge (lo carica dao-badge.js).
 * Quello scritto qui vale finché la tabella non esiste e coincide con le righe iniziali della migrazione.
 * @module shared/utils/badge
 */

/** Cosa si può contare per assegnare un badge da solo. "mano" lo assegna un admin a chi vuole */
const REGOLE = {
  iscritto: { testo: "Avere un account" },
  partite: { testo: "Partite prenotate e giocate", unita: "partite" },
  campi: { testo: "Campi diversi su cui ha giocato", unita: "campi" },
  sera: { testo: "Partite dalle 21 in poi", unita: "partite" },
  mattina: { testo: "Partite prima delle 10", unita: "partite" },
  eventi: { testo: "Eventi a cui ha partecipato", unita: "eventi" },
  recensioni: { testo: "Recensioni scritte", unita: "recensioni" },
  articoli: { testo: "Notizie ed eventi pubblicati", unita: "articoli" },
  anni: { testo: "Anni dall'iscrizione", unita: "anni" },
  mano: { testo: "Lo assegno io a mano" },
};

const METALLI = { 1: "Bronzo", 2: "Argento", 3: "Oro" };

/** Icone tra cui scegliere (Bootstrap Icons 1.11) */
const ICONE = ("person-heart people person-arms-up person-raised-hand calendar-check calendar-heart map geo-alt compass signpost-split moon-stars sunrise sun snow cloud-rain " +
  "chat-quote megaphone pencil newspaper book mortarboard cake2 gift balloon cup-hot cup-straw trophy award star gem heart fire lightning-charge rocket-takeoff " +
  "flag bullseye dribbble shield-check hand-thumbs-up emoji-smile emoji-sunglasses stopwatch alarm clock-history bicycle camera music-note-beamed tree flower1 " +
  "house-heart key bandaid binoculars patch-check").split(" ").map((i) => `bi-${i}`);

const riga = (codice, serie, icona, metallo, conta, soglia, nome, come) => ({ codice, serie, nome, come, icona, metallo, conta, soglia, attivo: true });
const INIZIALI = [
  riga("squadra-1", "In squadra", "bi-person-heart", 3, "iscritto", 1, "Uno di noi", "Crea il tuo account"),
  riga("partite-1", "In campo", "bi-calendar-check", 1, "partite", 1, "Calcio d'inizio", "Gioca la prima partita prenotata"),
  riga("partite-2", "In campo", "bi-calendar-check", 2, "partite", 5, "Titolare", "Gioca 5 partite prenotate"),
  riga("partite-3", "In campo", "bi-calendar-check", 3, "partite", 20, "Bandiera", "Gioca 20 partite prenotate"),
  riga("tuttocampo-1", "Tuttocampo", "bi-map", 3, "campi", 3, "Tuttocampo", "Gioca su 3 campi diversi"),
  riga("riflettori-1", "Sotto i riflettori", "bi-moon-stars", 3, "sera", 1, "Sotto i riflettori", "Gioca una partita dalle 21 in poi"),
  riga("mattino-1", "Primo sul campo", "bi-sunrise", 3, "mattina", 1, "Primo sul campo", "Gioca una partita prima delle 10"),
  riga("eventi-1", "Agli eventi", "bi-people", 1, "eventi", 1, "C'ero anch'io", "Partecipa a un evento"),
  riga("eventi-2", "Agli eventi", "bi-people", 2, "eventi", 3, "Presenza fissa", "Partecipa a 3 eventi"),
  riga("eventi-3", "Agli eventi", "bi-people", 3, "eventi", 10, "Anima della festa", "Partecipa a 10 eventi"),
  riga("voce-1", "Voce in campo", "bi-chat-quote", 3, "recensioni", 1, "Voce in campo", "Scrivi una recensione"),
  riga("penna-1", "In redazione", "bi-pencil", 1, "articoli", 1, "Prima firma", "Pubblica una notizia o un evento"),
  riga("penna-2", "In redazione", "bi-pencil", 2, "articoli", 10, "Cronista", "Pubblica 10 notizie o eventi"),
  riga("penna-3", "In redazione", "bi-pencil", 3, "articoli", 30, "Prima pagina", "Pubblica 30 notizie o eventi"),
  riga("anni-1", "Anni insieme", "bi-cake2", 1, "anni", 1, "Un anno insieme", "Resta con noi un anno"),
  riga("anni-2", "Anni insieme", "bi-cake2", 2, "anni", 3, "Veterano", "Resta con noi 3 anni"),
  riga("anni-3", "Anni insieme", "bi-cake2", 3, "anni", 5, "Una vita in maglia", "Resta con noi 5 anni"),
];

/** codice → badge. È sempre lo stesso oggetto: quando l'elenco cambia, cambia il contenuto */
const BADGE = new Map();

/** Sostituisce l'elenco. L'ordine delle serie è quello delle righe; dentro una serie conta la soglia */
function imposta(righe) {
  const serie = new Map();
  for (const r of righe) serie.set(r.serie, [...(serie.get(r.serie) || []), r]);
  BADGE.clear();
  for (const gruppo of serie.values())
    for (const r of [...gruppo].sort((a, b) => a.soglia - b.soglia))
      // Il numero sullo scudetto distingue i livelli della stessa serie
      BADGE.set(r.codice, { ...r, numero: gruppo.length > 1 && r.conta !== "mano" ? r.soglia : null });
}
imposta(INIZIALI);

/** Codici raggiunti con questi numeri */
const raggiunti = (numeri) =>
  [...BADGE.values()].filter((b) => b.attivo && b.conta !== "mano" && (numeri[b.conta] || 0) >= b.soglia).map((b) => b.codice);

/** Quello che serve per disegnarlo accanto a un nome; null se il codice non esiste più */
const vetrina = (codice) => {
  const b = BADGE.get(codice);
  return b ? { nome: b.nome, icona: b.icona, metallo: b.metallo } : null;
};

module.exports = { REGOLE, METALLI, ICONE, INIZIALI, BADGE, imposta, raggiunti, vetrina };
