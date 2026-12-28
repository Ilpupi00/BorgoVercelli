const express = require("express");
const path = require("path");
const request = require("supertest");

jest.mock("../src/core/config/database", () => ({ query: jest.fn(), run: jest.fn(), get: jest.fn(), all: jest.fn(), pool: {} }));
jest.mock("../src/features/squadre/services/dao-squadre", () => ({
  getSquadraById: jest.fn((id) => Promise.resolve(String(id) === "1" ? { id: 1, nome: "Under 15" } : null)),
  getGiocatoreById: jest.fn((id) => (String(id) === "7" ? Promise.resolve({ id: 7, squadra_id: 1 }) : String(id) === "8" ? Promise.resolve({ id: 8, squadra_id: 2 }) : Promise.reject({ error: "Giocatore non trovato" }))),
  getGiocatori: jest.fn(() => Promise.resolve([{ id: 7, data_nascita: "2015-03-01" }])),
  deleteGiocatore: jest.fn(() => Promise.resolve({ success: true })),
  updateGiocatore: jest.fn(() => Promise.resolve({})),
}));
jest.mock("../src/features/squadre/services/dao-dirigenti-squadre", () => ({
  getDirigenteByUserId: jest.fn((id) => Promise.resolve(id === 40 ? [{ squadra_id: 1, squadra_nome: "Under 15" }] : [])),
  removeDirigente: jest.fn(() => Promise.resolve({ success: true })),
}));
jest.mock("../src/features/squadre/services/dao-presenze", () => ({
  orari: jest.fn(() => Promise.resolve([{ giorno: 2, ora_inizio: "18:00", ora_fine: "19:30", luogo: "Campo a 9", dal: "2020-01-01" }])),
  sedute: jest.fn(() => Promise.resolve([])),
  seduta: jest.fn(() => Promise.resolve(null)),
  caselle: jest.fn(() => Promise.resolve([])),
  riepilogo: jest.fn(() => Promise.resolve([{ id: 7, nome: "Leo", cognome: "<b>Verdi</b>", numero_maglia: 9, ruolo: "Ala", segnati: 4, presenti: 3, ritardi: 1, assenze: 1, giustificate: 0, percentuale: 75, media: 6.5 }])),
  storico: jest.fn(() => Promise.resolve([])),
  note: jest.fn(() => Promise.resolve([])),
  staff: jest.fn(() => Promise.resolve([])),
  salvaAppello: jest.fn(() => Promise.resolve(12)),
  salvaOrari: jest.fn(() => Promise.resolve()),
  eliminaSeduta: jest.fn(() => Promise.resolve(false)),
  aggiungiNota: jest.fn(() => Promise.resolve()),
  eliminaNota: jest.fn(() => Promise.resolve(true)),
  eventi: jest.fn(() => Promise.resolve([])),
  evento: jest.fn((sq, id) => Promise.resolve(String(id) === "3" ? { id: 3, titolo: "Coppa", tipo: "partita", tipo_evento: "Torneo", data: "2026-10-20", ora_inizio: "09:00", seduta_id: null } : null)),
  salvaConvocati: jest.fn(() => Promise.resolve(12)),
}));
jest.mock("../src/features/tornei/services/dao-tornei", () => ({ torneo: jest.fn(() => Promise.resolve(null)) }));

const dao = require("../src/features/squadre/services/dao-presenze");
const daoSquadre = require("../src/features/squadre/services/dao-squadre");
const daoDirigenti = require("../src/features/squadre/services/dao-dirigenti-squadre");
const { creaFoglioPresenze } = require("../src/features/squadre/services/report-presenze");
const cal = require("../src/shared/utils/calendario-allenamenti");

function app(tipo, id = 5) {
  const a = express();
  a.set("view engine", "ejs");
  a.set("views", [path.join(__dirname, "../src/shared/views"), path.join(__dirname, "../src/features/squadre/views")]);
  Object.assign(a.locals, { asd: require("../src/shared/utils/dati-asd") });
  a.use(express.json());
  a.use((req, res, next) => {
    req.isAuthenticated = () => tipo !== undefined;
    req.user = tipo === undefined ? undefined : { id, tipo_utente_id: tipo };
    res.render = (vista, dati) => res.json({ vista, dati: { titolo: dati.titolo, message: dati.message } });
    next();
  });
  a.use(require("../src/features/squadre/routes/area-squadra"));
  a.use(require("../src/features/squadre/routes/squadre"));
  return a;
}
const appello = { data: "2026-10-20", ora_inizio: "18:00", ora_fine: "19:30", tipo: "allenamento", presenze: [{ id: 7, stato: "presente", voto: 6.5, nota: "bene" }] };

beforeEach(() => { jest.clearAllMocks(); jest.spyOn(console, "error").mockImplementation(() => {}); });

describe("chi entra nell'area della squadra", () => {
  const pagine = ["", "/presenze", "/presenze/excel", "/appello/nuovo", "/allenamenti", "/rosa", "/staff", "/eventi", "/eventi/3/convocati", "/giocatori/7/scheda"].map((p) => `/squadre/gestione/1${p}`);
  it.each(pagine)("%s: solo l'allenatore di quella squadra e la dirigenza", async (via) => {
    expect((await request(app()).get(via)).status).toBe(401);
    expect((await request(app(0)).get(via)).status).toBe(403);
    expect((await request(app(6)).get(via)).status).toBe(403);
    expect((await request(app(4, 41)).get(via)).status).toBe(403);
    expect(dao.riepilogo).not.toHaveBeenCalled();
    for (const chi of [app(4, 40), app(1), app(2), app(3), app(5)]) expect((await request(chi).get(via)).status).toBe(200);
  });
  it("le scritture sono chiuse agli altri allenatori", async () => {
    const altro = app(4, 41);
    expect((await request(altro).post("/squadre/gestione/1/appello").send(appello)).status).toBe(403);
    expect((await request(altro).put("/squadre/gestione/1/appello/3").send(appello)).status).toBe(403);
    expect((await request(altro).delete("/squadre/gestione/1/appello/3")).status).toBe(403);
    expect((await request(altro).put("/squadre/gestione/1/allenamenti").send({ orari: [] })).status).toBe(403);
    expect((await request(altro).post("/squadre/gestione/1/giocatori/7/note").send({ testo: "x" })).status).toBe(403);
    expect(dao.salvaAppello).not.toHaveBeenCalled();
    expect(dao.aggiungiNota).not.toHaveBeenCalled();
  });
  it("squadra inesistente: 404; tabelle mancanti: lo dice", async () => {
    expect((await request(app(1)).get("/squadre/gestione/99")).status).toBe(404);
    dao.riepilogo.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "42P01" }));
    const r = await request(app(1)).get("/squadre/gestione/1");
    expect(r.status).toBe(503);
    expect(r.body.dati.message).toMatch(/aggiornato il database/);
  });
});

describe("i numeri nell'indirizzo non aprono le altre squadre", () => {
  const mio = () => app(4, 40);
  it("giocatore di un'altra squadra: né note, né modifica, né eliminazione", async () => {
    expect((await request(mio()).post("/squadre/gestione/1/giocatori/8/note").send({ testo: "x" })).status).toBe(404);
    expect((await request(mio()).delete("/squadre/gestione/1/giocatori/8/note/1")).status).toBe(404);
    expect((await request(mio()).delete("/squadre/1/giocatori/8")).status).toBe(404);
    expect((await request(mio()).put("/squadre/1/giocatori/8").send({ nome: "A", cognome: "B" })).status).toBe(404);
    expect(daoSquadre.deleteGiocatore).not.toHaveBeenCalled();
    expect(daoSquadre.updateGiocatore).not.toHaveBeenCalled();
    expect((await request(mio()).delete("/squadre/1/giocatori/7")).status).toBe(200);
  });
  it("l'allenatore non tocca lo staff, la segreteria sì", async () => {
    expect((await request(mio()).delete("/squadre/1/dirigenti/3")).status).toBe(403);
    expect((await request(mio()).post("/squadre/1/dirigenti").send({})).status).toBe(403);
    expect(daoDirigenti.removeDirigente).not.toHaveBeenCalled();
    expect((await request(app(5)).delete("/squadre/1/dirigenti/3")).status).toBe(200);
  });
  it("una nota la toglie chi l'ha scritta o la dirigenza", async () => {
    await request(mio()).delete("/squadre/gestione/1/giocatori/7/note/9");
    expect(dao.eliminaNota).toHaveBeenLastCalledWith("7", "9", 40);
    await request(app(2)).delete("/squadre/gestione/1/giocatori/7/note/9");
    expect(dao.eliminaNota).toHaveBeenLastCalledWith("7", "9", null);
  });
});

describe("appello e giorni", () => {
  const invia = (dati, via = "/squadre/gestione/1/appello") => request(app(4, 40)).post(via).send(dati);
  it("salva e porta al mese giusto", async () => {
    const r = await invia(appello);
    expect(r.body.url).toBe("/squadre/gestione/1/presenze?mese=2026-10#s12");
    expect(dao.salvaAppello).toHaveBeenCalledWith(1, null, expect.not.objectContaining({ presenze: expect.anything() }), appello.presenze, 40);
  });
  it.each([
    ["voto fuori scala", { presenze: [{ id: 7, stato: "presente", voto: 11 }] }],
    ["voto con decimali strani", { presenze: [{ id: 7, stato: "presente", voto: 6.3 }] }],
    ["stato inventato", { presenze: [{ id: 7, stato: "infortunato" }] }],
    ["giocatore doppio", { presenze: [{ id: 7, stato: "presente" }, { id: 7, stato: "assente" }] }],
    ["data inesistente", { data: "2026-02-30" }],
    ["fine prima dell'inizio", { ora_fine: "17:00" }],
    ["tipo inventato", { tipo: "festa" }],
    ["titolo non testo", { titolo: ["x"] }],
  ])("rifiuta: %s", async (_, campi) => {
    expect((await invia({ ...appello, ...campi })).status).toBe(400);
    expect(dao.salvaAppello).not.toHaveBeenCalled();
  });
  it("stesso giorno e ora già salvati: 409, senza sovrascrivere", async () => {
    dao.salvaAppello.mockResolvedValueOnce(null);
    expect((await invia(appello)).status).toBe(409);
    dao.salvaAppello.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "23505" }));
    expect((await request(app(4, 40)).put("/squadre/gestione/1/appello/3").send(appello)).status).toBe(409);
  });
  it("giorni di allenamento: rifiuta doppioni e orari al contrario", async () => {
    const salva = (orari) => request(app(4, 40)).put("/squadre/gestione/1/allenamenti").send({ orari });
    const o = { giorno: 2, ora_inizio: "18:00", ora_fine: "19:30", luogo: "" };
    expect((await salva([o, o])).status).toBe(400);
    expect((await salva([{ ...o, ora_fine: "17:00" }])).status).toBe(400);
    expect((await salva([{ ...o, giorno: 8 }])).status).toBe(400);
    expect((await salva([null])).status).toBe(400);
    expect(dao.salvaOrari).not.toHaveBeenCalled();
    expect((await salva([o])).status).toBe(200);
  });
});

it("Excel: sigle, voti e totali come formule", async () => {
  const sedute = [{ id: 1, data: "2026-10-20", tipo: "allenamento" }, { id: 2, data: "2026-10-24", tipo: "partita" }];
  const rosa = [{ id: 7, nome: "Leo", cognome: "Verdi", numero_maglia: 9 }, { id: 8, nome: "Io", cognome: "Bo" }];
  const caselle = [{ seduta_id: 1, giocatore_id: 7, stato: "presente", voto: 7 }, { seduta_id: 2, giocatore_id: 7, stato: "assente", voto: null }];
  const wb = creaFoglioPresenze({ squadra: { nome: "Under 15" }, sedute, caselle, rosa, dal: "2026-10-01", al: "2026-10-31" });
  const ws = wb.getWorksheet("Presenze");
  expect([ws.getCell("D6").value, ws.getCell("E6").value]).toEqual(["P", "A"]);
  expect(ws.getCell("F6").value).toEqual({ formula: 'COUNTIF(D6:E6,"P")', result: 1 });
  expect(ws.getCell("J6").value.result).toBe(0.5);
  expect(ws.getCell("J7").value.result).toBeFalsy();
  expect(wb.getWorksheet("Voti").getCell("F6").value).toEqual({ formula: 'IF(COUNT(D6:E6)=0,"",AVERAGE(D6:E6))', result: 7 });
  expect(creaFoglioPresenze({ squadra: { nome: "x" }, sedute: [], caselle: [], rosa, dal: "2026-10-01", al: "2026-10-31" }).worksheets).toHaveLength(1);
  expect(cal.STATI.ritardo.sigla).toBe("R");
});

describe("convocati", () => {
  const manda = (chi, id, dati) => request(chi).put(`/squadre/gestione/1/eventi/${id}/convocati`).send(dati);
  it("li sceglie solo chi segue la squadra, per un evento della squadra", async () => {
    expect((await manda(app(4, 41), 3, { giocatori: [7] })).status).toBe(403);
    expect((await manda(app(4, 40), 9, { giocatori: [7] })).status).toBe(404);
    expect((await manda(app(4, 40), 3, { giocatori: ["x"] })).status).toBe(400);
    expect(dao.salvaConvocati).not.toHaveBeenCalled();
    expect((await manda(app(4, 40), 3, { giocatori: [7] })).status).toBe(200);
    expect(dao.salvaConvocati).toHaveBeenCalledWith(1, expect.objectContaining({ id: 3 }), [7], 40);
  });
  it("un appello non si aggancia all'evento di un'altra squadra", async () => {
    const via = "/squadre/gestione/1/appello";
    expect((await request(app(4, 40)).post(via).send({ ...appello, evento_id: 9 })).status).toBe(404);
    expect((await request(app(4, 40)).post(via).send({ ...appello, evento_id: 3 })).status).toBeLessThan(300);
    expect((await request(app(4, 40)).get(`${via}/nuovo?evento=9`)).status).toBe(404);
    expect((await request(app(4, 40)).get(`${via}/nuovo?evento=3`)).status).toBe(200);
  });
});

it.each(["/getgiocatori", "/getsquadra/1"])("%s ha le date di nascita: solo per lo staff", async (via) => {
  for (const tipo of [undefined, 0, 4, 6, 7]) {
    const r = await request(app(tipo)).get(via).set("Accept", "application/json");
    expect([401, 403]).toContain(r.status);
    expect(JSON.stringify(r.body)).not.toMatch(/2015-03-01|Under 15/);
  }
  expect(daoSquadre.getGiocatori).not.toHaveBeenCalled();
  expect(daoSquadre.getSquadraById).not.toHaveBeenCalled();
  for (const tipo of [1, 2, 3, 5]) expect((await request(app(tipo)).get(via)).status).toBe(200);
});
