/**
 * File Excel del foglio presenze: il registro (giocatori per data) e i voti.
 * I totali sono formule: correggendo una casella si aggiornano.
 */
"use strict";

const ExcelJS = require("exceljs");
const asd = require("../../../shared/utils/dati-asd");
const { STATI, dataEstesa } = require("../../../shared/utils/calendario-allenamenti");
const { stile } = require("../../prenotazioni/services/report-prenotazioni");

const COLORI = { P: ["FF0E7438", "FFE3F6EA"], R: ["FF995900", "FFFDF1DC"], A: ["FFC4261B", "FFFDECEA"], G: ["FF2A27A0", "FFEBEBFA"] };
const lettera = (n) => { let s = ""; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

function foglio(wb, { nome, titolo, sottotitolo, sedute, rosa, valore, totali, colora }) {
  const { FONT, TESTO, riempi, bordoSotto, impostaStampa, intestazione, testataTabella } = stile;
  const ws = wb.addWorksheet(nome, { views: [{ state: "frozen", xSplit: 3, ySplit: 5, showGridLines: false }] });
  const prima = 4;
  const ultima = prima + sedute.length - 1;
  const colonne = ultima + totali.length;
  ws.columns = [2, 6, 28, ...sedute.map(() => 7.5), ...totali.map(() => 12)].map((width) => ({ width }));
  intestazione(ws, Math.max(colonne, 8), titolo, sottotitolo);
  const testata = ws.getRow(5);
  testataTabella(testata, 2, ["N.", "Giocatore", ...sedute.map((s) => `${s.data.slice(8)}/${s.data.slice(5, 7)}${{ partita: "\nPart.", evento: "\nEv." }[s.tipo] || ""}`), ...totali.map((t) => t.nome)], Infinity);
  testata.height = 30;
  for (let c = prima; c <= colonne; c++) testata.getCell(c).alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  rosa.forEach((g, i) => {
    const riga = ws.getRow(6 + i);
    riga.getCell(2).value = g.numero_maglia || null;
    riga.getCell(3).value = `${g.cognome || ""} ${g.nome || ""}`.trim();
    sedute.forEach((s, k) => {
      const cella = riga.getCell(prima + k);
      const v = valore(s, g);
      cella.value = v ?? null;
      cella.alignment = { horizontal: "center", vertical: "middle" };
      if (colora && COLORI[v]) cella.fill = riempi(COLORI[v][1]);
    });
    const campo = `${lettera(prima)}${6 + i}:${lettera(ultima)}${6 + i}`;
    totali.forEach((t, k) => {
      const cella = riga.getCell(ultima + 1 + k);
      cella.value = { formula: t.formula(campo), result: t.risultato(sedute.map((s) => valore(s, g)).filter((v) => v !== null && v !== undefined)) };
      cella.alignment = { horizontal: "center", vertical: "middle" };
      if (t.formato) cella.numFmt = t.formato;
    });
    for (let c = 2; c <= colonne; c++) {
      const cella = riga.getCell(c);
      const v = cella.value;
      cella.font = { name: FONT, size: 11, bold: c > ultima || Boolean(colora && COLORI[v]), color: { argb: (colora && COLORI[v] && COLORI[v][0]) || TESTO } };
      cella.border = bordoSotto();
    }
    riga.height = 19;
  });
  impostaStampa(ws, "5:5");
  return ws;
}

function creaFoglioPresenze({ squadra, sedute, caselle, rosa, dal, al }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = asd.denominazione;
  const mappa = new Map(caselle.map((c) => [`${c.seduta_id}-${c.giocatore_id}`, c]));
  const di = (s, g) => mappa.get(`${s.id}-${g.id}`);
  const esteso = { day: "numeric", month: "long", year: "numeric" };
  const periodo = `${squadra.nome}, dal ${dataEstesa(dal, esteso)} al ${dataEstesa(al, esteso)}`;
  if (!sedute.length) {
    const ws = wb.addWorksheet("Presenze", { views: [{ showGridLines: false }] });
    ws.columns = [2, 40, 20, 20].map((width) => ({ width }));
    stile.intestazione(ws, 8, "Foglio presenze", periodo);
    ws.getCell("B5").value = "Nessun appello salvato in questo periodo.";
    return wb;
  }
  const conta = (l) => ({ nome: { P: "Presenze", R: "Ritardi", A: "Assenze", G: "Giustificate" }[l], formula: (c) => `COUNTIF(${c},"${l}")`, risultato: (v) => v.filter((x) => x === l).length });
  const vicino = (v) => v.filter((x) => x === "P" || x === "R").length;
  const ws = foglio(wb, {
    nome: "Presenze", titolo: "Foglio presenze", sottotitolo: periodo, sedute, rosa, colora: true,
    valore: (s, g) => { const c = di(s, g); return c ? STATI[c.stato].sigla : null; },
    totali: [...["P", "R", "A", "G"].map(conta),
      { nome: "% presenza", formato: "0%", formula: (c) => `IF(COUNTA(${c})=0,"",(COUNTIF(${c},"P")+COUNTIF(${c},"R"))/COUNTA(${c}))`, risultato: (v) => (v.length ? vicino(v) / v.length : "") }],
  });
  const legenda = ws.getCell(`C${7 + rosa.length}`);
  legenda.value = Object.values(STATI).map((s) => `${s.sigla} = ${s.nome.toLowerCase()}`).join("   ");
  legenda.font = { name: stile.FONT, size: 10, color: { argb: stile.GRIGIO } };
  if (caselle.some((c) => c.voto !== null)) {
    foglio(wb, {
      nome: "Voti", titolo: "Voti", sottotitolo: periodo, sedute, rosa,
      valore: (s, g) => { const c = di(s, g); return c ? c.voto : null; },
      totali: [{ nome: "Media", formato: "0.0", formula: (c) => `IF(COUNT(${c})=0,"",AVERAGE(${c}))`, risultato: (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : "") }],
    });
  }
  return wb;
}

module.exports = { creaFoglioPresenze };
