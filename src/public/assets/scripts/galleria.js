/** Galleria: righe di foto non tagliate, filtri e visore con frecce, tastiera e scorrimento col dito */
(() => {
  "use strict";
  const pagina = document.querySelector(".gal-page");
  const foto = [...pagina.querySelectorAll(".gal-foto")];
  const mesi = [...pagina.querySelectorAll(".gal-mese")];
  if (!foto.length) return;

  // La larghezza di ogni foto nella riga segue le sue proporzioni (galleria-page.css)
  for (const f of foto) {
    const img = f.querySelector("img");
    const misura = () => img.naturalWidth && f.style.setProperty("--r", Math.min(2.4, Math.max(0.6, img.naturalWidth / img.naturalHeight)).toFixed(3));
    img.complete ? misura() : img.addEventListener("load", misura, { once: true });
    const via = () => { f.remove(); foto.splice(foto.indexOf(f), 1); applica(); };
    if (img.complete && !img.naturalWidth && img.currentSrc) queueMicrotask(via);
    else img.addEventListener("error", via, { once: true });
  }

  const PAGINA = 36;
  const schede = [...pagina.querySelectorAll("[data-categoria][aria-pressed]")];
  const anno = pagina.querySelector("select[data-anno]");
  const vuoto = pagina.querySelector("[data-vuoto]");
  const altre = pagina.querySelector(".gal-altre");
  let categoria = "";
  let quante = PAGINA;
  let trovate = foto;
  function applica() {
    trovate = foto.filter((f) => (!categoria || f.dataset.categoria === categoria) && (!anno?.value || f.closest(".gal-mese").dataset.anno === anno.value));
    const visibili = new Set(trovate.slice(0, quante));
    foto.forEach((f) => (f.hidden = !visibili.has(f)));
    mesi.forEach((m) => (m.hidden = !m.querySelector(".gal-foto:not([hidden])")));
    vuoto.hidden = trovate.length > 0;
    altre.hidden = trovate.length <= quante;
  }
  const daCapo = () => { quante = PAGINA; applica(); };
  schede.forEach((s) => s.addEventListener("click", () => {
    categoria = s.dataset.categoria;
    schede.forEach((x) => x.setAttribute("aria-pressed", String(x === s)));
    daCapo();
  }));
  anno?.addEventListener("change", daCapo);
  altre.addEventListener("click", () => { quante += PAGINA; applica(); });
  applica();

  /* ---------- Visore ---------- */
  const visore = document.querySelector(".gal-visore");
  const grande = visore.querySelector("img");
  const [titolo, sotto, link] = visore.querySelector("figcaption").children;
  let ora = 0;
  function mostra(i, verso = 0) {
    ora = (i + trovate.length) % trovate.length;
    const f = trovate[ora];
    const { descrizione, collegato, quando } = f.dataset;
    grande.src = f.querySelector("img").src;
    grande.alt = descrizione || collegato;
    titolo.textContent = descrizione || collegato;
    sotto.textContent = quando;
    link.hidden = !(f.dataset.link && collegato);
    link.href = f.dataset.link || "#";
    link.textContent = { notizie: "Leggi la notizia", eventi: "Vai all'evento", squadre: "Vedi la squadra" }[f.dataset.categoria] || "";
    visore.querySelector(".gal-conta").textContent = `${ora + 1} di ${trovate.length}`;
    visore.classList.toggle("una-sola", trovate.length < 2);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      grande.animate([{ opacity: 0, translate: `${verso * 60}px 0`, scale: verso ? 1 : 0.94 }, { opacity: 1, translate: "0 0", scale: 1 }], { duration: 260, easing: "cubic-bezier(.2,.7,.2,1)" });
    // Le vicine si caricano prima, così le frecce non fanno aspettare
    for (const v of [ora + 1, ora - 1]) new Image().src = trovate[(v + trovate.length) % trovate.length].querySelector("img").src;
  }
  pagina.addEventListener("click", (e) => {
    const f = e.target.closest(".gal-foto");
    if (!f) return;
    mostra(trovate.indexOf(f));
    visore.showModal();
  });
  visore.querySelector(".gal-prima").addEventListener("click", () => mostra(ora - 1, -1));
  visore.querySelector(".gal-dopo").addEventListener("click", () => mostra(ora + 1, 1));
  visore.querySelector(".gal-chiudi").addEventListener("click", () => visore.close());
  visore.addEventListener("click", (e) => { if (e.target === visore || e.target.tagName === "FIGURE") visore.close(); });
  visore.addEventListener("keydown", (e) => {
    if (trovate.length < 2) return;
    if (e.key === "ArrowLeft") mostra(ora - 1, -1);
    if (e.key === "ArrowRight") mostra(ora + 1, 1);
  });
  let inizio = null;
  visore.addEventListener("pointerdown", (e) => { inizio = e.pointerType === "mouse" ? null : e.clientX; });
  visore.addEventListener("pointerup", (e) => {
    if (inizio === null || trovate.length < 2) return;
    const corsa = e.clientX - inizio;
    inizio = null;
    if (Math.abs(corsa) > 50) mostra(ora + (corsa < 0 ? 1 : -1), corsa < 0 ? 1 : -1);
  });
  // Chiudendo si torna alla foto che si stava guardando
  visore.addEventListener("close", () => { const f = trovate[ora]; if (f && !f.hidden) { f.focus({ preventScroll: true }); f.scrollIntoView({ block: "nearest" }); } });
})();
