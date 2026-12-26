const cal = require("../src/shared/utils/calendario-allenamenti");

const orari = [
  { giorno: 2, ora_inizio: "18:00", ora_fine: "19:30", luogo: "Campo a 9", dal: "2026-10-01" },
  { giorno: 4, ora_inizio: "18:00", ora_fine: "19:30", luogo: null, dal: "2026-10-14" },
];
const date = (l) => l.map((s) => s.data);

describe("calendario degli allenamenti", () => {
  it("ripete i giorni tipici, anche a cavallo del cambio dell'ora", () => {
    expect(date(cal.previsti(orari, [], "2026-10-19", "2026-11-01"))).toEqual(["2026-10-20", "2026-10-22", "2026-10-27", "2026-10-29"]);
  });
  it("non inventa appelli arretrati di prima che il giorno fosse scelto", () => {
    expect(date(cal.previsti(orari, [], "2026-10-05", "2026-10-15"))).toEqual(["2026-10-06", "2026-10-13", "2026-10-15"]);
  });
  it("non ripropone un giorno già salvato, neanche con l'orario cambiato", () => {
    const s = (ora_inizio, tipo = "allenamento") => [{ data: "2026-10-20", ora_inizio, tipo }];
    expect(cal.previsti(orari, s("18:00"), "2026-10-20", "2026-10-20")).toEqual([]);
    expect(cal.previsti(orari, s("19:00"), "2026-10-20", "2026-10-20")).toEqual([]);
    expect(cal.previsti(orari, s("15:00", "partita"), "2026-10-20", "2026-10-20")).toHaveLength(1);
  });
  it("con due turni nello stesso giorno resta quello non ancora fatto", () => {
    const due = [{ ...orari[0] }, { ...orari[0], ora_inizio: "20:00", ora_fine: "21:00" }];
    const resta = (ora) => cal.previsti(due, [{ data: "2026-10-20", ora_inizio: ora, tipo: "allenamento" }], "2026-10-20", "2026-10-20").map((s) => s.ora_inizio);
    expect(resta("20:00")).toEqual(["18:00"]);
    expect(resta("18:00")).toEqual(["20:00"]);
  });
  it("stagione dal 1° luglio, mesi e date valide", () => {
    expect(cal.inizioStagione("2026-06-30")).toBe("2025-07-01");
    expect(cal.inizioStagione("2026-07-01")).toBe("2026-07-01");
    expect(cal.mese("2026-12")).toEqual({ valore: "2026-12", dal: "2026-12-01", al: "2026-12-31", prima: "2026-11", dopo: "2027-01" });
    expect(cal.dataValida("2026-02-29")).toBe(false);
    expect(cal.dataValida("2028-02-29")).toBe(true);
    expect(cal.oggi(new Date("2026-12-25T23:30:00Z"))).toBe("2026-12-26");
  });
});
