/** Filtri degli elenchi pubblici di notizie ed eventi: le voci sono già tutte nella pagina */
(() => {
  "use strict";
  const pagina = document.querySelector("[data-elenco]");
  const cerca = pagina.querySelector("[data-cerca]");
  const filtri = [...pagina.querySelectorAll("[data-filtro]")];
  const schede = [...pagina.querySelectorAll(".ls-schede [data-tipo]")];
  const prime = pagina.querySelector("[data-prime]");
  const liste = [...new Set([...pagina.querySelectorAll("[data-voce]")].map((v) => v.parentElement))];
  let tipo = "";

  function applica() {
    const parole = (cerca?.value || "").toLowerCase().trim().split(/\s+/).filter(Boolean);
    const attivi = filtri.filter((f) => f.value);
    const filtrato = Boolean(tipo || parole.length || attivi.length);
    if (prime) prime.hidden = filtrato;
    for (const lista of liste) {
      const voci = [...lista.children];
      const trovate = voci.filter(
        (v) =>
          (filtrato || !("prima" in v.dataset)) &&
          (!tipo || v.dataset.tipo === tipo) &&
          attivi.every((f) => v.dataset[f.dataset.filtro] === f.value) &&
          parole.every((p) => v.dataset.testo.includes(p))
      );
      const quante = Number(lista.dataset.mostrate || lista.dataset.pagina || Infinity);
      const visibili = new Set(trovate.slice(0, quante));
      voci.forEach((v) => (v.hidden = !visibili.has(v)));
      const sezione = lista.closest("section") || pagina;
      const vuoto = sezione.querySelector("[data-vuoto]");
      if (vuoto) vuoto.hidden = trovate.length > 0 || !filtrato;
      const altri = sezione.querySelector("[data-altri]");
      if (altri) altri.hidden = trovate.length <= quante;
      if (!vuoto && lista.closest("section")) sezione.hidden = !trovate.length;
      lista.closest("[data-pallone]")?.dispatchEvent(new Event("tappe"));
    }
  }
  const daCapo = () => { liste.forEach((l) => delete l.dataset.mostrate); applica(); };
  cerca?.addEventListener("input", daCapo);
  filtri.forEach((f) => f.addEventListener("change", daCapo));
  schede.forEach((s) => s.addEventListener("click", () => {
    tipo = s.dataset.tipo;
    schede.forEach((x) => x.setAttribute("aria-pressed", String(x === s)));
    daCapo();
  }));
  pagina.querySelectorAll("[data-altri]").forEach((b) => b.addEventListener("click", () => {
    const lista = (b.closest("section") || pagina).querySelector("[data-pagina]");
    const passo = Number(lista.dataset.pagina);
    lista.dataset.mostrate = Number(lista.dataset.mostrate || passo) + passo;
    applica();
  }));
  applica();
})();
