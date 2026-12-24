const fs = require("fs");
const path = require("path");

const SCRIPTS = path.join(__dirname, "../src/public/assets/scripts");
global.window = {};
eval(fs.readFileSync(path.join(SCRIPTS, "utils/esc.js"), "utf8"));

describe("escHtml", () => {
  it("rende innocuo l'HTML scritto dagli utenti", () => {
    expect(window.escHtml('<img src=x onerror="a(\'b\')">&')).toBe(
      "&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;"
    );
    expect(window.escHtml(null)).toBe("");
    expect(window.escHtml(0)).toBe("0");
  });

  it.each(["calendario.js", "GestionePrenotazione.js", "components/MiePrenotazioni.js", "components/Gestore_utenti.js"])(
    "%s non inserisce campi degli utenti senza filtro",
    (file) => {
      const codice = fs.readFileSync(path.join(SCRIPTS, file), "utf8");
      expect(codice).not.toMatch(
        />[^<`]*\$\{\s*\w+\.(note|nome|cognome|utente_nome|utente_cognome|telefono|email|tipo_attivita|squadra_nome)\s*(\}|\|\|)/
      );
    }
  );
});

it("Gestore Utenti non mette nomi dentro il codice degli onclick", () => {
  const vista = fs.readFileSync(
    path.join(__dirname, "../src/features/admin/views/Contenuti/Gestore_Utenti.ejs"),
    "utf8"
  );
  expect(vista).not.toMatch(/onclick="[^"]*<%= utente\.(nome|cognome) %>/);
});
