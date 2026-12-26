const express = require("express");
const request = require("supertest");

// Mock database FIRST!
jest.mock("../src/core/config/database", () => ({
  query: jest.fn(() => Promise.resolve({ rows: [], rowCount: 0 })),
  get: jest.fn(),
  all: jest.fn(),
  run: jest.fn()
}));

jest.mock("../src/shared/services/notifications", () => ({
  queueNotificationForUsers: jest.fn(),
  queueNotificationForAdmins: jest.fn(),
  queueNotificationToAll: jest.fn()
}));
jest.mock("../src/shared/services/email-service", () => ({
  sendEmail: jest.fn(),
  SendPrenotazioneConfermataEmail: jest.fn()
}));

const adminRouter = require("../src/features/admin/routes/admin");
const notizieDao = require("../src/features/notizie/services/dao-notizie");
const eventiDao = require("../src/features/eventi/services/dao-eventi");
const userDao = require("../src/features/users/services/dao-user");
const recensioniDao = require("../src/features/recensioni/services/dao-recensioni");
const squadreDao = require("../src/features/squadre/services/dao-squadre");

jest.mock("../src/core/middlewares/auth", () => ({
  isLoggedIn: (req, res, next) => {
    req.user = { id: 1, email: "admin@test.com", ruolo: "admin" };
    next();
  },
  isAdmin: (req, res, next) => next(),
  isAdminOrDirigente: (req, res, next) => next(),
  isStaffOrAdmin: (req, res, next) => next(),
  canManageCampi: (req, res, next) => next(),
  canEditNotizia: (req, res, next) => next(),
}));

jest.mock("../src/core/middlewares/validators", () => ({
  validateAdminCreateUser: (req, res, next) => next(),
  validateAdminUpdateUser: (req, res, next) => next(),
  validateSospendiUtente: (req, res, next) => next(),
  validateBannaUtente: (req, res, next) => next(),
  validateAddOrario: (req, res, next) => next(),
  validateCampoModifica: (req, res, next) => next(),
  validateCampionato: (req, res, next) => next(),
  validateNotizia: () => [(req, res, next) => next()],
  handleValidation: (req, res, next) => next(),
}));

jest.mock("../src/features/notizie/services/dao-notizie");
jest.mock("../src/features/eventi/services/dao-eventi");
jest.mock("../src/features/allegati/services/dao-allegati", () => ({ conteggi: jest.fn().mockResolvedValue({}) }));
jest.mock("../src/features/users/services/dao-user");
jest.mock("../src/features/users/services/dao-sospensioni");
jest.mock("../src/features/users/services/dao-preferenze");
jest.mock("../src/features/users/services/dao-dati-personali");
jest.mock("../src/features/recensioni/services/dao-recensioni");
jest.mock("../src/features/squadre/services/dao-squadre");
jest.mock("../src/features/galleria/services/dao-galleria", () => ({
   getImmagini: jest.fn().mockResolvedValue([])
}));
jest.mock("../src/features/admin/services/dao-admin");
jest.mock("../src/features/prenotazioni/services/dao-prenotazione", () => ({
   getAllPrenotazioni: jest.fn().mockResolvedValue([]),
   checkAndUpdateScadute: jest.fn().mockResolvedValue({}),
   deleteScaduteOlderThanDays: jest.fn().mockResolvedValue({deleted: 1}),
   CESTINO_RETENTION_DAYS: 30,
   getCestino: jest.fn(),
   ripristinaDalCestino: jest.fn(),
   eliminaDalCestino: jest.fn()
}));
const prenotazioniDao = require("../src/features/prenotazioni/services/dao-prenotazione");

const app = express();
app.use(express.json());
// mock render method
app.use((req, res, next) => {
  res.render = jest.fn((view, opts) => res.json({ view, opts }));
  next();
});
app.use("/", adminRouter);

describe("Routes: Admin", () => {
   beforeEach(() => {
     jest.clearAllMocks();
   });

   it("GET /admin loads admin dashboard", async () => {
       const res = await request(app).get("/admin");
       expect(res.status).toBe(200);
       expect(res.body.view).toBe("admin.ejs");
   });

   it("GET /admin/notizie", async () => {
       notizieDao.getNotizie.mockResolvedValue([]);
       const res = await request(app).get("/admin/notizie");
       expect(res.status).toBe(200);
   });

   it("PUT /notizia/:id salva il testo ripulito", async () => {
       notizieDao.updateNotizia.mockResolvedValue({ success: true });
       await request(app).put("/notizia/3").send({ titolo: "T", contenuto: '<p>ok</p><img src=x onerror=alert(1)><script>x</script>' });
       const { contenuto } = notizieDao.updateNotizia.mock.calls.at(-1)[1];
       expect(contenuto).toContain("<p>ok</p>");
       expect(contenuto).not.toMatch(/onerror|<script/);
   });

   it("GET /admin/eventi", async () => {
       eventiDao.getEventiAll.mockResolvedValue([]);
       const res = await request(app).get("/admin/eventi");
       expect(res.status).toBe(200);
   });

   it("GET /admin/squadre", async () => {
       squadreDao.getSquadre.mockResolvedValue([]);
       const res = await request(app).get("/admin/squadre");
       expect(res.status).toBe(200);
   });

   it("GET /admin/galleria", async () => {
       const res = await request(app).get("/admin/galleria");
       expect(res.status).toBe(200);
   });

   it("GET /admin/utenti", async () => {
       userDao.getAllUsers.mockResolvedValue([{ id: 1, stato: "attivo" }]);
       userDao.getTipiUtente.mockResolvedValue([]);
       const res = await request(app).get("/admin/utenti");
       expect(res.status).toBe(200);
   });

   it("GET /admin/recensioni", async () => {
       recensioniDao.getAllRecensioni.mockResolvedValue([]);
       const res = await request(app).get("/admin/recensioni");
       expect(res.status).toBe(200);
       expect(res.body.view).toBe("Contenuti/Gestione_Recensioni.ejs");
   });
   
   it("DELETE /admin/prenotazioni/elimina-scadute", async () => {
       const res = await request(app).delete("/admin/prenotazioni/elimina-scadute");
       expect(res.status).toBe(200);
       expect(res.body.success).toBe(true);
   });

   describe("Cestino prenotazioni", () => {
       it("GET elenca gli elementi con i giorni di conservazione", async () => {
           prenotazioniDao.getCestino.mockResolvedValue([{ id: 3, prenotazione_id: 9 }]);
           const res = await request(app).get("/admin/prenotazioni/cestino");
           expect(res.status).toBe(200);
           expect(res.body).toMatchObject({ success: true, retentionDays: 30, elementi: [{ id: 3 }] });
       });

       it("ripristina un elemento", async () => {
           prenotazioniDao.ripristinaDalCestino.mockResolvedValue({ success: true, prenotazioneId: 9 });
           const res = await request(app).post("/admin/prenotazioni/cestino/3/ripristina");
           expect(res.status).toBe(200);
           expect(prenotazioniDao.ripristinaDalCestino).toHaveBeenCalledWith(3);
       });

       it.each([["23P01"], ["23503"]])("ripristino in conflitto (%s) → 409", async (code) => {
           prenotazioniDao.ripristinaDalCestino.mockRejectedValue(Object.assign(new Error("x"), { code }));
           const res = await request(app).post("/admin/prenotazioni/cestino/3/ripristina");
           expect(res.status).toBe(409);
           expect(res.body.success).toBe(false);
       });

       it("404 se l'elemento non c'è", async () => {
           prenotazioniDao.ripristinaDalCestino.mockResolvedValue({ success: false });
           prenotazioniDao.eliminaDalCestino.mockResolvedValue({ success: false });
           expect((await request(app).post("/admin/prenotazioni/cestino/3/ripristina")).status).toBe(404);
           expect((await request(app).delete("/admin/prenotazioni/cestino/3")).status).toBe(404);
       });

       it("elimina definitivamente un elemento", async () => {
           prenotazioniDao.eliminaDalCestino.mockResolvedValue({ success: true });
           const res = await request(app).delete("/admin/prenotazioni/cestino/3");
           expect(res.status).toBe(200);
           expect(prenotazioniDao.eliminaDalCestino).toHaveBeenCalledWith(3);
       });
   });
});

describe("POST /admin/utenti: ruolo scelto e email doppia", () => {
  const nuovo = (dati) => {
    const prova = express();
    prova.use(express.json());
    prova.use(adminRouter);
    return request(prova).post("/admin/utenti").send({ nome: "N", cognome: "C", email: "n@example.test", password: "Finta-prova-1", ...dati });
  };
  beforeEach(() => {
    userDao.getUserByEmail.mockReset();
    userDao.createUser.mockReset().mockResolvedValue({});
    userDao.updateUser.mockReset().mockResolvedValue({});
  });

  it("assegna il ruolo dopo la creazione", async () => {
    userDao.getUserByEmail.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 9 });
    const res = await nuovo({ tipo_utente_id: "5" });
    expect(res.status).toBe(200);
    expect(userDao.updateUser).toHaveBeenCalledWith(9, { tipo_utente_id: 5 });
  });

  it("senza ruolo resta un utente semplice", async () => {
    userDao.getUserByEmail.mockResolvedValueOnce(null);
    expect((await nuovo({})).status).toBe(200);
    expect(userDao.updateUser).not.toHaveBeenCalled();
  });

  it("email già registrata: 409 e nessuna creazione", async () => {
    userDao.getUserByEmail.mockResolvedValueOnce({ id: 3 });
    expect((await nuovo({})).status).toBe(409);
    expect(userDao.createUser).not.toHaveBeenCalled();
  });
});
