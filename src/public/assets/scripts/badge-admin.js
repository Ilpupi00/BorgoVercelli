/** Admin: crea o modifica un badge, con l'anteprima della figurina, e assegna quelli a mano */
(() => {
  "use strict";
  const form = document.getElementById("formBadge");
  const { codice } = form.dataset;
  const url = `/admin/badge/${codice}`;
  const campi = form.elements;
  const avviso = form.querySelector(".fp-avviso");
  const mostra = (p, testo) => { p.textContent = testo; p.hidden = !testo; };

  async function manda(indirizzo, method, dati) {
    let r;
    try {
      r = await fetch(indirizzo, { method, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: dati && JSON.stringify(dati) });
    } catch {
      throw new Error("Connessione assente: controlla la rete e riprova.");
    }
    const esito = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(r.status === 401 ? "La sessione è scaduta: accedi di nuovo." : esito.error || "Operazione non riuscita, riprova.");
    return esito;
  }

  /* ---------- Anteprima ---------- */
  const figura = document.getElementById("anteprima");
  const soglia = form.querySelector("[data-soglia]");
  function aggiorna() {
    const mano = campi.conta.value === "mano";
    const uno = campi.conta.value === "iscritto";
    soglia.hidden = mano || uno;
    figura.className = `fig is-mia fig-${campi.metallo.value}`;
    const scudo = figura.querySelector(".bdg");
    scudo.className = `bdg bdg-${campi.metallo.value}`;
    scudo.querySelector("i").className = `bi ${campi.icona.value}`;
    // Il numero compare solo quando ci sono più livelli: qui si mostra se la soglia supera 1
    let numero = scudo.querySelector("b");
    if (!mano && Number(campi.soglia.value) > 1) {
      if (!numero) scudo.append((numero = document.createElement("b")));
      numero.textContent = campi.soglia.value;
    } else numero?.remove();
    figura.querySelector("h3").textContent = campi.nome.value || "Nome del badge";
    figura.querySelector("p").textContent = campi.come.value || "Come si ottiene";
  }
  form.addEventListener("input", aggiorna);
  aggiorna();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    mostra(avviso, "");
    const sbagliato = [...campi].find((c) => c.willValidate && !(c.name === "soglia" && soglia.hidden) && !c.checkValidity());
    if (sbagliato) {
      mostra(avviso, `${form.querySelector(`label[for="${sbagliato.id}"]`).textContent}: ${sbagliato.validationMessage}`);
      return sbagliato.focus();
    }
    const tasto = form.querySelector("[type=submit]");
    tasto.disabled = true;
    try {
      const nuovo = await manda(codice ? url : "/admin/badge", codice ? "PUT" : "POST", {
        nome: campi.nome.value, serie: campi.serie.value, come: campi.come.value, icona: campi.icona.value, metallo: campi.metallo.value,
        conta: campi.conta.value, soglia: soglia.hidden ? 1 : campi.soglia.value, attivo: campi.attivo.checked,
      });
      // Un badge a mano appena creato si apre subito, per scegliere a chi darlo
      location.href = campi.conta.value === "mano" ? `/admin/badge/${nuovo.codice}` : "/admin/badge";
    } catch (err) {
      mostra(avviso, err.message);
      tasto.disabled = false;
    }
  });
  if (!codice) return;

  /* ---------- Elimina ---------- */
  const conferma = document.querySelector(".ba-conferma");
  form.querySelector("[data-elimina]").addEventListener("click", () => conferma.showModal());
  conferma.querySelector("[data-conferma]").addEventListener("click", async () => {
    try {
      await manda(url, "DELETE");
      location.href = "/admin/badge";
    } catch (err) {
      conferma.close();
      mostra(avviso, err.message);
    }
  });

  /* ---------- Persone ---------- */
  const errore = document.querySelector(".ba-errore");
  document.querySelectorAll("[data-togli]").forEach((b) =>
    b.addEventListener("click", async () => {
      mostra(errore, "");
      b.disabled = true;
      try {
        await manda(`${url}/utenti/${b.dataset.togli}`, "DELETE");
        location.reload();
      } catch (err) {
        mostra(errore, err.message);
        b.disabled = false;
      }
    }));

  const cerca = document.getElementById("cerca");
  if (!cerca) return;
  const trovati = document.querySelector(".ba-trovati");
  let attesa, giro = 0;
  cerca.addEventListener("input", () => {
    clearTimeout(attesa);
    const q = cerca.value.trim();
    const mio = ++giro;
    if (q.length < 2) return trovati.replaceChildren();
    attesa = setTimeout(async () => {
      try {
        const { users } = await manda(`${url}/cerca?q=${encodeURIComponent(q)}`, "GET");
        if (mio !== giro) return;
        trovati.replaceChildren(...(users.length ? users.map((u) => {
          const b = document.createElement("button");
          b.type = "button";
          b.append(`${u.nome} ${u.cognome}`, Object.assign(document.createElement("small"), { textContent: u.email }));
          b.addEventListener("click", async () => {
            mostra(errore, "");
            b.disabled = true;
            try {
              await manda(`${url}/utenti`, "POST", { utente_id: u.id });
              location.reload();
            } catch (err) {
              mostra(errore, err.message);
              b.disabled = false;
            }
          });
          return b;
        }) : [Object.assign(document.createElement("p"), { textContent: "Nessuna persona trovata, oppure ce l'ha già." })]));
      } catch (err) {
        if (mio === giro) mostra(errore, err.message);
      }
    }, 250);
  });
})();
