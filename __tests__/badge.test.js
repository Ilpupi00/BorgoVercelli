const express = require("express");
const request = require("supertest");
jest.mock("../src/core/config/database", () => ({ query: jest.fn(), pool: {} }));
jest.mock("../src/features/badge/services/dao-badge", () => ({ carica: jest.fn(() => Promise.resolve()), situazione: jest.fn(), elenco: jest.fn(() => Promise.resolve([])), crea: jest.fn(() => Promise.resolve("nuovo-1")), modifica: jest.fn(() => Promise.resolve(true)), elimina: jest.fn(() => Promise.resolve(true)), cerca: jest.fn(() => Promise.resolve([])), assegna: jest.fn(() => Promise.resolve(true)), togli: jest.fn(() => Promise.resolve(true)), segnaVisti: jest.fn(() => Promise.resolve()), scegli: jest.fn(() => Promise.resolve(true)) }));
const dao = require("../src/features/badge/services/dao-badge");
const { INIZIALI, ICONE, REGOLE, BADGE, imposta, raggiunti, vetrina } = require("../src/shared/utils/badge");

function app(user) {
  const a = express();
  a.use(express.json());
  a.use((req, res, next) => { req.isAuthenticated = () => Boolean(user); req.user = user; res.render = (vista, dati) => res.json({ vista, stato: dati.stato }); next(); });
  a.use(require("../src/features/badge/routes/badge"));
  return a;
}
beforeEach(() => { imposta(INIZIALI); jest.clearAllMocks(); jest.spyOn(console, "error").mockImplementation(() => {}); });

it("soglie: si ottiene al numero esatto, non prima", () => {
  expect(raggiunti({ iscritto: 1 })).toEqual(["squadra-1"]);
  expect(raggiunti({ iscritto: 1, partite: 4 })).toEqual(["squadra-1", "partite-1"]);
  expect(raggiunti({ iscritto: 1, partite: 5, campi: 3 })).toEqual(["squadra-1", "partite-1", "partite-2", "tuttocampo-1"]);
});
it("codici che stanno nella colonna e soglie crescenti", () => {
  for (const b of BADGE.values()) {
    expect(b.codice).toMatch(/^[a-z]+-[1-9]$/);
    expect(ICONE).toContain(b.icona);
    expect(REGOLE).toHaveProperty(b.conta);
  }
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

it("la migrazione e lo schema completo partono dagli stessi badge", () => {
  for (const f of ["add_campi_visibili_badge.sql", "create_postgres_db.sql"]) {
    const sql = require("fs").readFileSync(require("path").join(__dirname, "../database/migrations", f), "utf8");
    for (const b of INIZIALI) {
      const q = (s) => `'${s.replace(/'/g, "''")}'`;
      expect(sql).toContain(`(${[q(b.codice), q(b.serie), q(b.icona), b.metallo, q(b.conta), b.soglia, q(b.nome), q(b.come)].join(", ")})`);
    }
  }
});
it("un badge spento o a mano non si ottiene da solo, ma resta disegnabile", () => {
  const b = { serie: "X", nome: "A", come: "c", icona: "bi-star", metallo: 2, conta: "partite", soglia: 2, attivo: true };
  imposta([{ ...b, codice: "a" }, { ...b, codice: "b", attivo: false }, { ...b, codice: "c", conta: "mano", soglia: 1 }]);
  expect(raggiunti({ partite: 9, mano: 9 })).toEqual(["a"]);
  expect(vetrina("b")).toMatchObject({ nome: "A" });
  expect(BADGE.get("a").numero).toBe(2);
  expect(BADGE.get("c").numero).toBeNull();
});
describe("pannello admin", () => {
  const admin = { id: 1, tipo_utente_id: 1 };
  const dati = { nome: "Bomber", serie: "Gol", come: "Segna un gol", icona: "bi-fire", metallo: 2, conta: "mano", soglia: 1, attivo: true };
  it("solo gli admin", async () => {
    for (const [metodo, url] of [["get", "/admin/badge"], ["get", "/admin/badge/nuovo"], ["post", "/admin/badge"], ["put", "/admin/badge/partite-1"], ["delete", "/admin/badge/partite-1"], ["get", "/admin/badge/x/cerca?q=ab"], ["post", "/admin/badge/x/utenti"], ["delete", "/admin/badge/x/utenti/3"]]) {
      expect([401, 302]).toContain((await request(app())[metodo](url).send(dati)).status);
      for (const tipo of [0, 2, 4, 7]) expect((await request(app({ id: 9, tipo_utente_id: tipo }))[metodo](url).send(dati)).status).toBe(403);
    }
    for (const f of ["crea", "modifica", "elimina", "cerca", "assegna", "togli"]) expect(dao[f]).not.toHaveBeenCalled();
  });
  it("crea e modifica solo con valori validi", async () => {
    expect((await request(app(admin)).post("/admin/badge").send(dati)).body).toEqual({ codice: "nuovo-1" });
    expect((await request(app(admin)).put("/admin/badge/partite-1").send(dati)).status).toBe(200);
    for (const storto of [{ nome: "" }, { nome: ["a", "b"] }, { icona: 'bi-x" onclick="a' }, { icona: ["bi-fire"] }, { metallo: 4 }, { conta: "toString" }, { conta: ["mano"] }, { soglia: 0 }, { soglia: "1;" }, { attivo: "si" }, { come: "x".repeat(121) }])
      expect((await request(app(admin)).post("/admin/badge").send({ ...dati, ...storto })).status).toBe(400);
    expect(dao.crea).toHaveBeenCalledTimes(1);
  });
  it("badge che non esiste più, e database non aggiornato", async () => {
    dao.modifica.mockResolvedValueOnce(false);
    expect((await request(app(admin)).put("/admin/badge/x").send(dati)).status).toBe(404);
    dao.crea.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "42P01" }));
    expect((await request(app(admin)).post("/admin/badge").send(dati)).status).toBe(503);
  });
});
