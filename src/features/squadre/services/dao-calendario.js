"use strict";

/**
 * @fileoverview Impegni della settimana per la pagina pubblica: allenamenti e partite di tutte le squadre.
 * Solo squadra, orario e luogo: titoli e note degli appelli li scrive l'allenatore per sé e non escono da qui.
 * @module features/squadre/services/dao-calendario
 */

const db = require("../../../core/config/database");
const cal = require("../../../shared/utils/calendario-allenamenti");
const { nome: nomeParti } = require("../../../shared/utils/parti-campo");
const { componi } = require("../../../shared/utils/torneo");
const daoTornei = require("../../tornei/services/dao-tornei");
const occupazioni = require("../../prenotazioni/services/dao-occupazioni");

const righe = async (sql, parametri) => (await db.query(sql, parametri)).rows;
/** Una tabella non ancora creata non deve spegnere tutta la pagina */
const facoltativo = (p) => p.catch((err) => { if (err.code === "42P01" || err.code === "42703") return []; throw err; });

const squadre = () => righe("SELECT id, nome FROM SQUADRE ORDER BY nome", []);

const orari = () =>
  righe(`SELECT squadra_id, giorno, to_char(ora_inizio, 'HH24:MI') AS ora_inizio, to_char(ora_fine, 'HH24:MI') AS ora_fine, luogo,
                to_char(created_at AT TIME ZONE 'Europe/Rome', 'YYYY-MM-DD') AS dal FROM ORARI_ALLENAMENTO`, []);

const sedute = (dal, al) =>
  righe(`SELECT squadra_id, to_char(data, 'YYYY-MM-DD') AS data, to_char(ora_inizio, 'HH24:MI') AS ora_inizio, to_char(ora_fine, 'HH24:MI') AS ora_fine,
                tipo, luogo, annullata
         FROM SEDUTE WHERE data BETWEEN $1 AND $2 AND evento_id IS NULL AND tipo IN ('allenamento', 'partita')`, [dal, al]);

const eventi = (dal, al) =>
  righe(`SELECT e.id, e.titolo, e.tipo_evento, e.squadra_id, e.luogo, to_char(e.data_inizio, 'YYYY-MM-DD') AS data, to_char(e.data_inizio, 'HH24:MI') AS ora_inizio,
                to_char(e.data_fine, 'YYYY-MM-DD') AS fino, to_char(e.data_fine, 'HH24:MI') AS ora_fine
         FROM EVENTI e WHERE e.pubblicato = TRUE AND e.tipo_evento IN ('Partita', 'Torneo')
           AND e.data_inizio::date <= $2::date AND COALESCE(e.data_fine, e.data_inizio)::date >= $1::date`, [dal, al]);

const torneiConPartite = (dal, al) =>
  righe(`SELECT DISTINCT e.id, e.titolo FROM TORNEO_PARTITE p JOIN EVENTI e ON e.id = p.evento_id
         WHERE e.pubblicato = TRUE AND p.data BETWEEN $1 AND $2`, [dal, al]);

/** Allenamenti di una squadra: quelli tipici, quelli dell'appello, i campi prenotati */
function allenamenti(id, tipici, salvate, campi, nomeCampo, dal, al) {
  const sue = salvate.filter((s) => s.squadra_id === id && s.tipo === "allenamento");
  const elenco = [...cal.previsti(tipici.filter((o) => o.squadra_id === id), sue, dal, al), ...sue];
  const liberi = campi.filter((o) => o.squadra_id === id);
  const uscita = elenco.map((a) => {
    const i = liberi.findIndex((o) => o.data === a.data && o.ora_inizio < (a.ora_fine || "24:00") && a.ora_inizio < o.ora_fine);
    const campo = i >= 0 ? liberi.splice(i, 1)[0] : null;
    return { data: a.data, ora_inizio: a.ora_inizio, ora_fine: a.ora_fine, luogo: campo ? nomeCampo(campo) : a.luogo, annullato: Boolean(a.annullata) };
  });
  // Un campo prenotato senza giorno tipico è comunque un allenamento
  liberi.forEach((o) => uscita.push({ data: o.data, ora_inizio: o.ora_inizio, ora_fine: o.ora_fine, luogo: nomeCampo(o), annullato: false }));
  return uscita.map((a) => ({ ...a, tipo: "allenamento", squadre: [id] }));
}

/** Impegni tra due date, in ordine: { tipo, data, ora_inizio, ora_fine, titolo, luogo, squadre, risultato, link, annullato } */
async function impegni(dal, al) {
  const [elenco, tipici, salvate, campi, occupati, gare, tornei] = await Promise.all([
    squadre(), facoltativo(orari()), facoltativo(sedute(dal, al)), facoltativo(occupazioni.campi()), facoltativo(occupazioni.tra(dal, al)), eventi(dal, al), facoltativo(torneiConPartite(dal, al)),
  ]);
  const nomi = new Map(elenco.map((s) => [s.id, s.nome]));
  const nomeCampo = (o) => {
    const c = campi.find((x) => x.id === o.campo_id);
    if (!c) return null;
    return c.parti === 1 ? c.nome : `${c.nome}, ${nomeParti(o.parti, c.parti).replace(/^./, (x) => x.toLowerCase())}`;
  };
  const partite = [];
  const inDettaglio = new Set();
  const nostreNelTorneo = new Map();
  await Promise.all([...new Map([...gare.filter((e) => e.tipo_evento === "Torneo"), ...tornei].map((t) => [t.id, t])).values()].map(async (t) => {
    const dati = await daoTornei.torneo(t.id).catch((err) => { if (err.code === "42P01") return null; throw err; });
    if (!dati) return;
    nostreNelTorneo.set(t.id, dati.squadre.map((s) => s.squadra_id).filter(Boolean));
    for (const p of componi(dati).partite) {
      const nostre = [p.casa, p.ospite].map((s) => s && s.squadra_id).filter(Boolean);
      if (!nostre.length || !p.data || p.data < dal || p.data > al) continue;
      inDettaglio.add(t.id);
      partite.push({ tipo: "partita", data: p.data, ora_inizio: p.ora, titolo: `${p.nomeCasa} - ${p.nomeOspite}`, sotto: t.titolo, luogo: p.campo, squadre: nostre, link: `/evento/${t.id}`, risultato: p.giocata ? `${p.gol_casa} - ${p.gol_ospite}` : null });
    }
  }));
  gare.filter((e) => !inDettaglio.has(e.id)).forEach((e) => partite.push({
    tipo: "partita", data: e.data < dal ? dal : e.data, ora_inizio: e.data < dal ? null : e.ora_inizio, ora_fine: e.fino === e.data && e.ora_fine > e.ora_inizio ? e.ora_fine : null,
    titolo: e.titolo, sotto: e.fino > e.data ? `Fino al ${cal.dataEstesa(e.fino, { day: "numeric", month: "long" })}` : null,
    luogo: e.luogo, squadre: [...new Set([e.squadra_id, ...(nostreNelTorneo.get(e.id) || [])].filter(Boolean))], link: `/evento/${e.id}`,
  }));
  salvate.filter((s) => s.tipo === "partita").forEach((s) => {
    // La stessa partita può esserci anche come evento pubblicato
    if (partite.some((p) => p.data === s.data && p.squadre.includes(s.squadra_id))) return;
    partite.push({ tipo: "partita", data: s.data, ora_inizio: s.ora_inizio, ora_fine: s.ora_fine, titolo: "Partita", luogo: s.luogo, squadre: [s.squadra_id], annullato: s.annullata });
  });
  const tutti = [...elenco.flatMap((s) => allenamenti(s.id, tipici, salvate, occupati, nomeCampo, dal, al)), ...partite];
  return {
    squadre: elenco,
    impegni: tutti.map((i) => ({ ...i, nomi: i.squadre.map((id) => nomi.get(id)).filter(Boolean) }))
      .sort((a, b) => (a.data + (a.ora_inizio || "")).localeCompare(b.data + (b.ora_inizio || ""))),
  };
}

module.exports = { impegni };
