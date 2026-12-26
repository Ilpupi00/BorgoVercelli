const express = require("express");
const request = require("supertest");

jest.mock("../src/core/config/database", () => ({ query: jest.fn(), pool: {} }));
jest.mock("../src/features/eventi/services/dao-eventi", () => ({
  getEventoById: jest.fn((id) => (["1", "2"].includes(String(id)) ? Promise.resolve({ id: Number(id), titolo: "Coppa", tipo_evento: String(id) === "1" ? "Torneo" : "Evento Sociale", data_inizio: new Date("2026-06-06T09:00:00") }) : Promise.reject({ error: "Event not found" }))),
}));
jest.mock("../src/features/squadre/services/dao-squadre", () => ({ getSquadre: jest.fn(() => Promise.resolve([])) }));
jest.mock("../src/features/tornei/services/dao-tornei", () => ({ torneo: jest.fn(), salvaSquadre: jest.fn(() => Promise.resolve()), salvaCalendario: jest.fn(() => Promise.resolve()), salvaPartita: jest.fn(() => Promise.resolve(true)) }));
jest.mock("../src/features/tornei/services/dao-iscritti", () => ({ elenco: jest.fn(() => Promise.resolve([])), segna: jest.fn(() => Promise.resolve()), iscrivi: jest.fn(() => Promise.resolve("ok")), cancella: jest.fn(() => Promise.resolve(true)) }));

const dao = require("../src/features/tornei/services/dao-tornei");
const iscritti = require("../src/features/tornei/services/dao-iscritti");

function app(tipo) {
  const a = express();
  a.use(express.json());
  a.use((req, res, next) => {
    req.isAuthenticated = () => tipo !== undefined;
    req.user = tipo === undefined ? undefined : { id: 5, tipo_utente_id: tipo };
    res.render = (vista, dati) => res.json({ vista, titolo: dati.titolo, message: dati.message });
    next();
  });
  a.use(require("../src/features/tornei/routes/tornei"));
  return a;
}
const squadre = [{ nome: "Borgo", girone: "A" }, { nome: "Trino", girone: "A" }];
const elenco = { finaliste: 2, terzo_posto: false, squadre };
const calendario = { dal: "2026-06-06", dalle: "09:00", alle: "18:00", durata: 30, campi: ["Uno"] };
const salvato = { finaliste: 2, terzo_posto: false, squadre: [{ id: 1, nome: "Borgo", girone: "A" }, { id: 2, nome: "Trino", girone: "A" }],
  partite: [{ id: 10, fase: "girone", numero: 1, casa_id: 1, ospite_id: 2, gol_casa: null, gol_ospite: null }, { id: 11, fase: "finale", numero: 1, casa_id: null, ospite_id: null, da_casa: "1A", da_ospite: "2A", gol_casa: null, gol_ospite: null }] };

beforeEach(() => { jest.clearAllMocks(); dao.torneo.mockResolvedValue(salvato); jest.spyOn(console, "error").mockImplementation(() => {}); });

it("la gestione è solo della dirigenza", async () => {
  const richieste = [["get", "/evento/1/torneo"], ["put", "/evento/1/torneo", elenco], ["get", "/evento/1/torneo/partite"], ["post", "/evento/1/torneo/calendario", calendario], ["put", "/evento/1/torneo/partite/10", { gol_casa: 1, gol_ospite: 0 }], ["get", "/evento/1/iscritti"], ["put", "/evento/1/iscritti", { iscritti: [] }]];
  for (const [m, via, dati] of richieste) {
    expect((await request(app())[m](via).send(dati)).status).toBe(401);
    for (const t of [0, 4, 6]) expect((await request(app(t))[m](via).send(dati)).status).toBe(403);
    for (const t of [1, 2, 3, 5]) expect((await request(app(t))[m](via).send(dati)).status).toBe(200);
  }
});
it("404 se l'evento non esiste o non è un torneo", async () => {
  expect((await request(app(1)).get("/evento/9/torneo")).status).toBe(404);
  expect((await request(app(1)).put("/evento/2/torneo").send(elenco)).status).toBe(404);
  expect((await request(app(1)).get("/evento/2/iscritti")).status).toBe(200);
});
it.each([
  ["un girone con una squadra", { ...elenco, squadre: [...squadre, { nome: "Solo", girone: "B" }] }],
  ["nomi uguali", { ...elenco, squadre: [squadre[0], { nome: " borgo ", girone: "A" }] }],
  ["troppe finaliste", { ...elenco, finaliste: 4 }],
  ["girone inventato", { ...elenco, squadre: squadre.map((s) => ({ ...s, girone: "Z" })) }],
  ["squadre non elenco", { ...elenco, squadre: "x" }],
  ["squadra nulla", { ...elenco, squadre: [null, null] }],
  ["nome oggetto", { ...elenco, squadre: [{ nome: { a: 1 }, girone: "A" }, squadre[1]] }],
])("rifiuta %s", async (_, dati) => {
  expect((await request(app(1)).put("/evento/1/torneo").send(dati)).status).toBe(400);
  expect(dao.salvaSquadre).not.toHaveBeenCalled();
});
it("salva i risultati, ma solo se completi e possibili", async () => {
  const manda = (id, dati) => request(app(1)).put(`/evento/1/torneo/partite/${id}`).send(dati).then((r) => r.status);
  expect(await manda(10, { gol_casa: 2, gol_ospite: 1 })).toBe(200);
  expect(await manda(10, { gol_casa: 2, gol_ospite: null })).toBe(400);
  expect(await manda(10, { gol_casa: "2", gol_ospite: 1 })).toBe(400);
  expect(await manda(10, { gol_casa: 1, gol_ospite: 0, rigori_casa: 3, rigori_ospite: 2 })).toBe(400);
  expect(await manda(99, { gol_casa: 1, gol_ospite: 0 })).toBe(404);
  // La finale non si gioca finché il girone non è finito, a meno di scegliere le squadre a mano
  expect(await manda(11, { gol_casa: 1, gol_ospite: 0 })).toBe(409);
  expect(await manda(11, { gol_casa: 1, gol_ospite: 0, casa_id: 1, ospite_id: 2 })).toBe(200);
  expect(await manda(11, { casa_id: 1, ospite_id: 1 })).toBe(400);
});
it("ci si iscrive con il proprio account e solo se c'è posto", async () => {
  expect((await request(app()).post("/evento/2/iscrizione")).status).toBe(401);
  expect((await request(app(0)).post("/evento/2/iscrizione").send({ utente_id: 99 })).status).toBe(201);
  expect(iscritti.iscrivi).toHaveBeenCalledWith("2", 5);
  iscritti.iscrivi.mockResolvedValueOnce("piene");
  expect((await request(app(0)).post("/evento/2/iscrizione")).status).toBe(409);
  iscritti.cancella.mockResolvedValueOnce(false);
  expect((await request(app(0)).delete("/evento/2/iscrizione")).status).toBe(409);
});
it("senza la migrazione risponde 503, non errore generico", async () => {
  dao.torneo.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "42P01" }));
  expect((await request(app(1)).get("/evento/1/torneo/partite")).status).toBe(503);
});
