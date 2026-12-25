/**
 * Pallone che segue lo scroll e passa per le tappe della pagina.
 * [data-pallone] è la scena (con dentro partials/pallone.ejs), [data-tappa] i punti toccati.
 * Quando il pallone arriva, la tappa prende .toccata. Senza script o con "riduci movimento"
 * tutto resta fermo e completo (scene.css).
 */
(() => {
  "use strict";
  const ridotto = matchMedia("(prefers-reduced-motion: reduce)");
  const LINEA = 0.55; // altezza dello schermo a cui sta il pallone
  const tra = (v, min, max) => Math.min(max, Math.max(min, v));

  document.querySelectorAll("[data-pallone]").forEach((scena) => {
    const palla = scena.querySelector(".pl-palla");
    const gira = palla.querySelector("g");
    const scia = scena.querySelector(".pl-scia");
    const [traccia, fatta] = scia.querySelectorAll("path");
    let punti = [];
    let y = null;
    let frame = 0;
    let visibile = false;

    function misura() {
      const s = scena.getBoundingClientRect();
      punti = [...scena.querySelectorAll("[data-tappa]")]
        .filter((t) => t.offsetParent !== null)
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { el, x: r.left - s.left + r.width / 2, y: r.top - s.top + r.height / 2 };
        });
      scena.classList.toggle("senza-tappe", punti.length < 2);
      if (punti.length < 2) return;
      scia.setAttribute("viewBox", `0 0 ${s.width} ${s.height}`);
      let d = "";
      for (let v = punti[0].y; v <= punti.at(-1).y; v += 6) d += `${d ? "L" : "M"}${xDi(v).toFixed(1)} ${v.toFixed(1)}`;
      traccia.setAttribute("d", d);
      fatta.setAttribute("d", d);
    }

    /** Curva morbida da una tappa all'altra; la pancia laterale tiene il percorso vivo anche in colonna */
    function xDi(v) {
      const i = punti.findIndex((p) => v <= p.y);
      if (i <= 0) return (i < 0 ? punti.at(-1) : punti[0]).x;
      const [a, b] = [punti[i - 1], punti[i]];
      const k = (v - a.y) / (b.y - a.y);
      const pancia = Math.min(Number(scena.dataset.pancia || 0), (b.y - a.y) / 5) * (i % 2 ? 1 : -1);
      return a.x + (b.x - a.x) * (k * k * (3 - 2 * k)) + Math.sin(k * Math.PI) * pancia;
    }

    function disegna() {
      frame = 0;
      if (punti.length < 2) return;
      const meta = tra(innerHeight * LINEA - scena.getBoundingClientRect().top, punti[0].y, punti.at(-1).y);
      if (y === null) y = meta;
      y += (meta - y) * 0.16;
      if (Math.abs(meta - y) < 0.4) y = meta;
      const x = xDi(y);
      palla.style.transform = `translate(${x}px, ${y}px)`;
      gira.style.transform = `rotate(${(x + y) * 0.9}deg)`;
      fatta.style.clipPath = `inset(-20px -20px ${Math.max(0, scena.offsetHeight - y)}px -20px)`;
      for (const p of punti) p.el.classList.toggle("toccata", y >= p.y - 26);
      if (visibile && y !== meta) frame = requestAnimationFrame(disegna);
    }
    const avvia = () => { if (visibile && !frame) frame = requestAnimationFrame(disegna); };

    let osserva, dimensioni;
    function accendi() {
      scena.classList.add("in-gioco");
      misura();
      osserva = new IntersectionObserver(([v]) => { visibile = v.isIntersecting; avvia(); }, { rootMargin: "120px 0px" });
      osserva.observe(scena);
      dimensioni = new ResizeObserver(() => { misura(); y = null; avvia(); });
      dimensioni.observe(scena);
      addEventListener("scroll", avvia, { passive: true });
    }
    function spegni() {
      osserva?.disconnect();
      dimensioni?.disconnect();
      removeEventListener("scroll", avvia);
      cancelAnimationFrame(frame);
      frame = 0;
      scena.classList.remove("in-gioco");
    }
    const imposta = () => (ridotto.matches ? spegni() : accendi());
    ridotto.addEventListener("change", imposta);
    // I filtri cambiano le tappe senza per forza cambiare l'altezza
    scena.addEventListener("tappe", () => { if (!ridotto.matches) { misura(); y = null; visibile = true; avvia(); } });
    imposta();
  });
})();
