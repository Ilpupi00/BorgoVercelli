const express = require("express");
const path = require("path");
const request = require("supertest");

jest.mock("../src/core/config/database", () => ({ query: jest.fn(), run: jest.fn(), get: jest.fn(), all: jest.fn(), pool: {} }));
jest.mock("../src/features/prenotazioni/services/dao-occupazioni", () => {
  const vero = jest.requireActual("../src/features/prenotazioni/services/dao-occupazioni");
  const squadre = [{ id: 1, nome: "Under 15" }, { id: 2, nome: "<b>Pulcini</b>" }];
  return {
    ...vero,
    campi: jest.fn(() => Promise.resolve([{ id: 5, nome: "Campo a 5", parti: 1 }, { id: 11, nome: "Campo a 11", parti: 4 }])),
    squadreDi: jest.fn((u) => Promise.resolve([1, 2, 3, 5].includes(u.tipo_utente_id) ? squadre : u.id === 40 ? [squadre[0]] : [])),
    tra: jest.fn(), pubbliche: jest.fn(), senzaCampo: jest.fn(), una: jest.fn(), conflitti: jest.fn(),
    crea: jest.fn(), scriviLuogo: jest.fn(), sposta: jest.fn(), libera: jest.fn(),
  };
});

const db = require("../src/core/config/database");
const dao = require("../src/features/prenotazioni/services/dao-occupazioni");
const vero = jest.requireActual("../src/features/prenotazioni/services/dao-occupazioni");
const cal = require("../src/shared/utils/calendario-allenamenti");
const pc = require("../src/shared/utils/parti-campo");

const domani = cal.sommaGiorni(cal.oggi(), 1);
const fra = (n) => cal.sommaGiorni(domani, n * 7);
const richiesta = { squadra_id: "1", campo_id: "11", data: domani, ora_inizio: "18:00", ora_fine: "19:30", parti: [1, 2] };
const loro = { id: 9, campo_id: 11, squadra_id: 2, squadra: "<b>Pulcini</b>", data: domani, ora_inizio: "18:00", ora_fine: "19:30", parti: 3, serie: "s" };

function app(tipo, id = 5, vere = false) {
  const a = express();
  a.set("view engine", "ejs");
  a.set("views", [path.join(__dirname, "../src/shared/views"), path.join(__dirname, "../src/features/prenotazioni/views")]);
  a.use(express.json());
  a.use((req, res, next) => {
    req.isAuthenticated = () => tipo !== undefined;
    req.user = tipo === undefined ? undefined : { id, tipo_utente_id: tipo };
    if (!vere) res.render = (vista, dati) => res.json({ vista, message: dati.message });
    next();
  });
  a.use(require("../src/features/prenotazioni/routes/calendario-campi"));
  return a;
}
const allenatore = () => app(4, 40);

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  dao.tra.mockResolvedValue([loro, { ...loro, id: 8, squadra_id: 1, squadra: "Under 15", parti: 4, serie: null }]);
  dao.pubbliche.mockResolvedValue([{ campo_id: 5, data: domani, ora_inizio: "20:00", ora_fine: "21:00" }]);
  dao.senzaCampo.mockResolvedValue([]);
  dao.conflitti.mockResolvedValue([]);
  dao.crea.mockResolvedValue([{ id: 1 }]);
  dao.scriviLuogo.mockResolvedValue();
  dao.sposta.mockResolvedValue(true);
  dao.libera.mockResolvedValue(1);
  dao.una.mockImplementation((id) => Promise.resolve(id === "9" ? loro : id === "8" ? { ...loro, id: 8, squadra_id: 1 } : null));
});

describe("chi entra", () => {
  it.each(["/campi/calendario", `/campi/stato?data=${domani}`])("%s: allenatori e direzione, mai il pubblico", async (via) => {
    expect((await request(app()).get(via).set("Accept", "application/json")).status).toBe(401);
    for (const chi of [app(0), app(7), app(4, 41)]) expect((await request(chi).get(via)).status).toBe(403);
    expect(dao.tra).not.toHaveBeenCalled();
    for (const chi of [allenatore(), app(1), app(2), app(3), app(5), app(6)]) expect((await request(chi).get(via)).status).toBe(200);
  });
  it("il gestore del campo guarda ma non occupa", async () => {
    expect((await request(app(6)).get("/campi/occupa")).status).toBe(403);
    expect((await request(app(6)).post("/campi/occupazioni").send(richiesta)).status).toBe(403);
    expect((await request(app(6)).delete("/campi/occupazioni/9")).status).toBe(403);
    expect(dao.crea).not.toHaveBeenCalled();
    expect(dao.libera).not.toHaveBeenCalled();
  });
  it("un allenatore non tocca le altre squadre", async () => {
    expect((await request(allenatore()).post("/campi/occupazioni").send({ ...richiesta, squadra_id: 2 })).status).toBe(403);
    expect((await request(allenatore()).get("/campi/occupazioni/9/modifica")).status).toBe(403);
    expect((await request(allenatore()).put("/campi/occupazioni/9").send(richiesta)).status).toBe(403);
    expect((await request(allenatore()).delete("/campi/occupazioni/9?dopo=1")).status).toBe(403);
    // Né può cedere il suo orario a una squadra non sua
    expect((await request(allenatore()).put("/campi/occupazioni/8").send({ ...richiesta, squadra_id: 2 })).status).toBe(403);
    expect(dao.crea).not.toHaveBeenCalled();
    expect(dao.sposta).not.toHaveBeenCalled();
    expect(dao.libera).not.toHaveBeenCalled();
  });
});

describe("occupare un campo", () => {
  it("una volta sola", async () => {
    const r = await request(allenatore()).post("/campi/occupazioni").send(richiesta);
    expect(r.status).toBe(201);
    expect(dao.crea).toHaveBeenCalledWith(expect.objectContaining({ squadra_id: 1, campo_id: 11, parti: 3 }), [domani], 40);
    expect(dao.scriviLuogo).not.toHaveBeenCalled();
  });
  it("ogni settimana fino alla data scelta", async () => {
    const r = await request(allenatore()).post("/campi/occupazioni").send({ ...richiesta, al: cal.sommaGiorni(fra(2), 3) });
    expect(r.status).toBe(201);
    expect(dao.crea.mock.calls[0][1]).toEqual([domani, fra(1), fra(2)]);
    expect(dao.scriviLuogo).toHaveBeenCalled();
  });
  it("con settimane occupate chiede prima, poi salta solo quelle", async () => {
    dao.conflitti.mockResolvedValue([fra(1)]);
    const dati = { ...richiesta, al: fra(2) };
    const r = await request(allenatore()).post("/campi/occupazioni").send(dati);
    expect(r.status).toBe(409);
    expect(r.body.restano).toBe(2);
    expect(dao.crea).not.toHaveBeenCalled();
    expect((await request(allenatore()).post("/campi/occupazioni").send({ ...dati, salta: true })).status).toBe(201);
    expect(dao.crea.mock.calls[0][1]).toEqual([domani, fra(2)]);
  });
  it("tutto occupato o preso nello stesso momento: 409", async () => {
    dao.conflitti.mockResolvedValueOnce([domani]);
    expect((await request(allenatore()).post("/campi/occupazioni").send({ ...richiesta, salta: true })).status).toBe(409);
    dao.crea.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "23P01" }));
    expect((await request(allenatore()).post("/campi/occupazioni").send(richiesta)).status).toBe(409);
  });
  it.each([
    ["ieri", { data: cal.sommaGiorni(cal.oggi(), -1) }], ["fine prima dell'inizio", { ora_fine: "17:00" }], ["nessuna parte", { parti: [] }],
    ["parte che non c'è", { campo_id: 5, parti: [2] }], ["parte inventata", { parti: [9] }], ["ripetizione oltre un anno", { al: cal.sommaGiorni(cal.oggi(), 400) }], ["ora non valida", { ora_inizio: "25:00" }],
  ])("rifiuta: %s", async (_, cambio) => {
    expect((await request(allenatore()).post("/campi/occupazioni").send({ ...richiesta, ...cambio })).status).toBe(400);
    expect(dao.crea).not.toHaveBeenCalled();
  });
  it("sposta e libera i propri", async () => {
    expect((await request(allenatore()).put("/campi/occupazioni/8").send(richiesta)).status).toBe(200);
    expect((await request(allenatore()).delete("/campi/occupazioni/8")).status).toBe(200);
    expect(dao.libera).toHaveBeenLastCalledWith(expect.objectContaining({ id: 8 }), false);
    expect((await request(app(1)).delete("/campi/occupazioni/9?dopo=1")).status).toBe(200);
    expect(dao.libera).toHaveBeenLastCalledWith(expect.objectContaining({ id: 9 }), true);
    expect((await request(app(1)).delete("/campi/occupazioni/77")).status).toBe(404);
  });
  it("senza le tabelle lo dice", async () => {
    dao.tra.mockRejectedValueOnce(Object.assign(new Error("manca"), { code: "42P01" }));
    expect((await request(app(1)).get("/campi/calendario")).status).toBe(503);
  });
});

describe("campo e pubblico", () => {
  it("prima della migrazione gli orari pubblici restano quelli di sempre", async () => {
    db.query.mockRejectedValueOnce(Object.assign(new Error("manca"), { code: "42P01" }));
    expect(await vero.orariOccupati(5, domani)).toEqual([]);
    db.query.mockRejectedValueOnce(new Error("altro"));
    await expect(vero.orariOccupati(5, domani)).rejects.toThrow("altro");
  });
  it("un allenamento su una sola parte chiude il campo al pubblico", async () => {
    const prenotazioni = require("../src/features/prenotazioni/services/dao-prenotazione");
    db.get.mockImplementation((_s, _p, cb) => cb(null, undefined));
    db.query.mockResolvedValue({ rows: [{ ora_inizio: "18:00:00", ora_fine: "19:30:00" }] });
    expect((await prenotazioni.checkOrarioCustom(11, domani, "19:00", "20:00")).ok).toBe(false);
    expect((await prenotazioni.checkOrarioCustom(11, domani, "19:30", "20:30")).ok).toBe(true);
  });
});

describe("parti del campo", () => {
  it("nomi e riquadri", () => {
    expect([pc.nome(1, 1), pc.nome(2, 2), pc.nome(3, 4), pc.nome(12, 4), pc.nome(5, 4), pc.nome(15, 4), pc.nome(8, 4)])
      .toEqual(["Tutto il campo", "Metà B", "Metà A", "Metà B", "Quarti 1 e 3", "Tutto il campo", "Quarto 4"]);
    expect(pc.strisce(0b1011, 4)).toEqual([{ da: 0, larga: 2 }, { da: 3, larga: 1 }]);
    expect(pc.inBit([1, 1, 4])).toBe(9);
  });
  it("le ore mostrate comprendono tutti gli impegni", () => {
    expect(pc.fascia([], false)).toEqual({ da: 14, a: 23 });
    expect(pc.fascia([{ ora_inizio: "08:30", ora_fine: "23:30" }], true)).toEqual({ da: 8, a: 24 });
  });
});
