/**
 * File Excel delle prenotazioni.
 * creaReportPrenotazioni: un periodo, con riepilogo, elenco filtrabile e ore più richieste.
 * creaElencoPrenotazioni: tutte le prenotazioni, più il programma dei prossimi giorni da stampare.
 * I conteggi del riepilogo sono formule sull'elenco: correggendo una riga si aggiornano.
 */
"use strict";

const path = require("path");
const ExcelJS = require("exceljs");
const asd = require("../../../shared/utils/dati-asd");

const LOGO = path.join(__dirname, "../../../public/assets/images/logo-report.png");
const INDACO = "FF12114A";
const LIMONE = "FFDFE63A";
const TESTO = "FF1B1A3A";
const GRIGIO = "FF64647E";
const LINEA = "FFD9D9E8";
const FONDO = "FFF3F3FA";
const FONT = "Calibri";

const STATI = {
  svolta: { nome: "Svolta", plurale: "Svolte", testo: "FF2A27A0", fondo: "FFEBEBFA" },
  confermata: { nome: "Confermata", plurale: "Confermate", testo: "FF0E7438", fondo: "FFE3F6EA" },
  in_attesa: { nome: "In attesa", plurale: "In attesa", testo: "FF995900", fondo: "FFFDF1DC" },
  annullata: { nome: "Annullata", plurale: "Annullate", testo: "FFC4261B", fondo: "FFFDECEA" },
  scaduta: { nome: "Non confermata", plurale: "Non confermate", testo: "FF64647E", fondo: "FFEDEDF3" },
};
const ORDINE_STATI = Object.keys(STATI);
const GIORNI = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];
const MESI = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];

// Excel non ha fusi orari: le date si scrivono come UTC per non slittare di un giorno.
const dataExcel = (iso) => new Date(`${iso}T00:00:00Z`);
const minuti = (ora) => {
  const [h, m] = String(ora || "0:0").split(":").map(Number);
  return h * 60 + (m || 0);
};
const durata = (p) => Math.max(minuti(p.ora_fine) - minuti(p.ora_inizio), 0) / 60;
const giornoSettimana = (iso) => (dataExcel(iso).getUTCDay() + 6) % 7;
const dataLunga = (iso) => {
  const d = dataExcel(iso);
  return `${d.getUTCDate()} ${MESI[d.getUTCMonth()].toLowerCase()} ${d.getUTCFullYear()}`;
};
const istanteLocale = (valore) => {
  const d = new Date(valore);
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()));
};
const nomeUtente = (p) => [p.utente_nome, p.utente_cognome].filter(Boolean).join(" ") || "Senza account";
const siGioca = (p) => p.stato === "svolta" || p.stato === "confermata";

const riempi = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const bordoSotto = (style = "thin", argb = LINEA) => ({ bottom: { style, color: { argb } } });

function impostaStampa(foglio, righeTitolo) {
  foglio.pageSetup = {
    paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 },
  };
  if (righeTitolo) foglio.pageSetup.printTitlesRow = righeTitolo;
  foglio.headerFooter.oddFooter = `&L&8${asd.denominazione}&C&8&A&R&8Pagina &P di &N`;
}

/** Fascia indaco in alto, uguale in tutti i fogli. */
function intestazione(foglio, colonne, titolo, sottotitolo) {
  [30, 18, 6].forEach((h, i) => {
    const riga = foglio.getRow(i + 1);
    riga.height = h;
    for (let c = 1; c <= colonne; c++) riga.getCell(c).fill = riempi(i === 2 ? LIMONE : INDACO);
  });
  foglio.getRow(3).height = 4;
  const t = foglio.getCell("B1");
  t.value = titolo;
  t.font = { name: FONT, size: 20, bold: true, color: { argb: "FFFFFFFF" } };
  t.alignment = { vertical: "bottom" };
  const s = foglio.getCell("B2");
  s.value = sottotitolo;
  s.font = { name: FONT, size: 11, color: { argb: "FFD5D5EE" } };
  s.alignment = { vertical: "middle" };
}

function testataTabella(riga, da, etichette, numericheDa = 1) {
  riga.height = 22;
  etichette.forEach((testo, i) => {
    const cella = riga.getCell(da + i);
    cella.value = testo;
    cella.font = { name: FONT, size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cella.fill = riempi(INDACO);
    cella.alignment = { vertical: "middle", horizontal: i >= numericheDa ? "right" : "left" };
  });
}

function foglioElenco(wb, prenotazioni, sottotitolo, vuoto = "Nessuna prenotazione nel periodo con questi filtri.") {
  const ws = wb.addWorksheet("Prenotazioni", { views: [{ state: "frozen", ySplit: 6, showGridLines: false }] });
  const colonne = [
    ["", 2], ["Rif.", 8], ["Data", 12], ["Giorno", 12], ["Inizio", 8], ["Fine", 8], ["Ore", 7], ["Campo", 20], ["Stato", 16],
    ["Prenotato da", 26], ["Squadra", 20], ["Attività", 18], ["Telefono", 16], ["Email", 30], ["Note", 38], ["Annullata da", 14], ["Richiesta il", 17],
  ];
  ws.columns = colonne.map(([, width]) => ({ width }));
  intestazione(ws, colonne.length, "Elenco prenotazioni", sottotitolo);

  const prima = 7;
  const ultima = Math.max(prima + prenotazioni.length - 1, prima);
  const oreTotali = prenotazioni.reduce((n, p) => n + durata(p), 0);
  // SUBTOTALE conta solo le righe visibili: segue i filtri scelti da chi apre il file.
  ws.getCell("B4").value = "Righe mostrate";
  ws.getCell("D4").value = { formula: `SUBTOTAL(103,I${prima}:I${ultima})`, result: prenotazioni.length };
  ws.getCell("E4").value = "Ore mostrate";
  ws.getCell("G4").value = { formula: `SUBTOTAL(109,G${prima}:G${ultima})`, result: oreTotali };
  ws.getCell("G4").numFmt = "0.0";
  ["B4", "D4", "E4", "G4"].forEach((c, i) => {
    ws.getCell(c).font = { name: FONT, size: 10, bold: i % 2 === 1, color: { argb: i % 2 ? TESTO : GRIGIO } };
    ws.getCell(c).alignment = { vertical: "middle", horizontal: i % 2 ? "left" : undefined };
  });
  ws.getRow(4).height = 22;
  ws.getRow(5).height = 4;

  testataTabella(ws.getRow(6), 2, colonne.slice(1).map(([nome]) => nome), Infinity);
  ws.autoFilter = { from: { row: 6, column: 2 }, to: { row: ultima, column: colonne.length } };

  prenotazioni.forEach((p, i) => {
    const riga = ws.getRow(prima + i);
    riga.values = [
      null, p.id, dataExcel(p.data), GIORNI[giornoSettimana(p.data)], minuti(p.ora_inizio) / 1440, minuti(p.ora_fine) / 1440, durata(p),
      p.campo_nome || "Campo eliminato", STATI[p.stato]?.nome || p.stato, nomeUtente(p), p.squadra_nome || "", p.tipo_attivita || "",
      p.telefono || "", p.utente_email || "", p.note || "",
      p.stato === "annullata" ? { admin: "Società", user: "Utente" }[p.annullata_da] || "" : "",
      p.created_at ? istanteLocale(p.created_at) : null,
    ];
    for (let c = 2; c <= colonne.length; c++) {
      const cella = riga.getCell(c);
      cella.font = { name: FONT, size: 10, color: { argb: TESTO } };
      cella.border = bordoSotto();
      cella.alignment = { vertical: "top", horizontal: "left", wrapText: c === 15 };
    }
    riga.getCell(3).numFmt = "dd/mm/yyyy";
    riga.getCell(5).numFmt = riga.getCell(6).numFmt = "hh:mm";
    riga.getCell(7).numFmt = "0.0";
    riga.getCell(17).numFmt = "dd/mm/yyyy hh:mm";
  });
  if (!prenotazioni.length) {
    ws.getCell(`C${prima}`).value = vuoto;
    ws.getCell(`C${prima}`).font = { name: FONT, size: 11, italic: true, color: { argb: GRIGIO } };
  }

  ws.addConditionalFormatting({
    ref: `I${prima}:I${ultima}`,
    rules: ORDINE_STATI.map((s, i) => ({
      type: "expression", priority: i + 1, formulae: [`$I${prima}="${STATI[s].nome}"`],
      style: { font: { bold: true, color: { argb: STATI[s].testo } }, fill: { type: "pattern", pattern: "solid", bgColor: { argb: STATI[s].fondo } } },
    })),
  });
  impostaStampa(ws, "6:6");
  return { prima, ultima };
}

/** Riga di conteggi: prenotazioni, una colonna per stato, ore di gioco. */
const conta = (lista) => [
  lista.length,
  ...ORDINE_STATI.map((s) => lista.filter((p) => p.stato === s).length),
  lista.filter(siGioca).reduce((n, p) => n + durata(p), 0),
];

function foglioRiepilogo(wb, ws, prenotazioni, { prima, ultima }, { sottotitolo, filtri, avviso, dataInizio, dataFine }) {
  const COL = 9; // A è il margine, B l'etichetta, C-I i numeri
  ws.columns = [2, 30, 14, 12, 13, 12, 12, 16, 14].map((width) => ({ width }));
  intestazione(ws, COL, "Report prenotazioni campi", sottotitolo);
  const logo = wb.addImage({ filename: LOGO, extension: "png" });
  ws.addImage(logo, { tl: { col: 8.3, row: 0.12 }, ext: { width: 56, height: 56 } });

  const rif = (col) => `Prenotazioni!$${col}$${prima}:$${col}$${ultima}`;
  const ORE = `(SUMIFS(${rif("G")},${rif("I")},"${STATI.svolta.nome}"@)+SUMIFS(${rif("G")},${rif("I")},"${STATI.confermata.nome}"@))`;
  /** Formule per una riga: `criterio` è il pezzo COUNTIFS in più, vuoto per i totali. */
  const formule = (criterio) => [
    criterio ? `COUNTIFS(${criterio.slice(1)})` : `COUNTIFS(${rif("I")},"?*")`,
    ...ORDINE_STATI.map((s) => `COUNTIFS(${rif("I")},"${STATI[s].nome}"${criterio})`),
    ORE.replace(/@/g, criterio),
  ];

  const scrivi = (indirizzo, testo, font) => {
    ws.getCell(indirizzo).value = testo;
    ws.getCell(indirizzo).font = { name: FONT, size: 10, color: { argb: GRIGIO }, ...font };
  };
  const adesso = new Date();
  scrivi("B5", `Filtri: ${filtri}`);
  scrivi("B6", `Creato il ${adesso.toLocaleDateString("it-IT")} alle ${adesso.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`);
  let r = 7;
  if (avviso) {
    ws.mergeCells(r, 2, r, COL);
    scrivi(`B${r}`, avviso, { color: { argb: STATI.in_attesa.testo } });
    ws.getCell(`B${r}`).fill = riempi(STATI.in_attesa.fondo);
    ws.getCell(`B${r}`).alignment = { wrapText: true, vertical: "middle", indent: 1 };
    ws.getRow(r).height = 32;
    r++;
  }
  r++;

  // Numeri principali
  const totali = conta(prenotazioni);
  const etichette = ["Prenotazioni", ...ORDINE_STATI.map((s) => STATI[s].plurale), "Ore di gioco"];
  const rigaKpi = r;
  scrivi(`B${r}`, "In sintesi", { size: 14, bold: true, color: { argb: TESTO } });
  ws.getCell(`B${r}`).alignment = { vertical: "middle" };
  ws.getRow(r).height = 34;
  ws.getRow(r + 1).height = 18;
  formule("").forEach((formula, i) => {
    const numero = ws.getRow(r).getCell(3 + i);
    numero.value = { formula, result: totali[i] };
    numero.numFmt = i === 6 ? "#,##0.0" : "#,##0";
    numero.font = { name: FONT, size: 22, bold: true, color: { argb: i && i < 6 ? STATI[ORDINE_STATI[i - 1]].testo : INDACO } };
    numero.alignment = { horizontal: "right", vertical: "bottom" };
    const nome = ws.getRow(r + 1).getCell(3 + i);
    nome.value = etichette[i];
    nome.font = { name: FONT, size: 9, color: { argb: GRIGIO } };
    nome.alignment = { horizontal: "right", vertical: "top" };
    numero.fill = nome.fill = riempi(FONDO);
  });
  ws.getCell(`B${r}`).fill = ws.getCell(`B${r + 1}`).fill = riempi(FONDO);
  const quota = ws.getCell(`B${r + 1}`);
  quota.value = { formula: `IF(C${rigaKpi}=0,0,G${rigaKpi}/C${rigaKpi})`, result: totali[0] ? totali[4] / totali[0] : 0 };
  quota.numFmt = '0%" annullate"';
  quota.font = { name: FONT, size: 9, color: { argb: GRIGIO } };
  quota.alignment = { horizontal: "left", vertical: "top" };
  r += 3;

  const tabella = (titolo, colonna, righe, totale = true) => {
    if (!righe.length) return;
    scrivi(`B${r}`, titolo, { size: 14, bold: true, color: { argb: TESTO } });
    ws.getRow(r).height = 24;
    r++;
    testataTabella(ws.getRow(r), 2, [colonna, ...etichette]);
    const inizio = ++r;
    righe.forEach(({ nome, numFmt, lista, criterio }) => {
      const riga = ws.getRow(r);
      riga.height = 18;
      riga.getCell(2).value = nome;
      if (numFmt) riga.getCell(2).numFmt = numFmt;
      const valori = conta(lista);
      const f = criterio ? formule(criterio(r)) : null;
      valori.forEach((v, i) => { riga.getCell(3 + i).value = f ? { formula: f[i], result: v } : v; });
      for (let c = 2; c <= COL; c++) {
        const cella = riga.getCell(c);
        cella.font = { name: FONT, size: 10, bold: c === 2, color: { argb: TESTO } };
        cella.border = bordoSotto();
        cella.alignment = { vertical: "middle", horizontal: c === 2 ? "left" : "right" };
        if (c > 2) cella.numFmt = c === COL ? "#,##0.0" : '#,##0;-#,##0;"–"';
      }
      r++;
    });
    ws.addConditionalFormatting({
      ref: `I${inizio}:I${r - 1}`,
      rules: [{ type: "dataBar", priority: 10, gradient: false, minLength: 0, maxLength: 100, cfvo: [{ type: "num", value: 0 }, { type: "max" }], color: { argb: "FFC9C8F0" } }],
    });
    if (totale) {
      const riga = ws.getRow(r);
      riga.height = 20;
      riga.getCell(2).value = "Totale";
      const somma = conta(righe.flatMap((x) => x.lista));
      somma.forEach((v, i) => {
        const L = String.fromCharCode(67 + i);
        riga.getCell(3 + i).value = { formula: `SUM(${L}${inizio}:${L}${r - 1})`, result: v };
      });
      for (let c = 2; c <= COL; c++) {
        const cella = riga.getCell(c);
        cella.font = { name: FONT, size: 10, bold: true, color: { argb: INDACO } };
        cella.fill = riempi(FONDO);
        cella.border = { top: { style: "medium", color: { argb: INDACO } } };
        cella.alignment = { vertical: "middle", horizontal: c === 2 ? "left" : "right" };
        if (c > 2) cella.numFmt = c === COL ? "#,##0.0" : "#,##0";
      }
      r++;
    }
    r++;
  };

  const perChiave = (chiave) => {
    const gruppi = new Map();
    prenotazioni.forEach((p) => gruppi.set(chiave(p), [...(gruppi.get(chiave(p)) || []), p]));
    return gruppi;
  };

  tabella("Per campo", "Campo", [...perChiave((p) => p.campo_nome || "Campo eliminato")]
    .sort(([a], [b]) => a.localeCompare(b, "it"))
    .map(([nome, lista]) => ({ nome, lista, criterio: (n) => `,${rif("H")},$B${n}` })));

  // Più mesi: andamento per mese. Un mese o meno: per giorno della settimana.
  if (dataInizio.slice(0, 7) !== dataFine.slice(0, 7)) {
    tabella("Per mese", "Mese", [...perChiave((p) => p.data.slice(0, 7))].sort(([a], [b]) => a.localeCompare(b)).map(([mese, lista]) => ({
      nome: dataExcel(`${mese}-01`), numFmt: "mm/yyyy", lista,
      criterio: (n) => `,${rif("C")},">="&$B${n},${rif("C")},"<"&EDATE($B${n},1)`,
    })));
  }
  if (dataInizio !== dataFine) {
    const giorni = perChiave((p) => giornoSettimana(p.data));
    tabella("Per giorno della settimana", "Giorno", GIORNI.map((nome, g) => ({ nome, lista: giorni.get(g) || [], criterio: (n) => `,${rif("D")},$B${n}` })));
  }
  // Raggruppati per account, non per nome: due omonimi restano separati (quindi valori, non formule).
  tabella("Chi prenota di più", "Prenotato da", [...perChiave((p) => p.utente_id)]
    .filter(([id]) => id != null)
    .sort(([, a], [, b]) => b.length - a.length)
    .slice(0, 10)
    .map(([, lista]) => ({ nome: nomeUtente(lista[0]), lista })), false);

  scrivi(`B${r}`, "Ore di gioco: prenotazioni svolte e confermate. Non confermate: richieste scadute senza conferma.", { size: 9, italic: true });
  impostaStampa(ws);
  ws.pageSetup.orientation = "portrait";
}

function foglioOrari(wb, prenotazioni, sottotitolo) {
  const ws = wb.addWorksheet("Orari richiesti", { views: [{ state: "frozen", ySplit: 6, showGridLines: false }] });
  ws.columns = [2, 16, ...Array(8).fill(12)].map((width) => ({ width }));
  intestazione(ws, 10, "Orari più richiesti", sottotitolo);
  ws.getCell("B4").value = "Ore di gioco per fascia oraria e giorno: più il colore è scuro, più il campo è richiesto.";
  ws.getCell("B4").font = { name: FONT, size: 10, color: { argb: GRIGIO } };
  ws.getRow(4).height = 22;
  ws.getRow(5).height = 4;
  testataTabella(ws.getRow(6), 2, ["Fascia oraria", ...GIORNI, "Totale"]);

  const giocate = prenotazioni.filter(siGioca);
  const da = Math.min(9, ...giocate.map((p) => Math.floor(minuti(p.ora_inizio) / 60)));
  const a = Math.max(22, ...giocate.map((p) => Math.ceil(minuti(p.ora_fine) / 60)));
  const due = (n) => String(n).padStart(2, "0");
  const ultima = 6 + a - da;
  for (let h = da; h < a; h++) {
    const n = 7 + h - da;
    const riga = ws.getRow(n);
    riga.height = 19;
    riga.getCell(2).value = `${due(h)}:00 – ${due(h + 1)}:00`;
    const ore = Array(7).fill(0);
    giocate.forEach((p) => {
      ore[giornoSettimana(p.data)] += Math.max(Math.min(minuti(p.ora_fine), h * 60 + 60) - Math.max(minuti(p.ora_inizio), h * 60), 0) / 60;
    });
    ore.forEach((v, g) => { riga.getCell(3 + g).value = v; });
    riga.getCell(10).value = { formula: `SUM(C${n}:I${n})`, result: ore.reduce((x, y) => x + y, 0) };
  }
  const tot = ws.getRow(ultima + 1);
  tot.height = 20;
  tot.getCell(2).value = "Totale";
  for (let c = 3; c <= 10; c++) {
    const L = String.fromCharCode(64 + c);
    let somma = 0;
    for (let n = 7; n <= ultima; n++) { const v = ws.getRow(n).getCell(c).value; somma += v?.result ?? v; }
    tot.getCell(c).value = { formula: `SUM(${L}7:${L}${ultima})`, result: somma };
  }
  for (let n = 7; n <= ultima + 1; n++) {
    for (let c = 2; c <= 10; c++) {
      const cella = ws.getRow(n).getCell(c);
      const forte = c === 2 || c === 10 || n > ultima;
      cella.font = { name: FONT, size: 10, bold: forte, color: { argb: TESTO } };
      cella.alignment = { vertical: "middle", horizontal: c === 2 ? "left" : c === 10 ? "right" : "center" };
      cella.border = n > ultima ? { top: { style: "medium", color: { argb: INDACO } } } : { ...bordoSotto("thin", "FFFFFFFF"), right: { style: "thin", color: { argb: "FFFFFFFF" } } };
      if (n > ultima) cella.fill = riempi(FONDO);
      if (c > 2) cella.numFmt = '0.0;-0.0;"–"';
    }
  }
  ws.addConditionalFormatting({
    ref: `C7:I${ultima}`,
    rules: [{ type: "colorScale", priority: 1, cfvo: [{ type: "num", value: 0 }, { type: "max" }], color: [{ argb: "FFF7F7FC" }, { argb: "FF8F8CE6" }] }],
  });
  impostaStampa(ws, "6:6");
}

/** Prossime partite, un blocco per giorno: pensato per essere stampato e appeso. */
function foglioProgramma(wb, prenotazioni, oggi) {
  const ws = wb.addWorksheet("In programma", { views: [{ state: "frozen", ySplit: 5, showGridLines: false }] });
  const colonne = [["", 2], ["Orario", 15], ["Campo", 20], ["Prenotato da", 26], ["Telefono", 16], ["Squadra", 18], ["Attività", 18], ["Stato", 14], ["Note", 36]];
  ws.columns = colonne.map(([, width]) => ({ width }));
  intestazione(ws, colonne.length, "In programma", `${asd.denominazione}  |  Da oggi, ${dataLunga(oggi)}`);
  ws.getRow(4).height = 6;
  testataTabella(ws.getRow(5), 2, colonne.slice(1).map(([nome]) => nome), Infinity);

  const prossime = prenotazioni.filter((p) => p.data >= oggi && (p.stato === "confermata" || p.stato === "in_attesa"));
  let r = 6;
  let giorno = "";
  prossime.forEach((p) => {
    if (p.data !== giorno) {
      giorno = p.data;
      const quante = prossime.filter((x) => x.data === giorno).length;
      const riga = ws.getRow(r++);
      riga.height = 24;
      riga.getCell(2).value = `${GIORNI[giornoSettimana(giorno)]} ${dataLunga(giorno)}  |  ${quante} ${quante === 1 ? "prenotazione" : "prenotazioni"}`;
      riga.getCell(2).font = { name: FONT, size: 12, bold: true, color: { argb: INDACO } };
      for (let c = 2; c <= colonne.length; c++) {
        riga.getCell(c).fill = riempi(FONDO);
        riga.getCell(c).alignment = { vertical: "middle" };
      }
    }
    const riga = ws.getRow(r++);
    const stato = STATI[p.stato];
    riga.values = [
      null, `${String(p.ora_inizio).slice(0, 5)} – ${String(p.ora_fine).slice(0, 5)}`, p.campo_nome || "Campo eliminato", nomeUtente(p),
      p.telefono || "", p.squadra_nome || "", p.tipo_attivita || "", stato.nome, p.note || "",
    ];
    for (let c = 2; c <= colonne.length; c++) {
      const cella = riga.getCell(c);
      cella.font = { name: FONT, size: 11, bold: c === 2, color: { argb: TESTO } };
      cella.border = bordoSotto();
      cella.alignment = { vertical: "top", horizontal: "left", wrapText: c > 2 };
    }
    riga.getCell(8).font = { name: FONT, size: 11, bold: true, color: { argb: stato.testo } };
    riga.getCell(8).fill = riempi(stato.fondo);
  });
  if (!prossime.length) {
    ws.getCell("B6").value = "Nessuna prenotazione in programma.";
    ws.getCell("B6").font = { name: FONT, size: 11, italic: true, color: { argb: GRIGIO } };
  }
  impostaStampa(ws, "5:5");
}

/** Solo su richiesta: documenti d'identità in un foglio a parte, da non far circolare. */
function foglioDocumenti(wb, prenotazioni) {
  const ws = wb.addWorksheet("Documenti", { views: [{ state: "frozen", ySplit: 6, showGridLines: false }], properties: { tabColor: { argb: "FFC4261B" } } });
  const colonne = [["", 2], ["Rif.", 8], ["Data", 12], ["Prenotato da", 28], ["Documento", 20], ["Codice fiscale", 22], ["N. documento", 22]];
  ws.columns = colonne.map(([, width]) => ({ width }));
  intestazione(ws, colonne.length, "Documenti", "Dati personali: uso interno, non inoltrare questo foglio");
  testataTabella(ws.getRow(6), 2, colonne.slice(1).map(([n]) => n), Infinity);
  prenotazioni.filter((p) => p.codice_fiscale || p.numero_documento).forEach((p, i) => {
    const riga = ws.getRow(7 + i);
    riga.values = [null, p.id, dataExcel(p.data), nomeUtente(p), { CF: "Codice fiscale", ID: "Carta d'identità" }[p.tipo_documento] || "", p.codice_fiscale || "", p.numero_documento || ""];
    riga.getCell(3).numFmt = "dd/mm/yyyy";
    for (let c = 2; c <= colonne.length; c++) {
      riga.getCell(c).font = { name: FONT, size: 10, color: { argb: TESTO } };
      riga.getCell(c).border = bordoSotto();
      riga.getCell(c).alignment = { horizontal: "left" };
    }
  });
  impostaStampa(ws, "6:6");
}

/**
 * @param {Object[]} prenotazioni righe di getPrenotazioniCalendario
 * @param {Object} opzioni dataInizio e dataFine (AAAA-MM-GG), campo (nome), stato, documenti,
 *   giorniConservazione: dopo quanti giorni il sito cancella le prenotazioni concluse
 */
function creaReportPrenotazioni(prenotazioni, { dataInizio, dataFine, campo, stato, documenti = false, giorniConservazione }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = asd.denominazione;
  wb.title = "Report prenotazioni campi";
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  const periodo = dataInizio === dataFine ? dataLunga(dataInizio) : `Dal ${dataLunga(dataInizio)} al ${dataLunga(dataFine)}`;
  const sottotitolo = `${asd.denominazione}  |  ${periodo}`;
  const limite = new Date(Date.now() - giorniConservazione * 86400000);
  const avviso = giorniConservazione && dataExcel(dataInizio) < limite
    ? `Il periodo può essere incompleto: il sito cancella le prenotazioni concluse dopo ${giorniConservazione} giorni.`
    : "";

  const riepilogo = wb.addWorksheet("Riepilogo", { views: [{ showGridLines: false }] });
  const righe = foglioElenco(wb, prenotazioni, sottotitolo);
  foglioRiepilogo(wb, riepilogo, prenotazioni, righe, {
    sottotitolo, avviso, dataInizio, dataFine,
    filtri: [campo || "tutti i campi", stato ? STATI[stato].plurale.toLowerCase() : "tutti gli stati"].join(", "),
  });
  foglioOrari(wb, prenotazioni, sottotitolo);
  if (documenti) foglioDocumenti(wb, prenotazioni);
  return wb;
}

/**
 * Tutte le prenotazioni presenti sul sito, senza periodo né filtri.
 * @param {Object[]} prenotazioni righe di getPrenotazioniCalendario
 * @param {{oggi: string, giorniConservazione?: number}} opzioni oggi in Italia (AAAA-MM-GG)
 */
function creaElencoPrenotazioni(prenotazioni, { oggi, giorniConservazione }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = asd.denominazione;
  wb.title = "Elenco completo prenotazioni";
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  const periodo = prenotazioni.length
    ? `Dal ${dataLunga(prenotazioni[0].data)} al ${dataLunga(prenotazioni[prenotazioni.length - 1].data)}`
    : dataLunga(oggi);
  const { ultima } = foglioElenco(wb, prenotazioni, `${asd.denominazione}  |  ${periodo}`, "Nessuna prenotazione presente sul sito.");
  const ws = wb.getWorksheet("Prenotazioni");

  // Conteggi per stato: formule su tutto l'elenco, non seguono i filtri come "Righe mostrate".
  ORDINE_STATI.forEach((s, i) => {
    const cella = ws.getRow(4).getCell(8 + i);
    const n = prenotazioni.filter((p) => p.stato === s).length;
    const stato = STATI[s];
    cella.value = { formula: `"${stato.plurale}: "&COUNTIF($I$7:$I$${ultima},"${stato.nome}")`, result: `${stato.plurale}: ${n}` };
    cella.font = { name: FONT, size: 10, bold: true, color: { argb: stato.testo } };
    cella.fill = riempi(stato.fondo);
    cella.alignment = { vertical: "middle", horizontal: "center" };
  });
  if (giorniConservazione) {
    const nota = ws.getCell("N4");
    nota.value = `Il sito conserva le prenotazioni concluse per ${giorniConservazione} giorni.`;
    nota.font = { name: FONT, size: 9, italic: true, color: { argb: GRIGIO } };
    nota.alignment = { vertical: "middle" };
  }

  foglioProgramma(wb, prenotazioni, oggi);
  return wb;
}

module.exports = {
  creaReportPrenotazioni, creaElencoPrenotazioni, STATI,
  // Stile comune agli altri file Excel del sito
  stile: { FONT, TESTO, GRIGIO, riempi, bordoSotto, impostaStampa, intestazione, testataTabella },
};
