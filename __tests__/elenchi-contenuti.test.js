/** Le pagine di eventi, notizie, galleria e squadre si disegnano con dati pieni, vuoti e ostili */
const ejs = require("ejs");
const path = require("path");
const { pulisciHtml, testoSemplice } = require("../src/shared/utils/html-sicuro");
const categorie = require("../src/shared/utils/categorie-squadra");

const V = path.join(__dirname, "../src/features");
const viste = [path.join(__dirname, "../src/shared/views"), path.join(V, "admin/views")];
const disegna = async (file, dati) => {
  const html = await ejs.renderFile(path.join(V, file), {
    user: null, currentUser: null, isLoggedIn: false, isLogged: false, currentPath: "/", errorMessage: null, imageUrl: null,
    pulisciHtml, testoSemplice, ...categorie, asd: {}, ...dati,
  }, { views: viste });
  return html.slice(html.indexOf("<main"), html.indexOf("</main>"));
};
const CATTIVO = '<img src=x onerror="alert(1)">';
const traGiorni = (g) => new Date(Date.now() + g * 864e5).toISOString();

describe("gestione admin", () => {
  const eventi = [
    { id: 1, titolo: "Passato", data_inizio: traGiorni(-9), pubblicato: true, autore_id: 1 },
    { id: 2, titolo: "Lontano", data_inizio: traGiorni(30), pubblicato: true, autore_id: 1 },
    { id: 3, titolo: CATTIVO, data_inizio: traGiorni(3), pubblicato: false, autore_id: 1 },
  ];
  test("prima i prossimi eventi, dal più vicino, poi i passati", async () => {
    const html = await disegna("admin/views/Contenuti/Gestione_Eventi.ejs", { user: { id: 1, tipo_utente_id: 1 }, eventi, documenti: { 2: 1 } });
    expect([...html.matchAll(/data-id="(\d+)"/g)].map((m) => m[1])).toEqual(["3", "2", "1"]);
    expect(html).toContain("1 documento");
    expect(html).not.toContain(CATTIVO);
  });
  test("il dirigente modifica solo le sue notizie e non elimina", async () => {
    const notizie = [4, 9].map((autore_id, i) => ({ id: i + 1, titolo: "N" + i, pubblicata: true, autore_id, created_at: traGiorni(-1) }));
    const html = await disegna("admin/views/Contenuti/Gestione_Notizie.ejs", { user: { id: 4, tipo_utente_id: 4 }, notizie });
    expect(html).toContain("/notizie/edit/1");
    expect(html).not.toContain("/notizie/edit/2");
    expect(html).not.toMatch(/data-azione="(elimina|duplica|evidenza)"/);
  });
});

describe("pagine pubbliche", () => {
  test("eventi: i passati a parte, il testo senza tag", async () => {
    const html = await disegna("eventi/views/eventi.ejs", { eventi: [
      { id: 1, titolo: CATTIVO, descrizione: "<p>Uno <b>due</b>, tre</p>", data_inizio: traGiorni(2), pubblicato: true },
      { id: 2, titolo: "Vecchio", data_inizio: traGiorni(-20), pubblicato: true },
    ] });
    expect(html).toContain("Uno due, tre");
    expect(html).not.toContain(CATTIVO);
    expect(html.indexOf("Già passati")).toBeLessThan(html.indexOf("Vecchio"));
  });
  test("squadre: maglie in campo solo con abbastanza giocatori, niente email dello staff", async () => {
    const squadra = { id: 1, nome: "Prima", Anno: 2026, dirigenti: [{ nome: "Dino", cognome: "Prova", ruolo: "allenatore", email: "dino@esempio.test" }] };
    const g = (i) => ({ id: i, nome: "N", cognome: "C" + i, ruolo: ["Portiere", "Difensore", "Attaccante"][i % 3], numero_maglia: i + 1 });
    const con = (n) => disegna("squadre/views/squadre.ejs", { squadre: [squadra], squadra, giocatori: Array.from({ length: n }, (_, i) => g(i)) });
    expect(await con(9)).toContain("sq-prato");
    expect(await con(2)).not.toContain("sq-prato");
    expect(await con(9)).not.toContain("dino@esempio.test");
  });
  test("tutte reggono senza dati", async () => {
    expect(await disegna("eventi/views/eventi.ejs", { eventi: [] })).toContain("Non ci sono eventi in programma");
    expect(await disegna("notizie/views/notizie.ejs", { notizie: [] })).toContain("Non ci sono ancora notizie");
    expect(await disegna("galleria/views/galleria.ejs", { immagini: [] })).toContain("Non ci sono ancora foto");
    expect(await disegna("squadre/views/squadre.ejs", { squadre: [], squadra: null, giocatori: [] })).toContain("Non ci sono ancora squadre");
  });
});
