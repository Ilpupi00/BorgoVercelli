/** Album dei badge: figurine che seguono il puntatore, scelta di quella sul nome, festa per le nuove */
(() => {
  "use strict";
  const fermo = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const errore = document.querySelector(".alb-errore");
  const manda = (url, method, dati) =>
    fetch(url, { method, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(dati) });

  if (!fermo && matchMedia("(hover: hover)").matches)
    document.querySelectorAll(".fig.is-mia").forEach((f) => {
      f.addEventListener("pointermove", (e) => {
        const r = f.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        f.style.setProperty("--ry", `${x * 18}deg`);
        f.style.setProperty("--rx", `${-y * 18}deg`);
        f.style.setProperty("--luce", `${(x + 0.5) * 120}%`);
      });
      f.addEventListener("pointerleave", () => ["--rx", "--ry", "--luce"].forEach((p) => f.style.removeProperty(p)));
    });

  /* ---------- Badge sul nome ---------- */
  const tasti = [...document.querySelectorAll("[data-vetrina]")];
  const niente = tasti.find((t) => !t.dataset.vetrina);
  const prova = document.querySelector("[data-prova]");
  tasti.forEach((t) =>
    t.addEventListener("click", async () => {
      const badge = t.getAttribute("aria-pressed") === "true" ? null : t.dataset.vetrina || null;
      errore.hidden = true;
      tasti.forEach((x) => (x.disabled = true));
      try {
        const r = await manda("/badge/vetrina", "PUT", { badge });
        if (!r.ok) throw new Error(r.status === 401 ? "La sessione è scaduta: accedi di nuovo." : (await r.json().catch(() => ({}))).error);
        tasti.forEach((x) => x.dataset.vetrina && x.setAttribute("aria-pressed", String(x.dataset.vetrina === badge)));
        const scudo = badge && t.closest(".fig").querySelector(".bdg").cloneNode(true);
        scudo?.querySelector("b")?.remove();
        prova.replaceChildren(...(scudo ? [scudo] : []));
        niente.hidden = !badge;
      } catch (e) {
        errore.textContent = e instanceof TypeError || !e.message ? "Non salvato: controlla la rete e riprova." : e.message;
        errore.hidden = false;
        errore.scrollIntoView({ block: "center" });
      } finally {
        tasti.forEach((x) => (x.disabled = false));
      }
    }));

  /* ---------- Nuove figurine ---------- */
  const festa = document.querySelector(".alb-festa");
  if (!festa) return;
  festa.showModal();
  festa.addEventListener("close", () => manda("/badge/visti", "POST", { badge: festa.dataset.nuovi.split(" ") }).catch(() => {}));
  if (fermo) return;
  const colori = ["#dfe63a", "#ffffff", "#5a56e0", "#f3cf62"];
  for (let i = 0; i < 70; i++) {
    const c = document.createElement("span");
    c.className = "alb-coriandolo";
    c.style.left = `${Math.random() * 100}vw`;
    c.style.background = colori[i % colori.length];
    festa.append(c);
    c.animate(
      [{ transform: "none" }, { transform: `translate(${Math.random() * 160 - 80}px, 110vh) rotate(${Math.random() * 1000 - 500}deg)` }],
      { duration: 1800 + Math.random() * 1700, delay: Math.random() * 500, easing: "cubic-bezier(.3,.2,.7,1)", fill: "backwards" }
    ).finished.then(() => c.remove(), () => c.remove());
  }
})();
