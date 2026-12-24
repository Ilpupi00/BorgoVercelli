/** Prenotazione di un campo: giorno, orario, dati. L'admin riempie il carrello. */
import CarrelloPrenotazioni from "./components/CarrelloPrenotazioni.js";

const $ = (id) => document.getElementById(id);
const modulo = $("prenota");

const nomiCampi = JSON.parse($("nomiCampi")?.textContent || "null");
const carrello = nomiCampi && new CarrelloPrenotazioni({
  nomeCampo: (id) => nomiCampi[id] || `Campo ${id}`,
  dopoConferma: () => modulo && caricaOrari(),
});

const GIORNI_IN_VISTA = 14;
const scelta = { data: "", inizio: "", fine: "" };
let richiesta = 0;

const data = (iso) => new Date(`${iso}T12:00:00`);
const piu = (iso, giorni) => {
  const d = data(iso);
  d.setDate(d.getDate() + giorni);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const scritta = (iso, opzioni) => data(iso).toLocaleDateString("it-IT", opzioni);
const festivo = (iso) => [0, 6].includes(data(iso).getDay());

/** Una scelta singola (radio) con testo proprio. */
function opzione(nome, valore, testo, sotto) {
  const label = document.createElement("label");
  const input = Object.assign(document.createElement("input"), { type: "radio", name: nome, value: valore });
  const corpo = document.createElement("span");
  if (sotto) corpo.append(Object.assign(document.createElement("small"), { textContent: sotto }));
  corpo.append(Object.assign(document.createElement("b"), { textContent: testo }));
  label.append(input, corpo);
  return label;
}

function avviso(testo, telefono) {
  const p = Object.assign(document.createElement("p"), { className: "pb-avviso", textContent: testo });
  if (telefono) p.append(" ", Object.assign(document.createElement("a"), { href: `tel:${telefono.replace(/[^+\d]/g, "")}`, textContent: telefono }));
  return p;
}

function errore(testo, campo) {
  const box = $("errore");
  document.querySelectorAll("[aria-invalid]").forEach((n) => n.removeAttribute("aria-invalid"));
  if (box) {
    box.textContent = testo || "";
    box.hidden = !testo;
  }
  if (campo) {
    campo.setAttribute("aria-invalid", "true");
    campo.focus();
  }
}

function riepilogo() {
  $("rGiorno").textContent = scelta.data ? scritta(scelta.data, { weekday: "long", day: "numeric", month: "long" }) : "Da scegliere";
  $("rOrario").textContent = scelta.inizio && scelta.fine ? `${scelta.inizio} – ${scelta.fine}` : "Da scegliere";
  const url = new URL(location.href);
  url.search = "";
  if (scelta.data) url.searchParams.set("data", scelta.data);
  if (scelta.inizio) url.searchParams.set("ora", scelta.inizio);
  history.replaceState(null, "", url);
}

function orario(inizio = "", fine = "") {
  Object.assign(scelta, { inizio, fine });
  riepilogo();
}

async function caricaOrari(preferito) {
  const box = $("orari");
  const mia = ++richiesta;
  orario();
  $("dalle").value = $("alle").value = "";
  // Nel weekend le prenotazioni si prendono per telefono; l'admin può inserirle.
  const chiuso = festivo(scelta.data) && !carrello;
  $("libero").hidden = chiuso;
  if (chiuso) {
    box.replaceChildren(avviso("Sabato e domenica si prenota per telefono:", modulo.dataset.telefonoAsd));
    return;
  }
  box.setAttribute("aria-busy", "true");
  try {
    const res = await fetch(`/prenotazione/campi/${modulo.dataset.campo}/disponibilita?data=${scelta.data}`);
    if (!res.ok) throw new Error();
    const orari = await res.json();
    if (mia !== richiesta) return; // nel frattempo è stato scelto un altro giorno
    box.replaceChildren(...(orari.length
      ? orari.map((o) => {
          const [inizio, fine] = [o.inizio.slice(0, 5), o.fine.slice(0, 5)];
          const voce = opzione("orario", `${inizio}|${fine}`, inizio, "");
          voce.lastChild.append(Object.assign(document.createElement("small"), { textContent: `fino alle ${fine}` }));
          if (inizio === preferito) {
            voce.firstChild.checked = true;
            orario(inizio, fine);
          }
          return voce;
        })
      : [avviso("Nessun orario libero in questo giorno. Provane un altro.")]));
  } catch {
    if (mia === richiesta) box.replaceChildren(avviso("Non riesco a caricare gli orari. Controlla la connessione e scegli di nuovo il giorno."));
  } finally {
    if (mia === richiesta) box.removeAttribute("aria-busy");
  }
}

function scegliGiorno(iso, preferito) {
  scelta.data = iso;
  const radio = modulo.querySelector(`input[name="giorno"][value="${iso}"]`);
  modulo.querySelectorAll('input[name="giorno"]').forEach((r) => { r.checked = r === radio; });
  $("data").value = radio ? "" : iso;
  errore("");
  return caricaOrari(preferito);
}

function avviaModulo() {
  const { oggi } = modulo.dataset;
  $("giorni").append(...Array.from({ length: GIORNI_IN_VISTA }, (_, n) => {
    const iso = piu(oggi, n);
    const nome = n === 0 ? "Oggi" : n === 1 ? "Domani" : scritta(iso, { weekday: "short" });
    const voce = opzione("giorno", iso, scritta(iso, { day: "numeric" }), nome);
    voce.lastChild.append(Object.assign(document.createElement("small"), { textContent: scritta(iso, { month: "short" }) }));
    voce.classList.toggle("is-weekend", festivo(iso));
    return voce;
  }));

  const parametri = new URLSearchParams(location.search);
  const chiesta = parametri.get("data") || "";
  const valida = /^\d{4}-\d{2}-\d{2}$/.test(chiesta) && !Number.isNaN(data(chiesta).getTime()) && chiesta >= oggi;
  let primo = oggi;
  while (!carrello && festivo(primo)) primo = piu(primo, 1);
  scegliGiorno(valida ? chiesta : primo, parametri.get("ora"));
  modulo.querySelector('input[name="giorno"]:checked')?.parentElement.scrollIntoView({ block: "nearest", inline: "center" });

  $("giorni").addEventListener("change", (e) => scegliGiorno(e.target.value));
  $("data").addEventListener("change", (e) => { if (e.target.value >= oggi) scegliGiorno(e.target.value); });
  $("orari").addEventListener("change", (e) => {
    $("dalle").value = $("alle").value = "";
    errore("");
    orario(...e.target.value.split("|"));
  });
  $("apriLibero").addEventListener("click", () => {
    const apri = $("liberoCampi").hidden;
    $("liberoCampi").hidden = !apri;
    $("apriLibero").setAttribute("aria-expanded", String(apri));
    if (apri) $("dalle").focus();
  });
  $("liberoCampi").addEventListener("input", () => {
    modulo.querySelectorAll('input[name="orario"]').forEach((r) => { r.checked = false; });
    orario($("dalle").value, $("alle").value);
  });
  $("tipoDocumento")?.addEventListener("change", (e) => {
    $("documentoCampo").hidden = !e.target.value;
    $("documento").value = "";
  });
  // Il login riporta qui, con giorno e orario già scelti
  $("accedi")?.addEventListener("click", () => {
    try { sessionStorage.setItem("tornaA", location.pathname + location.search); } catch { /* si torna alla home */ }
  });
  modulo.addEventListener("submit", invia);
  if ($("captcha")) mostraCaptcha();
}

let captcha = null;
function mostraCaptcha(tentativi = 40) {
  if (window.turnstile) {
    captcha = window.turnstile.render("#captcha", { sitekey: $("captcha").dataset.sitekey, size: "flexible" });
  } else if (tentativi) setTimeout(mostraCaptcha, 250, tentativi - 1);
}

/** Dati pronti per il server, oppure null dopo aver mostrato l'errore. */
function raccogli() {
  if (!scelta.inizio || !scelta.fine) {
    errore("Scegli un orario.", $("liberoCampi").hidden ? modulo.querySelector('input[name="orario"]') : $("dalle"));
    return null;
  }
  if (scelta.inizio >= scelta.fine) {
    errore("L'orario di fine deve venire dopo quello di inizio.", $("alle"));
    return null;
  }
  let telefono = $("telefono").value.replace(/[^+\d]/g, "").replace(/^00/, "+");
  if (telefono && !telefono.startsWith("+")) telefono = `+39${telefono}`;
  if (!/^\+39\d{9,10}$/.test(telefono)) {
    errore("Scrivi un numero di telefono italiano, per esempio +39 333 1234567.", $("telefono"));
    return null;
  }
  const tipo = $("tipoDocumento").value;
  const documento = $("documento").value.trim().toUpperCase();
  if (tipo === "CF" && !/^[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]$/.test(documento)) {
    errore("Il codice fiscale non è corretto: servono 16 caratteri.", $("documento"));
    return null;
  }
  if (tipo === "ID" && documento.length < 5) {
    errore("Il numero del documento è troppo corto.", $("documento"));
    return null;
  }
  return {
    campo_id: Number(modulo.dataset.campo),
    data_prenotazione: scelta.data,
    ora_inizio: scelta.inizio,
    ora_fine: scelta.fine,
    note: $("note").value.trim() || null,
    telefono,
    tipo_documento: tipo || null,
    codice_fiscale: tipo === "CF" ? documento : null,
    numero_documento: tipo === "ID" ? documento : null,
  };
}

const postJson = (url, corpo) => fetch(url, {
  method: "POST",
  headers: { "Content-Type": "application/json", Accept: "application/json" },
  body: JSON.stringify(corpo),
});

async function invia(evento) {
  evento.preventDefault();
  if (!$("conferma")) return;
  errore("");
  const dati = raccogli();
  if (!dati) return;
  const bottone = $("conferma");
  bottone.disabled = true;
  try {
    if (carrello) {
      const controllo = await postJson("/prenotazione/prenotazioni/check", {
        campo_id: dati.campo_id, data: dati.data_prenotazione, inizio: dati.ora_inizio, fine: dati.ora_fine,
      });
      const esito = await controllo.json().catch(() => ({}));
      const problema = esito.ok ? carrello.aggiungi(dati) : esito.message || esito.error || "Orario non disponibile.";
      if (problema) errore(problema);
      return;
    }
    const token = window.turnstile && captcha !== null ? window.turnstile.getResponse(captcha) : "";
    if (!token) {
      errore("Completa la verifica di sicurezza qui sopra e riprova.");
      return;
    }
    const res = await postJson("/prenotazione/prenotazioni", { ...dati, "cf-turnstile-response": token });
    const esito = await res.json().catch(() => ({}));
    if (res.ok && esito.success) {
      $("fattoTesto").textContent = `${document.querySelector("h1").textContent}, ${$("rGiorno").textContent}, ${$("rOrario").textContent}.`;
      modulo.hidden = true;
      $("fatto").hidden = false;
      $("fatto").focus();
      return;
    }
    window.turnstile.reset(captcha); // ogni verifica vale per un solo invio
    if (res.status === 409) await caricaOrari();
    errore(res.status === 401 ? "La sessione è scaduta: accedi di nuovo." : esito.message || esito.error || "Prenotazione non riuscita. Riprova.");
  } catch {
    errore("Errore di rete: controlla la connessione e riprova.");
  } finally {
    bottone.disabled = false;
  }
}

if (modulo) avviaModulo();
