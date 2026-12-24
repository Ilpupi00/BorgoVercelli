/**
 * Effetti del cursore sulle pagine pubbliche (stile in cursore.css).
 * Attivi solo con mouse/trackpad e senza "riduci movimento"; si spengono se l'impostazione cambia.
 */
(() => {
  "use strict";
  if (location.pathname.startsWith("/admin")) return;

  const adatto = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  const TESTO = "input:not([type='checkbox'], [type='radio'], [type='button'], [type='submit']), textarea, select, [contenteditable='true'], .ql-editor";
  const FASCIA = ".ui-page-head, .home-hero, .home-band, .home-cta, .home-teams, .soc-hero, .sq-hero";
  const SCHEDA = ".ui-card, .ui-panel, .card, .notizia-card, .event-card, .home-news-item, .home-review, .pren-card, .stat-card";

  let spegni = null;

  function accendi() {
    const controllo = new AbortController();
    const opzioni = { passive: true, signal: controllo.signal };
    const crea = (classe) => {
      const el = document.createElement("div");
      el.className = classe;
      el.setAttribute("aria-hidden", "true");
      document.body.append(el);
      return el;
    };
    const luce = crea("cur-glow");
    const mouse = { x: 0, y: 0 };
    const punto = { x: 0, y: 0 };
    let scheda = null;
    let frame = 0;
    let visto = false;

    const lasciaScheda = () => {
      scheda?.classList.remove("cur-lit");
      scheda = null;
    };

    // Il ciclo gira solo mentre la luce deve ancora raggiungere il puntatore
    const muovi = () => {
      punto.x += (mouse.x - punto.x) * 0.22;
      punto.y += (mouse.y - punto.y) * 0.22;
      luce.style.transform = `translate3d(${punto.x}px, ${punto.y}px, 0)`;
      if (scheda) {
        const r = scheda.getBoundingClientRect();
        scheda.style.setProperty("--cur-x", `${mouse.x - r.left}px`);
        scheda.style.setProperty("--cur-y", `${mouse.y - r.top}px`);
      }
      const fermo = Math.abs(mouse.x - punto.x) + Math.abs(mouse.y - punto.y) < 0.3;
      frame = fermo ? 0 : requestAnimationFrame(muovi);
    };

    // La fascia delle pagine interne è larga quanto lo schermo, ma l'elemento no: si guarda l'altezza
    const suFascia = (bersaglio) => {
      if (bersaglio.closest(".ui-nav")) return false;
      if (bersaglio.closest(FASCIA)) return true;
      const testata = document.querySelector(".ui-page-head");
      if (!testata || !bersaglio.matches("body, main")) return false;
      return mouse.y < testata.getBoundingClientRect().bottom;
    };

    document.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch" || !(e.target instanceof Element)) return;
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      if (!visto) {
        visto = true;
        Object.assign(punto, mouse);
      }
      luce.classList.toggle("is-on", suFascia(e.target));

      const nuova = e.target.closest(SCHEDA);
      if (nuova !== scheda) {
        lasciaScheda();
        scheda = nuova;
        scheda?.classList.add("cur-lit");
      }
      frame ||= requestAnimationFrame(muovi);
    }, opzioni);

    document.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch" || e.button !== 0 || !(e.target instanceof Element)) return;
      if (e.target.closest(TESTO)) return;
      const onda = crea("cur-wave");
      onda.classList.toggle("is-band", luce.classList.contains("is-on"));
      onda.style.left = `${e.clientX}px`;
      onda.style.top = `${e.clientY}px`;
      onda.addEventListener("animationend", () => onda.remove(), { once: true });
    }, opzioni);

    document.documentElement.addEventListener("pointerleave", () => {
      visto = false;
      luce.classList.remove("is-on");
      lasciaScheda();
    }, opzioni);

    return () => {
      controllo.abort();
      cancelAnimationFrame(frame);
      lasciaScheda();
      document.querySelectorAll(".cur-glow, .cur-wave").forEach((el) => el.remove());
    };
  }

  const aggiorna = () => {
    spegni?.();
    spegni = adatto.matches ? accendi() : null;
  };
  adatto.addEventListener("change", aggiorna);
  aggiorna();
})();
