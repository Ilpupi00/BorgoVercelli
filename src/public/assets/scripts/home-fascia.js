/**
 * Homepage: il pallone attraversa i quattro collegamenti seguendo lo scroll.
 * Il pallone sta sempre alla stessa altezza dello schermo; la x dipende da dove si trova.
 * Senza script o con "riduci movimento" la fascia resta ferma e completa (vedi home.css).
 */
(() => {
  "use strict";
  const fascia = document.querySelector(".home-band");
  const ridotto = matchMedia("(prefers-reduced-motion: reduce)");
  if (!fascia) return;

  const palla = fascia.querySelector(".hb-palla");
  const gira = palla.querySelector("g");
  const scia = fascia.querySelector(".hb-scia");
  const [traccia, fatta] = scia.querySelectorAll("path");
  const taglio = scia.querySelector("clipPath rect");
  const righe = [...fascia.querySelectorAll("a")];
  const LINEA = 0.56; // altezza dello schermo a cui sta il pallone
  const tra = (v, min, max) => Math.min(max, Math.max(min, v));

  let tappe = [];
  let y = null; // posizione attuale, insegue quella dello scroll
  let frame = 0;
  let visibile = false;

  function misura() {
    const f = fascia.getBoundingClientRect();
    tappe = righe.map((riga) => {
      const r = riga.getBoundingClientRect();
      const a = riga.querySelector(".hb-arte").getBoundingClientRect();
      const cy = a.top - f.top + a.height / 2;
      return { alto: r.top - f.top, h: r.height, x: a.left - f.left + a.width / 2, da: cy - a.height * 0.42, a: cy + a.height * 0.46, cy };
    });
    scia.setAttribute("viewBox", `0 0 ${f.width} ${f.height}`);
    let d = "";
    for (let v = 0; v <= fine(); v += 6) d += `${d ? "L" : "M"}${xDi(v).toFixed(1)} ${v}`;
    traccia.setAttribute("d", d);
    fatta.setAttribute("d", d);
    taglio.setAttribute("width", f.width);
  }

  const fine = () => tappe.at(-1).cy + (tappe.at(-1).a - tappe.at(-1).cy) * 0.35;

  /** Dritto dentro ogni disegno, poi un cross verso il successivo */
  function xDi(v) {
    const i = tappe.findIndex((t) => v <= t.a);
    if (i <= 0 || v >= tappe[i].da) return tappe[i < 0 ? tappe.length - 1 : i].x;
    const prima = tappe[i - 1];
    const k = (v - prima.a) / (tappe[i].da - prima.a);
    return prima.x + (tappe[i].x - prima.x) * (k * k * (3 - 2 * k));
  }

  function disegna() {
    const meta = tra(innerHeight * LINEA - fascia.getBoundingClientRect().top, -80, fine());
    if (y === null) y = meta;
    y += (meta - y) * 0.16;
    if (Math.abs(meta - y) < 0.4) y = meta;

    const x = xDi(y);
    palla.style.transform = `translate(${x}px, ${y}px)`;
    gira.style.transform = `rotate(${(x + y) * 0.9}deg)`;
    taglio.setAttribute("height", Math.max(0, y));
    righe.forEach((riga, i) => {
      const p = tra((y - tappe[i].alto) / tappe[i].h, 0, 1);
      riga.style.setProperty("--p", p.toFixed(3));
    });
    fascia.classList.toggle("chiusa", y >= fine() - 2);
    frame = visibile && y !== meta ? requestAnimationFrame(disegna) : 0;
  }
  const avvia = () => { if (visibile && !frame) frame = requestAnimationFrame(disegna); };

  let osserva = null;
  let dimensioni = null;
  function accendi() {
    fascia.classList.add("attiva");
    misura();
    osserva = new IntersectionObserver(([v]) => { visibile = v.isIntersecting; avvia(); }, { rootMargin: "120px 0px" });
    osserva.observe(fascia);
    dimensioni = new ResizeObserver(() => { misura(); y = null; avvia(); });
    dimensioni.observe(fascia);
    addEventListener("scroll", avvia, { passive: true });
  }
  function spegni() {
    osserva?.disconnect();
    dimensioni?.disconnect();
    removeEventListener("scroll", avvia);
    cancelAnimationFrame(frame);
    frame = 0;
    fascia.classList.remove("attiva", "chiusa");
    righe.forEach((riga) => riga.style.removeProperty("--p"));
  }
  const imposta = () => (ridotto.matches ? spegni() : accendi());
  ridotto.addEventListener("change", imposta);
  imposta();
})();
