/** Iscrizione a un evento con posti disponibili */
const riquadro = document.querySelector("[data-iscrizione]");
riquadro?.addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-metodo]");
  if (!b) return;
  const avviso = riquadro.querySelector("[role=alert]");
  b.disabled = true;
  try {
    const r = await fetch(riquadro.dataset.iscrizione, { method: b.dataset.metodo, headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
    if (r.ok) return location.reload();
    const esito = await r.json().catch(() => ({}));
    avviso.textContent = r.status === 401 ? "Il tuo accesso è scaduto: entra di nuovo." : esito.error || "Non ha funzionato. Riprova.";
  } catch {
    avviso.textContent = "Connessione assente. Riprova.";
  }
  avviso.hidden = false;
  b.disabled = false;
});
