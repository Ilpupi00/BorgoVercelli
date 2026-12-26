/** Guida alle notifiche: dice cosa manca su questo dispositivo e mostra i passi giusti */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const qui = $("qui");
  const stato = $("stato");
  const accesso = qui.dataset.accesso === "si";
  const guide = [...document.querySelectorAll(".nt-guida")];
  const TESTI = {
    attive: "Sono attive.",
    spente: "Sono spente. Bastano un tocco e la conferma del browser.",
    bloccate: "Le hai bloccate. Segui \"Se le hai bloccate\" qui sotto, poi ricarica la pagina.",
    installa: "Su iPhone e iPad devi prima aggiungere il sito alla schermata Home: segui i passi qui sotto.",
    aggiorna: "Serve iOS 16.4 o successivo. Aggiorna da Impostazioni, Generali, Aggiornamento Software.",
    browser: "Sei dentro un'altra app, che non le permette. Apri il sito nel browser del telefono.",
    assenti: "Questo browser non le permette. Prova con Chrome, Edge o Firefox aggiornati, non in incognito.",
  };

  function mostraGuida(id) {
    const scelta = guide.some((g) => g.id === id) ? id : "computer";
    guide.forEach((g) => { g.hidden = g.id !== scelta; });
    document.querySelectorAll(".nt-scelta a").forEach((a) =>
      a.hash === `#${scelta}` ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"));
  }
  document.querySelector(".nt-scelta").addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (!a) return;
    e.preventDefault();
    history.replaceState(null, "", a.hash);
    mostraGuida(a.hash.slice(1));
  });

  async function aggiorna(messaggio) {
    const ora = await window.statoNotifiche();
    const daEntrare = !accesso && (ora.stato === "spente" || ora.stato === "attive");
    $("accedi").hidden = !daEntrare;
    $("attiva").hidden = daEntrare || ora.stato !== "spente";
    $("prova").hidden = $("disattiva").hidden = daEntrare || ora.stato !== "attive";
    stato.textContent = messaggio || (daEntrare ? "Accedi con il tuo account, così sappiamo a chi mandarle." : TESTI[ora.stato]);
    qui.hidden = false;
    return ora;
  }
  /** Un'azione alla volta; se fallisce lo dice e riporta i pulsanti allo stato vero */
  const azione = (id, inCorso, fai) => $(id).addEventListener("click", async () => {
    const bottoni = qui.querySelectorAll("button");
    bottoni.forEach((b) => { b.disabled = true; });
    stato.textContent = inCorso;
    const esito = await fai().catch(() => "Qualcosa non ha funzionato. Riprova tra poco.");
    await aggiorna(esito);
    bottoni.forEach((b) => { b.disabled = false; });
  });

  azione("attiva", "Attivazione in corso", async () => {
    await window.initPushNotifications();
    const { stato: ora } = await window.statoNotifiche();
    if (ora === "bloccate") return "";
    if (ora !== "attive") return "Non si sono attivate. Tocca di nuovo e scegli Consenti.";
    // Attive nel browser non basta: il server deve sapere a chi mandarle
    if (!(await window.syncPushSubscription())) return "Il browser è pronto, ma non siamo riusciti a registrarlo. Ricarica la pagina e riprova.";
    return "Fatto, sono attive. Mandati una prova per vedere se arriva.";
  });
  azione("prova", "Invio in corso", async () => {
    await window.syncPushSubscription();
    const r = await fetch("/push/test", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "BorgoVercelli", body: "Funziona: le notifiche arrivano su questo dispositivo.", url: "/notifiche" }),
    });
    const { result } = await r.json();
    return r.ok && result.sent > 0 ? "Inviata. Se non la vedi entro un minuto, leggi \"Attive, ma non arrivano\"." : "La prova non è partita. Disattivale, attivale di nuovo e riprova.";
  });
  azione("disattiva", "Disattivazione in corso", async () => {
    await new window.PushNotificationManager().unsubscribe();
    return "Spente su questo dispositivo. Le riattivi quando vuoi.";
  });
  $("accedi").addEventListener("click", () => {
    try { sessionStorage.setItem("tornaA", "/notifiche"); } catch { /* si torna alla homepage */ }
  });

  mostraGuida(location.hash.slice(1) || "computer");
  aggiorna().then(({ dispositivo }) => { if (!location.hash) mostraGuida(dispositivo); }).catch(() => {});
})();
