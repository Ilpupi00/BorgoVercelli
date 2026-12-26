/** Profilo: stato delle notifiche su questo dispositivo ed eliminazione di una recensione */
(() => {
  "use strict";

  /* ---------- Notifiche ---------- */
  const STATI = { attive: "Attive su questo dispositivo", bloccate: "Bloccate: scopri come sbloccarle", assenti: "Questo browser non le supporta" };
  window.statoNotifiche?.()
    .then(({ stato }) => { document.getElementById("notificheStato").textContent = STATI[stato] || "Spente su questo dispositivo: attivale"; })
    .catch(() => {});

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
