const { classifica, giornate, tabellone, programma, componi } = require("../src/shared/utils/torneo");

const sq = (id, girone = "A", nome = `S${String(id).padStart(2, "0")}`) => ({ id, nome, girone });
const gara = (casa_id, ospite_id, gol_casa = null, gol_ospite = null, numero = casa_id * 100 + ospite_id) => ({ id: numero, fase: "girone", numero, casa_id, ospite_id, gol_casa, gol_ospite });
const torneo = (gironi, per) => gironi.split("").flatMap((g, i) => Array.from({ length: per }, (_, k) => sq(i * per + k + 1, g)));
const orari = { dal: "2026-06-06", dalle: "09:00", alle: "19:00", durata: 30, campi: ["Uno", "Due"] };

describe("classifica", () => {
  it("punti, poi scontro diretto, poi differenza reti", () => {
    // 1 e 2 a pari punti: 2 ha più differenza reti ma ha perso con 1
    const r = classifica([sq(1), sq(2), sq(3)], [gara(1, 2, 1, 0), gara(2, 3, 9, 0), gara(3, 1, 1, 0)]);
    expect(r.map((x) => x.punti)).toEqual([3, 3, 3]);
    expect(r.map((x) => x.squadra.id)).toEqual([2, 1, 3]);
    const due = classifica([sq(1), sq(2), sq(3), sq(4)], [gara(1, 2, 1, 0), gara(2, 3, 9, 0), gara(1, 4, 0, 1)]);
    expect(due.map((x) => x.squadra.id).indexOf(1)).toBeLessThan(due.map((x) => x.squadra.id).indexOf(2));
  });
  it("segna chi è pari su tutto", () => {
    const r = classifica([sq(1), sq(2)], [gara(1, 2, 1, 1)]);
    expect(r.every((x) => x.incerta)).toBe(true);
    expect(classifica([sq(1), sq(2)], []).some((x) => x.incerta)).toBe(false);
  });
});

describe("calendario", () => {
  it.each([2, 3, 4, 5, 8])("%i squadre: tutti contro tutti una volta sola", (n) => {
    const g = giornate(Array.from({ length: n }, (_, i) => i));
    const coppie = g.flat().map((c) => [...c].sort((a, b) => a - b).join("-"));
    expect(new Set(coppie).size).toBe((n * (n - 1)) / 2);
    expect(coppie).toHaveLength((n * (n - 1)) / 2);
    g.forEach((x) => expect(new Set(x.flat()).size).toBe(x.length * 2));
  });
  it("nessuna squadra gioca due partite insieme e nessun campo è doppio", () => {
    const p = programma({ squadre: torneo("ABC", 5), finaliste: 8, terzo_posto: true, ...orari });
    expect(p.filter((x) => x.fase === "girone")).toHaveLength(30);
    const turni = new Map();
    p.forEach((x) => { const k = `${x.data} ${x.ora}`; turni.set(k, [...(turni.get(k) || []), x]); });
    for (const t of turni.values()) {
      const chi = t.filter((x) => x.fase === "girone").flatMap((x) => [x.casa_id, x.ospite_id]);
      expect(new Set(chi).size).toBe(chi.length);
      expect(new Set(t.map((x) => x.campo)).size).toBe(t.length);
    }
    const ultima = p.at(-1);
    expect(ultima.fase).toBe("finale");
    expect(p.every((x) => x.ora >= "09:00" && x.ora < "19:00")).toBe(true);
  });
  it("se non ci sta passa al giorno dopo; senza spazio lo dice", () => {
    const p = programma({ squadre: torneo("A", 5), finaliste: 0, ...orari, alle: "10:00", campi: ["Uno"] });
    expect(new Set(p.map((x) => x.data)).size).toBe(5);
    expect(() => programma({ squadre: torneo("A", 3), finaliste: 0, ...orari, alle: "09:10" })).toThrow(/nemmeno una partita/);
  });
});

describe("tabellone", () => {
  it.each([[["A"], 4], [["A", "B"], 4], [["A", "B", "C", "D"], 8], [["A", "B", "C"], 8], [["A", "B", "C", "D", "E"], 16], [["A", "B", "C", "D", "E", "F"], 16], [["A", "B", "C", "D", "E", "F"], 8], [["A", "B", "C", "D", "E", "F", "G", "H"], 16]])("%j a %i: ogni posto una volta, mai stesso girone al primo turno", (lettere, n) => {
    const t = tabellone(lettere, n, true);
    const primo = t.slice(0, n / 2).flatMap((p) => [p.da_casa, p.da_ospite]);
    expect(new Set(primo).size).toBe(n);
    if (lettere.length > 1) t.slice(0, n / 2).filter((p) => !/M/.test(p.da_casa + p.da_ospite)).forEach((p) => expect(p.da_casa.slice(-1)).not.toBe(p.da_ospite.slice(-1)));
    expect(t.filter((p) => p.fase === "finale")).toHaveLength(1);
  });
});

describe("dal girone al campione", () => {
  const squadre = torneo("AB", 3);
  const base = { squadre, finaliste: 4, terzo_posto: true };
  const partite = programma({ ...base, ...orari }).map((p, i) => ({ id: i + 1, gol_casa: null, gol_ospite: null, ...p }));
  // Vince sempre l'id più basso
  const giocati = partite.map((p) => (p.fase === "girone" ? { ...p, gol_casa: p.casa_id < p.ospite_id ? 2 : 0, gol_ospite: p.casa_id < p.ospite_id ? 0 : 2 } : p));
  it("prima dei risultati mostra da dove arrivano le squadre", () => {
    const c = componi({ ...base, partite });
    const semi = c.finali.find((f) => f.fase === "semifinale").partite;
    expect(semi[0]).toMatchObject({ casa: null, nomeCasa: "Prima girone A", nomeOspite: "Seconda girone B" });
    expect(c.finali.at(-1).partite[0].nomeCasa).toBe("Vincente semifinale 1");
    expect(c.daRifare).toBe(false);
  });
  it("porta avanti i vincenti, anche ai rigori, e i perdenti al terzo posto", () => {
    const semi = giocati.map((p) => (p.fase === "semifinale" ? { ...p, gol_casa: 1, gol_ospite: 1, rigori_casa: p.numero === 1 ? 4 : 2, rigori_ospite: 3 } : p));
    const c = componi({ ...base, partite: semi });
    const di = (fase) => c.finali.find((f) => f.fase === fase).partite[0];
    const [s1, s2] = c.finali.find((f) => f.fase === "semifinale").partite;
    expect([di("finale").casa, di("finale").ospite]).toEqual([s1.casa, s2.ospite]);
    expect([di("terzo").casa, di("terzo").ospite]).toEqual([s1.ospite, s2.casa]);
    expect(c.campione).toBeNull();
    const fine = componi({ ...base, partite: semi.map((p) => (p.fase === "finale" ? { ...p, gol_casa: 0, gol_ospite: 1 } : p)) });
    expect(fine.campione).toBe(s2.ospite);
  });
  it("a parità completa non sceglie da sola: decide la società", () => {
    const pari = partite.map((p) => (p.fase === "girone" ? { ...p, gol_casa: 0, gol_ospite: 0 } : p));
    const c = componi({ ...base, partite: pari });
    expect(c.inParita).toEqual(["A", "B"]);
    expect(c.finali[0].partite[0].casa).toBeNull();
    const amano = componi({ ...base, partite: pari.map((p) => (p.fase === "semifinale" && p.numero === 1 ? { ...p, casa_id: 2 } : p)) });
    expect(amano.finali[0].partite[0].casa.id).toBe(2);
  });
  it("avvisa se le squadre sono cambiate dopo il calendario", () => {
    expect(componi({ ...base, squadre: [...squadre, sq(9)], partite }).daRifare).toBe(true);
    expect(componi({ ...base, finaliste: 2, partite }).daRifare).toBe(true);
  });
});
