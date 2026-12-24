/** Calendario prenotazioni (admin): mese, settimana, giorno e report Excel. */
(() => {
  "use strict";

  const MESI = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
  const GIORNI = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];
  const STATI = { in_attesa: "In attesa", confermata: "Confermate", svolta: "Svolte", annullata: "Annullate", scaduta: "Non confermate" };
  const STATO = { in_attesa: "In attesa", confermata: "Confermata", svolta: "Svolta", annullata: "Annullata", scaduta: "Non confermata" };
  const telefono = matchMedia("(max-width: 767.98px)");
  const $ = (id) => document.getElementById(id);

  const prenotazioni = JSON.parse($("datiPrenotazioni").textContent);
  const stato = { vista: "mese", data: new Date(), campo: "", filtro: "" };

  // ---------- Date e testo ----------
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const daIso = (s) => new Date(`${s}T00:00:00`);
  const piu = (d, giorni) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + giorni);
  const lunedi = (d) => piu(d, -((d.getDay() + 6) % 7));
  const nomeGiorno = (d) => GIORNI[(d.getDay() + 6) % 7];
  const ora = (s) => String(s || "").slice(0, 5);
  const ore = (s) => { const [h, m] = ora(s).split(":").map(Number); return h + (m || 0) / 60; };
  const quante = (n) => `${n} prenotazion${n === 1 ? "e" : "i"}`;
  const chi = (p) => p.squadra || p.utente || "Senza nome";

  /** Crea un elemento; i figli testuali entrano come testo, mai come HTML. */
  const el = (tag, classe, ...figli) => {
    const nodo = document.createElement(tag);
    if (classe) nodo.className = classe;
    nodo.append(...figli.filter((f) => f != null && f !== ""));
    return nodo;
  };
  const icona = (nome) => {
    const i = el("i", `bi bi-${nome}`);
    i.setAttribute("aria-hidden", "true");
    return i;
  };

  /** Primo e ultimo giorno del periodo che contiene `d`. */
  function limiti(tipo, d) {
    if (tipo === "giorno") return [d, d];
    if (tipo === "settimana") return [lunedi(d), piu(lunedi(d), 6)];
    if (tipo === "anno") return [new Date(d.getFullYear(), 0, 1), new Date(d.getFullYear(), 11, 31)];
    return [new Date(d.getFullYear(), d.getMonth(), 1), new Date(d.getFullYear(), d.getMonth() + 1, 0)];
  }
  function sposta(tipo, d, verso) {
    if (tipo === "giorno") return piu(d, verso);
    if (tipo === "settimana") return piu(d, verso * 7);
    if (tipo === "anno") return new Date(d.getFullYear() + verso, 0, 1);
    return new Date(d.getFullYear(), d.getMonth() + verso, 1);
  }
  function etichetta(tipo, d) {
    if (tipo === "giorno") return `${nomeGiorno(d)} ${d.getDate()} ${MESI[d.getMonth()].toLowerCase()} ${d.getFullYear()}`;
    if (tipo === "anno") return String(d.getFullYear());
    if (tipo === "mese") return `${MESI[d.getMonth()]} ${d.getFullYear()}`;
    const [da, a] = limiti(tipo, d);
    const mese = (x) => MESI[x.getMonth()].toLowerCase();
    return `${da.getDate()}${da.getMonth() === a.getMonth() ? "" : ` ${mese(da)}`} – ${a.getDate()} ${mese(a)} ${a.getFullYear()}`;
  }

  const nelPeriodo = ([da, a]) => prenotazioni.filter((p) => p.data >= iso(da) && p.data <= iso(a) && (!stato.campo || String(p.campo_id) === stato.campo));
  const visibili = (da, a = da) => nelPeriodo([da, a]).filter((p) => !stato.filtro || p.stato === stato.filtro);

  // ---------- Vista mese ----------
  function mese() {
    const [primo, ultimo] = limiti("mese", stato.data);
    const oggi = iso(new Date());
    const griglia = el("div", "cal-mese");
    GIORNI.forEach((g) => {
      const nome = el("div", "cal-mese-giorno", g.slice(0, 3));
      nome.setAttribute("aria-hidden", "true");
      griglia.append(nome);
    });
    for (let d = lunedi(primo); d <= ultimo || d.getDay() !== 1; d = piu(d, 1)) {
      const giorno = d;
      if (d.getMonth() !== primo.getMonth()) {
        griglia.append(el("div", "cal-casella is-fuori", el("span", "cal-num", String(d.getDate()))));
        continue;
      }
      const lista = visibili(d);
      const casella = el("button", "cal-casella", el("span", "cal-num", String(d.getDate())));
      casella.type = "button";
      casella.setAttribute("aria-label", `${etichetta("giorno", d)}, ${lista.length ? quante(lista.length) : "nessuna prenotazione"}`);
      if (iso(d) === oggi) { casella.classList.add("is-oggi"); casella.setAttribute("aria-current", "date"); }
      const mostra = lista.length > 3 ? 2 : 3;
      const righe = el("span", "cal-righe", ...lista.slice(0, mostra).map((p) =>
        el("span", `cal-riga st-${p.stato}`, el("b", "", ora(p.ora_inizio)), el("span", "", chi(p)))));
      if (lista.length > mostra) righe.append(el("span", "cal-altre", `+${lista.length - mostra} altre`));
      casella.append(righe);
      casella.addEventListener("click", () => apriDettaglio(giorno, visibili(giorno)));
      griglia.append(casella);
    }
    return griglia;
  }

  // ---------- Vista a orari (settimana e giorno) ----------
  /** Affianca le prenotazioni che si sovrappongono nella stessa colonna. */
  function corsie(lista) {
    const esito = [];
    let gruppo = [];
    let fine = 0;
    const chiudi = () => {
      const quanteCorsie = Math.max(0, ...gruppo.map((g) => g.corsia + 1));
      gruppo.forEach((g) => esito.push({ ...g, quanteCorsie }));
      gruppo = [];
    };
    [...lista].sort((a, b) => ore(a.ora_inizio) - ore(b.ora_inizio)).forEach((p) => {
      if (ore(p.ora_inizio) >= fine) chiudi();
      const occupate = new Set(gruppo.filter((g) => ore(g.p.ora_fine) > ore(p.ora_inizio)).map((g) => g.corsia));
      let corsia = 0;
      while (occupate.has(corsia)) corsia++;
      gruppo.push({ p, corsia });
      fine = Math.max(fine, ore(p.ora_fine));
    });
    chiudi();
    return esito;
  }

  function orari(colonne) {
    const tutte = colonne.flatMap((c) => c.lista);
    const da = Math.min(8, ...tutte.map((p) => Math.floor(ore(p.ora_inizio))));
    const a = Math.max(23, ...tutte.map((p) => Math.ceil(ore(p.ora_fine))));
    const griglia = el("div", "cal-orari");
    griglia.style.setProperty("--colonne", colonne.length);
    griglia.style.setProperty("--ore", a - da);

    griglia.append(el("div", "cal-angolo"));
    colonne.forEach((c) => {
      const testa = el(c.apri ? "button" : "div", `cal-testa${c.oggi ? " is-oggi" : ""}`, el("span", "", c.nome), c.numero ? el("strong", "", c.numero) : null);
      if (c.apri) { testa.type = "button"; testa.title = "Apri la giornata"; testa.addEventListener("click", c.apri); }
      griglia.append(testa);
    });
    const asse = el("div", "cal-asse");
    for (let h = da; h < a; h++) asse.append(el("span", "", `${String(h).padStart(2, "0")}:00`));
    griglia.append(asse);

    const adesso = new Date();
    const oraAdesso = adesso.getHours() + adesso.getMinutes() / 60;
    colonne.forEach((c) => {
      const colonna = el("div", `cal-colonna${c.oggi ? " is-oggi" : ""}`);
      corsie(c.lista).forEach(({ p, corsia, quanteCorsie }) => {
        const stretto = quanteCorsie > 1;
        const blocco = el("button", `cal-blocco st-${p.stato}`,
          el("b", "", stretto ? ora(p.ora_inizio) : `${ora(p.ora_inizio)} – ${ora(p.ora_fine)}`), el("span", "", chi(p)),
          el("small", "", stretto ? c.sotto(p)?.replace(/^campo\s+/i, "") : c.sotto(p)));
        blocco.type = "button";
        blocco.style.setProperty("--da", ore(p.ora_inizio) - da);
        blocco.style.setProperty("--durata", Math.max(ore(p.ora_fine) - ore(p.ora_inizio), 0.5));
        blocco.style.left = `${(corsia / quanteCorsie) * 100}%`;
        blocco.style.width = `${100 / quanteCorsie}%`;
        blocco.setAttribute("aria-label", `${STATO[p.stato] || p.stato}, ${ora(p.ora_inizio)} – ${ora(p.ora_fine)}, ${chi(p)}, ${p.campo || ""}`);
        blocco.addEventListener("click", () => apriDettaglio(daIso(p.data), [p]));
        colonna.append(blocco);
      });
      if (c.oggi && oraAdesso >= da && oraAdesso <= a) {
        const linea = el("div", "cal-adesso");
        linea.style.setProperty("--da", oraAdesso - da);
        colonna.append(linea);
      }
      griglia.append(colonna);
    });
    return el("div", "cal-scorri", griglia);
  }

  const vuoto = (testo) => el("p", "cal-vuoto", icona("calendar2-check"), testo);

  function settimana() {
    const inizio = lunedi(stato.data);
    const oggi = iso(new Date());
    const giorni = GIORNI.map((_, i) => piu(inizio, i));
    if (telefono.matches) {
      const agenda = giorni.filter((d) => visibili(d).length).map((d) => el("section", "cal-agenda", el("h3", "", etichetta("giorno", d)), ...visibili(d).map(scheda)));
      return agenda.length ? el("div", "", ...agenda) : vuoto("Nessuna prenotazione in questa settimana.");
    }
    return orari(giorni.map((d) => ({
      nome: nomeGiorno(d).slice(0, 3), numero: String(d.getDate()), oggi: iso(d) === oggi, lista: visibili(d), sotto: (p) => p.campo,
      apri: () => { stato.data = d; cambiaVista("giorno"); },
    })));
  }

  /** Giorno: una colonna per campo. */
  function giorno() {
    const lista = visibili(stato.data);
    const campi = new Map([...$("filtroCampo").options].filter((o) => o.value && (!stato.campo || o.value === stato.campo)).map((o) => [o.value, o.textContent]));
    lista.forEach((p) => campi.set(String(p.campo_id), p.campo || "Campo eliminato"));
    if (!campi.size) return vuoto("Nessuna prenotazione in questo giorno.");
    const oggi = iso(stato.data) === iso(new Date());
    return orari([...campi].map(([id, nome]) => ({ nome, oggi, lista: lista.filter((p) => String(p.campo_id) === id), sotto: (p) => p.attivita || STATO[p.stato] })));
  }

  // ---------- Dettaglio ----------
  function scheda(p) {
    const riga = (nome, valore) => (valore ? el("li", "", icona(nome), valore) : null);
    const tel = p.telefono ? el("a", "", p.telefono) : null;
    if (tel) tel.href = `tel:${p.telefono.replace(/[^+\d]/g, "")}`;
    return el("article", `cal-scheda st-${p.stato}`,
      el("div", "cal-scheda-testa", el("strong", "", `${ora(p.ora_inizio)} – ${ora(p.ora_fine)}`), el("span", "cal-pillola", STATO[p.stato] || p.stato)),
      el("h3", "", p.campo || "Campo eliminato"),
      el("ul", "", riga("person", p.utente), riga("people", p.squadra), riga("tag", p.attivita), riga("telephone", tel), riga("chat-left-text", p.note)));
  }

  function apriDettaglio(d, lista) {
    $("dettaglioTitolo").textContent = etichetta("giorno", d);
    $("dettaglioCorpo").replaceChildren(...(lista.length ? lista.map(scheda) : [vuoto("Nessuna prenotazione.")]));
    $("apriGiorno").hidden = stato.vista === "giorno";
    $("apriGiorno").onclick = () => { $("dettaglio").close(); stato.data = d; cambiaVista("giorno"); };
    $("dettaglio").showModal();
  }

  // ---------- Disegno ----------
  function disegna(verso = 0) {
    $("periodo").textContent = etichetta(stato.vista, stato.data);
    const tutte = nelPeriodo(limiti(stato.vista, stato.data));
    $("stati").replaceChildren(...["", ...Object.keys(STATI)].map((s) => {
      const n = s ? tutte.filter((p) => p.stato === s).length : tutte.length;
      const bottone = el("button", `cal-stato${s ? ` st-${s}` : ""}`, s ? STATI[s] : "Tutte", el("b", "", String(n)));
      bottone.type = "button";
      bottone.dataset.stato = s;
      bottone.setAttribute("aria-pressed", String(stato.filtro === s));
      return bottone;
    }));
    document.querySelectorAll("[data-vista]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.vista === stato.vista)));
    const nuova = { mese, settimana, giorno }[stato.vista]();
    nuova.style.setProperty("--verso", verso);
    nuova.classList.add("cal-entra");
    $("vista").replaceChildren(nuova);
  }
  function cambiaVista(vista) { stato.vista = vista; disegna(); }
  function vai(verso) { stato.data = sposta(stato.vista, stato.data, verso); disegna(verso); }

  document.querySelectorAll("[data-vista]").forEach((b) => b.addEventListener("click", () => cambiaVista(b.dataset.vista)));
  document.querySelectorAll("[data-sposta]").forEach((b) => b.addEventListener("click", () => vai(Number(b.dataset.sposta))));
  $("vaiOggi").addEventListener("click", () => { stato.data = new Date(); disegna(); });
  $("filtroCampo").addEventListener("change", (e) => { stato.campo = e.target.value; disegna(); });
  $("stati").addEventListener("click", (e) => {
    const b = e.target.closest("[data-stato]");
    if (!b) return;
    stato.filtro = b.dataset.stato === stato.filtro ? "" : b.dataset.stato;
    disegna();
    $("stati").querySelector(`[data-stato="${stato.filtro}"]`).focus();
  });
  telefono.addEventListener("change", () => disegna());
  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector("dialog[open]") || e.target.closest("input, select, textarea")) return;
    if (e.key === "ArrowLeft") vai(-1);
    if (e.key === "ArrowRight") vai(1);
  });
  document.querySelectorAll(".cal-dialog").forEach((dialogo) => {
    dialogo.addEventListener("click", (e) => { if (e.target === dialogo || e.target.closest("[data-chiudi]")) dialogo.close(); });
  });

  // ---------- Report Excel ----------
  const modulo = $("reportForm");
  const report = { data: new Date() };
  Object.entries(STATI).forEach(([valore, nome]) => modulo.stato.add(new Option(nome, valore)));

  function periodoReport() {
    const tipo = modulo.tipo.value;
    return tipo === "date" ? [modulo.dataInizio.value, modulo.dataFine.value] : limiti(tipo, report.data).map(iso);
  }
  function aggiornaReport() {
    const tipo = modulo.tipo.value;
    $("reportDate").hidden = tipo !== "date";
    $("reportScorri").hidden = tipo === "date";
    modulo.dataInizio.required = modulo.dataFine.required = tipo === "date";
    if (tipo !== "date") {
      $("reportPeriodo").textContent = etichetta(tipo, report.data);
      [modulo.dataInizio.value, modulo.dataFine.value] = periodoReport();
    }
    modulo.dataFine.min = modulo.dataInizio.value;
    const [da, a] = periodoReport();
    const n = prenotazioni.filter((p) => p.data >= da && p.data <= a && (!modulo.campo.value || String(p.campo_id) === modulo.campo.value) && (!modulo.stato.value || p.stato === modulo.stato.value)).length;
    $("reportConteggio").textContent = quante(n);
    $("reportErrore").hidden = true;
  }

  $("apriReport").addEventListener("click", () => {
    report.data = new Date(stato.data);
    modulo.tipo.value = stato.vista;
    modulo.campo.value = stato.campo;
    modulo.stato.value = stato.filtro;
    modulo.documenti.checked = false;
    aggiornaReport();
    $("report").showModal();
  });
  modulo.addEventListener("change", aggiornaReport);
  modulo.addEventListener("click", (e) => {
    const b = e.target.closest("[data-report-sposta]");
    if (!b) return;
    report.data = sposta(modulo.tipo.value, report.data, Number(b.dataset.reportSposta));
    aggiornaReport();
  });
  modulo.addEventListener("submit", async (e) => {
    e.preventDefault();
    const [dataInizio, dataFine] = periodoReport();
    const parametri = new URLSearchParams({ dataInizio, dataFine });
    ["campo", "stato"].forEach((c) => modulo[c].value && parametri.set(c, modulo[c].value));
    if (modulo.documenti.checked) parametri.set("documenti", "1");
    const bottone = $("reportScarica");
    bottone.disabled = true;
    try {
      const risposta = await fetch(`/prenotazione/export-report?${parametri}`, { headers: { Accept: "application/json" } });
      if (!risposta.ok) throw new Error((await risposta.json().catch(() => ({}))).error || "Non è stato possibile creare il report. Riprova.");
      const url = URL.createObjectURL(await risposta.blob());
      const link = el("a");
      link.href = url;
      link.download = `Report_Prenotazioni_${dataInizio}${dataInizio === dataFine ? "" : `_${dataFine}`}.xlsx`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      $("report").close();
    } catch (errore) {
      $("reportErrore").textContent = errore.message;
      $("reportErrore").hidden = false;
    } finally {
      bottone.disabled = false;
    }
  });

  disegna();
})();
