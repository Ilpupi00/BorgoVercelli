const path = require("path");
const ejs = require("ejs");

jest.mock("../src/core/config/database", () => ({ query: jest.fn() }));
jest.mock("../src/features/users/services/dao-user", () => ({ getUserById: jest.fn(), getImmagineProfiloByUserId: jest.fn(), getUserStats: jest.fn() }));
jest.mock("../src/features/users/services/dao-preferenze", () => ({ getByUtenteId: jest.fn() }));
jest.mock("../src/features/users/services/dao-dati-personali", () => ({ getByUtenteId: jest.fn() }));
jest.mock("../src/features/squadre/services/dao-dirigenti-squadre", () => ({ getDirigenteByUserId: jest.fn() }));
jest.mock("../src/features/notizie/services/dao-notizie", () => ({ getNotiziePersonali: jest.fn() }));
jest.mock("../src/features/eventi/services/dao-eventi", () => ({ getEventiPersonali: jest.fn() }));
jest.mock("../src/features/recensioni/services/dao-recensioni", () => ({ getRecensioniByUserId: jest.fn() }));
jest.mock("../src/features/badge/services/dao-badge", () => ({ situazione: jest.fn() }));

const db = require("../src/core/config/database");
const users = require("../src/features/users/services/dao-user");
const personali = require("../src/features/users/services/dao-dati-personali");
const dirigenti = require("../src/features/squadre/services/dao-dirigenti-squadre");
const notizie = require("../src/features/notizie/services/dao-notizie");
const eventi = require("../src/features/eventi/services/dao-eventi");
const recensioni = require("../src/features/recensioni/services/dao-recensioni");
const badge = require("../src/features/badge/services/dao-badge");
const { BADGE } = require("../src/shared/utils/badge");
const { leggi } = require("../src/features/users/services/profilo");

const VISTA = path.join(__dirname, "../src/features/auth/views/profilo.ejs");
/** La pagina senza barra e piè di pagina, che hanno i loro test */
const pagina = (p) =>
  ejs.renderFile(VISTA, { p, BADGE }, { includer: (nome) => (/partials\/badge$/.test(nome) ? undefined : { template: " " }) });

const utente = (tipo_utente_id) => ({ id: 9, nome: "Mario", cognome: "Finto", email: "m@prova.test", tipo_utente_id });
beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  users.getUserById.mockResolvedValue(utente(0));
  users.getImmagineProfiloByUserId.mockResolvedValue(null);
  users.getUserStats.mockResolvedValue({ prenotazioni_totali: "3" });
  personali.getByUtenteId.mockResolvedValue({ data_nascita: "1994-06-18", codice_fiscale: "FNTMRA94H18A059X" });
  dirigenti.getDirigenteByUserId.mockResolvedValue([]);
  notizie.getNotiziePersonali.mockResolvedValue([{ id: 4, titolo: "Notizia mia", pubblicata: true }]);
  eventi.getEventiPersonali.mockResolvedValue([{ id: 5, titolo: "Evento mio", pubblicato: false }]);
  recensioni.getRecensioniByUserId.mockResolvedValue([]);
  badge.situazione.mockResolvedValue(null);
  require("../src/features/users/services/dao-preferenze").getByUtenteId.mockResolvedValue(null);
  db.query.mockResolvedValue({ rows: [] });
});
afterEach(() => jest.restoreAllMocks());

test("un utente non vede né gestione né contenuti, e le partite si chiedono solo per lui", async () => {
  const p = await leggi(9);
  expect(p.gestione).toEqual([]);
  expect(p.crea).toBe(false);
  expect(p.contenuti).toEqual([]);
  expect(notizie.getNotiziePersonali).not.toHaveBeenCalled();
  expect(db.query).toHaveBeenCalledWith(expect.stringContaining("p.utente_id = $1"), [9]);
});

test.each([[1, true, "/admin"], [7, true, "/admin/notizie"], [6, false, "/admin/prenotazioni"], [5, false, "/admin/prenotazioni"]])(
  "ruolo %i: crea contenuti %s, prima voce %s", async (ruolo, crea, prima) => {
    users.getUserById.mockResolvedValue(utente(ruolo));
    const p = await leggi(9);
    expect(p.crea).toBe(crea);
    expect(p.gestione[0].href).toBe(prima);
  });

test("chi non può modificare un evento non vede il pulsante; le bozze vengono prima", async () => {
  users.getUserById.mockResolvedValue(utente(4));
  const p = await leggi(9);
  expect(p.contenuti.map((c) => [c.titolo, c.modifica])).toEqual([["Evento mio", null], ["Notizia mia", "/notizie/edit/4"]]);
  const html = await pagina(p);
  expect(html).toContain("Quello che hai scritto");
  expect(html).not.toContain("/evento/crea-evento");
  expect(html).not.toContain("/crea-notizie");
});

test("una parte che non si legge non blocca la pagina", async () => {
  db.query.mockRejectedValue(new Error("giù"));
  recensioni.getRecensioniByUserId.mockRejectedValue({ error: "giù" });
  const html = await pagina(await leggi(9));
  expect(html).toContain("Non riusciamo a leggere le partite");
  expect(html).toContain("18 giugno 1994");
});

test("i testi degli utenti sono filtrati e il codice fiscale non compare", async () => {
  users.getUserById.mockResolvedValue({ ...utente(0), nome: "<img src=x>" });
  recensioni.getRecensioniByUserId.mockResolvedValue([{ id: 1, valutazione: 4, titolo: "<script>x</script>", contenuto: "ok", data_recensione: "2026-12-01" }]);
  const html = await pagina(await leggi(9));
  expect(html).not.toMatch(/<img src=x>|<script>x/);
  expect(html).toContain("&lt;script&gt;x");
  expect(html).not.toContain("FNTMRA94H18A059X");
});
