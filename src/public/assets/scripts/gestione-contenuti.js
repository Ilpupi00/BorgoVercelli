/** Elenco admin di eventi e notizie: filtri, copia, evidenza e coda "prima modifico, poi salvo" */
(() => {
  "use strict";
  const gc = document.querySelector(".gc");
  const evento = gc.dataset.tipo === "evento";
  const righe = [...gc.querySelectorAll(".gc-riga")];
  const schede = [...gc.querySelectorAll("[data-gruppo]")];
  const cerca = gc.querySelector("[data-cerca]");
  const filtroTipo = gc.querySelector("[data-filtro-tipo]");
  const vuoto = gc.querySelector(".gc-vuoto");
  const altre = gc.querySelector(".gc-altre");
  const PAGINA = 25;
  let gruppo = gc.dataset.iniziale;
  let quante = PAGINA;

  function applica() {
    const parole = cerca.value.toLowerCase().trim().split(/\s+/);
    const trovate = righe.filter(
      (r) =>
        (gruppo === "tutti" || r.dataset.gruppi.split(" ").includes(gruppo)) &&
        parole.every((p) => r.dataset.testo.includes(p)) &&
        (!filtroTipo?.value || r.dataset.tipoEvento === filtroTipo.value)
    );
    const visibili = new Set(trovate.slice(0, quante));
    righe.forEach((r) => (r.hidden = !visibili.has(r)));
    schede.forEach((s) => s.setAttribute("aria-pressed", String(s.dataset.gruppo === gruppo)));
    if (righe.length) vuoto.hidden = trovate.length > 0;
    altre.hidden = trovate.length <= quante;
  }
  const daCapo = () => { quante = PAGINA; applica(); };
  schede.forEach((s) => s.addEventListener("click", () => { gruppo = s.dataset.gruppo; daCapo(); }));
  cerca.addEventListener("input", daCapo);
  filtroTipo?.addEventListener("change", daCapo);
  altre.addEventListener("click", () => { quante += PAGINA; applica(); });
  applica();

  const avvisa = (testo) => window.AdminGlobal.toastManager.error(testo);
  async function manda(url) {
    const r = await fetch(url, { method: "POST", headers: { Accept: "application/json" } });
    const dati = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(dati.error || "Operazione non riuscita, riprova.");
    return dati;
  }

  const azioni = {
    pubblica(riga, tasto) {
      const { id, titolo } = riga.dataset;
      const era = riga.dataset.pubblica === "true";
      const chiave = `${gc.dataset.tipo}-pubblica-${id}`;
      const mostra = (pubblica) => {
        const stato = riga.querySelector("[data-stato]");
        stato.textContent = pubblica ? (evento ? "Pubblicato" : "Pubblicata") : "Bozza";
        stato.classList.toggle("is-pubblica", pubblica);
        tasto.textContent = pubblica ? "Ritira" : "Pubblica";
      };
      if (ModificheAdmin.rimuovi(chiave)) return mostra(era);
      mostra(!era);
      ModificheAdmin.accoda({
        chiave, riga, tipo: "modifica", metodo: "PUT", url: `/${gc.dataset.tipo}/${id}/publish`,
        etichetta: `${era ? "Ritira" : "Pubblica"}: ${titolo}`, annulla: () => mostra(era),
      });
    },
    elimina(riga) {
      const { id, titolo } = riga.dataset;
      const chiave = `${gc.dataset.tipo}-elimina-${id}`;
      if (ModificheAdmin.rimuovi(chiave)) return;
      ModificheAdmin.accoda({ chiave, riga, tipo: "elimina", metodo: "DELETE", url: `/${gc.dataset.tipo}/${id}`, etichetta: `Elimina: ${titolo}` });
    },
    async duplica(riga) {
      const { url } = await manda(`/${gc.dataset.tipo}/${riga.dataset.id}/duplica`);
      location.href = url;
    },
    async evidenza(riga, tasto) {
      const { pinned } = await manda(`/api/notizia/${riga.dataset.id}/pin`);
      tasto.setAttribute("aria-pressed", String(pinned));
      tasto.firstElementChild.className = `bi bi-star${pinned ? "-fill" : ""}`;
      const gruppi = riga.dataset.gruppi.split(" ").filter((g) => g !== "evidenza");
      riga.dataset.gruppi = [...gruppi, ...(pinned ? ["evidenza"] : [])].join(" ");
      gc.querySelector('[data-gruppo="evidenza"] span').textContent = righe.filter((r) => r.dataset.gruppi.includes("evidenza")).length;
      applica();
    },
  };
  gc.querySelector(".gc-elenco").addEventListener("click", async (e) => {
    const tasto = e.target.closest("[data-azione]");
    if (!tasto) return;
    tasto.disabled = true;
    try {
      await azioni[tasto.dataset.azione](tasto.closest(".gc-riga"), tasto);
    } catch (err) {
      avvisa(err.message);
    } finally {
      tasto.disabled = false;
    }
  });
})();
