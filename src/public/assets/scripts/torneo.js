/** Gestione di un torneo: squadre e sorteggio, calendario, risultati, registro degli iscritti */
import { $, $$, invia, segnaSalvato, segnaDaSalvare, attivaModuli } from "./moduli-area.js?v=1";

const numero = (c) => (c && c.value !== "" ? Number(c.value) : null);

attivaModuli({
  squadre: (f) => ({
    finaliste: Number(f.elements.finaliste.value),
    terzo_posto: f.elements.terzo_posto.checked && Number(f.elements.finaliste.value) >= 4,
    squadre: $$(".tg-squadra", f).map((li) => ({
      id: Number(li.dataset.id) || null,
      ...Object.fromEntries($$("[data-c]", li).map((c) => [c.dataset.c, c.value])),
      squadra_id: Number($("[data-c=squadra_id]", li).value) || null,
    })),
  }),
  calendario: (f) => ({
    ...Object.fromEntries(["dal", "dalle", "alle"].map((k) => [k, f.elements[k].value])),
    durata: Number(f.elements.durata.value),
    campi: f.elements.campi.value.split(",").map((c) => c.trim()).filter(Boolean),
  }),
  registro: (f) => ({ iscritti: $$("[data-id]", f).map((li) => ({ id: Number(li.dataset.id), stato: $("input:checked", li).value })) }),
});

/* ---------- Squadre e gironi ---------- */

const squadre = $("[data-modulo=squadre]");
if (squadre) {
  const elenco = $(".tg-squadre", squadre);
  const righe = () => $$(".tg-squadra", elenco);
  const campo = (li, c) => $(`[data-c=${c}]`, li);
  const nuova = () => {
    const li = $("template", squadre).content.firstElementChild.cloneNode(true);
    const ultima = righe().at(-1);
    if (ultima) campo(li, "girone").value = campo(ultima, "girone").value;
    elenco.append(li);
    return li;
  };
  const aggiorna = () => {
    const gironi = [...new Set(righe().map((li) => campo(li, "girone").value))].sort();
    const passano = Number(squadre.elements.finaliste.value);
    $("[data-conto]", squadre).textContent = righe().length;
    $("[data-gironi]", squadre).textContent = gironi.length > 1 ? ` in ${gironi.length} gironi` : " in un girone solo";
    squadre.elements.terzo_posto.disabled = passano < 4;
    const dirette = Math.floor(passano / (gironi.length || 1));
    const resto = passano % (gironi.length || 1);
    const prime = dirette === 1 ? "la prima" : `le prime ${dirette}`;
    $("[data-spiega]", squadre).textContent = !passano ? "" : [
      dirette && `Passano ${prime} di ogni girone`.replace("Passano la prima", "Passa la prima"),
      resto && `${dirette ? "più " : "Passano "}${resto === 1 ? "la migliore" : `le ${resto} migliori`} tra le escluse`,
    ].filter(Boolean).join(", ") + ".";
  };
  const sporca = () => { squadre.dispatchEvent(new Event("sporca")); aggiorna(); };

  $("[data-aggiungi]", squadre).addEventListener("click", () => { campo(nuova(), "nome").focus(); sporca(); });
  elenco.addEventListener("click", (e) => {
    const togli = e.target.closest("[data-togli]");
    if (!togli) return;
    togli.closest("li").remove();
    $("[data-aggiungi]", squadre).focus();
    sporca();
  });
  squadre.addEventListener("change", aggiorna);
  // Un elenco copiato da Excel o da un messaggio: una squadra per riga
  elenco.addEventListener("paste", (e) => {
    const nomi = e.clipboardData.getData("text").split(/\r?\n/).map((n) => n.trim().slice(0, 80)).filter(Boolean);
    if (nomi.length < 2 || !e.target.matches("[data-c=nome]")) return;
    e.preventDefault();
    const vuote = righe().filter((li) => li.contains(e.target) || !campo(li, "nome").value);
    nomi.slice(0, 32).forEach((nome) => (campo(vuote.shift() || nuova(), "nome").value = nome));
    sporca();
  });
  $("[data-sorteggia]", squadre).addEventListener("click", () => {
    const quanti = Number($("[data-quanti]", squadre).value);
    const caso = righe().map((li) => ({ li, n: Math.random(), nostra: Boolean(campo(li, "squadra_id").value) }));
    // Le nostre per prime: finiscono in gironi diversi, finché ce ne sono
    caso.sort((a, b) => b.nostra - a.nostra || a.n - b.n);
    caso.forEach(({ li }, i) => (campo(li, "girone").value = "ABCDEFGH"[i % quanti]));
    elenco.append(...caso.map((c) => c.li).sort((a, b) => campo(a, "girone").value.localeCompare(campo(b, "girone").value)));
    sporca();
  });
  aggiorna();
}

/* ---------- Risultati ---------- */

const partite = $$("[data-partita]");
const sporche = new Set();
for (const f of partite) {
  const c = f.elements;
  const bottone = $("button[type=submit]", f);
  const errore = $(".as-errore", f);
  const rigori = $(".tg-rigori", f);
  f.addEventListener("input", () => {
    sporche.add(f);
    segnaDaSalvare();
    bottone.disabled = false;
    errore.hidden = true;
    if (rigori) rigori.hidden = c.gol_casa.value === "" || c.gol_casa.value !== c.gol_ospite.value;
  });
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!f.reportValidity()) return;
    bottone.disabled = true;
    const conRigori = rigori && !rigori.hidden;
    try {
      await invia(f.dataset.partita, "PUT", {
        data: c.data.value, ora: c.ora.value, campo: c.campo.value,
        gol_casa: numero(c.gol_casa), gol_ospite: numero(c.gol_ospite),
        rigori_casa: conRigori ? numero(c.rigori_casa) : null, rigori_ospite: conRigori ? numero(c.rigori_ospite) : null,
        casa_id: numero(c.casa_id), ospite_id: numero(c.ospite_id),
      });
      sporche.delete(f);
      f.classList.toggle("is-giocata", c.gol_casa.value !== "");
      if (sporche.size) return;
      // Classifiche e tabellone si ricalcolano sul server
      segnaSalvato();
      location.reload();
    } catch (err) {
      errore.textContent = err.message;
      errore.hidden = false;
      bottone.disabled = false;
    }
  });
}

/* ---------- Iscritti ---------- */

const registro = $("[data-modulo=registro]");
if (registro) {
  const conta = () => ($("[data-conto]", registro).textContent = $$("input[value=presente]:checked", registro).length);
  registro.addEventListener("change", conta);
  conta();
}
