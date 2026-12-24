const express = require("express");
const cookieParser = require("cookie-parser");
const request = require("supertest");
const passport = require("passport");
const AppleStrategy = require("passport-apple");
const router = require("../src/features/auth/routes/oauth");

jest.mock("../src/core/config/database", () => ({ query: jest.fn().mockResolvedValue({ rows: [] }) }));

describe("Accesso con Apple: state anti-CSRF", () => {
  let app;
  let scambioCodice;

  beforeEach(() => {
    const strategia = new AppleStrategy(
      { clientID: "c", teamID: "t", keyID: "k", privateKeyString: "x", callbackURL: "https://s.example/auth/apple/callback", passReqToCallback: false },
      (at, rt, idToken, profile, done) => done(null, { id: 1, tipo_utente_id: 0 })
    );
    scambioCodice = jest.fn((code, params, cb) => cb(null, "at", "rt", {}));
    strategia._oauth2.getOAuthAccessToken = scambioCodice;
    passport.use(strategia);

    app = express();
    app.use(express.urlencoded({ extended: true }), cookieParser());
    app.use((req, res, next) => {
      req.logIn = (user, opts, cb) => { req.user = user; cb(); };
      req.session = { save: (cb) => cb() };
      next();
    });
    app.use(router);
  });
  afterEach(() => passport.unuse("apple"));

  const torna = (cookie, state) => {
    const r = request(app).post("/auth/apple/callback").type("form");
    if (cookie) r.set("Cookie", cookie);
    return r.send({ code: "x", ...(state && { state }) });
  };

  it("completa il login solo nel browser che lo ha iniziato", async () => {
    const avvio = await request(app).get("/auth/apple");
    const state = new URL(avvio.headers.location).searchParams.get("state");
    const cookie = avvio.headers["set-cookie"][0];
    expect(cookie).toMatch(/HttpOnly; Secure; SameSite=None/);
    expect(cookie).toContain(`apple_state=${state};`);

    for (const [c, s] of [[null, state], [null, null], [cookie.split(";")[0], "falso"], [cookie.split(";")[0], null]]) {
      const res = await torna(c, s);
      expect(res.headers.location).toBe("/login?error=apple_failed");
    }
    expect(scambioCodice).not.toHaveBeenCalled();

    const ok = await torna(cookie.split(";")[0], state);
    expect(ok.headers.location).toBe("/homepage");
    expect(scambioCodice).toHaveBeenCalledTimes(1);
  });

  it("con la verifica in due passaggi chiede il codice invece di entrare", async () => {
    const db = require("../src/core/config/database");
    db.query.mockResolvedValueOnce({ rows: [{ attivato_il: new Date(), codici: 10 }] });
    const avvio = await request(app).get("/auth/apple");
    const state = new URL(avvio.headers.location).searchParams.get("state");
    const res = await torna(avvio.headers["set-cookie"][0].split(";")[0], state);
    expect(res.headers.location).toBe("/login?codice=1");
  });
});
