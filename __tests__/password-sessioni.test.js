const request = require("supertest");
const express = require("express");

jest.mock("../src/core/config/database", () => ({ query: jest.fn(), get: jest.fn(), all: jest.fn(), run: jest.fn() }));
jest.mock("../src/shared/services/email-service", () => ({ sendResetEmail: jest.fn().mockResolvedValue({}) }));
const { sendResetEmail } = require("../src/shared/services/email-service");
const db = require("../src/core/config/database");
const router = require("../src/features/auth/routes/login_register");
const squadre = require("../src/features/squadre/routes/squadre");
const { versioneSessione } = require("../src/core/middlewares/jwt");

function crea(utente) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = utente;
    req.isAuthenticated = () => !!utente;
    res.render = (vista, dati) => res.send(vista);
    next();
  });
  app.use("/", router);
  app.use("/", squadre);
  return app;
}

describe("Password e sessioni", () => {
  beforeEach(() => jest.clearAllMocks());

  it("la versione della sessione cambia con la password", () => {
    expect(versioneSessione({ password_hash: "a" })).toBe(versioneSessione({ password_hash: "a" }));
    expect(versioneSessione({ password_hash: "a" })).not.toBe(versioneSessione({ password_hash: "b" }));
    expect(versioneSessione({ password_hash: null })).not.toBe(versioneSessione({ password_hash: "a" }));
  });

  it("il reset salva la nuova password e consuma il token", async () => {
    db.get.mockImplementation((sql, p, cb) => cb(null, { id: 7 }));
    db.run.mockImplementation((sql, p, cb) => cb.call({ changes: 1 }, null));
    const res = await request(crea(null)).post("/reset-password").send({ token: "t", password: "nuova-password" });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("/reset-success");
    const [sql, valori] = db.run.mock.calls[0];
    expect(sql).toContain("password_hash = ?");
    expect(valori).toEqual([expect.stringMatching(/^\$2/), 7]);
    expect(db.run).toHaveBeenCalledTimes(2);
  });

  describe("link di reset", () => {
    const CHIAVI = ["BASE_URL", "OAUTH_CALLBACK_BASE_URL", "RAILWAY_PUBLIC_DOMAIN"];
    const prima = CHIAVI.map((k) => process.env[k]);
    beforeEach(() => CHIAVI.forEach((k) => delete process.env[k]));
    afterAll(() => CHIAVI.forEach((k, i) => (prima[i] === undefined ? delete process.env[k] : (process.env[k] = prima[i]))));

    it.each([
      [{ BASE_URL: "https://sito.invalid/" }, "https://sito.invalid"],
      [{ BASE_URL: "sito.invalid" }, "https://sito.invalid"],
      [{ OAUTH_CALLBACK_BASE_URL: "https://oauth.invalid" }, "https://oauth.invalid"],
      [{ RAILWAY_PUBLIC_DOMAIN: "app.invalid" }, "https://app.invalid"],
      [{}, "http://localhost:3000"],
    ])("con %j ignora l'host della richiesta", async (env, atteso) => {
      Object.assign(process.env, env);
      db.get.mockImplementation((sql, p, cb) => cb(null, { id: 7, email: "a@example.com" }));
      db.run.mockImplementation((sql, p, cb) => cb.call({ changes: 1, lastID: 1 }, null));
      const res = await request(crea(null))
        .post("/forgot-password")
        .set("Host", "malevolo.example")
        .set("X-Forwarded-Host", "malevolo.example")
        .send({ email: "a@example.com" });
      expect(res.status).toBe(200);
      expect(sendResetEmail.mock.calls[0][1]).toMatch(new RegExp(`^${atteso}/reset-password/[0-9a-f]{64}$`));
    });
  });

  it("solo lo staff cerca nomi ed email degli altri utenti", async () => {
    db.all.mockImplementation((sql, p, cb) => cb(null, [{ id: 1, email: "a@example.com" }]));
    const cerca = (ruolo) => request(crea({ id: 5, tipo_utente_id: ruolo })).get("/api/search-users?q=ma").set("Accept", "application/json");
    expect((await cerca(0)).status).toBe(403);
    expect((await cerca(6)).status).toBe(403);
    expect(db.all).not.toHaveBeenCalled();
    expect((await cerca(1)).body.users).toHaveLength(1);
  });
});
