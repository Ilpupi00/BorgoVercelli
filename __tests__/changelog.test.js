const express = require("express");
const request = require("supertest");
const path = require("path");

jest.mock("../src/core/config/database", () => ({ query: jest.fn() }));
jest.mock("../src/features/notizie/services/dao-notizie", () => ({}));

const db = require("../src/core/config/database");
const dao = require("../src/features/changelog/services/dao-changelog");
const router = require("../src/features/changelog/routes/changelog");

/** App con i middleware di ruolo veri; al posto delle view risponde con i dati passati */
function creaApp(tipo) {
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use((req, res, next) => {
    req.isAuthenticated = () => tipo !== undefined;
    if (tipo !== undefined) req.user = { id: 7, tipo_utente_id: tipo };
    res.render = (view, dati) => res.json({ view, ...dati });
    next();
  });
  app.use(router);
  return app;
}

const scritture = () =>
  db.query.mock.calls.filter(([sql]) => !sql.startsWith("SELECT"));
const nuova = { versione: "9.0.0", data: "2027-01-10", contenuto: "- prova" };

beforeEach(() => {
  db.query.mockReset().mockResolvedValue({ rows: [], rowCount: 1 });
});

describe("lettura del markdown", () => {
  it("estrae versione, data e testo e ignora le sezioni non valide", () => {
    const testo =
      "# Changelog\r\n\r\nintro\r\n\r\n## [1.1.0] - 2026-01-02\r\n\r\n### Novità\r\n- a\r\n\r\n## [Prossima]\r\n- x\r\n\r\n## [1.0.0] - 2026-01-01\r\n- b\r\n";
    expect(dao.leggiMarkdown(testo)).toEqual([
      { versione: "1.1.0", data: "2026-01-02", contenuto: "### Novità\n- a" },
      { versione: "1.0.0", data: "2026-01-01", contenuto: "- b" },
    ]);
  });

  it("CHANGELOG.md contiene la versione di package.json", async () => {
    const { versioni } = await dao.getVersioni();
    expect(versioni[0].versione).toBe(
      require(path.join(__dirname, "../package.json")).version
    );
  });
});

describe("unione di file e database", () => {
  it("ordina per numero e fa vincere il database", async () => {
    db.query.mockResolvedValue({
      rows: [
        { versione: "2.100.0", data: "2027-02-01", contenuto: "dal pannello" },
        { versione: "2.1.0", data: "2026-12-16", contenuto: "corretta" },
      ],
    });
    const { versioni } = await dao.getVersioni();
    expect(versioni[0]).toMatchObject({ versione: "2.100.0", origine: "db" });
    expect(versioni.filter((v) => v.versione === "2.1.0")).toEqual([
      expect.objectContaining({
        contenuto: "corretta",
        origine: "file-modificato",
      }),
    ]);
  });

  it("mostra lo storico anche senza la tabella, ma non nasconde altri errori", async () => {
    db.query.mockRejectedValue(
      Object.assign(new Error("x"), { code: "42P01" })
    );
    const esito = await dao.getVersioni();
    expect(esito.tabellaPresente).toBe(false);
    expect(esito.versioni.length).toBeGreaterThan(0);

    db.query.mockRejectedValue(new Error("connessione persa"));
    await expect(dao.getVersioni()).rejects.toThrow("connessione persa");
  });
});

describe("sezioni solo per gli admin", () => {
  const testo =
    "### Novità\n- pubblica\n\n### Solo per gli admin\n- riservata\n#### Dettaglio\n- riservata due\n\n### Corretto\n- pubblica due";

  it("toglie la sezione fino al titolo successivo dello stesso livello", () => {
    const esito = dao.togliSezioniAdmin(testo);
    expect(esito).toContain("- pubblica due");
    expect(esito).not.toMatch(/riservata|Dettaglio|admin/);
    expect(dao.togliSezioniAdmin("### Novità per gli admin\n- a")).toContain("- a");
  });

  it.each([
    ["visitatore", undefined, false],
    ["utente registrato", 0, false],
    ["dirigente", 4, false],
    ["gestore campo", 6, false],
    ["admin", 1, true],
  ])("%s: la risposta contiene il testo riservato = %s", async (_, tipo, vede) => {
    db.query.mockResolvedValue({
      rows: [
        { versione: "9.1.0", data: "2027-01-02", contenuto: testo },
        { versione: "9.2.0", data: "2027-01-03", contenuto: "### Solo per gli admin\n- riservata" },
      ],
    });
    const res = await request(creaApp(tipo)).get("/changelog");
    expect(res.text.includes("riservata")).toBe(vede);
    expect(res.text.includes("2.3.0-calendario.jpg")).toBe(vede);
    expect(res.text).toContain("pubblica due");
    // Una versione con sole voci riservate non lascia un riquadro vuoto
    expect(res.body.versioni.some((v) => v.versione === "9.2.0")).toBe(vede);
  });
});

describe("permessi", () => {
  it("chiunque legge, senza il pulsante per scrivere", async () => {
    const res = await request(creaApp()).get("/changelog");
    expect(res.status).toBe(200);
    expect(res.body.puoScrivere).toBe(false);
  });

  it.each([
    ["visitatore", undefined, 401],
    ["utente registrato", 0, 403],
    ["dirigente", 2, 403],
    ["vicepresidente", 3, 403],
  ])("%s non può scrivere né eliminare", async (_, tipo, stato) => {
    const app = creaApp(tipo);
    expect((await request(app).get("/admin/changelog")).status).toBe(stato);
    expect(
      (await request(app).post("/admin/changelog").type("form").send(nuova))
        .status
    ).toBe(stato);
    expect((await request(app).delete("/admin/changelog/9.0.0")).status).toBe(
      stato
    );
    expect(scritture()).toEqual([]);
  });
});

describe("scrittura dell'admin", () => {
  const invia = (dati) =>
    request(creaApp(1)).post("/admin/changelog").type("form").send(dati);

  it("salva con l'autore preso dalla sessione", async () => {
    const res = await invia({ ...nuova, autoreId: 99 });
    expect(res.status).toBe(303);
    expect(scritture()[0][1]).toEqual(["9.0.0", "2027-01-10", "- prova", 7]);
  });

  it.each([
    ["versione", { versione: "nove" }],
    ["data inesistente", { data: "2027-02-31" }],
    ["testo vuoto", { contenuto: "  " }],
    ["testo troppo lungo", { contenuto: "a".repeat(20001) }],
    ["versione già presente", { versione: "2.1.0" }],
  ])("rifiuta: %s", async (_, cambio) => {
    const res = await invia({ ...nuova, ...cambio });
    expect(res.status).toBe(400);
    expect(res.body.errore).toBeTruthy();
    expect(scritture()).toEqual([]);
  });

  it("in modifica può sostituire una versione esistente", async () => {
    const res = await invia({ ...nuova, versione: "2.1.0", modifica: "1" });
    expect(res.status).toBe(303);
    expect(scritture()).toHaveLength(1);
  });

  it("l'anteprima non salva e filtra l'HTML pericoloso", async () => {
    const res = await invia({
      ...nuova,
      azione: "anteprima",
      contenuto:
        "**ok** <script>alert(1)</script> <img src=x onerror=alert(1)> [x](javascript:alert(1))",
    });
    expect(res.body.anteprima).toContain("<strong>ok</strong>");
    expect(res.body.anteprima).not.toMatch(
      /<script|<[^>]*(onerror|javascript:)/i
    );
    expect(scritture()).toEqual([]);
  });

  it("elimina la versione richiesta", async () => {
    const res = await request(creaApp(1)).delete("/admin/changelog/9.0.0");
    expect(res.status).toBe(303);
    expect(scritture()[0][1]).toEqual(["9.0.0"]);
  });
});
