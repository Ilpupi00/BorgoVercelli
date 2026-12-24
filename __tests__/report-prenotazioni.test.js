const { creaReportPrenotazioni, creaElencoPrenotazioni } = require("../src/features/prenotazioni/services/report-prenotazioni");

const base = {
  id: 1, campo_id: 1, campo_nome: "Campo a 5", data: "2026-12-10", ora_inizio: "18:00:00", ora_fine: "19:30:00",
  stato: "svolta", utente_id: 2, utente_nome: "Mario", utente_cognome: "Esempio", utente_email: "mario@esempio.test",
  telefono: "+39 3330000002", created_at: new Date("2026-12-01T10:00:00Z"), codice_fiscale: "RSSMRA80A01H501U", tipo_documento: "CF",
};
const lista = [base, { ...base, id: 2, stato: "annullata", note: "=1+1" }];
const periodo = { dataInizio: "2026-12-01", dataFine: "2026-12-31", giorniConservazione: 14 };
const testo = (foglio) => JSON.stringify(foglio.getSheetValues());

describe("report Excel delle prenotazioni", () => {
  test("riepilogo, elenco e orari; i documenti restano fuori se non richiesti", async () => {
    const wb = await creaReportPrenotazioni(lista, periodo);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Riepilogo", "Prenotazioni", "Orari richiesti"]);
    wb.worksheets.forEach((w) => expect(testo(w)).not.toContain("RSSMRA80A01H501U"));
  });

  test("il foglio documenti compare solo su richiesta", async () => {
    const wb = await creaReportPrenotazioni(lista, { ...periodo, documenti: true });
    expect(testo(wb.getWorksheet("Documenti"))).toContain("RSSMRA80A01H501U");
  });

  test("il testo degli utenti non diventa mai una formula", async () => {
    const wb = await creaReportPrenotazioni(lista, periodo);
    const celle = [];
    wb.getWorksheet("Prenotazioni").eachRow((r) => r.eachCell((c) => celle.push(c)));
    const nota = celle.find((c) => c.value === "=1+1");
    expect(nota).toBeDefined();
    expect(nota.formula).toBeUndefined();
  });

  test("le annullate contano nel totale ma non nelle ore di gioco", async () => {
    const wb = await creaReportPrenotazioni(lista, periodo);
    const riga = [];
    wb.getWorksheet("Riepilogo").eachRow((r) => { if (r.getCell(2).value === "Campo a 5") r.eachCell((c) => riga.push(c.result)); });
    expect(riga[1]).toBe(2);
    expect(riga[riga.length - 1]).toBe(1.5);
  });

  test("senza prenotazioni il file si crea lo stesso", async () => {
    const wb = await creaReportPrenotazioni([], periodo);
    expect((await wb.xlsx.writeBuffer()).byteLength).toBeGreaterThan(1000);
  });
});

describe("elenco Excel di tutte le prenotazioni", () => {
  const oggi = "2026-12-24";
  const tutte = [
    base,
    { ...base, id: 2, data: "2026-12-20", stato: "confermata" },
    { ...base, id: 3, data: oggi, stato: "confermata", note: "=1+1" },
    { ...base, id: 4, data: "2026-12-27", stato: "in_attesa" },
    { ...base, id: 5, data: "2026-12-28", stato: "annullata" },
  ];
  const colonna = (foglio, c) => foglio.getColumn(c).values.filter((v) => v !== undefined && v !== null);

  test("contiene tutte le prenotazioni, senza dati dei documenti", async () => {
    const wb = creaElencoPrenotazioni(tutte, { oggi });
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Prenotazioni", "In programma"]);
    expect(colonna(wb.getWorksheet("Prenotazioni"), 2).filter(Number.isInteger)).toEqual([1, 2, 3, 4, 5]);
    wb.worksheets.forEach((w) => expect(testo(w)).not.toContain("RSSMRA80A01H501U"));
  });

  test("in programma: solo confermate e in attesa, da oggi in poi", () => {
    const ws = creaElencoPrenotazioni(tutte, { oggi }).getWorksheet("In programma");
    expect(colonna(ws, 2).filter((v) => / prenotazion[ei]$/.test(v))).toEqual([
      "Giovedì 24 dicembre 2026  |  1 prenotazione",
      "Domenica 27 dicembre 2026  |  1 prenotazione",
    ]);
    const nota = colonna(ws, 9).find((v) => v === "=1+1");
    expect(nota).toBe("=1+1");
  });

  test("senza prenotazioni il file si crea lo stesso", async () => {
    const wb = creaElencoPrenotazioni([], { oggi });
    expect((await wb.xlsx.writeBuffer()).byteLength).toBeGreaterThan(1000);
  });
});
