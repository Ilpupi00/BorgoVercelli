/**
 * "Prima modifico, poi salvo" per le sezioni admin.
 * Eliminazioni e cambi di stato non partono subito: finiscono in una coda,
 * la riga resta evidenziata e una barra in basso permette di salvarle tutte
 * (dopo una conferma con il riepilogo) o di annullarle.
 *
 *   ModificheAdmin.accoda({ chiave, etichetta, url, metodo, body, riga, tipo, annulla })
 *   tipo: "elimina" | "modifica" (solo per lo stile della riga)
 *   annulla: funzione facoltativa che rimette la riga com'era se si annulla tutto
 *   ModificheAdmin.rimuovi(chiave) toglie una voce (es. secondo clic sullo stesso pulsante)
 */
(function () {
  "use strict";

  const coda = new Map();
  let barra, conteggio, dialog, listaDialog, esito, salvaBtn;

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

  function crea() {
    if (barra) return;
    conteggio = el("strong");
    const annulla = el("button", { type: "button", class: "btn btn-soft" }, icona("bi-arrow-counterclockwise"), " Annulla");
    salvaBtn = el("button", { type: "button", class: "btn btn-primary" }, icona("bi-check2-circle"), " Salva modifiche");
    annulla.addEventListener("click", annullaTutto);
    salvaBtn.addEventListener("click", apriConferma);
    barra = el(
      "div",
      { class: "mod-bar", role: "region", "aria-label": "Modifiche non salvate", hidden: "" },
      el("p", {}, icona("bi-pencil-square"), " ", conteggio),
      el("div", { class: "mod-bar-actions" }, annulla, salvaBtn)
    );

    listaDialog = el("ul", { class: "mod-dialog-list" });
    esito = el("p", { class: "mod-dialog-error", role: "alert" });
    const conferma = el("button", { type: "button", class: "btn btn-primary" }, "Salva");
    const indietro = el("button", { type: "button", class: "btn btn-soft" }, "Torna indietro");
    conferma.addEventListener("click", () => salva(conferma));
    indietro.addEventListener("click", () => dialog.close());
    dialog = el(
      "dialog",
      { class: "ui-dialog mod-dialog", "aria-labelledby": "modDialogTitolo" },
      el("h2", { class: "h5", id: "modDialogTitolo", text: "Salvare queste modifiche?" }),
      el("p", { class: "text-muted", text: "Vengono applicate nell'ordine in cui le hai fatte. Le eliminazioni delle prenotazioni finiscono nel cestino; le altre non si possono annullare." }),
      listaDialog,
      esito,
      el("div", { class: "mod-dialog-actions" }, indietro, conferma)
    );
    document.body.append(barra, dialog);

    window.addEventListener("beforeunload", (e) => {
      if (coda.size > 0) {
        e.preventDefault();
        e.returnValue = "";
      }
    });
  }

  function aggiornaBarra() {
    crea();
    const n = coda.size;
    barra.hidden = n === 0;
    document.body.classList.toggle("has-mod-bar", n > 0);
    conteggio.textContent = n === 1 ? "1 modifica non salvata" : `${n} modifiche non salvate`;
    salvaBtn.lastChild.textContent = ` Salva modifiche (${n})`;
  }

  const elenco = (riga) => (!riga ? [] : riga instanceof Element ? [riga] : [...riga].filter(Boolean));

  function segnaRiga(righe, voce) {
    elenco(righe).forEach((riga) => segnaUna(riga, voce));
  }

  function pulisciRiga(righe) {
    elenco(righe).forEach(pulisciUna);
  }

  function segnaUna(riga, voce) {
    riga.classList.add("mod-pending", voce.tipo === "elimina" ? "mod-pending-delete" : "mod-pending-edit");
    riga.setAttribute("data-mod-etichetta", voce.tipo === "elimina" ? "Da eliminare" : "Da salvare");
  }

  function pulisciUna(riga) {
    riga.classList.remove("mod-pending", "mod-pending-delete", "mod-pending-edit");
    riga.removeAttribute("data-mod-etichetta");
  }

  function accoda(voce) {
    const chiave = voce.chiave || `${voce.metodo} ${voce.url}`;
    const precedente = coda.get(chiave);
    if (precedente) pulisciRiga(precedente.riga);
    coda.set(chiave, { metodo: "POST", tipo: "modifica", ...voce });
    segnaRiga(voce.riga, voce);
    aggiornaBarra();
    notifica(voce.tipo === "elimina" ? "Segnata da eliminare: premi Salva modifiche per confermare." : "Modifica in sospeso: premi Salva modifiche per confermare.");
  }

  /** Toglie una voce dalla coda (es. l'utente ripremi il pulsante). */
  function rimuovi(chiave) {
    const voce = coda.get(chiave);
    if (!voce) return false;
    pulisciRiga(voce.riga);
    coda.delete(chiave);
    aggiornaBarra();
    return true;
  }

  const inCoda = (chiave) => coda.has(chiave);

  function annullaTutto() {
    coda.forEach((v) => {
      pulisciRiga(v.riga);
      if (typeof v.annulla === "function") v.annulla();
    });
    coda.clear();
    aggiornaBarra();
    notifica("Modifiche annullate.");
  }

  function apriConferma() {
    listaDialog.replaceChildren(
      ...[...coda.values()].map((v) =>
        el("li", { class: v.tipo === "elimina" ? "is-delete" : "" }, icona(v.tipo === "elimina" ? "bi-trash3" : "bi-pencil"), " ", el("span", { text: v.etichetta }))
      )
    );
    esito.textContent = "";
    dialog.showModal();
  }

  async function salva(btn) {
    btn.disabled = true;
    const falliti = [];
    for (const [chiave, v] of coda) {
      try {
        const opzioni = { method: v.metodo, headers: { Accept: "application/json" } };
        if (v.body !== undefined) {
          opzioni.headers["Content-Type"] = "application/json";
          opzioni.body = JSON.stringify(v.body);
        }
        const res = await fetch(v.url, opzioni);
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          falliti.push(`${v.etichetta}: ${j.error || j.message || `errore ${res.status}`}`);
          continue;
        }
        coda.delete(chiave);
      } catch {
        falliti.push(`${v.etichetta}: errore di rete`);
      }
    }
    btn.disabled = false;
    if (falliti.length) {
      esito.textContent = `Non salvate: ${falliti.join(" · ")}`;
      aggiornaBarra();
      if (coda.size === 0) setTimeout(() => location.reload(), 1500);
      return;
    }
    coda.clear();
    location.reload();
  }

  function notifica(msg) {
    const toast = window.AdminGlobal && window.AdminGlobal.ToastManager;
    if (toast && typeof toast.show === "function") toast.show(msg, { type: "info" });
  }

  window.ModificheAdmin = { accoda, rimuovi, inCoda, annullaTutto };
})();
