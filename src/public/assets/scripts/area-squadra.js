/** Area della squadra: appello, convocati, giorni di allenamento, note, eliminazioni con conferma */
import { $, $$, invia, avvisa, vai, segnaSalvato, attivaModuli } from "./moduli-area.js?v=1";

const raccogli = {
  appello(f) {
    const d = Object.fromEntries(["data", "ora_inizio", "ora_fine", "tipo", "titolo", "luogo", "note"].map((k) => [k, f.elements[k].value]));
    if (f.elements.evento_id) d.evento_id = Number(f.elements.evento_id.value);
    d.annullata = f.elements.annullata.checked;
    d.presenze = $$("[data-giocatore]", f).flatMap((li) => {
      const stato = $("input:checked", li)?.value;
      const voto = $("[data-voto]", li).value;
      return stato ? [{ id: Number(li.dataset.giocatore), stato, voto: voto ? Number(voto) : null, nota: $("[data-nota]", li).value }] : [];
    });
    return d;
  },
  orari: (f) => ({
    orari: $$(".as-turno", f).map((t) => ({ giorno: Number(t.closest("[data-giorno]").dataset.giorno), ...Object.fromEntries($$("[data-c]", t).map((c) => [c.dataset.c, c.value])) })),
  }),
  convocati: (f) => ({ giocatori: $$("input:checked", f).map((c) => Number(c.value)) }),
  nota: (f) => ({ testo: f.elements.testo.value }),
};

attivaModuli(raccogli);

/* ---------- Appello ---------- */

const appello = $("[data-modulo=appello]");
if (appello) {
  const righe = $$("[data-giocatore]", appello);
  // Chi non è convocato si può segnare, ma non conta tra quelli che mancano
  const attese = righe.filter((li) => !li.closest(".as-fuori"));
  const conta = () => {
    const stati = righe.map((li) => $("input:checked", li)?.value);
    righe.forEach((li, i) => {
      const cera = stati[i] === "presente" || stati[i] === "ritardo";
      li.classList.toggle("is-segnato", Boolean(stati[i]));
      $("[data-voto]", li).disabled = !cera;
      if (stati[i] && !cera) $("[data-voto]", li).value = "";
    });
    const attesi = stati.filter((s, i) => attese.includes(righe[i]));
    const restano = attesi.filter((s) => !s).length;
    if (!righe.length) return;
    $("[data-conto=presenti]").textContent = attesi.filter((s) => s === "presente" || s === "ritardo").length;
    $("[data-conto=restano]").textContent = restano ? `, ${restano} da segnare` : "";
    $("[data-tutti]").hidden = !restano;
  };
  appello.addEventListener("change", (e) => {
    if (e.target.name === "annullata") $(".as-rosa-appello").hidden = e.target.checked;
    conta();
  });
  // Un secondo tocco sullo stesso stato lo toglie
  let primaDelTocco = null;
  appello.addEventListener("pointerdown", (e) => {
    const l = e.target.closest(".as-stati label");
    primaDelTocco = l && $("input", l).checked ? $("input", l) : null;
  });
  appello.addEventListener("click", (e) => {
    if (e.target !== primaDelTocco) return;
    primaDelTocco.checked = false;
    primaDelTocco = null;
    appello.dispatchEvent(new Event("sporca"));
    conta();
  });
  $("[data-tutti]")?.addEventListener("click", () => {
    attese.filter((li) => !$("input:checked", li)).forEach((li) => ($("input[value=presente]", li).checked = true));
    appello.dispatchEvent(new Event("sporca"));
    conta();
  });
  conta();
}

/* ---------- Convocati ---------- */

const convocati = $("[data-modulo=convocati]");
if (convocati && $("[data-conto]", convocati)) {
  const caselle = $$("input[type=checkbox]", convocati);
  const scelti = () => caselle.filter((c) => c.checked);
  const conta = () => {
    $("[data-conto]", convocati).textContent = scelti().length;
    $("[data-tutti]", convocati).textContent = scelti().length === caselle.length ? "Togli tutti" : "Convoca tutti";
  };
  convocati.addEventListener("change", conta);
  $("[data-tutti]", convocati).addEventListener("click", () => {
    const tutti = scelti().length < caselle.length;
    caselle.forEach((c) => (c.checked = tutti));
    convocati.dispatchEvent(new Event("sporca"));
    conta();
  });
  $("[data-copia]", convocati).addEventListener("click", async (e) => {
    const nomi = scelti().map((c) => $(".as-chi", c.closest("label")));
    if (!nomi.length) return avvisa("Scegli prima chi convocare.");
    const elenco = nomi.map((n, i) => `${i + 1}. ${$("b", n).textContent} ${$("span", n).textContent}`.trim());
    try {
      await navigator.clipboard.writeText([convocati.dataset.titolo, convocati.dataset.quando, "", "Convocati:", ...elenco].join("\n"));
      e.target.closest("button").textContent = "Elenco copiato";
    } catch {
      avvisa("Il browser non permette di copiare. Seleziona i nomi a mano.");
    }
  });
  conta();
}

/* ---------- Giorni di allenamento ---------- */

const orari = $("[data-modulo=orari]");
orari?.addEventListener("click", (e) => {
  const aggiungi = e.target.closest("[data-aggiungi]");
  const togli = e.target.closest("[data-togli]");
  if (aggiungi) {
    const nuovo = $("template", orari).content.firstElementChild.cloneNode(true);
    // Di solito l'orario è lo stesso degli altri giorni
    const ultimo = $$(".as-turno", orari).at(-1);
    if (ultimo) $$("[data-c]", nuovo).forEach((c) => (c.value = $(`[data-c=${c.dataset.c}]`, ultimo).value));
    aggiungi.previousElementSibling.append(nuovo);
    $("input", nuovo).focus();
  }
  if (togli) {
    const giorno = togli.closest("fieldset");
    togli.closest(".as-turno").remove();
    $("[data-aggiungi]", giorno).focus();
  }
  if (aggiungi || togli) orari.dispatchEvent(new Event("sporca"));
});

/* ---------- Eliminazioni ---------- */

const finestra = $(".as-conferma");
let url = null;
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-elimina]");
  if (!b) return;
  url = b.dataset.elimina;
  $("h2", finestra).textContent = b.dataset.titolo;
  $("p", finestra).textContent = b.dataset.testo;
  $("[data-si]", finestra).textContent = b.dataset.si || "Elimina";
  finestra.showModal();
});
$("[data-no]", finestra).addEventListener("click", () => finestra.close());
$("[data-si]", finestra).addEventListener("click", async () => {
  finestra.close();
  try {
    const esito = await invia(url, "DELETE");
    segnaSalvato();
    if (esito.url) vai(esito.url);
    else location.reload();
  } catch (err) {
    avvisa(err.message);
  }
});

/* ---------- Ricerca nella rosa ---------- */

$("[data-cerca]")?.addEventListener("input", (e) => {
  const parole = e.target.value.toLowerCase().trim().split(/\s+/);
  const righe = $$(".as-rosa > li");
  righe.forEach((li) => (li.hidden = !parole.every((p) => li.dataset.testo.includes(p))));
  $("[data-vuoto]").hidden = righe.some((li) => !li.hidden);
});
