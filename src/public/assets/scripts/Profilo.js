/** Profilo: notifiche su questo dispositivo ed eliminazione di una recensione */
(() => {
  "use strict";

  /* ---------- Notifiche ---------- */
  const bottone = document.getElementById("notifiche");
  const stato = document.getElementById("notificheStato");
  const supportate = "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
  async function attive() {
    if (Notification.permission !== "granted") return false;
    const reg = await navigator.serviceWorker.getRegistration("/");
    return Boolean(reg && (await reg.pushManager.getSubscription()));
  }
  async function mostra() {
    if (!supportate) {
      stato.textContent = "Questo browser non le supporta";
      bottone.disabled = true;
    } else if (Notification.permission === "denied") {
      stato.textContent = "Bloccate: riattivale dalle impostazioni del browser";
      bottone.disabled = true;
    } else if (await attive()) {
      stato.textContent = "Attive su questo dispositivo";
      bottone.disabled = true;
    } else stato.textContent = "Spente. Tocca per sapere quando una prenotazione è confermata";
  }
  bottone.addEventListener("click", async () => {
    bottone.disabled = true;
    stato.textContent = "Attivazione in corso";
    await window.initPushNotifications?.();
    bottone.disabled = false;
    await mostra();
    if (!bottone.disabled) stato.textContent = "Non si sono attivate. Tocca per riprovare";
  });
  mostra().catch(() => {});

  /* ---------- Recensioni ---------- */
  const dialogo = document.getElementById("dialogoElimina");
  const errore = dialogo.querySelector(".pf-errore");
  const conferma = dialogo.querySelector("[data-conferma]");
  let voce;
  let id;
  document.querySelectorAll("[data-elimina]").forEach((b) =>
    b.addEventListener("click", () => {
      voce = b.closest("li");
      id = b.dataset.elimina;
      dialogo.querySelector("[data-titolo]").textContent = voce.querySelector("h3").textContent;
      errore.hidden = true;
      dialogo.showModal();
    }));
  conferma.addEventListener("click", async () => {
    conferma.disabled = true;
    errore.hidden = true;
    try {
      const r = await fetch(`/recensioni/${id}`, { method: "DELETE", headers: { Accept: "application/json" } });
      const esito = await r.json().catch(() => ({}));
      if (!r.ok || esito.success === false) throw new Error();
      const lista = voce.parentElement;
      voce.remove();
      document.getElementById("senzaRecensioni").hidden = lista.children.length > 0;
      dialogo.close();
    } catch {
      errore.textContent = "Non siamo riusciti a eliminarla. Riprova.";
      errore.hidden = false;
    } finally {
      conferma.disabled = false;
    }
  });
})();
