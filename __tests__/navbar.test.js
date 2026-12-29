const path = require("path");
const ejs = require("ejs");
const file = path.join(__dirname, "../src/shared/views/partials/navbar.ejs");
const barra = (currentPath, dati = {}) => ejs.renderFile(file, { currentPath, isLogged: false, ...dati });

it("il menu Altro porta a badge, novità, recensioni, regolamento e contatti", async () => {
  const menu = (await barra("/homepage")).split("ui-altro-menu")[1];
  for (const via of ["/calendario", "/badge", "/changelog", "/recensioni/all", "/regolamento", "/contatti"]) expect(menu).toContain(`href="${via}"`);
});
it("si accende solo quando la pagina aperta è nel menu", async () => {
  expect(await barra("/badge")).toMatch(/ui-altro-apri active/);
  expect(await barra("/recensioni/all")).toMatch(/href="\/recensioni\/all" aria-current="page"/);
  expect(await barra("/eventi")).not.toMatch(/ui-altro-apri active/);
});
