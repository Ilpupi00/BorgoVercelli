/** Admin: approva o rimanda i contenuti dei redattori, e scegli chi è fidato */
(() => {
  "use strict";
  async function manda(url, method, dati) {
    let r;
    try {
      r = await fetch(url, { method, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(dati) });
    } catch {
      throw new Error("Connessione assente: controlla la rete e riprova.");
    }
    const esito = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(r.status === 401 ? "La sessione è scaduta: accedi di nuovo." : esito.error || esito.message || "Operazione non riuscita, riprova.");
  }
  const mostra = (p, testo) => { p.textContent = testo; p.hidden = !testo; };

  document.querySelectorAll(".rv-voce").forEach((voce) => {
    const { url, versione } = voce.dataset;
    const errore = voce.querySelector(".rv-errore");
    const form = voce.querySelector("form");
    const apri = voce.querySelector("[data-rimanda]");
    const tasti = voce.querySelectorAll("button");
    async function decidi(azione, dati, fatto) {
      mostra(errore, "");
      tasti.forEach((t) => (t.disabled = true));
      try {
        await manda(`${url}/${azione}`, "POST", { versione, ...dati });
        const esito = Object.assign(document.createElement("p"), { textContent: fatto });
        esito.setAttribute("role", "status");
        voce.querySelector(".rv-azioni").replaceChildren(esito);
        form.remove();
        voce.classList.add("is-fatta");
        const quanti = document.querySelector("[data-quanti]");
        if (quanti && !(quanti.firstChild.data = Math.max(0, parseInt(quanti.firstChild.data, 10) - 1))) quanti.remove();
      } catch (e) {
        mostra(errore, e.message);
        tasti.forEach((t) => (t.disabled = false));
      }
    }
    voce.querySelector("[data-approva]").addEventListener("click", () => decidi("approva", {}, "Approvata: è online."));
    apri.addEventListener("click", () => {
      form.hidden = !form.hidden;
      apri.setAttribute("aria-expanded", String(!form.hidden));
      if (!form.hidden) form.querySelector("textarea").focus();
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      decidi("rimanda", { nota: form.querySelector("textarea").value }, "Rimandata all'autore con la tua nota.");
    });
  });

  document.querySelectorAll("[data-fidato]").forEach((c) =>
    c.addEventListener("change", async () => {
      const errore = document.querySelector("[data-errore-redattori]");
      mostra(errore, "");
      c.disabled = true;
      try {
        await manda(`/admin/redattori/${c.dataset.fidato}/fidato`, "PUT", { fidato: c.checked });
      } catch (e) {
        c.checked = !c.checked;
        mostra(errore, e.message);
      } finally {
        c.disabled = false;
      }
    }));
})();
