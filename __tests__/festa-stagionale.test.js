const { getFesta, domenicaDiPasqua, caricaFesta, COOKIE_FESTA_OFF } = require("../src/shared/utils/festa-stagionale");

// Mezzogiorno a Roma (UTC+1 d'inverno, +2 d'estate): sempre lo stesso giorno di calendario.
const roma = (iso) => new Date(`${iso}T11:00:00Z`);

describe("getFesta", () => {
  test("Natale dal 1 dicembre al 6 gennaio, con la chiave dell'anno di dicembre", () => {
    expect(getFesta(roma("2026-11-30"))).toBeNull();
    expect(getFesta(roma("2026-12-01"))).toMatchObject({ id: "natale", chiave: "natale-2026" });
    expect(getFesta(roma("2027-01-06"))).toMatchObject({ id: "natale", chiave: "natale-2026" });
    expect(getFesta(roma("2027-01-07"))).toBeNull();
  });

  test("usa la data di Roma, non quella del server", () => {
    // 30 novembre 23:30 UTC = 1 dicembre 00:30 a Roma
    expect(getFesta(new Date("2026-11-30T23:30:00Z"))).toMatchObject({ id: "natale" });
  });

  test("Pasqua calcolata ogni anno", () => {
    expect(new Date(domenicaDiPasqua(2026)).toISOString().slice(0, 10)).toBe("2026-04-05");
    expect(new Date(domenicaDiPasqua(2027)).toISOString().slice(0, 10)).toBe("2027-03-28");
    expect(new Date(domenicaDiPasqua(2030)).toISOString().slice(0, 10)).toBe("2030-04-21");
  });

  test("Pasqua dal Giovedì santo al Lunedì dell'Angelo", () => {
    expect(getFesta(roma("2027-03-24"))).toBeNull();
    expect(getFesta(roma("2027-03-25"))).toMatchObject({ id: "pasqua", chiave: "pasqua-2027" });
    expect(getFesta(roma("2027-03-29"))).toMatchObject({ id: "pasqua" });
    expect(getFesta(roma("2027-03-30"))).toBeNull();
  });

  test("tricolore solo il 25 aprile e il 2 giugno", () => {
    expect(getFesta(roma("2027-04-25"))).toMatchObject({ id: "tricolore", chiave: "tricolore-2027-4" });
    expect(getFesta(roma("2027-06-02"))).toMatchObject({ id: "tricolore", chiave: "tricolore-2027-6" });
    expect(getFesta(roma("2027-06-03"))).toBeNull();
  });

  test("Pasqua ha la precedenza se cade sul 25 aprile", () => {
    // 2038: Pasqua il 25 aprile
    expect(getFesta(roma("2038-04-25"))).toMatchObject({ id: "pasqua" });
  });
});

describe("caricaFesta", () => {
  const esegui = (path, cookies) => {
    const res = { locals: {} };
    const next = jest.fn();
    caricaFesta({ path, cookies }, res, next);
    expect(next).toHaveBeenCalled();
    return res.locals.festa;
  };

  beforeEach(() => jest.useFakeTimers().setSystemTime(roma("2026-12-16")));
  afterEach(() => jest.useRealTimers());

  test("festa attiva per default", () => {
    expect(esegui("/", {})).toMatchObject({ id: "natale", attiva: true });
  });

  test("spenta se il cookie ha la chiave di questa festa", () => {
    expect(esegui("/", { [COOKIE_FESTA_OFF]: "natale-2026" })).toMatchObject({ attiva: false });
  });

  test("il cookie di una festa passata non la spegne", () => {
    expect(esegui("/", { [COOKIE_FESTA_OFF]: "natale-2025" })).toMatchObject({ attiva: true });
  });

  test("niente feste nel pannello admin", () => {
    expect(esegui("/admin/notizie", {})).toBeNull();
  });
});
