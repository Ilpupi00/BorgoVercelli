const express = require("express");
const request = require("supertest");
const path = require("path");
const ejs = require("ejs");

jest.mock("../src/features/prenotazioni/services/dao-prenotazione");
jest.mock("../src/features/prenotazioni/services/dao-campi", () => ({ getCampoById: jest.fn() }));
jest.mock("../src/shared/services/email-service");
jest.mock("../src/shared/services/notifications", () => ({}));
jest.mock("../src/core/config/database", () => ({ all: jest.fn(), get: jest.fn(), run: jest.fn() }));
const dao = require("../src/features/prenotazioni/services/dao-prenotazione");
const router = require("../src/features/prenotazioni/routes/prenotazione");

let utente = null;
let reso = null;
const app = express();
app.use((req, res, next) => {
  req.user = utente;
  req.isAuthenticated = () => Boolean(utente);
  res.render = (vista, dati) => { reso = { vista, dati }; res.send("ok"); };
  next();
});
app.use("/prenotazione", router);

beforeEach(() => {
  utente = reso = null;
  dao.getCampiAttivi.mockResolvedValue([{ id: 3, nome: "Campo a 5" }]);
  dao.getCampiDelSito.mockResolvedValue({ campi: [{ id: 3, attivo: true }, { id: 4, attivo: false }], nascosti: ["Campo a 9"] });
  dao.oggiInItalia.mockReturnValue("2026-12-24");
});

describe("pagina per prenotare un campo", () => {
  test("è pubblica, ma senza accesso non passa dati utente", async () => {
    await request(app).get("/prenotazione/campo/3").expect(200);
    expect(reso.vista).toBe("prenota");
    expect(reso.dati.utente).toBeNull();
  });

  test("404 per un campo non attivo o inesistente", async () => {
    await request(app).get("/prenotazione/campo/99").expect(404);
    expect(reso.vista).toBe("error");
  });

  test("un campo visibile ma non prenotabile riporta all'elenco", async () => {
    const res = await request(app).get("/prenotazione/campo/4").expect(302);
    expect(res.headers.location).toBe("/prenotazione#campo-4");
  });

  test("alla pagina vanno solo telefono e ruolo, non tutto l'utente", async () => {
    utente = { id: 1, telefono: "333", tipo_utente_id: 1, password_hash: "segreto" };
    await request(app).get("/prenotazione/campo/3").expect(200);
    expect(reso.dati.utente).toEqual({ telefono: "333", admin: true });
  });

  test("il nome del campo è sempre protetto dall'HTML", async () => {
    const file = path.join(__dirname, "../src/features/prenotazioni/views/partials/campo-foto.ejs");
    const html = await ejs.renderFile(file, { campo: { nome: '"><script>x</script>', immagini: [] } });
    expect(html).not.toContain("<script>");
    expect(html).toContain("/assets/images/Campo.png");
  });

  test.each([
    ["date invertite", "dataInizio=2026-12-10&dataFine=2026-12-01"],
    ["data inesistente", "dataInizio=2026-02-31&dataFine=2026-12-01"],
    ["campo non numerico", "dataInizio=2026-12-01&dataFine=2026-12-02&campo=1;drop"],
    ["stato sconosciuto", "dataInizio=2026-12-01&dataFine=2026-12-02&stato=x"],
  ])("export: %s rifiutata", async (_, query) => {
    utente = { id: 1, tipo_utente_id: 1, tipo_utente: "Admin", isAdmin: () => true };
    const res = await request(app).get(`/prenotazione/export-report?${query}`);
    expect(res.status).toBe(400);
    expect(dao.getPrenotazioniCalendario).not.toHaveBeenCalled();
  });
});
