const express = require("express");
const path = require("path");
const request = require("supertest");

jest.mock("../src/core/config/database", () => ({ query: jest.fn(), run: jest.fn(), get: jest.fn(), all: jest.fn(), pool: {} }));
jest.mock("../src/features/tornei/services/dao-tornei", () => ({ torneo: jest.fn() }));

const db = require("../src/core/config/database");
const tornei = require("../src/features/tornei/services/dao-tornei");
const { impegni } = require("../src/features/squadre/services/dao-calendario");

// Lunedì 4 - domenica 10 gennaio 2027
const [LUN, DOM] = ["2027-01-04", "2027-01-10"];
let tabelle;
beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  tornei.torneo.mockResolvedValue(null);
  tabelle = {
    "FROM SQUADRE ORDER": [{ id: 1, nome: "Under 15" }, { id: 2, nome: "<i>Pulcini</i>" }],
    "FROM ORARI_ALLENAMENTO": [
      { squadra_id: 1, giorno: 2, ora_inizio: "18:00", ora_fine: "19:30", luogo: "Vecchio luogo", dal: "2026-09-01" },
      { squadra_id: 2, giorno: 2, ora_inizio: "17:00", ora_fine: "18:00", luogo: null, dal: "2026-09-01" },
    ],
    "FROM SEDUTE": [], "FROM CAMPI": [{ id: 11, nome: "Campo a 11", parti: 4 }], "FROM OCCUPAZIONI_CAMPO": [], "FROM EVENTI e WHERE": [], "FROM TORNEO_PARTITE": [],
  };
  db.query.mockImplementation((sql) => {
    const chiave = Object.keys(tabelle).find((k) => sql.includes(k));
    if (!chiave) throw new Error(`query non prevista: ${sql.slice(0, 60)}`);
    const v = tabelle[chiave];
    return v instanceof Error ? Promise.reject(v) : Promise.resolve({ rows: v });
  });
});
const settimana = async () => (await impegni(LUN, DOM)).impegni;

it("gli allenamenti tipici prendono il campo prenotato", async () => {
  tabelle["FROM OCCUPAZIONI_CAMPO"] = [
    { campo_id: 11, squadra_id: 1, data: "2027-01-05", ora_inizio: "18:00", ora_fine: "19:30", parti: 3 },
    { campo_id: 11, squadra_id: 2, data: "2027-01-07", ora_inizio: "17:00", ora_fine: "18:00", parti: 8 },
  ];
  expect((await settimana()).map((i) => [i.data, i.ora_inizio, i.nomi[0], i.luogo])).toEqual([
    ["2027-01-05", "17:00", "<i>Pulcini</i>", null],
    ["2027-01-05", "18:00", "Under 15", "Campo a 11, metà A"],
    ["2027-01-07", "17:00", "<i>Pulcini</i>", "Campo a 11, quarto 4"],
  ]);
});
it("un allenamento annullato si vede, e non due volte", async () => {
  tabelle["FROM SEDUTE"] = [{ squadra_id: 1, data: "2027-01-05", ora_inizio: "18:00", ora_fine: "19:30", tipo: "allenamento", luogo: null, annullata: true }];
  const sue = (await settimana()).filter((i) => i.squadre.includes(1));
  expect(sue).toHaveLength(1);
  expect(sue[0].annullato).toBe(true);
});
it("titoli e note degli appelli non si leggono nemmeno", async () => {
  await settimana();
  const sql = db.query.mock.calls.map(([s]) => s).find((s) => s.includes("FROM SEDUTE"));
  expect(sql).not.toMatch(/titolo|note|\*/);
  expect(db.query.mock.calls.some(([s]) => /GIOCATORI|PRESENZE|CONVOCATI|UTENTI/.test(s))).toBe(false);
});
it("solo eventi pubblicati; la partita dell'appello non raddoppia l'evento", async () => {
  tabelle["FROM EVENTI e WHERE"] = [{ id: 7, titolo: "Under 15 - Trino", tipo_evento: "Partita", squadra_id: 1, luogo: "Trino", data: "2027-01-09", ora_inizio: "15:00", fino: null, ora_fine: null }];
  tabelle["FROM SEDUTE"] = [
    { squadra_id: 1, data: "2027-01-09", ora_inizio: "14:30", ora_fine: null, tipo: "partita", luogo: null, annullata: false },
    { squadra_id: 2, data: "2027-01-10", ora_inizio: "10:00", ora_fine: null, tipo: "partita", luogo: "Vercelli", annullata: false },
  ];
  expect((await settimana()).filter((i) => i.tipo === "partita").map((i) => [i.titolo, i.link])).toEqual([["Under 15 - Trino", "/evento/7"], ["Partita", undefined]]);
  for (const [sql] of db.query.mock.calls.filter(([s]) => /EVENTI e/.test(s))) expect(sql).toMatch(/pubblicato = TRUE/);
});
it("del torneo mostra le partite delle nostre squadre, con il risultato", async () => {
  tabelle["FROM TORNEO_PARTITE"] = [{ id: 9, titolo: "Coppa" }];
  const gara = (id, casa_id, ospite_id, gol) => ({ id, fase: "girone", numero: id, casa_id, ospite_id, data: "2027-01-10", ora: "09:00", campo: "Campo 1", gol_casa: gol ?? null, gol_ospite: gol ?? null, rigori_casa: null, rigori_ospite: null });
  tornei.torneo.mockResolvedValue({ finaliste: 0, terzo_posto: false,
    squadre: [{ id: 1, nome: "Borgo", girone: "A", squadra_id: 2 }, { id: 2, nome: "Trino", girone: "A", squadra_id: null }, { id: 3, nome: "Biella", girone: "A", squadra_id: null }],
    partite: [gara(1, 1, 2, 2), gara(2, 2, 3)] });
  const partite = (await settimana()).filter((i) => i.tipo === "partita");
  expect(partite).toHaveLength(1);
  expect(partite[0]).toMatchObject({ titolo: "Borgo - Trino", sotto: "Coppa", risultato: "2 - 2", link: "/evento/9" });
});
it("senza la tabella dei campi il resto si vede", async () => {
  tabelle["FROM OCCUPAZIONI_CAMPO"] = Object.assign(new Error("manca"), { code: "42P01" });
  expect(await settimana()).toHaveLength(2);
});

describe("la pagina", () => {
  const app = () => {
    const a = express();
    a.set("views", [path.join(__dirname, "../src/shared/views"), path.join(__dirname, "../src/features/squadre/views")]);
    a.use((req, res, next) => { res.render = (vista, d) => res.json({ vista, lunedi: d.lunedi, quanti: d.quanti, squadra: d.squadra, mostra: d.mostra }); next(); });
    a.use(require("../src/features/squadre/routes/calendario"));
    return a;
  };
  it("è aperta a tutti e filtra", async () => {
    const cal = require("../src/shared/utils/calendario-allenamenti");
    const giorno = cal.sommaGiorni(cal.oggi(), 7);
    expect((await request(app()).get("/calendario")).body.vista).toBe("calendario-pubblico");
    expect((await request(app()).get(`/calendario?giorno=${giorno}`)).body.quanti).toBe(2);
    expect((await request(app()).get(`/calendario?giorno=${giorno}&squadra=1`)).body.quanti).toBe(1);
    expect((await request(app()).get(`/calendario?giorno=${giorno}&mostra=partite`)).body.quanti).toBe(0);
  });
  it("valori strani non la rompono", async () => {
    for (const q of ["giorno=x", "giorno=9999-01-01", "giorno[]=1&squadra[]=2&mostra[]=3", "mostra=constructor", "squadra=1%27--"]) {
      const r = await request(app()).get(`/calendario?${q}`);
      expect([r.status, r.body.squadra, r.body.mostra]).toEqual([200, null, null]);
    }
  });
});
