/** Moduli a pagina intera: controlli del browser, invio all'endpoint indicato, ritorno all'elenco. */
const form = document.getElementById("formPagina");
const { azione, metodo, formato, indietro, prepara } = form.dataset;
const avviso = form.querySelector(".fp-avviso");
const bottone = form.querySelector("[type=submit]");
const campi = [...form.elements].filter((el) => el.name);
const MAX_FOTO = 5 * 1024 * 1024;
let modificato = false;

const valoreDi = (nome) => new FormData(form).get(nome) ?? "";

/* ---------- Campi che dipendono da altri ---------- */
function aggiornaCondizioni() {
  for (const blocco of form.querySelectorAll("[data-se]")) {
    const visibile = valoreDi(blocco.dataset.se) === blocco.dataset.vale;
    blocco.hidden = !visibile;
    blocco.querySelectorAll("input, select, textarea").forEach((el) => (el.disabled = !visibile));
  }
}

/* ---------- Errori ---------- */
function messaggio(el) {
  if (el.type === "file" && el.files[0]?.size > MAX_FOTO) return "La foto supera i 5 MB";
  if (el.type === "hidden") return el.disabled || el.value ? "" : "Scegli una persona dai risultati";
  if (el.dataset.dopo && el.value && el.value <= valoreDi(el.dataset.dopo)) return "Deve essere dopo l'ora di inizio";
  if (el.required && typeof el.value === "string" && el.type !== "file" && el.type !== "radio" && el.value && !el.value.trim()) return "Campo obbligatorio";
  if (el.validity.valid) return "";
  if (el.validity.valueMissing) return el.type === "radio" ? "Scegli una voce" : "Campo obbligatorio";
  return el.dataset.errore || el.validationMessage;
}

function controlla(el) {
  const testo = messaggio(el);
  const blocco = el.closest(".fp-campo");
  const riga = blocco?.querySelector(".fp-errore");
  if (!riga) return !testo;
  riga.textContent = testo;
  riga.hidden = !testo;
  const visibile = el.type === "hidden" ? blocco.querySelector("[type=search]") : el;
  if (testo) visibile.setAttribute("aria-invalid", "true");
  else blocco.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid"));
  return !testo;
}

function mostraAvviso(testo) {
  avviso.textContent = testo;
  avviso.hidden = !testo;
  if (testo) avviso.scrollIntoView({ block: "nearest" });
}

/* ---------- Dati da inviare ---------- */
function pulito(el) {
  let v = el.value.trim();
  if (el.dataset.senzaSpazi !== undefined) v = v.replace(/\s/g, "");
  if (el.dataset.maiuscolo !== undefined) v = v.toUpperCase();
  return v;
}

function corpoMultipart() {
  const dati = new FormData();
  for (const el of campi) {
    if (el.disabled) continue;
    if (el.type === "file") {
      if (el.files[0]) dati.append(el.name, el.files[0]);
    } else if (["checkbox", "radio"].includes(el.type)) {
      if (el.checked) dati.append(el.name, el.value);
    } else if (pulito(el)) dati.append(el.name, pulito(el));
  }
  return dati;
}

function corpoJson() {
  const dati = JSON.parse(form.dataset.fissi);
  for (const el of campi) {
    if (el.disabled || (el.type === "radio" && !el.checked)) continue;
    if (el.type === "checkbox") {
      dati[el.name] = el.checked;
      continue;
    }
    const v = pulito(el);
    if (v === "") {
      // Date e numeri vuoti non hanno un valore da salvare
      if (el.dataset.nullo !== undefined || el.dataset.numero !== undefined || el.type === "date") dati[el.name] = null;
      else dati[el.name] = "";
    } else dati[el.name] = el.dataset.numero !== undefined ? Number(v) : v;
  }
  return prepara === "tema" ? conColori(dati) : dati;
}

/** Dai sei colori scelti ai colori completi del tema. */
function conColori({ nome, slug, descrizione, primario, sfondo, superficie, testo, menu, piede }) {
  return {
    nome, slug, descrizione,
    colori: {
      primary: primario, primary_hover: `${primario}cc`, secondary: primario,
      success: "#22c55e", danger: "#ef4444", warning: "#f59e0b", info: "#3b82f6",
      background: sfondo, surface: superficie, text_primary: testo, text_secondary: `${testo}99`, border: "#e2e8f0",
      card_background: sfondo, card_border: "#e2e8f0", card_shadow: "0 1px 3px rgba(0,0,0,0.1)",
      btn_primary_bg: primario, btn_primary_text: "#ffffff", btn_primary_hover: `${primario}cc`,
      input_bg: sfondo, input_border: "#cbd5e1", input_text: testo,
      navbar_bg: `linear-gradient(135deg, ${menu} 0%, ${menu}cc 100%)`, navbar_text: "#ffffff",
      footer_bg: piede, footer_text: "#cbd5e1",
    },
  };
}

async function invia() {
  const json = formato === "json";
  let res;
  try {
    res = await fetch(azione, {
      method: metodo,
      redirect: "manual", // chi salva può rispondere rimandando all'elenco: ci torniamo da qui
      headers: { Accept: "application/json", ...(json && { "Content-Type": "application/json" }) },
      body: json ? JSON.stringify(corpoJson()) : corpoMultipart(),
    });
  } catch {
    throw new Error("Connessione assente. Riprova.");
  }
  if (res.type === "opaqueredirect") return;
  const risposta = await res.json().catch(() => ({}));
  if (res.ok && risposta.success !== false) return;
  if (res.status === 401) throw new Error("La sessione è scaduta. Accedi di nuovo in un'altra scheda e riprova.");
  const testo = [risposta.error, risposta.message, risposta.errors?.[0]?.msg].find((t) => typeof t === "string" && t);
  throw new Error(testo || "Non è stato possibile salvare. Riprova.");
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (bottone.disabled) return;
  mostraAvviso("");
  // Un solo giro per gruppo di radio: il messaggio è lo stesso
  const errati = campi.filter((el) => !el.disabled && !controlla(el));
  if (errati.length) {
    const primo = errati[0].type === "hidden" ? errati[0].closest(".fp-campo").querySelector("[type=search]") : errati[0];
    primo.focus({ preventScroll: true });
    primo.closest(".fp-campo").scrollIntoView({ block: "center" });
    return;
  }
  const testo = bottone.textContent;
  bottone.disabled = true;
  bottone.textContent = "Salvataggio in corso";
  try {
    await invia();
    modificato = false;
    bottone.textContent = "Salvato";
    location.replace(indietro);
  } catch (err) {
    mostraAvviso(err.message);
    bottone.disabled = false;
    bottone.textContent = testo;
  }
});

form.addEventListener("input", (e) => {
  modificato = true;
  aggiornaCondizioni();
  if (e.target.closest(".fp-campo")?.querySelector("[aria-invalid]") && e.target.name) controlla(e.target);
  aggiornaAnteprima();
});
form.addEventListener("change", (e) => {
  if (e.target.type === "file") mostraFoto(e.target);
});
addEventListener("beforeunload", (e) => {
  if (modificato) e.preventDefault();
});

/* ---------- Foto ---------- */
function mostraFoto(input) {
  const img = input.parentElement.querySelector("img");
  if (!controlla(input) || !input.files[0]) return;
  if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
  img.src = URL.createObjectURL(input.files[0]);
  img.hidden = false;
}
for (const area of form.querySelectorAll(".fp-carica")) {
  // Il file input copre tutta l'area: il rilascio lo gestisce già il browser
  area.addEventListener("dragover", () => area.classList.add("is-sopra"));
  for (const evento of ["dragleave", "drop"]) area.addEventListener(evento, () => area.classList.remove("is-sopra"));
}

/* ---------- Password ---------- */
for (const b of form.querySelectorAll(".fp-password button")) {
  b.addEventListener("click", () => {
    const campo = b.previousElementSibling;
    const mostra = campo.type === "password";
    campo.type = mostra ? "text" : "password";
    b.setAttribute("aria-pressed", mostra);
    b.firstElementChild.className = `bi bi-eye${mostra ? "-slash" : ""}`;
  });
}

/* ---------- Ricerca di una persona ---------- */
for (const campo of form.querySelectorAll("[data-fonte]")) {
  const nascosto = campo.nextElementSibling;
  const lista = nascosto.nextElementSibling;
  let attesa;
  let richiesta;
  const avvisa = (testo) => {
    const p = document.createElement("p");
    p.textContent = testo;
    lista.replaceChildren(p);
  };
  const voce = (u) => {
    const b = document.createElement("button");
    b.type = "button";
    const nome = `${u.nome} ${u.cognome}`;
    const email = document.createElement("small");
    email.textContent = u.email;
    b.append(nome, email);
    b.addEventListener("click", () => {
      nascosto.value = u.id;
      campo.value = nome;
      lista.replaceChildren();
      controlla(nascosto);
    });
    return b;
  };
  campo.addEventListener("input", () => {
    nascosto.value = "";
    clearTimeout(attesa);
    richiesta?.abort();
    const q = campo.value.trim();
    if (q.length < 2) return lista.replaceChildren();
    attesa = setTimeout(async () => {
      richiesta = new AbortController();
      try {
        const res = await fetch(campo.dataset.fonte + encodeURIComponent(q), { headers: { Accept: "application/json" }, signal: richiesta.signal });
        if (!res.ok) throw new Error(res.status);
        const { users } = await res.json();
        if (users.length) lista.replaceChildren(...users.slice(0, 8).map(voce));
        else avvisa("Nessuna persona trovata");
      } catch (err) {
        if (err.name !== "AbortError") avvisa("La ricerca non ha funzionato. Riprova.");
      }
    }, 250);
  });
}

/* ---------- Nome breve ricavato dal nome ---------- */
for (const campo of form.querySelectorAll("[data-da-nome]")) {
  let aMano = false;
  campo.addEventListener("input", () => (aMano = campo.value !== ""));
  form.elements[campo.dataset.daNome].addEventListener("input", (e) => {
    if (aMano) return;
    campo.value = e.target.value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  });
}

/* ---------- Anteprima del popup ---------- */
const pop = form.querySelector(".fp-pop");
function aggiornaAnteprima() {
  if (!pop) return;
  pop.querySelectorAll("[data-mostra]").forEach((el) => (el.textContent = valoreDi(el.dataset.mostra) || el.dataset.vuoto || ""));
  pop.style.setProperty("--uno", valoreDi("colore_primario"));
  pop.style.setProperty("--due", valoreDi("colore_secondario"));
}

aggiornaCondizioni();
aggiornaAnteprima();
