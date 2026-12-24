jest.mock("../src/core/config/database", () => ({ query: jest.fn(), get: jest.fn(), all: jest.fn(), run: jest.fn() }));
jest.mock("../src/core/config/redis", () => ({
  redisClient: {
    get: jest.fn(), set: jest.fn(), del: jest.fn(), keys: jest.fn(), expire: jest.fn(),
    sAdd: jest.fn().mockResolvedValue(1), sRem: jest.fn(), sMembers: jest.fn(),
  },
}));
const express = require("express");
const request = require("supertest");
const db = require("../src/core/config/database");
const { redisClient } = require("../src/core/config/redis");
const { versioneSessione, generateToken, jwtAuth } = require("../src/core/middlewares/jwt");
const due = require("../src/features/users/services/due-fattori");
const accessi = require("../src/features/users/services/accessi");

const SEGRETO = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // vettori di prova RFC 6238
const adesso = () => Math.floor(Date.now() / 30000);
let errori;
beforeEach(() => {
  jest.resetAllMocks();
  redisClient.sAdd.mockResolvedValue(1);
  errori = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => errori.mockRestore());

describe("Codici TOTP", () => {
  it.each([[59, "287082"], [1111111109, "081804"], [2000000000, "279037"]])("al secondo %i", (t, codice) => {
    expect(due.codiceAlPasso(SEGRETO, Math.floor(t / 30))).toBe(codice);
    expect(due.passoValido(SEGRETO, codice, t * 1000)).toBe(Math.floor(t / 30));
    expect(due.passoValido(SEGRETO, codice, (t + 90) * 1000)).toBeNull();
  });
  it("rifiuta ciò che non è un codice", () => {
    for (const c of ["", "12345", "1234567", "abcdef", "28708２"]) expect(due.passoValido(SEGRETO, c, 59000)).toBeNull();
  });
});

describe("Verifica", () => {
  /** Riga come la salva attiva() */
  async function rigaAttiva() {
    db.query.mockResolvedValueOnce({ rowCount: 1 });
    const codici = await due.attiva(1, SEGRETO, 1);
    const salvati = db.query.mock.calls[0][1];
    db.query.mockReset();
    return { codici, segreto: salvati[1], impronte: salvati[2] };
  }

  it("non salva in chiaro né il segreto né i codici di recupero", async () => {
    const { codici, segreto, impronte } = await rigaAttiva();
    expect(new Set(codici).size).toBe(10);
    expect(Buffer.from(segreto, "base64").toString("latin1")).not.toContain(SEGRETO);
    expect(impronte.join()).not.toContain(codici[0]);
  });

  it("accetta il codice giusto una volta sola", async () => {
    const { segreto } = await rigaAttiva();
    const codice = due.codiceAlPasso(SEGRETO, adesso());
    db.query.mockResolvedValueOnce({ rows: [{ segreto, tentativi: 1 }] }).mockResolvedValueOnce({ rowCount: 1 });
    expect(await due.verifica(1, codice)).toBe("ok");
    expect(db.query.mock.calls[1][0]).toContain("ultimo_passo < $2");
    db.query.mockResolvedValueOnce({ rows: [{ segreto, tentativi: 1 }] }).mockResolvedValueOnce({ rowCount: 0 });
    expect(await due.verifica(1, codice)).toBe("errato");
  });

  it("dopo 10 tentativi blocca anche il codice giusto", async () => {
    const { segreto } = await rigaAttiva();
    db.query.mockResolvedValueOnce({ rows: [{ segreto, tentativi: 11 }] });
    expect(await due.verifica(1, due.codiceAlPasso(SEGRETO, adesso()))).toBe("bloccato");
    expect(db.query).toHaveBeenCalledTimes(1);
  });

  it("i codici di recupero valgono comunque li si scriva", async () => {
    const { codici, impronte, segreto } = await rigaAttiva();
    db.query.mockResolvedValueOnce({ rows: [{ segreto, tentativi: 1 }] }).mockResolvedValueOnce({ rowCount: 1 });
    expect(await due.verifica(1, ` ${codici[3].toLowerCase().replace("-", " ")} `)).toBe("ok");
    expect(db.query.mock.calls[1][1]).toEqual([1, impronte[3]]);
  });

  it("senza migrazione vale come non attiva, ogni altro errore blocca l'accesso", async () => {
    db.query.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "42P01" }));
    expect(await due.stato(1)).toBeNull();
    db.query.mockRejectedValueOnce(new Error("database giù"));
    await expect(due.stato(1)).rejects.toThrow("database giù");
  });
});

describe("Sessioni", () => {
  const user = { id: 1, password_hash: "h", accessi_versione: 0 };
  const sess = (u, id, altro = {}) =>
    JSON.stringify({ passport: { user: { id: u.id, v: versioneSessione(u) } }, accesso: { id, dal: "2026-01-01", dispositivo: "Chrome", ...altro } });

  it("chiudere gli altri accessi cambia la versione; prima dell'aggiornamento resta uguale", () => {
    expect(versioneSessione(user)).toBe(versioneSessione({ password_hash: "h" }));
    expect(versioneSessione(user)).not.toBe(versioneSessione({ ...user, accessi_versione: 1 }));
  });

  it("chiude solo le proprie, mai quella in uso, e revoca Ricordami", async () => {
    const dati = { "sess:mia": sess(user, "a"), "sess:altra": sess(user, "b", { ricordami: "tok" }), "sess:estranea": sess({ ...user, id: 2 }, "c") };
    redisClient.sMembers.mockResolvedValue(["mia", "altra", "estranea", "scaduta"]);
    redisClient.get.mockImplementation(async (k) => dati[k] || null);
    const elenco = await accessi.elencoSessioni(user, "mia");
    expect(elenco.map((s) => [s.id, s.corrente])).toEqual([["a", true], ["b", false]]);
    expect(JSON.stringify(elenco)).not.toMatch(/mia|altra|tok/);
    expect(await accessi.chiudiSessione(user, "c", "mia")).toBe(false);
    expect(await accessi.chiudiSessione(user, "a", "mia")).toBe(false);
    expect(redisClient.del).not.toHaveBeenCalled();
    expect(await accessi.chiudiSessione(user, "b", "mia")).toBe(true);
    expect(redisClient.del).toHaveBeenCalledWith("sess:altra");
    expect(redisClient.set).toHaveBeenCalledWith("ricordami-revocato:tok", "1", expect.anything());
  });

  it("un Ricordami revocato non fa rientrare", async () => {
    db.get.mockImplementation((sql, p, cb) => cb(null, { ...user }));
    const prova = async (revocato, verifica = []) => {
      db.query.mockResolvedValue({ rows: verifica });
      redisClient.get.mockResolvedValue(revocato);
      const req = { cookies: { rememberToken: generateToken(user, "tok") }, isAuthenticated: () => false, path: "/", logIn: jest.fn((u, cb) => cb()) };
      await jwtAuth(req, { clearCookie: jest.fn() }, jest.fn());
      return req.logIn.mock.calls.length;
    };
    expect(await prova("1")).toBe(0);
    expect(await prova(null)).toBe(1);
    // Con la verifica in due passaggi serve il codice, anche se il token è ancora valido
    expect(await prova(null, [{ attivato_il: new Date(), codici: 10 }])).toBe(0);
  });

  it("la sessione perde i 7 giorni solo con la verifica attiva", async () => {
    const SETTE = 7 * 24 * 60 * 60 * 1000;
    const durata = async (rows) => {
      db.query.mockResolvedValue({ rows });
      const req = { session: { cookie: { maxAge: SETTE } } };
      await due.limitaSessione(req, user);
      return req.session.cookie.maxAge;
    };
    expect(await durata([])).toBe(SETTE);
    expect(await durata([{ attivato_il: new Date(), codici: 10 }])).toBeNull();
    // Se non si riesce a sapere, l'accesso fallisce invece di durare 7 giorni
    db.query.mockRejectedValue(new Error("connessione persa"));
    await expect(due.limitaSessione({ session: { cookie: {} } }, user)).rejects.toThrow("connessione persa");
  });

  it.each([
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0", "Edge su Windows"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", "Safari su iPhone"],
    ["<script>", "Dispositivo sconosciuto"],
    [undefined, "Dispositivo sconosciuto"],
  ])("riconosce %s", (ua, atteso) => expect(accessi.dispositivo(ua)).toBe(atteso));
});

describe("Accesso in due passaggi", () => {
  const router = require("../src/shared/routes/session");
  const user = { id: 1, password_hash: "h", tipo_utente_id: 0 };
  function crea(session) {
    const app = express();
    app.use(express.json(), (req, res, next) => {
      req.session = Object.assign(session, { save: (cb) => cb() });
      req.logIn = (u, cb) => { session.entrato = u.id; cb(); };
      next();
    });
    app.use(router);
    return app;
  }
  const attesa = (altro) => ({ accesso2fa: { id: 1, v: versioneSessione(user), metodo: "Password", scade: Date.now() + 1000, ...altro } });

  it("senza password, con attesa scaduta o password cambiata non si entra", async () => {
    db.get.mockImplementation((sql, p, cb) => cb(null, user));
    for (const s of [{}, attesa({ scade: 1 }), attesa({ v: "vecchia" })]) {
      const res = await request(crea(s)).post("/session/2fa").send({ codice: "123456" });
      expect([res.status, res.body.type, s.entrato]).toEqual([401, "ricomincia", undefined]);
    }
  });

  it("codice sbagliato 401, troppi 429, tipo sbagliato 400", async () => {
    db.get.mockImplementation((sql, p, cb) => cb(null, user));
    const s = attesa();
    db.query.mockResolvedValue({ rows: [{ segreto: "x", tentativi: 1 }], rowCount: 0 });
    expect((await request(crea(s)).post("/session/2fa").send({ codice: "123456" })).status).toBe(401);
    db.query.mockResolvedValue({ rows: [{ segreto: "x", tentativi: 11 }] });
    expect((await request(crea(s)).post("/session/2fa").send({ codice: "123456" })).status).toBe(429);
    expect((await request(crea(s)).post("/session/2fa").send({ codice: { a: 1 } })).status).toBe(400);
    expect(s.entrato).toBeUndefined();
  });
});
