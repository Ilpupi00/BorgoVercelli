/** Moduli delle aree di gestione (squadra, tornei): invio, errori, avviso se si esce senza salvare */
export const $ = (s, da = document) => da.querySelector(s);
export const $$ = (s, da = document) => [...da.querySelectorAll(s)];

export async function invia(url, metodo, dati) {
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

export const avvisa = (testo) => {
  const p = $(".as-avviso");
  p.textContent = testo;
  p.hidden = false;
};

/** La pagina di arrivo può differire solo per #ancora: in quel caso va ricaricata a mano */
export const vai = (url) => {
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
export const segnaSalvato = () => (daSalvare = false);
export const segnaDaSalvare = () => (daSalvare = true);

/** `raccogli[nome](form)` prepara i dati di ogni <form data-modulo="nome"> */
export function attivaModuli(raccogli) {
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
}
