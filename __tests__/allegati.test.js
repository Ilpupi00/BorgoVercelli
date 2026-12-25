const fs = require("fs");
const os = require("os");
const path = require("path");
const express = require("express");
const request = require("supertest");

const mockCartella = fs.mkdtempSync(path.join(os.tmpdir(), "allegati-"));
jest.mock("../src/core/config/multer", () => ({
  uploadDir: mockCartella,
  upload: { single: () => (req, res, next) => next() },
}));
jest.mock("../src/core/config/database", () => ({ query: jest.fn(), run: jest.fn(), get: jest.fn(), all: jest.fn() }));
jest.mock("../src/features/notizie/services/dao-notizie", () => ({ getNotiziaById: jest.fn() }));
jest.mock("../src/features/eventi/services/dao-eventi", () => ({ getEventoById: jest.fn() }));

const daoNotizie = require("../src/features/notizie/services/dao-notizie");
const daoEventi = require("../src/features/eventi/services/dao-eventi");
const dao = require("../src/features/allegati/services/dao-allegati");

const PDF = Buffer.from("%PDF-1.4\n%prova\n%%EOF");
let utente;
const app = express();
app.use((req, res, next) => {
  req.user = utente;
  req.isAuthenticated = () => Boolean(utente);
  res.render = (vista, dati) => res.json({ vista, ...dati });
  next();
});
app.use(require("../src/features/allegati/routes/allegati"));

const admin = { id: 1, tipo_utente_id: 1 };
const dirigente = { id: 4, tipo_utente_id: 4 };
const nessuno = { id: 9, tipo_utente_id: 0 };

beforeEach(() => {
  utente = admin;
  jest.restoreAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  daoNotizie.getNotiziaById.mockResolvedValue({ id: 3, pubblicata: true, autore_id: 1 });
  daoEventi.getEventoById.mockResolvedValue({ id: 5, pubblicato: true, autore_id: 1 });
  jest.spyOn(dao, "elenco").mockResolvedValue([]);
  jest.spyOn(dao, "aggiungi").mockImplementation(async (a) => ({ id: 7, nome: a.nome }));
});
afterAll(() => fs.rmSync(mockCartella, { recursive: true, force: true }));

const carica = (url, contenuto = PDF, nome = "volantino.pdf") => request(app).post(url).attach("documento", contenuto, nome);

describe("caricamento", () => {
  test("lo staff allega un documento e il nome tiene gli accenti", async () => {
    const res = await carica("/allegati/evento/5", PDF, "Volantino è.pdf");
    expect(res.status).toBe(201);
    expect(dao.aggiungi).toHaveBeenCalledWith(expect.objectContaining({ entita: "evento", entitaId: 5, nome: "Volantino è.pdf", utenteId: 1 }));
  });

  test("chi non è dello staff non carica", async () => {
    utente = nessuno;
    for (const url of ["/allegati/evento/5", "/allegati/notizia/3"]) expect((await carica(url)).status).toBeGreaterThanOrEqual(400);
    utente = null;
    for (const url of ["/allegati/evento/5", "/allegati/notizia/3"]) expect([302, 401, 403]).toContain((await carica(url)).status);
    expect(dao.aggiungi).not.toHaveBeenCalled();
  });

  test("rifiuta estensioni non ammesse e file che non sono ciò che dicono", async () => {
    expect((await carica("/allegati/evento/5", Buffer.from("<b>x</b>"), "pagina.html")).status).toBe(400);
    expect((await carica("/allegati/evento/5", Buffer.from("<script>alert(1)</script>"), "finto.pdf")).status).toBe(400);
    expect(dao.aggiungi).not.toHaveBeenCalled();
  });

  test("si ferma al numero massimo e al contenuto che non esiste", async () => {
    dao.elenco.mockResolvedValue(new Array(dao.MASSIMO_FILE).fill({}));
    expect((await carica("/allegati/evento/5")).status).toBe(400);
    daoEventi.getEventoById.mockRejectedValue({ error: "Event not found" });
    expect((await carica("/allegati/evento/5")).status).toBe(404);
  });

  test("senza la tabella lo dice invece di rompersi", async () => {
    dao.aggiungi.mockRejectedValue(Object.assign(new Error("no"), { code: "42P01" }));
    expect((await carica("/allegati/evento/5")).status).toBe(503);
  });
});

describe("eliminazione", () => {
  test("passa contenuto e documento insieme: non si tocca quello di un altro", async () => {
    const elimina = jest.spyOn(dao, "elimina").mockResolvedValue(false);
    expect((await request(app).delete("/allegati/notizia/3/7")).status).toBe(404);
    expect(elimina).toHaveBeenCalledWith("notizia", 3, 7);
    expect((await request(app).delete("/allegati/notizia/3/x")).status).toBe(404);
  });
});

describe("download", () => {
  beforeEach(() => {
    fs.mkdirSync(dao.CARTELLA, { recursive: true });
    fs.writeFileSync(path.join(dao.CARTELLA, "abc.pdf"), PDF);
    jest.spyOn(dao, "trova").mockResolvedValue({ id: 7, entita: "evento", entita_id: 5, nome: "Volantino è.pdf", file: "abc.pdf" });
  });

  test("chiunque apre il documento di un evento pubblicato", async () => {
    utente = null;
    const res = await request(app).get("/allegati/7");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.headers["content-disposition"]).toMatch(/^inline;.*Volantino%20%C3%A8\.pdf$/);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect((await request(app).get("/allegati/7?scarica")).headers["content-disposition"]).toMatch(/^attachment/);
  });

  test("il documento di una bozza lo vedono solo staff e autore", async () => {
    daoEventi.getEventoById.mockResolvedValue({ id: 5, pubblicato: false, autore_id: 4 });
    for (const [chi, stato] of [[null, 404], [nessuno, 404], [{ id: 44, tipo_utente_id: 4 }, 404], [dirigente, 200], [admin, 200]]) {
      utente = chi;
      expect((await request(app).get("/allegati/7")).status).toBe(stato);
    }
  });

  test("file sparito dal disco: 404", async () => {
    fs.unlinkSync(path.join(dao.CARTELLA, "abc.pdf"));
    expect((await request(app).get("/allegati/7")).status).toBe(404);
  });
});

test("le immagini nel testo le carica solo chi scrive", async () => {
  utente = nessuno;
  expect((await request(app).post("/contenuti/immagine")).status).toBe(403);
  utente = dirigente;
  expect((await request(app).post("/contenuti/immagine")).status).toBe(400);
});

test("testoSemplice toglie i tag senza spazi prima della virgola", () => {
  const { testoSemplice } = require("../src/shared/utils/html-sicuro");
  expect(testoSemplice("<p>Uno <b>due</b>, tre</p><p>A &amp; B</p>")).toBe("Uno due, tre A & B");
});
