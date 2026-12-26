const path = require("path");
const ejs = require("ejs");

const FILE = path.join(__dirname, "../src/shared/views/partials/mappa-campi.ejs");
const disegna = (campi, nascosti) => ejs.renderFile(FILE, { campi, nascosti });
const voce = (html, id) => html.split(`data-voce="${id}"`)[1].split('<div class="mc-voce"')[0];

describe("mappa dei campi", () => {
  test("collega agli orari solo i campi attivi nel database", async () => {
    const html = await disegna([{ id: 3, nome: "Calcio a 5" }]);
    expect(voce(html, "c5")).toContain('href="/prenotazione/campo/3"');
    expect(voce(html, "c9")).toContain("Non si prenota online");
    expect(voce(html, "c11")).toContain("Non si prenota online");
  });

  test("riconosce il numero intero, non una sua cifra", async () => {
    const html = await disegna([{ id: 8, nome: "Campo a 11" }, { id: 9, nome: "Campo 15" }, { id: 4, nome: null }]);
    expect(voce(html, "c11")).toContain('href="/prenotazione/campo/8"');
    expect(voce(html, "c5")).toContain("Non si prenota online");
  });

  test("un campo visibile ma non prenotabile invita a chiedere; uno nascosto non è in elenco", async () => {
    const html = await disegna([{ id: 1, nome: "Campo a 11", attivo: false }, { id: 3, nome: "Calcio a 5", attivo: true }], ["Campo a 9"]);
    expect(voce(html, "c11")).toContain("Non si prenota online");
    expect(voce(html, "c5")).toContain('href="/prenotazione/campo/3"');
    expect(html).not.toMatch(/"c9"/);
  });

  test("senza campi disegna comunque la mappa, con coordinate valide", async () => {
    const html = await disegna([]);
    expect(html).toContain("<svg");
    expect(html).not.toMatch(/NaN|undefined/);
    expect(html).not.toContain("/prenotazione/campo/");
  });
});
