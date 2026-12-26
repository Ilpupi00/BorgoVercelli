const express = require("express");
const request = require("supertest");

jest.mock("../src/core/config/database", () => ({ query: jest.fn(() => Promise.resolve({ rows: [], rowCount: 0 })), run: jest.fn(), get: jest.fn(), all: jest.fn() }));
jest.mock("../src/core/config/redis", () => ({ redisClient: {}, redisQueueClient: {} }));
jest.mock("../src/shared/services/notifications", () => ({
  queueNotificationForAll: jest.fn(() => Promise.resolve({ success: true })),
  queueNotificationForUsers: jest.fn(() => Promise.resolve({ success: true })),
}));
const db = require("../src/core/config/database");
const notifiche = require("../src/shared/services/notifications");
const ics = require("../src/shared/utils/ics");
const operazioni = require("../src/features/admin/services/operazioni");

const app = (tipo) => {
  const a = express();
  a.use(express.json());
  a.use((req, res, next) => {
    req.isAuthenticated = () => tipo !== undefined;
    if (tipo !== undefined) req.user = { id: 9, tipo_utente_id: tipo };
    next();
  });
  a.use(require("../src/features/admin/routes/operazioni"));
  return a;
};
const manda = (tipo, url, dati) => request(app(tipo)).post(url).set("Accept", "application/json").send(dati);
const avviso = { titolo: "Campo chiuso", testo: "Oggi piove, ci vediamo domani.", pagina: "/eventi", a: "tutti" };

beforeEach(() => jest.clearAllMocks());

describe("avvisi e disconnessione: solo admin", () => {
  it.each([undefined, 0, 2, 4, 5, 6, 7])("ruolo %s: niente avvisi e nessuna disconnessione", async (tipo) => {
    for (const url of ["/admin/avvisi", "/api/admin/utenti/5/disconnetti"])
      expect((await manda(tipo, url, avviso)).status).toBe(tipo === undefined ? 401 : 403);
    expect(notifiche.queueNotificationForAll).not.toHaveBeenCalled();
    expect(db.query).not.toHaveBeenCalled();
  });
});

describe("POST /admin/avvisi", () => {
  it("manda a tutti, allo staff o solo a chi scrive", async () => {
    expect((await manda(1, "/admin/avvisi", avviso)).status).toBe(200);
    expect(notifiche.queueNotificationForAll).toHaveBeenCalledWith(expect.objectContaining({ title: "Campo chiuso", url: "/eventi" }));
    await manda(1, "/admin/avvisi", { ...avviso, a: "io" });
    expect(notifiche.queueNotificationForUsers).toHaveBeenLastCalledWith([9], expect.any(Object));
    db.query.mockResolvedValueOnce({ rows: [{ id: 1 }, { id: 4 }] });
    await manda(1, "/admin/avvisi", { ...avviso, a: "staff" });
    expect(notifiche.queueNotificationForUsers).toHaveBeenLastCalledWith([1, 4], expect.any(Object));
  });
  it.each([{ pagina: "https://altro.test" }, { pagina: "//altro.test" }, { pagina: "constructor" }, { a: "altri" }, { titolo: "x" }, { testo: "a".repeat(181) }, { titolo: ["a", "b"] }])("rifiuta %j", async (sbaglio) => {
    expect((await manda(1, "/admin/avvisi", { ...avviso, ...sbaglio })).status).toBe(400);
    expect(notifiche.queueNotificationForAll).not.toHaveBeenCalled();
  });
  it("se la coda non funziona lo dice", async () => {
    notifiche.queueNotificationForAll.mockResolvedValueOnce({ success: false, error: "coda" });
    expect((await manda(1, "/admin/avvisi", avviso)).status).toBe(500);
  });
});

it("disconnette un utente, 404 se non c'è", async () => {
  db.query.mockResolvedValueOnce({ rowCount: 1 });
  expect((await manda(1, "/api/admin/utenti/5/disconnetti")).status).toBe(200);
  expect(db.query).toHaveBeenCalledWith(expect.stringContaining("accessi_versione + 1"), ["5"]);
  expect((await manda(1, "/api/admin/utenti/6/disconnetti")).status).toBe(404);
});

it("il riepilogo unisce numeri e partite di oggi", async () => {
  db.query.mockResolvedValueOnce({ rows: [{ da_confermare: 2, eventi: 1, nuovi_utenti: 3 }] }).mockResolvedValueOnce({ rows: [{ id: 1 }] });
  expect(await operazioni.oggi()).toEqual({ da_confermare: 2, eventi: 1, nuovi_utenti: 3, partite: [{ id: 1 }] });
});

describe("file calendario", () => {
  const base = { uid: "evento-1", titolo: "Torneo, di Natale; finale", inizio: "20261228T150000", fine: "20261228T170000" };
  it("scrive l'ora italiana e protegge i caratteri speciali", () => {
    const f = ics.appuntamento({ ...base, note: "riga\r\nBEGIN:VALARM" });
    expect(f).toContain("DTSTART;TZID=Europe/Rome:20261228T150000\r\n");
    expect(f).toContain("SUMMARY:Torneo\\, di Natale\\; finale\r\n");
    expect(f).toContain("DESCRIPTION:riga\\nBEGIN:VALARM");
    expect(f).not.toMatch(/^BEGIN:VALARM/m);
  });
  it("piega le righe lunghe senza spezzare i caratteri e salta una fine non valida", () => {
    const titolo = "Città è più ⚽ ".repeat(20).trim();
    const f = ics.appuntamento({ ...base, titolo, fine: base.inizio });
    expect(f.split("\r\n").every((r) => Buffer.byteLength(r) <= 75)).toBe(true);
    expect(f.replace(/\r\n /g, "")).toContain(titolo);
    expect(f).not.toContain("DTEND;");
  });
  it("accetta il giorno come testo o come data", () => {
    expect(ics.daGiornoOra("2027-03-10", "18:00:00")).toBe("20270310T180000");
    expect(ics.daGiornoOra(new Date(2027, 2, 10), "18:00")).toBe("20270310T180000");
  });
});
