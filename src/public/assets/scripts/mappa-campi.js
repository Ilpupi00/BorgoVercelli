/**
 * Mappa del centro sportivo: scelta del campo e animazioni (stile in mappa-campi.css).
 * I tre pulsanti dell'elenco fanno le stesse cose dei clic sul disegno, anche da tastiera.
 */
(() => {
  "use strict";
  const mappa = document.getElementById("mappa-campi");
  if (!mappa) return;

  const camera = mappa.querySelector(".mc-camera");
  const tutto = mappa.querySelector(".mc-tutto");
  mappa.classList.add("is-js");

  const scegli = (id) => {
    if (id) mappa.dataset.campo = id;
    else delete mappa.dataset.campo;
    camera.style.transform = id ? camera.dataset[id] : "";
    tutto.hidden = !id;
    mappa.querySelectorAll(".mc-voce").forEach((voce) => {
      const scelta = voce.dataset.voce === id;
      voce.classList.toggle("is-sel", scelta);
      voce.querySelector("button").setAttribute("aria-pressed", String(scelta));
    });
  };

  mappa.addEventListener("click", (e) => {
    if (e.target.closest(".mc-tutto")) {
      const id = mappa.dataset.campo;
      scegli(null);
      // Il pulsante sparisce: il focus torna al campo che era scelto
      mappa.querySelector(`button[data-vai="${id}"]`).focus({ preventScroll: true });
      return;
    }
    const bersaglio = e.target.closest("[data-vai]");
    if (!bersaglio) return;
    const id = bersaglio.dataset.vai;
    scegli(mappa.dataset.campo === id ? null : id);
  });

  new IntersectionObserver(([voce]) => {
    mappa.classList.toggle("is-viva", voce.isIntersecting);
    if (voce.isIntersecting) mappa.classList.add("is-in");
  }, { threshold: 0.2 }).observe(mappa.querySelector(".mc-vista"));
})();
