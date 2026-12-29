/** Calendario dei campi: dettaglio di un orario, e modulo con le parti da scegliere sul disegno */
const $ = (s, da = document) => da.querySelector(s);
const $$ = (s, da = document) => [...da.querySelectorAll(s)];

async function chiedi(url, metodo = "GET", dati) {
  let r;
  try {
    r = await fetch(url, {
      method: metodo,
      headers: { Accept: "application/json", ...(dati && { "Content-Type": "application/json" }) },
      body: dati && JSON.stringify(dati),
      signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    throw new Error("Connessione assente. Riprova.", { cause: err });
  }
  const esito = await r.json().catch(() => ({}));
  if (r.ok) return esito;
  if (r.status === 401) throw new Error("Il tuo accesso è scaduto. Entra di nuovo in un'altra scheda, poi riprova qui.");
  throw Object.assign(new Error(esito.errors?.[0]?.msg || esito.errors?.[0]?.message || esito.error || "Non ha funzionato. Riprova."), { restano: esito.restano });
}
const mostraErrore = (dove, testo) => {
  dove.textContent = testo;
  dove.hidden = !testo;
};

/* ---------- Dettaglio ---------- */

const finestra = $(".cc-dettaglio");
if (finestra) {
  const errore = $(".cc-errore", finestra);
  let id;
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button.cc-blocco");
    if (!b) return;
    id = b.dataset.id;
    $("h2", finestra).textContent = b.dataset.squadra;
    $("p[data-ora]", finestra).textContent = b.dataset.ora;
    $("p[data-dove]", finestra).textContent = b.dataset.dove;
    $("[data-gestione]", finestra).hidden = !("mia" in b.dataset);
    $("[data-libera='?dopo=1']", finestra).hidden = !("serie" in b.dataset);
    $("[data-modifica]", finestra).href = `/campi/occupazioni/${id}/modifica`;
    mostraErrore(errore, "");
    finestra.showModal();
  });
  $("[data-chiudi]", finestra).addEventListener("click", () => finestra.close());
  for (const b of $$("[data-libera]", finestra))
    b.addEventListener("click", async () => {
      b.disabled = true;
      try {
        await chiedi(`/campi/occupazioni/${id}${b.dataset.libera}`, "DELETE");
        location.reload();
      } catch (err) {
        mostraErrore(errore, err.message);
        b.disabled = false;
      }
    });
}

/* ---------- Modulo ---------- */

const modulo = $(".cc-modulo");
if (modulo) {
  const c = modulo.elements;
  const errore = $(".cc-errore", modulo);
  const salta = $("[data-salta]", modulo);
  const invia = $("[type=submit]", modulo);
  const stato = $(".cc-stato", modulo);
  const disegno = () => $(`[data-campo="${c.campo_id.value}"]`, modulo);
  const parti = () => $$("input:checked:not(:disabled)", disegno()).map((i) => Number(i.value));
  let impegni = [];
  let letta = null;

  const aggiorna = () => {
    for (const d of $$("[data-campo]", modulo)) d.hidden = d !== disegno();
    const presi = impegni.filter((i) => String(i.campo) === c.campo_id.value && String(i.id) !== modulo.dataset.id && i.da < c.ora_fine.value && c.ora_inizio.value < i.a);
    const caselle = $$("input", disegno());
    for (const casella of caselle) {
      const chi = presi.find((i) => i.parti & (1 << (casella.value - 1)));
      casella.disabled = Boolean(chi);
      $("small", casella.parentElement).textContent = chi ? `${chi.chi}, ${chi.da} - ${chi.a}` : "Libero";
    }
    const libere = caselle.filter((i) => !i.disabled).length;
    const tutto = $("[data-tutto]", disegno());
    if (tutto) tutto.hidden = libere < caselle.length || parti().length === caselle.length;
    stato.textContent = !libere ? "In questo orario il campo è tutto occupato: prova un altro orario o un altro campo." : "";
  };

  const leggi = async () => {
    const data = c.data.value;
    if (!data || data === letta) return aggiorna();
    letta = data;
    try {
      const nuovi = await chiedi(`/campi/stato?data=${encodeURIComponent(data)}`);
      if (letta !== data) return; // nel frattempo è stato scelto un altro giorno
      impegni = nuovi;
      aggiorna();
    } catch {
      letta = null;
      impegni = [];
      aggiorna();
      stato.textContent = "Non riesco a leggere gli orari occupati. Puoi provare lo stesso: se il campo è preso te lo dico.";
    }
  };

  modulo.addEventListener("input", (e) => {
    mostraErrore(errore, "");
    salta.hidden = true;
    if (e.target.name === "ripeti") $("[data-al]", modulo).hidden = !c.ripeti.value;
    leggi();
  });
  modulo.addEventListener("click", (e) => {
    if (!e.target.closest("[data-tutto]")) return;
    $$("input", disegno()).forEach((i) => (i.checked = true));
    aggiorna();
  });

  const manda = async (anche = {}) => {
    const mancante = $$("input, select", modulo).find((i) => !i.closest("[hidden]") && !i.checkValidity());
    if (mancante) return mancante.reportValidity();
    if (!parti().length) return mostraErrore(errore, "Tocca sul disegno la parte di campo che ti serve.");
    invia.disabled = salta.disabled = true;
    try {
      const esito = await chiedi(modulo.dataset.azione, modulo.dataset.metodo, {
        squadra_id: c.squadra_id.value, campo_id: c.campo_id.value, data: c.data.value, ora_inizio: c.ora_inizio.value, ora_fine: c.ora_fine.value,
        parti: parti(), ...(c.ripeti?.value && { al: c.al.value }), ...anche,
      });
      location.href = esito.url;
    } catch (err) {
      mostraErrore(errore, err.message);
      salta.hidden = !err.restano;
      salta.textContent = err.restano === 1 ? "Prenota l'unica settimana libera" : `Prenota le altre ${err.restano} settimane`;
      invia.disabled = salta.disabled = false;
      letta = null;
      leggi();
    }
  };
  modulo.addEventListener("submit", (e) => {
    e.preventDefault();
    manda();
  });
  salta.addEventListener("click", () => manda({ salta: true }));
  leggi();
}
