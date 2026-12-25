const fs = require("fs");
const path = require("path");
const ejs = require("ejs");

const FILE = path.join(__dirname, "../src/shared/views/centro-sportivo.ejs");
const SCENA = fs.readFileSync(path.join(__dirname, "../tools/mappa-3d/main.js"), "utf8");
// I partial comuni (menu, footer, temi) hanno bisogno di tutta l'app: qui conta solo la pagina
const disegna = (campi) => ejs.render(fs.readFileSync(FILE, "utf8").replace(/<%- include\([^%]*%>/g, ""), { campi });
const voce = (html, id) => html.split(`data-voce="${id}"`)[1].split("</section>")[0];

describe("mappa del centro sportivo", () => {
  test("collega agli orari solo i campi attivi", () => {
    const html = disegna([{ id: 3, nome: "Calcio a 5" }, { id: 9, nome: "Campo 15" }]);
    expect(voce(html, "c5")).toContain('href="/prenotazione/campo/3"');
    expect(voce(html, "c9")).toContain("Non si prenota online");
    expect(voce(html, "c11")).toContain("Non si prenota online");
  });

  test("bar, segreteria e spogliatoi ci sono sempre, senza prenotazione", () => {
    const html = disegna([]);
    expect(voce(html, "tribuna")).toContain("Bar e segreteria");
    expect(voce(html, "spogliatoi")).toContain("tetto rosso");
    for (const id of ["tribuna", "spogliatoi"]) expect(voce(html, id)).not.toMatch(/prenota/i);
  });

  test("ogni luogo della pagina ha la sua inquadratura nella scena", () => {
    const luoghi = SCENA.split("const LUOGHI = {")[1].split("\n};")[0];
    const ids = [...disegna([]).matchAll(/data-voce="(\w+)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(5);
    for (const id of ids) expect(luoghi).toContain(`${id}: {`);
  });
});
