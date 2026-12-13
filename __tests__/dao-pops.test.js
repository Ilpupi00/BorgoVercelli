const dao = require("../src/features/admin/services/dao-pops");
const sqlite = require("../src/core/config/database");

jest.mock("../src/core/config/database", () => ({
  run: jest.fn(),
  get: jest.fn(),
  all: jest.fn()
}));

describe("DAO Pops", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("getAllPops", async () => {
    sqlite.all.mockImplementation((sql, cb) => cb(null, [{ id: 1 }]));
    await expect(dao.getAllPops()).resolves.toHaveLength(1);
    sqlite.all.mockImplementation((sql, cb) => cb(new Error("err")));
    await expect(dao.getAllPops()).rejects.toEqual({ error: "Errore nel recupero dei POPS: err" });
  });

  describe("getPopsAttivi", () => {
    // Il risultato dipende dalla data di oggi: la fissiamo per rendere il test stabile
    const attiviIl = async (data, rows) => {
      jest.useFakeTimers({ now: data });
      sqlite.all.mockImplementation((sql, cb) => cb(null, rows));
      const attivi = await dao.getPopsAttivi();
      return attivi.map((p) => p.id);
    };
    afterEach(() => jest.useRealTimers());

    const estate = { id: 3, tipo: "default", mese_inizio: 6, giorno_inizio: 1, mese_fine: 8, giorno_fine: 31, attivo: true };
    const feste = { id: 4, tipo: "default", mese_inizio: 12, giorno_inizio: 8, mese_fine: 1, giorno_fine: 6, attivo: true };

    it("include default e custom attivi nella data corrente", async () => {
      const oggi = new Date(2026, 6, 15); // 15 luglio
      const ids = await attiviIl(oggi, [
        { id: 1, tipo: "default", mese_inizio: 1, giorno_inizio: 1, mese_fine: 12, giorno_fine: 31, attivo: true },
        { id: 2, tipo: "custom", data_inizio: new Date(oggi.getTime() - 86400000), data_fine: new Date(oggi.getTime() + 86400000), attivo: true },
        estate,
      ]);
      expect(ids).toEqual([1, 2, 3]);
    });

    it("esclude un default fuori dal suo periodo", async () => {
      expect(await attiviIl(new Date(2026, 11, 13), [estate])).toEqual([]);
    });

    it.each([
      ["prima del periodo", new Date(2026, 11, 7), []],
      ["a dicembre", new Date(2026, 11, 20), [4]],
      ["a gennaio", new Date(2027, 0, 3), [4]],
      ["ultimo giorno", new Date(2027, 0, 6, 18), [4]],
      ["dopo il periodo", new Date(2027, 0, 7), []],
    ])("default a cavallo d'anno (8/12 → 6/1): %s", async (_, data, atteso) => {
      expect(await attiviIl(data, [feste])).toEqual(atteso);
    });

    it("propaga l'errore del DB", async () => {
      sqlite.all.mockImplementation((sql, cb) => cb(new Error("err")));
      await expect(dao.getPopsAttivi()).rejects.toEqual({ error: "Errore nel recupero POPS attivi: err" });
    });
  });

  it("createPop", async () => {
    sqlite.run.mockImplementation(function(sql, params, cb) { cb.call(null, null, { rows: [{ id: 1 }] }) });
    await expect(dao.createPop({ titolo: "A" })).resolves.toEqual({ success: true, id: 1 });
    sqlite.run.mockImplementation(function(sql, params, cb) { cb(new Error("err")) });
    await expect(dao.createPop({ titolo: "A" })).rejects.toEqual({ error: "Errore nella creazione del POP: err" });
  });

  it("updatePop", async () => {
    sqlite.get.mockImplementation((sql, params, cb) => cb(null, { is_system: false }));
    sqlite.run.mockImplementation(function(sql, params, cb) { cb.call(null, null, { rowCount: 1 }) });
    await expect(dao.updatePop(1, { titolo: "B" })).resolves.toEqual({ success: true, changes: 1 });

    sqlite.get.mockImplementation((sql, params, cb) => cb(null, null));
    await expect(dao.updatePop(1, {})).rejects.toEqual({ error: "POP non trovato" });

    sqlite.get.mockImplementation((sql, params, cb) => cb(null, { is_system: true }));
    await expect(dao.updatePop(1, {})).rejects.toEqual({ error: "I POPS di sistema non sono modificabili" });

    sqlite.get.mockImplementation((sql, params, cb) => cb(new Error("err")));
    await expect(dao.updatePop(1, {})).rejects.toEqual({ error: "Errore verifica POP: err" });

    sqlite.get.mockImplementation((sql, params, cb) => cb(null, { is_system: false }));
    sqlite.run.mockImplementation((sql, params, cb) => cb(new Error("err")));
    await expect(dao.updatePop(1, {})).rejects.toEqual({ error: "Errore nell'aggiornamento del POP: err" });
  });

  it("deletePop", async () => {
    sqlite.get.mockImplementation((sql, params, cb) => cb(null, { is_system: false }));
    sqlite.run.mockImplementation(function(sql, params, cb) { cb.call(null, null, { rowCount: 1 }) });
    await expect(dao.deletePop(1)).resolves.toEqual({ success: true, deleted: 1 });

    sqlite.get.mockImplementation((sql, params, cb) => cb(null, null));
    await expect(dao.deletePop(1)).rejects.toEqual({ error: "POP non trovato" });

    sqlite.get.mockImplementation((sql, params, cb) => cb(null, { is_system: true }));
    await expect(dao.deletePop(1)).rejects.toEqual({ error: "I POPS di sistema non possono essere eliminati" });

    sqlite.get.mockImplementation((sql, params, cb) => cb(new Error("err")));
    await expect(dao.deletePop(1)).rejects.toEqual({ error: "Errore verifica POP: err" });

    sqlite.get.mockImplementation((sql, params, cb) => cb(null, { is_system: false }));
    sqlite.run.mockImplementation((sql, params, cb) => cb(new Error("err")));
    await expect(dao.deletePop(1)).rejects.toEqual({ error: "Errore nell'eliminazione del POP: err" });
  });

  it("togglePop", async () => {
    sqlite.run.mockImplementation(function(sql, params, cb) { cb.call(null, null, { rows: [{ attivo: true }] }) });
    await expect(dao.togglePop(1)).resolves.toEqual({ success: true, attivo: true });

    sqlite.run.mockImplementation(function(sql, params, cb) { cb(new Error("err")) });
    await expect(dao.togglePop(1)).rejects.toEqual({ error: "Errore nel toggle del POP: err" });
  });
});
