"use strict";

/**
 * @fileoverview Date degli allenamenti: giorni tipici, stagione, appelli da fare.
 * Le date sono testi "AAAA-MM-GG" nell'ora italiana: il server gira in UTC.
 * @module shared/utils/calendario-allenamenti
 */

const GIORNI = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];

const STATI = {
  presente: { nome: "Presente", sigla: "P" },
  ritardo: { nome: "In ritardo", sigla: "R" },
  assente: { nome: "Assente", sigla: "A" },
  giustificato: { nome: "Giustificato", sigla: "G" },
};

/** Tipi di appuntamento con l'appello */
const TIPI = { allenamento: "Allenamento", partita: "Partita", evento: "Evento" };

const oggi = (adesso = new Date()) => adesso.toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
const oraAdesso = (adesso = new Date()) => adesso.toLocaleTimeString("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" });
const utc = (iso) => new Date(`${iso}T00:00:00Z`);
const sommaGiorni = (iso, n) => new Date(utc(iso).getTime() + n * 864e5).toISOString().slice(0, 10);
const giornoSettimana = (iso) => ((utc(iso).getUTCDay() + 6) % 7) + 1;
const dataValida = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(+utc(v)) && sommaGiorni(v, 0) === v;
const dataEstesa = (iso, opzioni = { weekday: "long", day: "numeric", month: "long" }) => utc(iso).toLocaleDateString("it-IT", { timeZone: "UTC", ...opzioni });

/** Primo giorno della stagione sportiva: 1° luglio */
const inizioStagione = (iso) => `${Number(iso.slice(0, 4)) - (iso.slice(5, 7) < "07" ? 1 : 0)}-07-01`;

/** Mese "AAAA-MM": primo e ultimo giorno, mese prima e dopo */
function mese(valore) {
  const [a, m] = valore.split("-").map(Number);
  const di = (n) => new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 10);
  return { valore, dal: di(0), al: sommaGiorni(di(1), -1), prima: di(-1).slice(0, 7), dopo: di(1).slice(0, 7) };
}

/**
 * Allenamenti tipici tra due date che non hanno ancora un appello salvato.
 * Un allenamento salvato quel giorno copre quello tipico anche se l'orario è stato cambiato.
 */
function previsti(orari, sedute, dal, al) {
  const uscita = [];
  for (let data = dal; data <= al; data = sommaGiorni(data, 1)) {
    const salvati = sedute.filter((s) => s.data === data && s.tipo === "allenamento").map((s) => s.ora_inizio);
    const delGiorno = orari
      .filter((o) => o.giorno === giornoSettimana(data) && (!o.dal || data >= o.dal))
      .sort((a, b) => a.ora_inizio.localeCompare(b.ora_inizio));
    const restano = delGiorno.filter((o) => {
      const i = salvati.indexOf(o.ora_inizio);
      if (i >= 0) salvati.splice(i, 1);
      return i < 0;
    });
    restano.slice(salvati.length).forEach((o) =>
      uscita.push({ id: null, data, ora_inizio: o.ora_inizio, ora_fine: o.ora_fine, luogo: o.luogo, tipo: "allenamento" }));
  }
  return uscita;
}

module.exports = { GIORNI, STATI, TIPI, oggi, oraAdesso, sommaGiorni, giornoSettimana, dataValida, dataEstesa, inizioStagione, mese, previsti };
