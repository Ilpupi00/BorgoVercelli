const fs = require("fs");
const path = require("path");

// Il partial del tema va incluso una sola volta per pagina: se ripetuto, il browser
// carica più volte client-tema-switcher.js ("Identifier 'TemaSwitcher' has already been declared").
function listaEjs(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return listaEjs(p);
    return e.name.endsWith(".ejs") ? [p] : [];
  });
}

describe("theme-includes", () => {
  const views = listaEjs(path.join(__dirname, "..", "src"));

  it.each(views.map((v) => [path.relative(path.join(__dirname, ".."), v), v]))(
    "%s include il partial del tema al massimo una volta",
    (_nome, file) => {
      const testo = fs.readFileSync(file, "utf8");
      const inclusioni = testo.match(/include\(\s*['"][^'"]*partials\/theme-includes['"]\s*\)/g) || [];
      expect(inclusioni.length).toBeLessThanOrEqual(1);
    }
  );
});
