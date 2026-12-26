const express = require("express");
const request = require("supertest");

const mockQuery = jest.fn();
jest.mock("../src/core/config/database", () => ({ query: (...a) => mockQuery(...a), pool: {} }));
jest.mock("../src/shared/services/notifications", () => ({ queueNotificationForAdmins: jest.fn(() => Promise.resolve()), queueNotificationForUsers: jest.fn(() => Promise.resolve()) }));
const mockContenuti = { 1: { id: 1, autore_id: 5, pubblicata: false }, 2: { id: 2, autore_id: 9, pubblicata: false }, 3: { id: 3, autore_id: 5, pubblicata: true } };
jest.mock("../src/features/notizie/services/dao-notizie", () => ({ getNotiziaById: jest.fn((id) => Promise.resolve(mockContenuti[id] || null)) }));
jest.mock("../src/features/eventi/services/dao-eventi", () => ({ getEventoById: jest.fn(() => Promise.reject({ error: "Event not found" })) }));

const revisione = require("../src/features/revisione/services/revisione");
const notifiche = require("../src/shared/services/notifications");

const NUOVO = { id: 5, tipo_utente_id: 7, fidato: false, nome: "Ada", cognome: "Riva" };
const FIDATO = { ...NUOVO, fidato: true };
let riga; // riga di REVISIONI trovata dalle SELECT
const sql = () => mockQuery.mock.calls.map(([q]) => q.replace(/\s+/g, " "));

function app(user) {
  const a = express();
  a.use(express.json());
  a.use((req, res, next) => {
    req.isAuthenticated = () => Boolean(user);
    req.user = user;
    res.render = (vista, dati) => res.json({ vista, ...dati });
    next();
  });
  const negato = (req, res) => res.status(403).json({ error: "altri" });
  a.put("/n/:id", revisione.soloSuo("notizia", negato), (req, res) => res.json({}));
  a.delete("/n/:id", revisione.soloSuo("notizia", negato, { elimina: true }), (req, res) => res.json({}));
  a.post("/n/:id/foto", revisione.soloSuo("notizia", negato, { file: true }), (req, res) => res.json({}));
  a.delete("/e/:id", revisione.soloSuo("evento", negato), (req, res) => res.json({}));
  a.put("/n/:id/publish", revisione.puoPubblicare("notizia"), (req, res) => res.json({}));
  a.use(require("../src/features/revisione/routes/revisione"));
  return a;
}

beforeEach(() => {
  jest.clearAllMocks();
  riga = null;
  jest.spyOn(console, "error").mockImplementation(() => {});
  mockQuery.mockImplementation((q) => Promise.resolve({ rows: /^\s*SELECT stato/.test(q) && riga ? [riga] : [], rowCount: 1 }));
});

describe("chi pubblica", () => {
  it("il redattore nuovo non pubblica mai: manda in revisione e avvisa gli admin", async () => {
    const esito = await revisione.decidi("notizia", 1, NUOVO, true);
    expect(esito.pubblica).toBe(false);
    await esito.dopo(1, "Titolo");
    expect(sql().some((q) => q.includes("INSERT INTO REVISIONI"))).toBe(true);
    expect(notifiche.queueNotificationForAdmins).toHaveBeenCalledTimes(1);
  });
  it("risalvare una cosa già in attesa non manda altre notifiche", async () => {
    riga = { stato: "attesa", versione: 1 };
    await (await revisione.decidi("notizia", 1, NUOVO, true)).dopo(1, "Titolo");
    expect(notifiche.queueNotificationForAdmins).not.toHaveBeenCalled();
  });
  it("la versione cambia già prima del salvataggio, così non si approva un testo mai letto", async () => {
    await revisione.decidi("notizia", 1, NUOVO, true);
    expect(sql()[0]).toMatch(/UPDATE REVISIONI SET versione = versione \+ 1/);
  });
  it("senza il campo fidato (prima della migrazione) si passa dalla revisione", async () => {
    expect((await revisione.decidi("notizia", null, { id: 5, tipo_utente_id: 7 }, true)).pubblica).toBe(false);
  });
  it.each([["redattore fidato", FIDATO], ["admin", { id: 1, tipo_utente_id: 1 }], ["presidente", { id: 2, tipo_utente_id: 2 }]])("%s pubblica subito", async (_, u) => {
    expect((await revisione.decidi("notizia", 1, u, true)).pubblica).toBe(true);
    expect((await revisione.decidi("notizia", 1, u, false)).pubblica).toBe(false);
  });
  it("ciò che è in revisione lo sblocca solo un admin", async () => {
    riga = { stato: "attesa", versione: 1 };
    expect((await revisione.decidi("notizia", 1, { id: 2, tipo_utente_id: 2 }, true)).pubblica).toBe(false);
    expect((await revisione.decidi("notizia", 1, { id: 1, tipo_utente_id: 1 }, true)).pubblica).toBe(true);
    expect((await request(app({ id: 2, tipo_utente_id: 2 })).put("/n/1/publish")).status).toBe(403);
    expect((await request(app({ id: 1, tipo_utente_id: 1 })).put("/n/1/publish")).status).toBe(200);
    riga = null;
    expect((await request(app({ id: 2, tipo_utente_id: 2 })).put("/n/1/publish")).status).toBe(200);
    expect((await request(app(FIDATO)).put("/n/1/publish")).status).toBe(403);
  });
});

describe("solo i propri contenuti", () => {
  it.each([[1, 200], [2, 403], [99, 403], ["1abc", 403]])("contenuto %s: %i", async (id, stato) => {
    expect((await request(app(NUOVO)).put(`/n/${id}`)).status).toBe(stato);
    expect((await request(app(FIDATO)).put(`/n/${id}`)).status).toBe(stato);
  });
  it("evento inesistente e altri ruoli", async () => {
    expect((await request(app(NUOVO)).delete("/e/4")).status).toBe(403);
    for (const u of [undefined, { id: 5, tipo_utente_id: 0 }, { id: 5, tipo_utente_id: 4 }]) expect((await request(app(u)).put("/n/1")).body.error).toBe("altri");
  });
  it("online, il redattore nuovo non elimina e non cambia i file; il fidato sì", async () => {
    expect((await request(app(NUOVO)).delete("/n/3")).status).toBe(409);
    expect((await request(app(NUOVO)).post("/n/3/foto")).status).toBe(409);
    expect((await request(app(FIDATO)).delete("/n/3")).status).toBe(200);
    expect((await request(app(FIDATO)).post("/n/3/foto")).status).toBe(200);
    expect((await request(app(NUOVO)).delete("/n/1")).status).toBe(200);
  });
  it("un file nuovo cambia la versione da approvare", async () => {
    await request(app(NUOVO)).post("/n/1/foto");
    expect(sql().some((q) => q.includes("versione = versione + 1"))).toBe(true);
  });
});

describe("pagina delle revisioni", () => {
  const admin = { id: 1, tipo_utente_id: 1 };
  it("solo per gli admin", async () => {
    const richieste = [["get", "/admin/revisioni"], ["post", "/admin/revisioni/notizia/1/approva", { versione: 1 }], ["post", "/admin/revisioni/notizia/1/rimanda", { versione: 1, nota: "Manca la data" }], ["put", "/admin/redattori/5/fidato", { fidato: true }]];
    for (const [m, via, dati] of richieste) {
      expect((await request(app())[m](via).send(dati)).status).toBe(401);
      for (const u of [NUOVO, FIDATO, { id: 2, tipo_utente_id: 2 }, { id: 3, tipo_utente_id: 5 }]) expect((await request(app(u))[m](via).set("Accept", "application/json").send(dati)).status).toBe(403);
    }
    expect(mockQuery).not.toHaveBeenCalled();
  });
  it("approva solo la versione letta", async () => {
    expect((await request(app(admin)).post("/admin/revisioni/notizia/1/approva").send({ versione: 2 })).status).toBe(409);
    mockQuery.mockResolvedValueOnce({ rows: [{ autore_id: 5, titolo: "T" }] });
    expect((await request(app(admin)).post("/admin/revisioni/notizia/1/approva").send({ versione: 3 })).status).toBe(200);
    expect(mockQuery.mock.calls.at(-1)[1]).toEqual(["notizia", "1", 3]);
    expect(notifiche.queueNotificationForUsers).toHaveBeenCalledWith([5], expect.objectContaining({ url: "/notizia/1" }));
  });
  it.each([["approva", {}], ["rimanda", { versione: 1 }], ["rimanda", { versione: 1, nota: "  " }], ["rimanda", { versione: 1, nota: { a: 1 } }]])("%s rifiuta %j", async (azione, dati) => {
    expect((await request(app(admin)).post(`/admin/revisioni/evento/1/${azione}`).send(dati)).status).toBe(400);
  });
  it("fidato vuole vero o falso, e un'altra tabella non si raggiunge", async () => {
    expect((await request(app(admin)).put("/admin/redattori/5/fidato").send({ fidato: "true" })).status).toBe(400);
    expect((await request(app(admin)).post("/admin/revisioni/utenti/1/approva").send({ versione: 1 })).status).toBe(404);
  });
  it("prima della migrazione risponde 503, non un errore generico", async () => {
    mockQuery.mockRejectedValue(Object.assign(new Error("x"), { code: "42P01" }));
    expect((await request(app(admin)).get("/admin/revisioni")).status).toBe(503);
    await expect(revisione.stati("notizia")).resolves.toEqual({});
    await expect(revisione.inAttesa()).resolves.toBe(0);
  });
});
