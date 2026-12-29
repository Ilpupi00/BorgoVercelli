const db = require("../src/core/config/database");
const daoPrenotazione = require("../src/features/prenotazioni/services/dao-prenotazione");

jest.mock("../src/core/config/database", () => ({
  query: jest.fn(),
  get: jest.fn(),
  all: jest.fn(),
  run: jest.fn()
}));

jest.mock("../src/features/prenotazioni/services/dao-occupazioni", () => ({
    orariOccupati: () => Promise.resolve([])
}));

jest.mock("../src/features/prenotazioni/services/dao-campi", () => ({
    getOrariCampo: jest.fn().mockResolvedValue([
        { ora_inizio: "10:00", ora_fine: "12:00" },
        { ora_inizio: "14:00", ora_fine: "16:00" }
    ])
}));

describe("DAO: Prenotazioni (dao-prenotazione.js)", () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe("getCampiAttivi & getDisponibilitaCampo", () => {
        it("getCampiAttivi assembles records and attached images", async () => {
            // Mock campi
            db.all.mockImplementationOnce((sql, params, cb) => cb(null, [{ id: 1, nome: "Campo 1" }]));
            // Mock immagini relative al campo
            db.all.mockImplementationOnce((sql, params, cb) => cb(null, [{ id: 10, url: "/img.jpg" }]));

            const campi = await daoPrenotazione.getCampiAttivi();
            expect(campi[0].nome).toBe("Campo 1");
            expect(campi[0].immagini[0].url).toBe("/img.jpg");
        });

        it("getDisponibilitaCampo removes busy timeslots comparing overlap queries", async () => {
            // daoCampi already returns 10-12, 14-16 in mock above
            // db.all returning occupied reservation
            db.all.mockImplementation((sql, params, cb) => cb(null, [
                 { ora_inizio: "10:30", ora_fine: "11:30" } // Clashes with 10:00-12:00
            ]));

            // Tomorrow date to bypass "today 2h delta" block
            const tomorrow = new Date();
            tomorrow.setDate(tomorrow.getDate() + 1);
            
            const disponibili = await daoPrenotazione.getDisponibilitaCampo(1, tomorrow);
            
            // Should exclude the 10-12 slot because 10:30-11:30 is busy
            expect(disponibili).toHaveLength(1);
            expect(disponibili[0].inizio).toBe("14:00");
        });
    });

    it("getDisponibilitaCampo non considera occupate le prenotazioni annullate", async () => {
        db.all.mockImplementation((sql, params, cb) => cb(null, []));
        const domani = new Date();
        domani.setDate(domani.getDate() + 1);
        await daoPrenotazione.getDisponibilitaCampo(1, domani);
        expect(db.all.mock.calls.at(-1)[0]).toMatch(/stato NOT IN .*annullata/);
    });

    it("getPrimiLiberi salta il weekend e si ferma ai primi due giorni", async () => {
        db.all.mockImplementation((sql, params, cb) => cb(null, []));
        const giorni = await daoPrenotazione.getPrimiLiberi(1);
        expect(giorni).toHaveLength(2);
        giorni.forEach((g) => {
            expect([0, 6]).not.toContain(new Date(`${g.data}T12:00:00Z`).getUTCDay());
            expect(g.orari[0].inizio).toMatch(/^\d{2}:\d{2}$/);
        });
    });

    describe("prenotaCampo", () => {
        it("detects exact duplicate via db.get block before inserting", async () => {
            // Mock db.get to return a valid row -> Means exact conflict exists
            db.get.mockImplementation((sql, params, cb) => cb(null, { id: 55 }));

            const result = await daoPrenotazione.prenotaCampo({ 
                campo_id: 1, data_prenotazione: "2026-05-05", ora_inizio: "10:00", ora_fine: "11:00" 
            });

            expect(result.error).toContain("duplicato esatto");
        });

        it("handles PG exclusive overlaps natively triggered", async () => {
            // Empty GET (no perfect dup) -> Proceed to RUN
            db.get.mockImplementation((sql, params, cb) => cb(null, null));
            // Simulate PostgreSQL Error 23P01 (Exclusion Constraint Overlap)
            const overlapErr = new Error("PG 23P01 Exclusion");
            overlapErr.code = "23P01";
            db.run.mockImplementation((sql, params, cb) => cb(overlapErr));

            const result = await daoPrenotazione.prenotaCampo({ 
                campo_id: 1, data_prenotazione: "2026-05-05", ora_inizio: "10:00", ora_fine: "11:00" 
            });

            expect(result.error).toContain("sovrappone"); // Controlled fallback message
        });

        it("successfully inserts the booking as 'in_attesa' and returns a token", async () => {
            // Empty GET
            db.get.mockImplementation((sql, params, cb) => cb(null, null));
            // Postgres RUN success returning { rows: [{ id: 99 }] } internally passed via cb callback scope logic mapping
            db.run.mockImplementation((sql, params, cb) => cb(null, { rows: [{ id: 99 }] }));

            const res = await daoPrenotazione.prenotaCampo({ 
                campo_id: 1, data_prenotazione: "2026-05-05", ora_inizio: "10:00", ora_fine: "11:00" 
            });

            expect(res.success).toBe(true);
            expect(res.id).toBe(99);
            expect(res.token_verifica).toBeDefined();
            expect(db.run.mock.calls[0][0]).toContain("'in_attesa'");
        });
    });

    describe("Verifica Email (getPrenotazioneByToken, verifyPrenotazione, cancelPrenotazioneByToken)", () => {
        it("getPrenotazioneByToken should return the row if found", async () => {
            db.get.mockImplementation((sql, params, cb) => cb(null, { id: 10, stato: "in_attesa" }));
            const row = await daoPrenotazione.getPrenotazioneByToken("abc");
            expect(row.id).toBe(10);
            expect(db.get.mock.calls[0][1]).toEqual(["abc"]);
        });

        it("verifyPrenotazione should update state to confermata", async () => {
            db.run.mockImplementation((sql, params, cb) => cb(null, { rowCount: 1 }));
            const res = await daoPrenotazione.verifyPrenotazione("abc");
            expect(res.success).toBe(true);
            expect(db.run.mock.calls[0][1]).toEqual(["abc"]);
        });

        it("cancelPrenotazioneByToken should update state to annullata", async () => {
            db.run.mockImplementation((sql, params, cb) => cb(null, { rowCount: 1 }));
            const res = await daoPrenotazione.cancelPrenotazioneByToken("abc");
            expect(res.success).toBe(true);
            expect(db.run.mock.calls[0][1]).toEqual(["abc"]);
        });
    });

    describe("updateStatoPrenotazione", () => {
        it("traces 'annullata_da' properly when switching to annullata", async () => {
            db.run.mockImplementation((sql, params, cb) => cb(null, { rowCount: 1 }));

            await daoPrenotazione.updateStatoPrenotazione(10, "annullata", "user");
            
            expect(db.run.mock.calls[0][0]).toContain("annullata_da = ?");
            expect(db.run.mock.calls[0][1]).toContain("user");
        });

        it("resets 'annullata_da' properly when switching back to confermata", async () => {
             db.run.mockImplementation((sql, params, cb) => cb(null, { rowCount: 1 }));

             await daoPrenotazione.updateStatoPrenotazione(10, "confermata");
             expect(db.run.mock.calls[0][0]).toContain("annullata_da = NULL");
        });
    });

    describe("getAllPrenotazioni & getPrenotazioniByUserId & getPrenotazioneById", () => {
        it("getAllPrenotazioni success", async () => {
             db.all.mockImplementation((sql, params, cb) => cb(null, [{ id: 1 }]));
             const res = await daoPrenotazione.getAllPrenotazioni();
             expect(res).toHaveLength(1);
        });
        it("getAllPrenotazioni error", async () => {
             db.all.mockImplementation((sql, params, cb) => cb(new Error("err")));
             await expect(daoPrenotazione.getAllPrenotazioni()).rejects.toEqual({ error: "Error retrieving prenotazioni: err" });
        });
        it("getPrenotazioniByUserId success", async () => {
             db.all.mockImplementation((sql, params, cb) => cb(null, [{ id: 1 }]));
             const res = await daoPrenotazione.getPrenotazioniByUserId(1);
             expect(res).toHaveLength(1);
        });
        it("getPrenotazioniByUserId error", async () => {
             db.all.mockImplementation((sql, params, cb) => cb(new Error("err")));
             await expect(daoPrenotazione.getPrenotazioniByUserId(1)).rejects.toEqual({ error: "Error retrieving user prenotazioni: err" });
        });
        it("getPrenotazioneById success", async () => {
             db.get.mockImplementation((sql, params, cb) => cb(null, { id: 1 }));
             const res = await daoPrenotazione.getPrenotazioneById(1);
             expect(res.id).toBe(1);
        });
        it("getPrenotazioneById error", async () => {
             db.get.mockImplementation((sql, params, cb) => cb(new Error("err")));
             await expect(daoPrenotazione.getPrenotazioneById(1)).rejects.toEqual({ error: "Error retrieving prenotazione: err" });
        });
        it("non restituisce token_verifica né data_scadenza_token", async () => {
             const row = { id: 1, token_verifica: "segreto", data_scadenza_token: "2030-01-01" };
             db.get.mockImplementation((sql, params, cb) => cb(null, { ...row }));
             db.all.mockImplementation((sql, params, cb) => cb(null, [{ ...row }]));

             const results = [
                 await daoPrenotazione.getPrenotazioneById(1),
                 (await daoPrenotazione.getPrenotazioniByUserId(1))[0],
                 (await daoPrenotazione.getAllPrenotazioni())[0],
             ];
             for (const r of results) {
                 expect(r.id).toBe(1);
                 expect(r).not.toHaveProperty("token_verifica");
                 expect(r).not.toHaveProperty("data_scadenza_token");
             }
        });
    });

    describe("updatePrenotazione & deletePrenotazione", () => {
        it("updatePrenotazione success", async () => {
             db.run.mockImplementation((...args) => {
                 const cb = args[args.length - 1];
                 cb(null, { rowCount: 1 });
             });
             const res = await daoPrenotazione.updatePrenotazione(1, { campo_id: 2 });
             expect(res.success).toBe(true);
        });
        it("updatePrenotazione error", async () => {
             db.run.mockImplementation((...args) => {
                 const cb = args[args.length - 1];
                 cb(new Error("err"));
             });
             await expect(daoPrenotazione.updatePrenotazione(1, { campo_id: 2 })).rejects.toThrow();
        });
        it("deletePrenotazione success", async () => {
             db.run.mockImplementation((...args) => {
                 const cb = args[args.length - 1];
                 cb(null, { rowCount: 1 });
             });
             const res = await daoPrenotazione.deletePrenotazione(1);
             expect(res.success).toBe(true);
        });
    });

    describe("Carrello e cestino", () => {
        const runOk = (rows) => db.run.mockImplementation((...args) => args[args.length - 1](null, { rowCount: rows.length, rows }));

        it("prenotaCarrello inserisce tutto con un solo comando e restituisce gli id", async () => {
            runOk([{ id: 10 }, { id: 11 }]);
            const res = await daoPrenotazione.prenotaCarrello([
                { campo_id: "1", data_prenotazione: "2099-03-02", ora_inizio: "18:00", ora_fine: "19:00", telefono: "+39 333" },
                { campo_id: 2, data_prenotazione: "2099-03-02", ora_inizio: "18:00", ora_fine: "19:00", telefono: "+39 333" },
            ], 1);
            expect(res).toEqual({ success: true, ids: [10, 11] });
            expect(db.run).toHaveBeenCalledTimes(1);
            const [sql, params] = db.run.mock.calls[0];
            expect(sql).toContain("jsonb_to_recordset");
            expect(sql).toContain("'confermata'");
            expect(params[0]).toBe(1);
            expect(JSON.parse(params[1])[0]).toMatchObject({ campo_id: 1, note: null });
        });

        it("prenotaCarrello: una sovrapposizione annulla tutto e restituisce conflict", async () => {
            db.run.mockImplementation((...args) => args[args.length - 1](Object.assign(new Error("overlap"), { code: "23P01" })));
            const res = await daoPrenotazione.prenotaCarrello([{ campo_id: 1, data_prenotazione: "2099-03-02", ora_inizio: "18:00", ora_fine: "19:00" }], 1);
            expect(res.conflict).toBe(true);
        });

        it("deletePrenotazione sposta la prenotazione nel cestino con chi l'ha eliminata", async () => {
            runOk([{}]);
            await daoPrenotazione.deletePrenotazione(5, 1);
            const [sql, params] = db.run.mock.calls[0];
            expect(sql).toContain("PRENOTAZIONI_CESTINO");
            expect(params).toEqual([5, 1]);
        });

        it("ripristinaDalCestino ed eliminaDalCestino", async () => {
            runOk([{ prenotazione_id: 9 }]);
            await expect(daoPrenotazione.ripristinaDalCestino(3)).resolves.toMatchObject({ success: true });
            runOk([]);
            await expect(daoPrenotazione.eliminaDalCestino(3)).resolves.toMatchObject({ success: false });
        });

        it("purgeCestino usa i giorni di conservazione", async () => {
            runOk([{}, {}]);
            await daoPrenotazione.purgeCestino();
            expect(db.run.mock.calls[0][1]).toContain(30);
        });
    });

    describe("Background jobs / cleanup (deleteScadute, autoAccept)", () => {
        it("autoAcceptPendingBookings marks elements older than 3 days as confermata", async () => {
            // Select older records
            db.all.mockImplementation((sql, params, cb) => cb(null, [{ id: 1 }, { id: 2 }]));
            // Update successful
            db.run.mockImplementation((sql, params, cb) => cb(null, { rowCount: 2 }));

            const result = await daoPrenotazione.autoAcceptPendingBookings();
            
            expect(result.accepted).toBe(2);
            expect(result.success).toBe(true);
            expect(db.run.mock.calls[0][0]).toContain(",?"); // Array destructuring binding logic `ID IN (?,?)`
        });
        
        it("autoAcceptPendingBookings early return if none", async () => {
            db.all.mockImplementation((sql, params, cb) => cb(null, []));
            const result = await daoPrenotazione.autoAcceptPendingBookings();
            expect(result.accepted).toBe(0);
        });

        it("deleteScadute deletes based on prior COUNT", async () => {
             db.get.mockImplementation((sql, params, cb) => cb(null, { cnt: 5 })); // before count, then after count
             
             // In source code: db.run(sql, function(err, result) {}) -> params omitted if 2 args.
             db.run.mockImplementation((...args) => {
                 const cb = args[args.length - 1]; // last argument is always callback
                 cb(null, { rowCount: 4 });
             });

             const res = await daoPrenotazione.deleteScadute();
             expect(res.success).toBe(true);
             expect(res.deleted).toBe(4);
        });

        it("checkAndUpdateScadute works", async () => {
             db.get.mockImplementation((sql, params, cb) => cb(null, { cnt: 5 }));
             db.run.mockImplementation((...args) => {
                 const cb = args[args.length - 1];
                 cb(null, { rowCount: 5 });
             });
             const res = await daoPrenotazione.checkAndUpdateScadute();
             expect(res.success).toBe(true);
             expect(res.updated).toBe(5);
        });

        it("deleteScaduteOlderThanDays works", async () => {
             db.get.mockImplementation((sql, params, cb) => cb(null, { cnt: 5 }));
             db.run.mockImplementation((...args) => {
                 const cb = args[args.length - 1];
                 cb(null, { rowCount: 5 });
             });
             const res = await daoPrenotazione.deleteScaduteOlderThanDays(10);
             expect(res.success).toBe(true);
        });
    });

    describe("checkOrarioCustom", () => {
        it("returns ok=false if exact duplicate", async () => {
             db.get.mockImplementation((sql, params, cb) => cb(null, { id: 1 }));
             const res = await daoPrenotazione.checkOrarioCustom(1, "2026-10-10", "10:00", "11:00");
             expect(res.ok).toBe(false);
             expect(res.message).toContain("esatto");
        });
        it("returns ok=false if overlap", async () => {
             db.get.mockImplementationOnce((sql, params, cb) => cb(null, null)); // first get
             db.get.mockImplementationOnce((sql, params, cb) => cb(null, { id: 1 })); // second get
             const res = await daoPrenotazione.checkOrarioCustom(1, "2026-10-10", "10:00", "11:00");
             expect(res.ok).toBe(false);
             expect(res.message).toContain("sovrappone");
        });
        it("returns ok=true if free", async () => {
             db.get.mockImplementation((sql, params, cb) => cb(null, null)); 
             const res = await daoPrenotazione.checkOrarioCustom(1, "2026-10-10", "10:00", "11:00");
             expect(res.ok).toBe(true);
        });
    });
});
