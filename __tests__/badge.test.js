const express = require("express");
const request = require("supertest");
jest.mock("../src/core/config/database", () => ({ query: jest.fn(), pool: {} }));
jest.mock("../src/features/badge/services/dao-badge", () => ({ situazione: jest.fn(), segnaVisti: jest.fn(() => Promise.resolve()), scegli: jest.fn(() => Promise.resolve(true)) }));
const dao = require("../src/features/badge/services/dao-badge");
const { FAMIGLIE, BADGE, raggiunti, vetrina } = require("../src/shared/utils/badge");

function app(user) {
  const a = express();
  a.use(express.json());
  a.use((req, res, next) => { req.isAuthenticated = () => Boolean(user); req.user = user; res.render = (vista, dati) => res.json({ vista, stato: dati.stato }); next(); });
  a.use(require("../src/features/badge/routes/badge"));
  return a;
}
beforeEach(() => { jest.clearAllMocks(); jest.spyOn(console, "error").mockImplementation(() => {}); });

it("soglie: si ottiene al numero esatto, non prima", () => {
  expect(raggiunti({ iscritto: 1 })).toEqual(["squadra-1"]);
  expect(raggiunti({ iscritto: 1, partite: 4 })).toEqual(["squadra-1", "partite-1"]);
  expect(raggiunti({ iscritto: 1, partite: 5, campi: 3 })).toEqual(["squadra-1", "partite-1", "partite-2", "tuttocampo-1"]);
});
it("codici che stanno nella colonna e soglie crescenti", () => {
  for (const b of BADGE.values()) expect(b.codice).toMatch(/^[a-z]+-[1-9]$/);
  for (const f of Object.values(FAMIGLIE)) expect(f.livelli.map(([s]) => s)).toEqual(f.livelli.map(([s]) => s).sort((a, b) => a - b));
  expect(vetrina("inventato-1")).toBeNull();
  expect(vetrina(null)).toBeNull();
});
it("la bacheca è pubblica, il resto no", async () => {
  expect((await request(app()).get("/badge")).body).toEqual({ vista: "badge/bacheca", stato: null });
  expect((await request(app()).put("/badge/vetrina").send({ badge: null })).status).toBe(401);
  expect((await request(app()).post("/badge/visti").send({ badge: [] })).status).toBe(401);
});
it("prima della migrazione la bacheca resta apribile", async () => {
  dao.situazione.mockRejectedValue(Object.assign(new Error("x"), { code: "42P01" }));
  expect((await request(app({ id: 5 })).get("/badge")).status).toBe(200);
  dao.situazione.mockRejectedValue(new Error("rete"));
  expect((await request(app({ id: 5 })).get("/badge")).status).toBe(500);
});
it("sul nome solo un badge vero e proprio", async () => {
  const metti = (badge) => request(app({ id: 5 })).put("/badge/vetrina").send({ badge });
  expect((await metti("partite-1")).status).toBe(200);
  expect((await metti(null)).status).toBe(200);
  for (const b of [undefined, 3, ["partite-1"], "<b>"]) expect((await metti(b)).status).toBe(400);
  expect((await metti("finto-1")).status).toBe(404);
  dao.scegli.mockResolvedValueOnce(false);
  expect((await metti("partite-3")).status).toBe(403);
});
it("segna visti solo codici esistenti", async () => {
  await request(app({ id: 5 })).post("/badge/visti").send({ badge: ["partite-1", "x", { a: 1 }] });
  expect(dao.segnaVisti).toHaveBeenCalledWith(5, ["partite-1"]);
});
