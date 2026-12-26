/** Area della squadra: appello, giorni di allenamento, note, eliminazioni con conferma */
const $ = (s, da = document) => da.querySelector(s);
const $$ = (s, da = document) => [...da.querySelectorAll(s)];

async function invia(url, metodo, dati) {
  let r;
  try {
    r = await fetch(url, {
      method: metodo,
      headers: { Accept: "application/json", ...(dati && { "Content-Type": "application/json" }) },
      body: dati && JSON.stringify(dati),
      signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    throw new Error("Connessione assente. Quello che hai scritto è ancora qui: riprova.", { cause: err });
  }
  const esito = await r.json().catch(() => ({}));
  if (r.ok) return esito;
  if (r.status === 401) throw new Error("Il tuo accesso è scaduto. Entra di nuovo in un'altra scheda, poi riprova qui.");
  const primo = Array.isArray(esito.errors) && esito.errors[0];
  throw new Error((primo && (primo.msg || primo.message)) || esito.error || esito.message || "Non salvato. Riprova.");
}

const avvisa = (testo) => {
  const p = $(".as-avviso");
  p.textContent = testo;
  p.hidden = false;
};

/** La pagina di arrivo può differire solo per #ancora: in quel caso va ricaricata a mano */
const vai = (url) => {
  const arrivo = new URL(url, location.href);
  const stessa = arrivo.pathname + arrivo.search === location.pathname + location.search;
  location.href = arrivo.href;
  if (stessa) location.reload();
};

// Su telefono la scheda aperta può essere fuori dalla barra
const schede = $(".as-schede");
const aperta = $("[aria-current]", schede);
schede.scrollLeft = aperta.offsetLeft - schede.offsetLeft - (schede.clientWidth - aperta.offsetWidth) / 2;

/* ---------- Moduli ---------- */

let daSalvare = false;
addEventListener("beforeunload", (e) => daSalvare && e.preventDefault());

const raccogli = {
  appello(f) {
    const d = Object.fromEntries(["data", "ora_inizio", "ora_fine", "tipo", "titolo", "luogo", "note"].map((k) => [k, f.elements[k].value]));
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
  nota: (f) => ({ testo: f.elements.testo.value }),
};

for (const f of $$("[data-modulo]")) {
  const errore = $(".as-errore", f);
  const bottone = $("button[type=submit], button:not([type])", f);
  const sporca = () => { daSalvare = true; errore.hidden = true; };
  f.addEventListener("input", sporca);
  f.addEventListener("sporca", sporca);
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const mancante = $$(":invalid", f).find((c) => c.matches("input, textarea, select"));
    if (mancante) {
      mancante.closest("details")?.setAttribute("open", "");
      return mancante.reportValidity();
    }
    bottone.disabled = true;
    try {
      const esito = await invia(f.dataset.azione, f.dataset.metodo, raccogli[f.dataset.modulo](f));
      daSalvare = false;
      if (esito.url) vai(esito.url);
      else location.reload();
    } catch (err) {
      errore.textContent = err.message;
      errore.hidden = false;
      bottone.disabled = false;
    }
  });
}

/* ---------- Appello ---------- */

const appello = $("[data-modulo=appello]");
if (appello) {
  const righe = $$("[data-giocatore]", appello);
  const conta = () => {
    const stati = righe.map((li) => $("input:checked", li)?.value);
    righe.forEach((li, i) => {
      const cera = stati[i] === "presente" || stati[i] === "ritardo";
      li.classList.toggle("is-segnato", Boolean(stati[i]));
      $("[data-voto]", li).disabled = !cera;
      if (stati[i] && !cera) $("[data-voto]", li).value = "";
    });
    const restano = stati.filter((s) => !s).length;
    if (!righe.length) return;
    $("[data-conto=presenti]").textContent = stati.filter((s) => s === "presente" || s === "ritardo").length;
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
    righe.filter((li) => !$("input:checked", li)).forEach((li) => ($("input[value=presente]", li).checked = true));
    appello.dispatchEvent(new Event("sporca"));
    conta();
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
    daSalvare = false;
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
