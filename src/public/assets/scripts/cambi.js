/** Pagina Squadre: ogni tanto un giocatore in campo lascia il posto a uno della panchina */
(() => {
  const campo = document.querySelector("[data-panchina]");
  const bottone = document.querySelector("[data-cambi]");
  if (!campo || !bottone || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const OGNI = 5000;
  const panchina = JSON.parse(campo.dataset.panchina);
  const posti = [...campo.children];
  const ruolo = (li) => Number(li.dataset.ruolo);
  let fermo = false;
  let visibile = false;
  let ultimo = null;

  // Portiere con portiere, stesso ruolo se c'è; chi non ha ruolo entra al posto di un giocatore di movimento
  const postoPer = (chi) => {
    const possibili = posti.filter((li) => li !== ultimo && ruolo(li) === chi.r);
    const altri = chi.r === 0 ? [] : posti.filter((li) => li !== ultimo && ruolo(li) !== 0);
    const scelti = possibili.length ? possibili : altri;
    return scelti[Math.floor(Math.random() * scelti.length)];
  };

  async function cambio() {
    if (fermo || !visibile || document.hidden) return;
    const i = panchina.findIndex(postoPer);
    if (i < 0) return;
    const entra = panchina[i];
    const li = postoPer(entra);
    const maglia = li.querySelector("svg");
    const nome = li.querySelector("span");
    const gira = (da, a, easing) => {
      nome.animate({ opacity: [da ? 0 : 1, a ? 0 : 1] }, { duration: 260, fill: "forwards" });
      return maglia.animate({ transform: [`rotateY(${da}deg)`, `rotateY(${a}deg)`] }, { duration: 260, easing, fill: "forwards" }).finished;
    };
    panchina.splice(i, 1);
    ultimo = li;
    await gira(0, 90, "ease-in");
    const numero = maglia.querySelector("text");
    panchina.push({ n: numero.textContent, c: nome.textContent, r: ruolo(li) });
    numero.textContent = entra.n;
    nome.textContent = entra.c;
    li.dataset.ruolo = entra.r;
    await gira(-90, 0, "ease-out");
    [maglia, nome].forEach((el) => el.getAnimations().filter((a) => !(a instanceof CSSAnimation)).forEach((a) => a.cancel()));
  }

  new IntersectionObserver(([v]) => (visibile = v.isIntersecting), { threshold: 0.4 }).observe(campo);
  bottone.hidden = false;
  bottone.addEventListener("click", () => {
    fermo = !fermo;
    bottone.textContent = fermo ? "Riprendi i cambi" : "Ferma i cambi";
  });
  setInterval(cambio, OGNI);
})();
