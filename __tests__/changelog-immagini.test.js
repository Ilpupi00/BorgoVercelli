const express = require("express");
const request = require("supertest");
const fs = require("fs");
const os = require("os");
const path = require("path");

// I file di prova vanno in una cartella temporanea, mai in src/public/uploads
const mockCartella = fs.mkdtempSync(path.join(os.tmpdir(), "changelog-"));
const cwd = jest.spyOn(process, "cwd").mockReturnValue(mockCartella);

jest.mock("../src/core/config/database", () => ({ query: jest.fn() }));
jest.mock("../src/features/notizie/services/dao-notizie", () => ({}));

const { uploadDir } = require("../src/core/config/multer");
const router = require("../src/features/changelog/routes/changelog");
cwd.mockRestore();

function creaApp(tipo) {
  const app = express();
  app.use((req, res, next) => {
    req.isAuthenticated = () => tipo !== undefined;
    if (tipo !== undefined) req.user = { id: 7, tipo_utente_id: tipo };
    res.render = (view, dati) => res.json({ view, ...dati });
    next();
  });
  app.use(router);
  return app;
}

const PNG = Buffer.from("89504e470d0a1a0a", "hex");
const carica = (tipo, dati = PNG, opzioni = { filename: "Foto campo.png", contentType: "image/png" }) =>
  request(creaApp(tipo)).post("/admin/changelog/immagine").attach("immagine", dati, opzioni);
const salvati = () => fs.readdirSync(uploadDir);

beforeEach(() => salvati().forEach((f) => fs.unlinkSync(path.join(uploadDir, f))));
afterAll(() => fs.rmSync(mockCartella, { recursive: true, force: true }));

it("usa la cartella temporanea", () => {
  expect(uploadDir.startsWith(mockCartella)).toBe(true);
});

it("l'admin carica un'immagine e riceve l'indirizzo da scrivere nel testo", async () => {
  const res = await carica(1);
  expect(res.status).toBe(201);
  expect(res.body.url).toMatch(/^\/uploads\/\d+-Foto_campo\.png$/);
  expect(salvati()).toEqual([path.basename(res.body.url)]);
});

it.each([
  ["visitatore", undefined, 401],
  ["utente registrato", 0, 403],
  ["dirigente", 2, 403],
])("%s non può caricare", async (_, tipo, stato) => {
  // Il permesso si decide prima di leggere il file: senza corpo il risultato è lo stesso
  const res = await request(creaApp(tipo)).post("/admin/changelog/immagine");
  expect(res.status).toBe(stato);
  expect(salvati()).toEqual([]);
});

it.each([
  ["pagina HTML", Buffer.from("<script>"), { filename: "a.html", contentType: "text/html" }],
  ["SVG", Buffer.from("<svg/>"), { filename: "a.svg", contentType: "image/svg+xml" }],
  ["file oltre 5 MB", Buffer.alloc(5 * 1024 * 1024 + 1), { filename: "a.png", contentType: "image/png" }],
])("rifiuta: %s", async (_, dati, opzioni) => {
  const res = await carica(1, dati, opzioni);
  expect(res.status).toBe(400);
  expect(res.body.errore).toBeTruthy();
  expect(salvati()).toEqual([]);
});

it("senza file risponde con un messaggio chiaro", async () => {
  const res = await request(creaApp(1)).post("/admin/changelog/immagine");
  expect(res.status).toBe(400);
  expect(res.body.errore).toBe("Scegli un'immagine.");
});
