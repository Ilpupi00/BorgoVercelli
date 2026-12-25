const { CATEGORIE, categoriaDi, perCategoria, formazione } = require("../src/shared/utils/categorie-squadra");

const rosa = (n, ruoli = ["Portiere", "Difensore", "Centrocampista", "Attaccante"]) =>
  Array.from({ length: n }, (_, i) => ({ id: i, cognome: "C" + i, ruolo: ruoli[i % ruoli.length] }));

describe("categorie delle squadre", () => {
  test("quanti giocano in campo, portiere compreso", () => {
    expect(CATEGORIE.map((c) => [c.nome, c.inCampo])).toEqual([
      ["Primi calci", 5], ["Pulcini", 7], ["Esordienti", 9], ["Giovanissimi", 11], ["Allievi", 11], ["Juniores", 11], ["Prima squadra", 11],
    ]);
  });
  test.each([
    [{ nome: "Leoni", categoria: "Pulcini" }, "Pulcini"],
    [{ nome: "Under 19", categoria: "Allievi" }, "Allievi"],
    [{ nome: "Scuola Calcio" }, "Primi calci"],
    [{ nome: "Under 13" }, "Esordienti"],
    [{ nome: "U-15 rossi" }, "Giovanissimi"],
    [{ nome: "PRIMA SQUADRA" }, "Prima squadra"],
    [{ nome: "Leoni" }, undefined],
    [null, undefined],
  ])("%j", (squadra, attesa) => expect((categoriaDi(squadra) || {}).nome).toBe(attesa));

  test("ordine dalla scuola calcio alla prima squadra, le altre in fondo", () => {
    const nomi = ["Leoni", "Prima squadra", "Under 13", "Primi calci"].map((nome) => ({ nome }));
    expect(perCategoria(nomi).map((s) => s.nome)).toEqual(["Primi calci", "Under 13", "Prima squadra", "Leoni"]);
  });
});

describe("formazione", () => {
  test.each([5, 7, 9, 11])("in %i, un solo portiere, nessuno due volte, il resto in panchina", (n) => {
    const { campo, panchina } = formazione(rosa(24), n);
    expect(campo).toHaveLength(n);
    expect(campo.filter((v) => v.ruolo === 0)).toHaveLength(1);
    expect(new Set([...campo, ...panchina].map((v) => v.g.id)).size).toBe(24);
    campo.forEach((v) => { expect(v.x).toBeGreaterThan(5); expect(v.x).toBeLessThan(95); });
  });
  test("non sono sempre gli stessi", () => {
    const viste = new Set(Array.from({ length: 30 }, () => formazione(rosa(24), 11).campo.map((v) => v.g.id).sort().join()));
    expect(viste.size).toBeGreaterThan(1);
  });
  test("senza ruoli il campo si riempie lo stesso, con pochi giocatori non si rompe", () => {
    expect(formazione(rosa(10, [null]), 7).campo).toHaveLength(7);
    expect(formazione(rosa(3), 11).campo).toHaveLength(3);
    expect(formazione([], 5).campo).toEqual([]);
  });
});
