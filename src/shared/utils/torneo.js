"use strict";

/**
 * @fileoverview Regole dei tornei: classifiche dei gironi, calendario, tabellone della fase finale.
 * Le squadre della fase finale non si salvano: si ricavano ogni volta dai risultati,
 * così correggere una partita dei gironi aggiorna anche il tabellone.
 * @module shared/utils/torneo
 */

const { sommaGiorni } = require("./calendario-allenamenti");

const FASI = { ottavi: "Ottavi di finale", quarti: "Quarti di finale", semifinale: "Semifinali", terzo: "Finale per il terzo posto", finale: "Finale" };
const SINGOLARE = { ottavi: "ottavo", quarti: "quarto", semifinale: "semifinale" };
const PER_SQUADRE = { 16: "ottavi", 8: "quarti", 4: "semifinale", 2: "finale" };

const giocata = (p) => p.gol_casa !== null && p.gol_casa !== undefined;
const punti = (fatti, subiti) => (fatti > subiti ? 3 : fatti === subiti ? 1 : 0);

function conta(squadre, partite) {
  const righe = new Map(squadre.map((s) => [s.id, { squadra: s, giocate: 0, vinte: 0, pari: 0, perse: 0, fatti: 0, subiti: 0, punti: 0 }]));
  const segna = (id, fatti, subiti) => {
    const r = righe.get(id);
    r.giocate++; r.fatti += fatti; r.subiti += subiti; r.punti += punti(fatti, subiti);
    r[fatti > subiti ? "vinte" : fatti === subiti ? "pari" : "perse"]++;
  };
  partite.filter((p) => giocata(p) && righe.has(p.casa_id) && righe.has(p.ospite_id)).forEach((p) => {
    segna(p.casa_id, p.gol_casa, p.gol_ospite);
    segna(p.ospite_id, p.gol_ospite, p.gol_casa);
  });
  return [...righe.values()];
}

/**
 * Classifica: punti, scontri diretti tra le squadre a pari punti, differenza reti, gol fatti.
 * `incerta` segna chi resta pari su tutto: chi passa lo decide la società, non l'alfabeto.
 */
function classifica(squadre, partite) {
  const righe = conta(squadre, partite);
  for (const r of righe) {
    const pari = righe.filter((x) => x.punti === r.punti).map((x) => x.squadra);
    r.diretti = pari.length > 1 ? conta(pari, partite).find((x) => x.squadra === r.squadra).punti : 0;
    r.differenza = r.fatti - r.subiti;
  }
  const confronta = (a, b) => b.punti - a.punti || b.diretti - a.diretti || b.differenza - a.differenza || b.fatti - a.fatti;
  righe.sort((a, b) => confronta(a, b) || a.squadra.nome.localeCompare(b.squadra.nome, "it"));
  righe.forEach((r, i) => {
    r.posizione = i + 1;
    r.incerta = r.giocate > 0 && [righe[i - 1], righe[i + 1]].some((x) => x && confronta(r, x) === 0);
  });
  return righe;
}

/** Tutti contro tutti: un elenco di giornate, in ognuna una squadra gioca al massimo una volta */
function giornate(elenco) {
  const giro = elenco.length % 2 ? [...elenco, null] : [...elenco];
  return Array.from({ length: giro.length - 1 }, (_, g) => {
    const coppie = [];
    for (let i = 0; i < giro.length / 2; i++) {
      const [a, b] = [giro[i], giro[giro.length - 1 - i]];
      if (a !== null && b !== null) coppie.push(g % 2 ? [b, a] : [a, b]);
    }
    giro.splice(1, 0, giro.pop());
    return coppie;
  });
}

/** Primo turno: la prima contro l'ultima, con le squadre di uno stesso girone ai lati opposti */
function tabellone(lettere, finaliste, terzoPosto) {
  if (!finaliste) return [];
  const dirette = Math.floor(finaliste / lettere.length);
  const teste = [];
  for (let posto = 1; posto <= dirette; posto++) lettere.forEach((l) => teste.push(`${posto}${l}`));
  for (let i = 1; teste.length < finaliste; i++) teste.push(`M${i}`);
  const met = finaliste / 2;
  const bit = Math.log2(met);
  const ribalta = (n) => { let r = 0; for (let i = 0; i < bit; i++) r |= ((n >> i) & 1) << (bit - 1 - i); return r; };
  const partite = Array.from({ length: met }, (_, i) => ribalta(i)).map((t, i) => ({ fase: PER_SQUADRE[finaliste], numero: i + 1, da_casa: teste[t], da_ospite: teste[finaliste - 1 - t] }));
  // Con 3, 5 o 6 gironi l'ordine da solo non basta: si scambiano gli avversari
  const stesso = (a, b) => lettere.length > 1 && !/M/.test(a.da_casa + b.da_ospite) && a.da_casa.slice(-1) === b.da_ospite.slice(-1);
  for (const p of partite.filter((x) => stesso(x, x))) {
    const q = partite.find((x) => x !== p && !stesso(p, x) && !stesso(x, p));
    if (q) [p.da_ospite, q.da_ospite] = [q.da_ospite, p.da_ospite];
  }
  for (let n = met; n > 1; n /= 2) {
    const prima = PER_SQUADRE[n * 2];
    for (let i = 1; i <= n / 2; i++) partite.push({ fase: PER_SQUADRE[n], numero: i, da_casa: `V:${prima}:${i * 2 - 1}`, da_ospite: `V:${prima}:${i * 2}` });
  }
  if (terzoPosto && finaliste >= 4) partite.splice(-1, 0, { fase: "terzo", numero: 1, da_casa: "P:semifinale:1", da_ospite: "P:semifinale:2" });
  return partite;
}

const minuti = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));
const orario = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/**
 * Calendario completo con giorno, ora e campo. Una squadra non gioca due partite insieme e,
 * quando si può, nemmeno due di fila. Finito l'orario si passa al giorno dopo.
 */
function programma({ squadre, finaliste, terzo_posto, dal, dalle, alle, durata, campi }) {
  const lettere = [...new Set(squadre.map((s) => s.girone))].sort();
  const gironi = lettere.map((l) => giornate(squadre.filter((s) => s.girone === l).map((s) => s.id)));
  const attesa = [];
  for (let g = 0; g < Math.max(0, ...gironi.map((x) => x.length)); g++) gironi.forEach((x) => (x[g] || []).forEach(([casa_id, ospite_id]) => attesa.push({ fase: "girone", casa_id, ospite_id })));
  const alGiorno = Math.floor((minuti(alle) - minuti(dalle)) / durata);
  if (alGiorno < 1) throw new Error("Tra l'inizio e la fine non ci sta nemmeno una partita.");
  let turno = 0;
  const uscita = [];
  const metti = (p, campo) => uscita.push({ ...p, data: sommaGiorni(dal, Math.floor(turno / alGiorno)), ora: orario(minuti(dalle) + (turno % alGiorno) * durata), campo });

  let prima = new Set();
  let numero = 0;
  while (attesa.length) {
    const ora = new Set();
    for (const campo of campi) {
      const libera = (p) => !ora.has(p.casa_id) && !ora.has(p.ospite_id);
      let i = attesa.findIndex((p) => libera(p) && !prima.has(p.casa_id) && !prima.has(p.ospite_id));
      if (i < 0) i = attesa.findIndex(libera);
      if (i < 0) break;
      const [p] = attesa.splice(i, 1);
      ora.add(p.casa_id).add(p.ospite_id);
      metti({ ...p, numero: ++numero }, campo);
    }
    prima = ora;
    turno++;
  }
  const finali = tabellone(lettere, finaliste, terzo_posto);
  for (const fase of Object.keys(FASI)) {
    const sue = finali.filter((p) => p.fase === fase);
    for (let i = 0; i < sue.length; i += campi.length, turno++) sue.slice(i, i + campi.length).forEach((p, k) => metti(p, campi[k]));
  }
  return uscita;
}

/** Come si legge un posto ancora da decidere: "Prima girone A", "Vincente quarto 1" */
const ORDINALI = ["Prima", "Seconda", "Terza", "Quarta", "Quinta", "Sesta", "Settima", "Ottava"];
function etichetta(da, dirette) {
  const posto = /^(\d+)([A-H])$/.exec(da || "");
  if (posto) return `${ORDINALI[posto[1] - 1] || `${posto[1]}ª`} girone ${posto[2]}`;
  const migliore = /^M(\d+)$/.exec(da || "");
  if (migliore) return `${migliore[1] === "1" ? "Migliore" : `${migliore[1]}ª migliore`} ${(ORDINALI[dirette] || "esclusa").toLowerCase()}`;
  const [chi, fase, n] = String(da || "").split(":");
  if (!SINGOLARE[fase]) return "Da decidere";
  return `${chi === "V" ? "Vincente" : "Perdente"} ${SINGOLARE[fase]} ${n}`;
}

const vincente = (p) => {
  if (!giocata(p) || !p.casa || !p.ospite) return null;
  const [c, o] = p.gol_casa !== p.gol_ospite ? [p.gol_casa, p.gol_ospite] : [p.rigori_casa, p.rigori_ospite];
  return c === o || c === null || c === undefined ? null : c > o ? p.casa : p.ospite;
};

/** Mette insieme squadre e partite salvate: classifiche, tabellone risolto, cosa manca */
function componi({ finaliste = 0, terzo_posto = false, squadre, partite }) {
  const perId = new Map(squadre.map((s) => [s.id, s]));
  const lettere = [...new Set(squadre.map((s) => s.girone))].sort();
  const dirette = lettere.length ? Math.floor(finaliste / lettere.length) : 0;
  const gironi = lettere.map((lettera) => {
    const sue = squadre.filter((s) => s.girone === lettera);
    const gare = partite.filter((p) => p.fase === "girone" && sue.some((s) => s.id === p.casa_id) && sue.some((s) => s.id === p.ospite_id));
    const righe = classifica(sue, gare);
    return { lettera, righe, finito: gare.length === (sue.length * (sue.length - 1)) / 2 && gare.every(giocata) };
  });
  const tutti = gironi.length > 0 && gironi.every((g) => g.finito);

  // Migliori tra le prime escluse: a partite diverse si confronta la media
  const media = (r, campo) => r[campo] / (r.giocate || 1);
  const meglio = (a, b) => media(b, "punti") - media(a, "punti") || media(b, "differenza") - media(a, "differenza") || media(b, "fatti") - media(a, "fatti");
  const escluse = gironi.map((g) => g.righe[dirette]).filter(Boolean).sort(meglio);

  const esiti = new Map();
  const cerca = (da) => {
    const posto = /^(\d+)([A-H])$/.exec(da || "");
    if (posto) {
      const g = gironi.find((x) => x.lettera === posto[2]);
      const r = g && g.finito && g.righe[posto[1] - 1];
      return r && !r.incerta ? r.squadra : null;
    }
    const migliore = /^M(\d+)$/.exec(da || "");
    if (migliore) {
      const i = migliore[1] - 1;
      const pari = [escluse[i - 1], escluse[i + 1]].some((x) => x && escluse[i] && meglio(escluse[i], x) === 0);
      return tutti && escluse[i] && !escluse[i].incerta && !pari ? escluse[i].squadra : null;
    }
    const [chi, fase, n] = String(da || "").split(":");
    const p = esiti.get(`${fase}:${n}`);
    const v = p && p.vincente;
    return v ? (chi === "V" ? v : v === p.casa ? p.ospite : p.casa) : null;
  };
  const risolvi = (p) => {
    const casa = perId.get(p.casa_id) || cerca(p.da_casa);
    const ospite = perId.get(p.ospite_id) || cerca(p.da_ospite);
    const r = { ...p, casa, ospite, nomeCasa: casa ? casa.nome : etichetta(p.da_casa, dirette), nomeOspite: ospite ? ospite.nome : etichetta(p.da_ospite, dirette), giocata: giocata(p) };
    r.vincente = vincente(r);
    esiti.set(`${p.fase}:${p.numero}`, r);
    return r;
  };
  const risolte = ["girone", ...Object.keys(FASI)].flatMap((fase) => partite.filter((p) => p.fase === fase).sort((a, b) => a.numero - b.numero).map(risolvi));
  const finali = Object.entries(FASI).map(([fase, nome]) => ({ fase, nome, partite: risolte.filter((p) => p.fase === fase) })).filter((f) => f.partite.length);

  const firma = (elenco) => elenco.map((p) => `${p.fase}${p.numero}${p.da_casa}${p.da_ospite}`).sort().join();
  const attese = gironi.reduce((n, g) => n + (g.righe.length * (g.righe.length - 1)) / 2, 0);
  const daRifare = partite.length > 0 && (partite.filter((p) => p.fase === "girone").length !== attese || firma(partite.filter((p) => p.fase !== "girone")) !== firma(tabellone(lettere, finaliste, terzo_posto)));
  const quando = (p) => `${p.data || "9"} ${p.ora || "99"} ${String(p.numero).padStart(4, "0")}`;
  return {
    gironi, finali, dirette, daRifare,
    partite: [...risolte].sort((a, b) => quando(a).localeCompare(quando(b))),
    inParita: finaliste ? gironi.filter((g) => g.finito && g.righe.some((r) => r.incerta)).map((g) => g.lettera) : [],
    campione: (esiti.get("finale:1") || {}).vincente || null,
  };
}

module.exports = { FASI, classifica, giornate, tabellone, programma, etichetta, componi };
