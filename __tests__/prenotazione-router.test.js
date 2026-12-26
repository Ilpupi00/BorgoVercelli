process.env.DATABASE_URL = "postgres://dummy:dummy@localhost:5432/dummy";
const request = require("supertest");
const express = require("express");
const prenotazioneRouter = require("../src/features/prenotazioni/routes/prenotazione");
const daoPrenotazione = require("../src/features/prenotazioni/services/dao-prenotazione");
const emailService = require("../src/shared/services/email-service");

jest.mock("../src/features/prenotazioni/services/dao-prenotazione");
jest.mock("../src/shared/services/email-service");
jest.mock("../src/features/prenotazioni/services/dao-campi", () => ({
    getCampoById: jest.fn().mockResolvedValue({ id: 1, nome: "Campo Test" })
}));
jest.mock("../src/shared/services/notifications", () => ({
    queueNotificationForAdmins: jest.fn(),
    queueNotificationForUsers: jest.fn()
}));

// Helper per mockare isLoggedIn e req.user
let mockUser = null;
const mockIsLoggedIn = (req, res, next) => {
    if (mockUser) {
        req.user = mockUser;
        req.isAuthenticated = () => true;
        next();
    } else {
        res.status(401).json({ error: "Non autorizzato" });
    }
};

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Override middleware isLoggedIn per i test
prenotazioneRouter.stack.forEach(layer => {
    if (layer.route) {
        layer.route.stack.forEach(rLayer => {
            if (rLayer.name === 'isLoggedIn') {
                rLayer.handle = mockIsLoggedIn;
            }
        });
    }
});

app.use("/prenotazione", prenotazioneRouter);

describe("Router Prenotazioni (prenotazione.js)", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockUser = null;
        process.env.TURNSTILE_SECRET_KEY = "test_secret";
    });

    describe("GET /prenotazione/prenotazioni/verifica/:token", () => {
        it("should return 404 if token is invalid or not found", async () => {
            daoPrenotazione.getPrenotazioneByToken.mockResolvedValue(null);
            const res = await request(app).get("/prenotazione/prenotazioni/verifica/badtoken");
            expect(res.status).toBe(404);
            expect(res.text).toContain("Token non valido");
        });

        it("should verify successfully and send admin notification", async () => {
            daoPrenotazione.getPrenotazioneByToken.mockResolvedValue({ id: 1, campo_id: 1, data_prenotazione: "2026-05-05" });
            daoPrenotazione.verifyPrenotazione.mockResolvedValue({ success: true });
            
            const res = await request(app).get("/prenotazione/prenotazioni/verifica/goodtoken");
            expect(res.status).toBe(200);
            expect(res.text).toContain("Prenotazione confermata con successo");
        });

        it("should return 400 if verification fails (e.g. already verified)", async () => {
            daoPrenotazione.getPrenotazioneByToken.mockResolvedValue({ id: 1, campo_id: 1 });
            daoPrenotazione.verifyPrenotazione.mockResolvedValue({ success: false });
            
            const res = await request(app).get("/prenotazione/prenotazioni/verifica/goodtoken");
            expect(res.status).toBe(400);
            expect(res.text).toContain("Errore");
        });
    });

    describe("GET /prenotazione/prenotazioni/annulla/:token", () => {
        it("should cancel successfully", async () => {
            daoPrenotazione.cancelPrenotazioneByToken.mockResolvedValue({ success: true });
            
            const res = await request(app).get("/prenotazione/prenotazioni/annulla/goodtoken");
            expect(res.status).toBe(200);
            expect(res.text).toContain("Prenotazione annullata");
        });

        it("should return 400 if cancellation fails", async () => {
            daoPrenotazione.cancelPrenotazioneByToken.mockResolvedValue({ success: false });
            
            const res = await request(app).get("/prenotazione/prenotazioni/annulla/goodtoken");
            expect(res.status).toBe(400);
            expect(res.text).toContain("Errore");
        });
    });

    describe("Accesso ai dati delle prenotazioni", () => {
        const utente = { id: 7, tipo_utente_id: 0, isBannato: () => false };
        const gestoreCampo = { id: 8, tipo_utente_id: 6, isBannato: () => false };
        const admin = { id: 1, tipo_utente_id: 1, isBannato: () => false };

        it.each([
            ["get", "/prenotazione/export-report?dataInizio=2030-01-01&dataFine=2030-01-31"],
            ["get", "/prenotazione/export-elenco"],
            ["get", "/prenotazione/prenotazioni/5"],
            ["get", "/prenotazione/prenotazioni/user/7"],
            ["get", "/prenotazione/user/7"],
            ["get", "/prenotazione/prenotazioni/debug-list"],
            ["post", "/prenotazione/prenotazioni/debug-create"],
            ["post", "/prenotazione/prenotazioni/check-scadute"],
            ["delete", "/prenotazione/prenotazioni/scadute"],
            ["post", "/prenotazione/prenotazioni/auto-accept"],
        ])("%s %s senza login → 401", async (method, url) => {
            const res = await request(app)[method](url).set("Accept", "application/json");
            expect(res.status).toBe(401);
            expect(daoPrenotazione.getPrenotazioneById).not.toHaveBeenCalled();
            expect(daoPrenotazione.getPrenotazioniByUserId).not.toHaveBeenCalled();
            expect(daoPrenotazione.checkAndUpdateScadute).not.toHaveBeenCalled();
            expect(daoPrenotazione.autoAcceptPendingBookings).not.toHaveBeenCalled();
        });

        it.each([
            ["get", "/prenotazione/export-report?dataInizio=2030-01-01&dataFine=2030-01-31"],
            ["get", "/prenotazione/export-elenco"],
            ["get", "/prenotazione/prenotazioni/user/99"],
            ["get", "/prenotazione/user/99"],
            ["get", "/prenotazione/prenotazioni/debug-list"],
            ["post", "/prenotazione/prenotazioni/check-scadute"],
            ["delete", "/prenotazione/prenotazioni/scadute"],
            ["post", "/prenotazione/prenotazioni/auto-accept"],
        ])("%s %s da utente semplice → 403", async (method, url) => {
            mockUser = utente;
            const res = await request(app)[method](url).set("Accept", "application/json");
            expect(res.status).toBe(403);
        });

        it("il gestore campo non può scaricare l'export (solo admin)", async () => {
            mockUser = gestoreCampo;
            const res = await request(app)
                .get("/prenotazione/export-report?dataInizio=2030-01-01&dataFine=2030-01-31")
                .set("Accept", "application/json");
            expect(res.status).toBe(403);
        });

        it("l'utente vede le proprie prenotazioni", async () => {
            mockUser = utente;
            daoPrenotazione.getPrenotazioniByUserId.mockResolvedValue([{ id: 5, utente_id: 7 }]);
            const res = await request(app).get("/prenotazione/user/7");
            expect(res.status).toBe(200);
            expect(daoPrenotazione.getPrenotazioniByUserId).toHaveBeenCalledWith("7");
        });

        it("il gestore campo vede le prenotazioni di un altro utente", async () => {
            mockUser = gestoreCampo;
            daoPrenotazione.getPrenotazioniByUserId.mockResolvedValue([]);
            const res = await request(app).get("/prenotazione/prenotazioni/user/99");
            expect(res.status).toBe(200);
        });

        it("GET /prenotazioni/:id: il proprietario la vede, un altro utente no", async () => {
            daoPrenotazione.getPrenotazioneById.mockResolvedValue({ id: 5, utente_id: 7, codice_fiscale: "RSSMRA80A01H501U" });

            mockUser = utente;
            const own = await request(app).get("/prenotazione/prenotazioni/5");
            expect(own.status).toBe(200);
            expect(own.body.id).toBe(5);

            mockUser = { id: 99, tipo_utente_id: 0, isBannato: () => false };
            const other = await request(app).get("/prenotazione/prenotazioni/5").set("Accept", "application/json");
            expect(other.status).toBe(403);
            expect(other.body).not.toHaveProperty("codice_fiscale");
        });

        it("GET /prenotazioni/:id: l'admin vede qualunque prenotazione", async () => {
            mockUser = admin;
            daoPrenotazione.getPrenotazioneById.mockResolvedValue({ id: 5, utente_id: 7 });
            const res = await request(app).get("/prenotazione/prenotazioni/5");
            expect(res.status).toBe(200);
        });
    });

    describe("POST /prenotazione/prenotazioni (Turnstile & Rate Limit)", () => {
        beforeEach(() => {
            mockUser = { id: 1, ruolo: "user", isBannato: () => false };
        });

        it("should block request if turnstile response is missing for normal user", async () => {
            const res = await request(app)
                .post("/prenotazione/prenotazioni")
                .send({ campo_id: 1, data_prenotazione: "2030-05-05", ora_inizio: "10:00", ora_fine: "11:00", cf: "RSSMRA80A01H501U", telefono: "+393331234567" });
            
            expect(res.status).toBe(400);
            expect(res.body.error).toContain("Captcha");
        });

        it("should bypass turnstile if user is admin", async () => {
            mockUser = { id: 2, ruolo: "admin", isBannato: () => false, email: "admin@test.com" };
            daoPrenotazione.prenotaCampo.mockResolvedValue({ success: true, id: 99, token_verifica: "token123" });
            
            const res = await request(app)
                .post("/prenotazione/prenotazioni")
                .send({ 
                    campo_id: 1, data_prenotazione: "2030-05-05", ora_inizio: "10:00", ora_fine: "11:00", 
                    codice_fiscale: "RSSMRA80A01H501U", telefono: "+393331234567" 
                });
            
            // Turnstile bypassed, so we expect a 200 (if booking validation passes)
            // Wait, validatePrenotazioneCreate requires 'cf' or 'codice_fiscale'. We provided 'codice_fiscale'.
            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            expect(emailService.sendPrenotazioneVerificationEmail).toHaveBeenCalled();

            // I link dell'email devono puntare alle route montate su /prenotazione
            const [, , , verificationLink, cancelLink] = emailService.sendPrenotazioneVerificationEmail.mock.calls[0];
            expect(new URL(verificationLink).pathname).toBe("/prenotazione/prenotazioni/verifica/token123");
            expect(new URL(cancelLink).pathname).toBe("/prenotazione/prenotazioni/annulla/token123");

            daoPrenotazione.getPrenotazioneByToken.mockResolvedValue({ id: 99, campo_id: 1, data_prenotazione: "2030-05-05" });
            daoPrenotazione.verifyPrenotazione.mockResolvedValue({ success: true });
            const verifica = await request(app).get(new URL(verificationLink).pathname);
            expect(verifica.status).toBe(200);
        });
    });

    describe("POST /prenotazione/prenotazioni/carrello (solo admin)", () => {
        const url = "/prenotazione/prenotazioni/carrello";
        const admin = { id: 1, tipo_utente_id: 1, isBannato: () => false };
        const item = (extra = {}) => ({
            campo_id: 1, data_prenotazione: "2099-03-02", ora_inizio: "18:00", ora_fine: "19:00",
            telefono: "+39 3331234567", ...extra,
        });

        it("senza login → 401", async () => {
            const res = await request(app).post(url).send({ items: [item()] });
            expect(res.status).toBe(401);
            expect(daoPrenotazione.prenotaCarrello).not.toHaveBeenCalled();
        });

        it("utente semplice o gestore campo → 403", async () => {
            for (const tipo of [0, 6]) {
                mockUser = { id: 7, tipo_utente_id: tipo, isBannato: () => false };
                const res = await request(app).post(url).set("Accept", "application/json").send({ items: [item()] });
                expect(res.status).toBe(403);
            }
            expect(daoPrenotazione.prenotaCarrello).not.toHaveBeenCalled();
        });

        it("l'admin salva tutte le prenotazioni insieme", async () => {
            mockUser = admin;
            daoPrenotazione.checkOrarioCustom.mockResolvedValue({ ok: true });
            daoPrenotazione.prenotaCarrello.mockResolvedValue({ success: true, ids: [10, 11] });
            const res = await request(app).post(url).send({
                items: [item(), item({ campo_id: 2, ora_inizio: "18:00:00", ora_fine: "19:00:00" })],
            });
            expect(res.status).toBe(201);
            expect(res.body.ids).toEqual([10, 11]);
            const [items, utenteId] = daoPrenotazione.prenotaCarrello.mock.calls[0];
            expect(utenteId).toBe(1);
            expect(items[1]).toMatchObject({ campo_id: 2, ora_inizio: "18:00", ora_fine: "19:00" });
        });

        it("rifiuta un carrello vuoto o troppo grande", async () => {
            mockUser = admin;
            expect((await request(app).post(url).send({ items: [] })).status).toBe(400);
            const tante = Array.from({ length: 21 }, (_, i) => item({ data_prenotazione: `2099-03-${String(i + 1).padStart(2, "0")}` }));
            expect((await request(app).post(url).send({ items: tante })).status).toBe(400);
            expect(daoPrenotazione.prenotaCarrello).not.toHaveBeenCalled();
        });

        it("rifiuta due prenotazioni del carrello che si sovrappongono", async () => {
            mockUser = admin;
            const res = await request(app).post(url).send({
                items: [item(), item({ ora_inizio: "18:30", ora_fine: "19:30" })],
            });
            expect(res.status).toBe(409);
            expect(daoPrenotazione.prenotaCarrello).not.toHaveBeenCalled();
        });

        it("non salva nulla se una fascia è già occupata", async () => {
            mockUser = admin;
            daoPrenotazione.checkOrarioCustom
                .mockResolvedValueOnce({ ok: true })
                .mockResolvedValueOnce({ ok: false, message: "Orario si sovrappone a una prenotazione esistente" });
            const res = await request(app).post(url).send({ items: [item(), item({ campo_id: 2 })] });
            expect(res.status).toBe(409);
            expect(res.body.error).toContain("Prenotazione 2");
            expect(daoPrenotazione.prenotaCarrello).not.toHaveBeenCalled();
        });

        it("rifiuta orari nel passato e un codice fiscale non valido", async () => {
            mockUser = admin;
            const passato = await request(app).post(url).send({ items: [item({ data_prenotazione: "2020-01-01" })] });
            expect(passato.status).toBe(400);
            const cf = await request(app).post(url).send({ items: [item({ tipo_documento: "CF", codice_fiscale: "XXX" })] });
            expect(cf.status).toBe(400);
            expect(daoPrenotazione.prenotaCarrello).not.toHaveBeenCalled();
        });
    });

    describe("DELETE /prenotazione/prenotazioni/:id (solo proprietario o gestore)", () => {
        beforeEach(() => {
            daoPrenotazione.getPrenotazioneById.mockResolvedValue({ id: 5, utente_id: 7, stato: "annullata" });
            daoPrenotazione.deletePrenotazione.mockResolvedValue({ success: true });
        });

        it("un altro utente non può eliminarla", async () => {
            mockUser = { id: 99, tipo_utente_id: 0, isBannato: () => false };
            const res = await request(app).delete("/prenotazione/prenotazioni/5").set("Accept", "application/json");
            expect(res.status).toBe(403);
            expect(daoPrenotazione.deletePrenotazione).not.toHaveBeenCalled();
        });

        it("il proprietario la sposta nel cestino", async () => {
            mockUser = { id: 7, tipo_utente_id: 0, isBannato: () => false };
            const res = await request(app).delete("/prenotazione/prenotazioni/5");
            expect(res.status).toBe(200);
            expect(daoPrenotazione.deletePrenotazione).toHaveBeenCalledWith("5", 7);
        });

        it("il gestore campo può eliminarla", async () => {
            mockUser = { id: 8, tipo_utente_id: 6, isBannato: () => false };
            const res = await request(app).delete("/prenotazione/prenotazioni/5");
            expect(res.status).toBe(200);
        });

        it("404 se non esiste", async () => {
            mockUser = { id: 7, tipo_utente_id: 0, isBannato: () => false };
            daoPrenotazione.getPrenotazioneById.mockResolvedValue(null);
            const res = await request(app).delete("/prenotazione/prenotazioni/5");
            expect(res.status).toBe(404);
        });
    });
    describe("Proprietario della prenotazione preso dalla sessione", () => {
        const dati = {
            campo_id: 1, data_prenotazione: "2030-05-05", ora_inizio: "10:00", ora_fine: "11:00",
            codice_fiscale: "RSSMRA80A01H501U", telefono: "+393331234567",
        };

        it("l'admin che crea può indicare un altro utente", async () => {
            mockUser = { id: 2, ruolo: "admin", isBannato: () => false, email: "admin@test.com" };
            daoPrenotazione.prenotaCampo.mockResolvedValue({ success: true, id: 99, token_verifica: "t" });
            await request(app).post("/prenotazione/prenotazioni").send({ ...dati, utente_id: 42 });
            expect(daoPrenotazione.prenotaCampo.mock.calls[0][0].utente_id).toBe(42);
        });

        it("un utente non può modificare la prenotazione di un altro", async () => {
            mockUser = { id: 99, tipo_utente_id: 0, isBannato: () => false };
            daoPrenotazione.getPrenotazioneById.mockResolvedValue({ id: 5, utente_id: 7, stato: "confermata" });
            const res = await request(app).put("/prenotazione/prenotazioni/5").send(dati);
            expect(res.status).toBe(403);
            expect(daoPrenotazione.updatePrenotazione).not.toHaveBeenCalled();
        });

        it("il proprietario modifica senza poter cambiare utente né saltare il ritorno in attesa", async () => {
            mockUser = { id: 7, tipo_utente_id: 0, isBannato: () => false };
            daoPrenotazione.getPrenotazioneById.mockResolvedValue({ id: 5, utente_id: 7, stato: "confermata" });
            daoPrenotazione.updatePrenotazione.mockResolvedValue({ success: true });
            daoPrenotazione.updateStatoPrenotazione.mockResolvedValue({ success: true });
            const res = await request(app).put("/prenotazione/prenotazioni/5")
                .send({ ...dati, utente_id: 42, modified_by_admin: true });
            expect(res.status).toBeLessThan(400);
            expect(daoPrenotazione.updatePrenotazione.mock.calls[0][1].utente_id).toBe(7);
            expect(daoPrenotazione.updateStatoPrenotazione).toHaveBeenCalledWith("5", "in_attesa", null);
        });

        it.each([{ attivo: false, visibile: true }, { attivo: true, visibile: false }])("un utente non sposta la prenotazione su un campo chiuso o nascosto (%o), l'admin sì", async (campo) => {
            const { getCampoById } = require("../src/features/prenotazioni/services/dao-campi");
            daoPrenotazione.getPrenotazioneById.mockResolvedValue({ id: 5, utente_id: 7, stato: "in_attesa" });
            daoPrenotazione.updatePrenotazione.mockResolvedValue({ success: true });
            mockUser = { id: 7, tipo_utente_id: 0, isBannato: () => false };
            getCampoById.mockResolvedValueOnce({ id: 1, nome: "Campo", ...campo });
            expect((await request(app).put("/prenotazione/prenotazioni/5").send(dati)).status).toBe(409);
            expect(daoPrenotazione.updatePrenotazione).not.toHaveBeenCalled();
            mockUser = { id: 1, tipo_utente_id: 1, isBannato: () => false };
            expect((await request(app).put("/prenotazione/prenotazioni/5").send(dati)).status).toBe(200);
        });

        it("spostare una prenotazione su un orario occupato risponde 409 con un messaggio chiaro", async () => {
            mockUser = { id: 1, tipo_utente_id: 1, isBannato: () => false };
            daoPrenotazione.getPrenotazioneById.mockResolvedValue({ id: 5, utente_id: 7, stato: "confermata" });
            daoPrenotazione.updatePrenotazione.mockRejectedValue(Object.assign(new Error("exclusion"), { code: "23P01" }));
            const res = await request(app).put("/prenotazione/prenotazioni/5").send(dati);
            expect(res.status).toBe(409);
            expect(res.body.error).toBe("Il campo è già prenotato in questo orario");
        });
    });

    describe("PATCH /prenotazione/prenotazioni/:id/stato (solo proprietario o gestore)", () => {
        beforeEach(() => {
            daoPrenotazione.getPrenotazioneById.mockResolvedValue({
                id: 42, utente_id: 999, stato: "confermata", campo_id: 1,
                data_prenotazione: "2030-05-05", ora_inizio: "10:00", ora_fine: "11:00",
            });
            daoPrenotazione.updateStatoPrenotazione.mockResolvedValue({ success: true });
        });

        it("un altro utente non può cambiare lo stato (IDOR) → 403 e DAO non chiamato", async () => {
            mockUser = { id: 3, tipo_utente_id: 0, isBannato: () => false };
            const res = await request(app)
                .patch("/prenotazione/prenotazioni/42/stato")
                .set("Accept", "application/json")
                .send({ stato: "annullata" });
            expect(res.status).toBe(403);
            expect(daoPrenotazione.updateStatoPrenotazione).not.toHaveBeenCalled();
        });

        it("il proprietario può annullare la propria prenotazione → 200", async () => {
            daoPrenotazione.getPrenotazioneById.mockResolvedValue({
                id: 42, utente_id: 7, stato: "confermata", campo_id: 1,
                data_prenotazione: "2030-05-05", ora_inizio: "10:00", ora_fine: "11:00",
            });
            mockUser = { id: 7, tipo_utente_id: 3, isBannato: () => false };
            const res = await request(app)
                .patch("/prenotazione/prenotazioni/42/stato")
                .send({ stato: "annullata" });
            expect(res.status).toBe(200);
            expect(daoPrenotazione.updateStatoPrenotazione).toHaveBeenCalledWith("42", "annullata", "user");
        });

        it("l'admin può cambiare lo stato della prenotazione di un altro utente → 200", async () => {
            mockUser = { id: 1, tipo_utente_id: 1, isBannato: () => false };
            const res = await request(app)
                .patch("/prenotazione/prenotazioni/42/stato")
                .send({ stato: "annullata" });
            expect(res.status).toBe(200);
            expect(daoPrenotazione.updateStatoPrenotazione).toHaveBeenCalledWith("42", "annullata", "admin");
        });
    });
});
