const express = require("express");
const path = require("path");
const request = require("supertest");

jest.mock("../src/core/config/database", () => ({ query: jest.fn(), run: jest.fn(), get: jest.fn(), all: jest.fn() }));
const mockUtente = { id: 5, nome: "Mara", cognome: "<b>Rossi</b>", email: "mara@example.test", telefono: "+39 3331234567", tipo_utente_id: 0 };
jest.mock("../src/features/users/services/dao-user", () => ({
  getUserById: jest.fn((id) => (String(id) === "5" ? Promise.resolve(mockUtente) : Promise.reject({ error: "User not found." }))),
  getUserByEmail: jest.fn(),
  createUser: jest.fn(() => Promise.resolve()),
  updateUser: jest.fn(() => Promise.resolve()),
}));
jest.mock("../src/features/users/services/dao-preferenze", () => ({ getByUtenteId: jest.fn(() => Promise.resolve(null)) }));
jest.mock("../src/features/users/services/dao-dati-personali", () => ({ getByUtenteId: jest.fn(() => Promise.resolve(null)) }));
jest.mock("../src/features/squadre/services/dao-squadre", () => ({
  getSquadraById: jest.fn((id) => (String(id) === "1" ? Promise.resolve({ id: 1, nome: "Under 19" }) : Promise.reject({ error: "Squadra not found" }))),
}));
jest.mock("../src/features/squadre/services/dao-dirigenti-squadre", () => ({
  getDirigenteByUserId: jest.fn((id) => Promise.resolve(id === 40 ? [{ squadra_id: 1, attivo: true }] : [])),
  getDirigentiBySquadra: jest.fn(() => Promise.resolve([])),
}));

const userDao = require("../src/features/users/services/dao-user");
const router = require("../src/shared/routes/pagine-form");

function creaApp(tipo, id = 5) {
  const app = express();
  app.set("view engine", "ejs");
  app.use((req, res, next) => {
    req.isAuthenticated = () => tipo !== undefined;
    if (tipo !== undefined) req.user = { id, tipo_utente_id: tipo };
    res.render = (view, dati) => res.json({ view, ...dati });
    next();
  });
  app.use(router);
  return app;
}
const apri = (tipo, url, id) => request(creaApp(tipo, id)).get(url).set("Accept", "application/json");

describe("permessi delle pagine con i moduli", () => {
  it.each([
    "/admin/utenti/nuovo", "/admin/utenti/5/modifica", "/admin/utenti/5/sospendi", "/admin/utenti/5/banna", "/admin/campi/nuovo",
    "/admin/prenotazioni/1/modifica", "/admin/squadre/nuova", "/admin/galleria/nuova", "/admin/pops/nuovo", "/admin/temi/nuovo",
    "/admin/campionati/1/squadre/nuova", "/squadre/gestione/1/giocatori/nuovo", "/squadre/gestione/1/dirigenti/nuovo",
  ])("%s: 401 senza accesso, 403 per un utente semplice", async (url) => {
    expect((await apri(undefined, url)).status).toBe(401);
    expect((await apri(0, url)).status).toBe(403);
  });

  it("il profilo richiede l'accesso", async () => {
    expect((await apri(undefined, "/profilo/modifica")).status).toBe(401);
    expect((await apri(0, "/profilo/modifica")).status).toBe(200);
  });

  it("il dirigente apre i giocatori della sua squadra ma non la ricerca di nuovi dirigenti", async () => {
    expect((await apri(4, "/squadre/gestione/1/giocatori/nuovo", 40)).status).toBe(200);
    expect((await apri(4, "/squadre/gestione/1/giocatori/nuovo", 41)).status).toBe(403);
    expect((await apri(4, "/squadre/gestione/1/dirigenti/nuovo", 40)).status).toBe(403);
  });
});

it("l'admin apre la pagina già compilata", async () => {
  const res = await apri(1, "/admin/utenti/5/modifica");
  expect(res.status).toBe(200);
  expect(res.body.view).toBe("form-pagina");
  expect(res.body.p.metodo).toBe("PUT");
  expect(JSON.stringify(res.body.p.sezioni)).toContain("mara@example.test");
});

it("utente o squadra che non esistono danno 404", async () => {
  expect((await apri(1, "/admin/utenti/99/modifica")).status).toBe(404);
  expect((await apri(1, "/squadre/gestione/99/giocatori/nuovo")).status).toBe(404);
});

it("un guasto del database resta un 500", async () => {
  userDao.getUserById.mockRejectedValueOnce(new Error("connessione persa"));
  const spia = jest.spyOn(console, "error").mockImplementation(() => {});
  expect((await apri(1, "/admin/utenti/5/modifica")).status).toBe(500);
  spia.mockRestore();
});

it("i valori scritti dagli utenti escono filtrati nell'HTML", async () => {
  const ejs = require("ejs");
  const html = await ejs.renderFile(path.join(__dirname, "../src/shared/views/partials/campo-form.ejs"), {
    c: { nome: "cognome", etichetta: "Cognome", valore: '"><script>alert(1)</script>' },
  });
  expect(html).not.toContain("<script>");
});

describe("le vecchie finestre non tornano", () => {
  const fs = require("fs");
  it.each([
    ["admin/views/Contenuti/Gestore_Utenti", "creaModal"], ["admin/views/Contenuti/Gestione_Campi", "addCampoModal"],
    ["admin/views/Contenuti/Gestione_Prenotazione", "modificaPrenotazioneModal"], ["admin/views/Contenuti/Gestione_Pops", "modalPop"],
    ["admin/views/GestioneTemi", "creaTemaModal"], ["squadre/views/modifica_squadra", "modalGiocatore"], ["auth/views/profilo", "editProfileModal"],
  ])("%s", (vista, id) => {
    expect(fs.readFileSync(path.join(__dirname, "../src/features", `${vista}.ejs`), "utf8")).not.toContain(id);
  });
});
