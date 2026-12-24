/** Editor del changelog: carica un'immagine e ne scrive la riga in markdown nel testo. */
(() => {
  const $ = (id) => document.getElementById(id);
  const testo = $("cl-contenuto");
  const dialogo = $("cl-immagine");
  const modulo = $("cl-immagine-form");
  const errore = $("cl-immagine-errore");
  const invia = modulo.querySelector('[type="submit"]');
  const MAX = 5 * 1024 * 1024;

  function mostraErrore(messaggio) {
    errore.textContent = messaggio;
    errore.hidden = !messaggio;
  }

  /** Inserisce la riga dove si trova il cursore, con una riga vuota sopra e una sotto */
  function inserisci(riga) {
    const prima = testo.value.slice(0, testo.selectionStart).trimEnd();
    const dopo = testo.value.slice(testo.selectionEnd).trimStart();
    const inizio = (prima ? prima + "\n\n" : "") + riga + "\n\n";
    testo.value = inizio + dopo;
    testo.focus();
    testo.setSelectionRange(inizio.length, inizio.length);
  }

  $("cl-immagine-apri").addEventListener("click", () => {
    modulo.reset();
    mostraErrore("");
    dialogo.showModal();
  });
  $("cl-immagine-annulla").addEventListener("click", () => dialogo.close());

  modulo.addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = $("cl-file").files[0];
    // Le parentesi quadre chiuderebbero la descrizione nel markdown
    const descrizione = $("cl-descrizione").value.replace(/[[\]\\]/g, "").replace(/\s+/g, " ").trim();
    if (!file) return mostraErrore("Scegli un'immagine.");
    if (file.size > MAX) return mostraErrore("L'immagine è troppo grande: massimo 5 MB.");
    if (!descrizione) return mostraErrore("Scrivi una breve descrizione.");

    mostraErrore("");
    invia.disabled = true;
    invia.textContent = "Caricamento…";
    try {
      const dati = new FormData();
      dati.append("immagine", file);
      const risposta = await fetch("/admin/changelog/immagine", {
        method: "POST",
        headers: { Accept: "application/json" },
        body: dati,
        signal: AbortSignal.timeout(60000),
      });
      const esito = await risposta.json().catch(() => ({}));
      if (risposta.status === 401 || risposta.status === 403)
        throw new Error("Accesso scaduto: copia il testo, poi accedi di nuovo come admin.");
      if (!risposta.ok || !esito.url)
        throw new Error(esito.errore || "Caricamento non riuscito, riprova.");
      dialogo.close();
      inserisci(`![${descrizione}](${esito.url})`);
      $("cl-immagine-esito").textContent = "Immagine inserita nel testo. Premi Anteprima per vederla.";
    } catch (err) {
      mostraErrore(
        err instanceof TypeError || err.name === "TimeoutError"
          ? "Connessione assente o troppo lenta, riprova."
          : err.message
      );
    } finally {
      invia.disabled = false;
      invia.textContent = "Inserisci";
    }
  });
})();
