/** Pagina Sicurezza: password, verifica in due passaggi, dispositivi collegati */
(() => {
  const BASE = "/profilo/sicurezza";
  const $ = (id) => document.getElementById(id);

  async function invia(url, metodo, dati) {
    let res;
    try {
      res = await fetch(url, {
        method: metodo,
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: dati && JSON.stringify(dati),
      });
    } catch {
      throw new Error("Connessione assente. Riprova.");
    }
    const risposta = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(risposta.error || "Qualcosa non ha funzionato. Riprova.");
    return risposta;
  }

  /** Blocca i pulsanti durante l'invio e mostra l'errore nel riquadro dell'operazione */
  async function esegui(esito, pulsanti, azione) {
    esito.textContent = "";
    esito.classList.remove("is-ok");
    pulsanti.forEach((b) => (b.disabled = true));
    try {
      await azione();
    } catch (err) {
      esito.textContent = err.message;
    } finally {
      pulsanti.forEach((b) => (b.disabled = false));
    }
  }

  function alSubmit(id, azione) {
    const form = $(id);
    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      const esito = form.querySelector(".sic-esito");
      esegui(esito, form.querySelectorAll("button"), () => azione(form, esito, e.submitter));
    });
  }

  function mostraCodici(codici) {
    $("codici").replaceChildren(
      ...codici.map((c) => Object.assign(document.createElement("li"), { textContent: c }))
    );
    $("copiaCodici").onclick = async (e) => {
      try {
        await navigator.clipboard.writeText(codici.join("\n"));
        e.target.textContent = "Copiati";
      } catch {
        e.target.textContent = "Copiali a mano";
      }
    };
    const dialog = $("dialogCodici");
    // Esc li farebbe sparire per sbaglio: si chiude solo confermando
    dialog.addEventListener("cancel", (e) => e.preventDefault());
    $("codiciSalvati").onclick = () => location.reload();
    dialog.showModal();
  }

  alSubmit("formPassword", async (form, esito) => {
    if ($("pwNuova").value !== $("pwRipeti").value) throw new Error("Le due nuove password sono diverse");
    await invia("/api/user/change-password", "POST", {
      currentPassword: $("pwAttuale").value,
      newPassword: $("pwNuova").value,
    });
    form.reset();
    esito.classList.add("is-ok");
    esito.textContent = "Password cambiata. Gli altri dispositivi sono stati scollegati.";
  });

  alSubmit("formPrepara", async (form) => {
    const dati = await invia(`${BASE}/2fa/prepara`, "POST", { password: $("pwPrepara")?.value });
    $("qr").src = dati.qr;
    $("segreto").textContent = dati.segreto.match(/.{1,4}/g).join(" ");
    $("linkApp").href = dati.indirizzo;
    form.hidden = true;
    $("formAttiva").hidden = false;
    $("codiceAttiva").focus();
  });

  alSubmit("formAttiva", async () => {
    mostraCodici((await invia(`${BASE}/2fa/attiva`, "POST", { codice: $("codiceAttiva").value })).codici);
  });

  alSubmit("formGestione", async (form, esito, pulsante) => {
    const azione = pulsante?.value || "codici";
    if (azione === "disattiva" && !confirm("Disattivare la verifica in due passaggi? Per entrare basterà la password.")) return;
    const dati = await invia(`${BASE}/2fa/${azione}`, "POST", { codice: $("codiceGestione").value });
    if (dati.codici) mostraCodici(dati.codici);
    else location.reload();
  });

  document.querySelectorAll("[data-chiudi]").forEach((b) =>
    b.addEventListener("click", () => {
      const id = b.dataset.chiudi;
      esegui($("esitoDispositivi"), [b], async () => {
        await invia(`${BASE}/dispositivi${id && `/${id}`}`, "DELETE");
        location.reload();
      });
    })
  );
})();
