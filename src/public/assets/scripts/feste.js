/**
 * Stile delle feste: decoro nella fascia in alto e pulsante per tornare al proprio stile.
 * La festa arriva dal server (window.__BORGO_FESTA, theme-includes.ejs); spegnerla salva la
 * sua chiave nel cookie stile_festa_off, così vale fino alla festa successiva.
 */
(function () {
  "use strict";
  const festa = window.__BORGO_FESTA;
  if (!festa) return;

  const COOKIE = "stile_festa_off";
  const html = document.documentElement;

  // Decoro (neve, ovetti) dietro il contenuto della prima fascia di pagina.
  const fascia = document.querySelector(".home-hero, .soc-head, .ui-page-head");
  if (fascia) {
    const decor = document.createElement("div");
    decor.className = "festa-decor";
    decor.setAttribute("aria-hidden", "true");
    fascia.classList.add("festa-host");
    fascia.prepend(decor);
  }

  const bottone = document.createElement("button");
  bottone.type = "button";
  bottone.className = "festa-toggle";
  const icona = document.createElement("span");
  icona.className = "festa-toggle-icona";
  icona.setAttribute("aria-hidden", "true");
  icona.textContent = festa.icona;
  const testo = document.createElement("span");
  testo.className = "festa-toggle-testo";
  bottone.append(icona, testo);

  function aggiorna(attiva) {
    if (attiva) {
      html.setAttribute("data-festa", festa.id);
      testo.replaceChildren("Stile " + festa.nome + " · ", Object.assign(document.createElement("u"), { textContent: "Torna al tuo stile" }));
    } else {
      html.removeAttribute("data-festa");
      testo.textContent = "Riattiva lo stile " + festa.nome;
    }
    bottone.classList.toggle("is-spenta", !attiva);
    bottone.title = attiva ? "Torna al tuo stile" : "Riattiva lo stile " + festa.nome;
  }

  bottone.addEventListener("click", function () {
    const attiva = !html.hasAttribute("data-festa");
    const sicuro = location.protocol === "https:" ? "; Secure" : "";
    // Il cookie dura al massimo fino a fine festa: 40 giorni coprono anche il Natale intero.
    document.cookie = attiva
      ? COOKIE + "=; Max-Age=0; Path=/; SameSite=Lax" + sicuro
      : COOKIE + "=" + encodeURIComponent(festa.chiave) + "; Max-Age=" + 40 * 86400 + "; Path=/; SameSite=Lax" + sicuro;
    aggiorna(attiva);
  });

  aggiorna(festa.attiva);
  document.body.append(bottone);
})();
