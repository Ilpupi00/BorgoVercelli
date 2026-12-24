const { creaReportPrenotazioni } = require("../src/features/prenotazioni/services/report-prenotazioni");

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
