/**
 * Carrello prenotazioni (solo admin): l'admin aggiunge più fasce orarie,
 * controlla il riepilogo e le conferma tutte insieme con un solo "OK".
 * Il carrello resta in sessionStorage finché la scheda è aperta.
 */
const CHIAVE = "borgo.carrelloPrenotazioni";
const MAX = 20;

const el = (tag, attrs = {}, ...figli) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else n.setAttribute(k, v);
  }
  n.append(...figli);
  return n;
};

const icona = (nome) => el("i", { class: `bi ${nome}`, "aria-hidden": "true" });

const formatData = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

export default class CarrelloPrenotazioni {
  constructor({ nomeCampo, dopoConferma }) {
    this.nomeCampo = nomeCampo;
    this.dopoConferma = dopoConferma;
    this.items = this.leggi();
    this.render();
    this.aggiorna();
  }

  leggi() {
    try {
      const v = JSON.parse(sessionStorage.getItem(CHIAVE));
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }

  salva() {
    sessionStorage.setItem(CHIAVE, JSON.stringify(this.items));
  }

  /** Aggiunge una prenotazione; restituisce un messaggio d'errore o null. */
  aggiungi(dati) {
    const item = {
      ...dati,
      ora_inizio: String(dati.ora_inizio).slice(0, 5),
      ora_fine: String(dati.ora_fine).slice(0, 5),
    };
    if (this.items.length >= MAX) return `Il carrello può contenere al massimo ${MAX} prenotazioni.`;
    const sovrapposta = this.items.some(
      (a) =>
        a.campo_id == item.campo_id &&
        a.data_prenotazione === item.data_prenotazione &&
        a.ora_inizio < item.ora_fine &&
        item.ora_inizio < a.ora_fine
    );
    if (sovrapposta) return "Questa fascia oraria si sovrappone a una già nel carrello.";
    this.items.push(item);
    this.items.sort((a, b) =>
      `${a.data_prenotazione}${a.ora_inizio}`.localeCompare(`${b.data_prenotazione}${b.ora_inizio}`)
    );
    this.salva();
    this.aggiorna();
    this.annuncia(`Aggiunta al carrello. Prenotazioni nel carrello: ${this.items.length}.`);
    return null;
  }

  rimuovi(indice) {
    this.items.splice(indice, 1);
    this.salva();
    this.aggiorna();
  }

  render() {
    this.conteggio = el("span", { class: "cart-fab-count", text: "0" });
    this.fab = el(
      "button",
      { type: "button", class: "cart-fab btn btn-primary", "aria-haspopup": "dialog" },
      icona("bi-cart3"),
      el("span", { text: "Carrello" }),
      this.conteggio
    );
    this.fab.addEventListener("click", () => this.apri());

    this.lista = el("ul", { class: "cart-list" });
    this.vuoto = el("p", { class: "cart-empty", text: "Il carrello è vuoto: scegli campo, giorno e orario, poi premi “Aggiungi al carrello”." });
    this.errore = el("p", { class: "cart-error", role: "alert" });
    this.conferma = el("button", { type: "button", class: "btn btn-primary" }, icona("bi-check2-circle"), " Conferma tutte");
    this.conferma.addEventListener("click", () => this.invia());
    const svuota = el("button", { type: "button", class: "btn btn-soft" }, icona("bi-trash3"), " Svuota");
    svuota.addEventListener("click", () => {
      this.items = [];
      this.salva();
      this.aggiorna();
    });
    const chiudi = el("button", { type: "button", class: "btn-close", "aria-label": "Chiudi" });
    chiudi.addEventListener("click", () => this.dialog.close());

    this.dialog = el(
      "dialog",
      { class: "ui-dialog cart-dialog", "aria-labelledby": "cartTitolo" },
      el(
        "div",
        { class: "cart-head" },
        el("h2", { class: "h5", id: "cartTitolo" }, icona("bi-cart3"), " Carrello prenotazioni"),
        chiudi
      ),
      el("p", { class: "cart-hint", text: "Controlla le fasce orarie: con “Conferma tutte” vengono salvate insieme e risultano già confermate. Se una non è più libera, non viene salvata nessuna." }),
      this.vuoto,
      this.lista,
      this.errore,
      el("div", { class: "cart-actions" }, svuota, this.conferma)
    );

    this.live = el("p", { class: "visually-hidden", "aria-live": "polite" });
    document.body.append(this.fab, this.dialog, this.live);
  }

  aggiorna() {
    const n = this.items.length;
    this.conteggio.textContent = String(n);
    this.fab.setAttribute("aria-label", `Apri il carrello, ${n} prenotazioni`);
    this.fab.classList.toggle("is-empty", n === 0);
    this.vuoto.hidden = n > 0;
    this.conferma.disabled = n === 0;
    this.conferma.lastChild.textContent = n > 1 ? ` Conferma tutte (${n})` : " Conferma";
    this.errore.textContent = "";
    this.lista.replaceChildren(
      ...this.items.map((i, k) => {
        const togli = el("button", { type: "button", class: "btn btn-sm btn-soft-danger", "aria-label": "Rimuovi dal carrello" }, icona("bi-x-lg"));
        togli.addEventListener("click", () => this.rimuovi(k));
        return el(
          "li",
          { class: "cart-item" },
          el(
            "div",
            {},
            el("strong", { text: this.nomeCampo(i.campo_id) }),
            el("span", { text: `${formatData(i.data_prenotazione)} · ${i.ora_inizio}–${i.ora_fine}` })
          ),
          togli
        );
      })
    );
  }

  apri() {
    this.aggiorna();
    this.dialog.showModal();
  }

  annuncia(testo) {
    this.live.textContent = testo;
    this.fab.classList.remove("is-bump");
    void this.fab.offsetWidth;
    this.fab.classList.add("is-bump");
  }

  async invia() {
    this.conferma.disabled = true;
    this.errore.textContent = "";
    try {
      const res = await fetch("/prenotazione/prenotazioni/carrello", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ items: this.items }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        this.errore.textContent =
          body.error || (body.errors && body.errors[0] && body.errors[0].msg) || "Salvataggio non riuscito.";
        return;
      }
      const campi = [...new Set(this.items.map((i) => `${i.campo_id}|${i.data_prenotazione}`))];
      this.items = [];
      this.salva();
      this.aggiorna();
      this.dialog.close();
      this.annuncia(`${body.ids.length} prenotazioni confermate.`);
      this.dopoConferma(body.ids.length, campi);
    } catch {
      this.errore.textContent = "Errore di rete: riprova.";
    } finally {
      this.conferma.disabled = this.items.length === 0;
    }
  }
}
