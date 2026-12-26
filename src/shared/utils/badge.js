"use strict";

/**
 * @fileoverview I badge degli utenti: quali esistono e quando si ottengono.
 * Il codice salvato nel database è "famiglia-livello" (es. partite-2): non cambiarlo dopo il rilascio.
 * @module shared/utils/badge
 */

/** `livelli`: [soglia, nome, cosa serve]. `conta`: quale numero dell'utente guarda la famiglia */
const FAMIGLIE = {
  squadra: { titolo: "In squadra", icona: "bi-person-heart", conta: "iscritto", livelli: [[1, "Uno di noi", "Crea il tuo account"]] },
  partite: { titolo: "In campo", icona: "bi-calendar-check", unita: "partite", conta: "partite", livelli: [[1, "Calcio d'inizio", "Gioca la prima partita prenotata"], [5, "Titolare", "Gioca 5 partite prenotate"], [20, "Bandiera", "Gioca 20 partite prenotate"]] },
  tuttocampo: { titolo: "Tuttocampo", icona: "bi-map", unita: "campi", conta: "campi", livelli: [[3, "Tuttocampo", "Gioca su 3 campi diversi"]] },
  riflettori: { titolo: "Sotto i riflettori", icona: "bi-moon-stars", conta: "sera", livelli: [[1, "Sotto i riflettori", "Gioca una partita dalle 21 in poi"]] },
  mattino: { titolo: "Primo sul campo", icona: "bi-sunrise", conta: "mattina", livelli: [[1, "Primo sul campo", "Gioca una partita prima delle 10"]] },
  eventi: { titolo: "Agli eventi", icona: "bi-people", unita: "eventi", conta: "eventi", livelli: [[1, "C'ero anch'io", "Partecipa a un evento"], [3, "Presenza fissa", "Partecipa a 3 eventi"], [10, "Anima della festa", "Partecipa a 10 eventi"]] },
  voce: { titolo: "Voce in campo", icona: "bi-chat-quote", conta: "recensioni", livelli: [[1, "Voce in campo", "Scrivi una recensione"]] },
  penna: { titolo: "In redazione", icona: "bi-pencil", unita: "articoli", conta: "articoli", livelli: [[1, "Prima firma", "Pubblica una notizia o un evento"], [10, "Cronista", "Pubblica 10 notizie o eventi"], [30, "Prima pagina", "Pubblica 30 notizie o eventi"]] },
  anni: { titolo: "Anni insieme", icona: "bi-cake2", unita: "anni", conta: "anni", livelli: [[1, "Un anno insieme", "Resta con noi un anno"], [3, "Veterano", "Resta con noi 3 anni"], [5, "Una vita in maglia", "Resta con noi 5 anni"]] },
};

const BADGE = new Map(
  Object.entries(FAMIGLIE).flatMap(([famiglia, f]) =>
    f.livelli.map(([soglia, nome, come], i) => [`${famiglia}-${i + 1}`, {
      codice: `${famiglia}-${i + 1}`, famiglia, nome, come, soglia, icona: f.icona,
      // Le famiglie con un solo livello hanno il metallo più prezioso: non c'è altro da raggiungere
      metallo: f.livelli.length === 1 ? 3 : i + 1,
      numero: f.livelli.length > 1 ? soglia : null,
    }])
  )
);

/** Codici raggiunti con questi numeri */
const raggiunti = (numeri) => [...BADGE.values()].filter((b) => (numeri[FAMIGLIE[b.famiglia].conta] || 0) >= b.soglia).map((b) => b.codice);

/** Quello che serve per disegnarlo accanto a un nome; null se il codice non esiste più */
const vetrina = (codice) => {
  const b = BADGE.get(codice);
  return b ? { nome: b.nome, icona: b.icona, metallo: b.metallo, famiglia: b.famiglia } : null;
};

module.exports = { FAMIGLIE, BADGE, raggiunti, vetrina };
