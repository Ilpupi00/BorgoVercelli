/**
 * Pagina di scrittura di notizie ed eventi (scrivi.ejs).
 * Tutto parte con "Salva" o "Pubblica": prima il testo, poi copertina e documenti.
 * Una notizia nuova con file in attesa diventa pubblica solo quando sono arrivati tutti.
 */
document.addEventListener("DOMContentLoaded", () => {
  "use strict";
  const form = document.getElementById("scrivi");
  const { tipo } = form.dataset;
  const evento = tipo === "evento";
  const $ = (s, dove = form) => dove.querySelector(s);
  const MB = 1024 * 1024;
  const ESTENSIONI = $("[data-documenti]").accept.split(",");

  let id = form.dataset.id || null;
  let pubblicata = form.dataset.pubblicata === "true";
  const approva = form.dataset.approva === "true"; // redattore non ancora fidato: decide un admin
  let attesa = form.dataset.attesa === "true";
  let modificato = false;
  let salvataggio = false;
  let copertina = null; // undefined = da togliere, Blob = da caricare, null = invariata
  const documenti = []; // { id?, nome, dimensione, file?, via?, riga }

  /* ---------- Messaggi ---------- */
  const avviso = $(".scr-avviso");
  function errore(testo) {
    avviso.textContent = testo || "";
    avviso.hidden = !testo;
    if (testo) avviso.scrollIntoView({ block: "center" });
  }
  const salvato = (testo) => ($("[data-salvato]").textContent = testo);

  /* ---------- Editor ---------- */
  const quill = new Quill("#testo", {
    theme: "snow",
    placeholder: document.getElementById("testo").dataset.vuoto,
    modules: { toolbar: { container: "#strumenti", handlers: { image: scegliImmagine } } },
  });
  const iniziale = document.getElementById("contenutoIniziale").value;
  const metti = (html) => quill.setContents(quill.clipboard.convert(html), "silent");
  if (iniziale.trim()) metti(iniziale);
  const testoHtml = () => (quill.getText().trim() || $("#testo img") ? quill.root.innerHTML : "");
  quill.root.setAttribute("aria-label", evento ? "Descrizione dell'evento" : "Testo della notizia");

  const tooltip = $(".ql-tooltip input");
  if (tooltip) tooltip.dataset.link = "https://";

  async function rispostaDi(r) {
    const dati = await r.json().catch(() => ({}));
    if (!r.ok || dati.success === false) {
      const e = {
        401: "La sessione è scaduta: accedi di nuovo in un'altra scheda, poi riprova. Quello che hai scritto resta qui.",
        403: "Non hai il permesso di fare questa modifica.",
        413: "Il testo è troppo lungo per essere salvato.",
      }[r.status];
      throw new Error((r.status === 401 || r.status === 403 ? e : dati.error || e) || "Salvataggio non riuscito, riprova.");
    }
    return dati;
  }
  const chiedi = async (url, opzioni = {}) => {
    let r;
    try {
      r = await fetch(url, { ...opzioni, headers: { Accept: "application/json", ...opzioni.headers } });
    } catch {
      throw new Error("Connessione assente: controlla la rete e riprova.");
    }
    return rispostaDi(r);
  };

  async function inserisciImmagine(file) {
    if (!file) return;
    errore("");
    if (file.size > 5 * MB) return errore("L'immagine è troppo grande: massimo 5 MB.");
    const dove = quill.getSelection(true)?.index ?? quill.getLength();
    const dati = new FormData();
    dati.append("immagine", file);
    salvato("Carico l'immagine…");
    try {
      const { url } = await chiedi("/contenuti/immagine", { method: "POST", body: dati });
      quill.insertEmbed(dove, "image", url, "user");
      quill.setSelection(dove + 1);
      salvato("");
    } catch (e) {
      salvato("");
      errore(e.message);
    }
  }
  function scegliImmagine() {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: "image/jpeg,image/png,image/gif,image/webp,image/avif" });
    input.addEventListener("change", () => inserisciImmagine(input.files[0]));
    input.click();
  }
  // Un'immagine incollata o trascinata nel testo va caricata, non scritta per intero nel database
  for (const [nome, prendi] of [["paste", (e) => e.clipboardData], ["drop", (e) => e.dataTransfer]])
    quill.root.addEventListener(nome, (e) => {
      const foto = [...(prendi(e)?.files || [])].filter((f) => f.type.startsWith("image/"));
      if (!foto.length) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      foto.reduce((prima, f) => prima.then(() => inserisciImmagine(f)), Promise.resolve());
    }, true);

  /* ---------- Titolo che cresce, conteggio ---------- */
  const alti = form.querySelectorAll(".scr-titolo, .scr-sotto");
  const cresci = (t) => { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; };
  alti.forEach((t) => {
    cresci(t);
    t.addEventListener("input", () => { if (t.value.includes("\n")) t.value = t.value.replace(/\n+/g, " "); cresci(t); });
    t.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      const altro = t.id === "titolo" && document.getElementById("sottotitolo");
      altro ? altro.focus() : quill.focus();
    });
  });
  addEventListener("resize", () => alti.forEach(cresci));
  document.fonts?.ready.then(() => alti.forEach(cresci));
  function conta() {
    const parole = quill.getText().trim().split(/\s+/).filter(Boolean).length;
    $("[data-conta]").textContent = parole ? `${parole} ${parole === 1 ? "parola" : "parole"}, ${Math.max(1, Math.round(parole / 200))} min di lettura` : "";
  }
  conta();

  /* ---------- Copia di sicurezza nel browser ---------- */
  const chiave = () => `borgo-scrivi:${form.dataset.utente}:${tipo}:${id || "nuovo"}`;
  const valori = () => Object.fromEntries([...new FormData(form)].filter(([, v]) => typeof v === "string"));
  let timer;
  function cambiato() {
    if (salvataggio) return;
    modificato = true;
    salvato("Modifiche non salvate");
    clearTimeout(timer);
    timer = setTimeout(() => {
      try { localStorage.setItem(chiave(), JSON.stringify({ quando: Date.now(), valori: valori(), testo: testoHtml() })); } catch { /* spazio finito o bloccato */ }
    }, 800);
  }
  const dimentica = () => { clearTimeout(timer); try { localStorage.removeItem(chiave()); } catch { /* storage bloccato */ } };
  quill.on("text-change", (a, b, origine) => { conta(); if (origine === "user") cambiato(); });
  form.addEventListener("input", (e) => {
    if (e.target.type === "file" || e.target.closest(".ql-tooltip")) return;
    e.target.removeAttribute("aria-invalid");
    cambiato();
  });

  let copia = null;
  try { copia = JSON.parse(localStorage.getItem(chiave())); } catch { /* niente copia */ }
  const recupera = $(".scr-recupera");
  if (copia && (copia.testo !== testoHtml() || JSON.stringify(copia.valori) !== JSON.stringify(valori()))) {
    $("p", recupera).textContent = `Hai modifiche non salvate del ${new Date(copia.quando).toLocaleString("it-IT", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}.`;
    recupera.hidden = false;
  }
  $("[data-recupera]").addEventListener("click", () => {
    for (const [nome, v] of Object.entries(copia.valori)) {
      const campo = form.elements[nome];
      if (campo) campo.value = v;
    }
    metti(copia.testo);
    alti.forEach(cresci);
    conta();
    recupera.hidden = true;
    cambiato();
  });
  $("[data-scarta]").addEventListener("click", () => { dimentica(); recupera.hidden = true; });

  /* ---------- Copertina ---------- */
  const zona = $(".scr-copertina");
  const foto = $("img", zona);
  const ritaglio = document.querySelector(".scr-ritaglio");
  const tela = ritaglio.querySelector("img");
  let cropper = null;
  function mostraFoto(url) {
    if (foto.src.startsWith("blob:")) URL.revokeObjectURL(foto.src);
    if (url) foto.src = url; else foto.removeAttribute("src");
    foto.hidden = !url;
    $(".scr-carica", zona).hidden = Boolean(url);
    $(".scr-foto-azioni", zona).hidden = !url;
  }
  function apriRitaglio(url) {
    cropper?.destroy();
    tela.onload = () => {
      cropper = new Cropper(tela, { aspectRatio: 16 / 9, viewMode: 1, autoCropArea: 1, background: false });
    };
    tela.onerror = () => { ritaglio.close(); errore("Questa foto non si apre: prova con un'altra, in JPG o PNG."); };
    ritaglio.showModal();
    tela.src = url;
  }
  let daRitagliare = null;
  function prendiFoto(file) {
    if (!file) return;
    errore("");
    if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type)) return errore("Scegli una foto JPG, PNG, WebP o AVIF.");
    if (daRitagliare) URL.revokeObjectURL(daRitagliare);
    daRitagliare = URL.createObjectURL(file);
    apriRitaglio(daRitagliare);
  }
  ritaglio.querySelector("[data-ruota]").addEventListener("click", () => cropper?.rotate(90));
  ritaglio.querySelector("[data-annulla]").addEventListener("click", () => ritaglio.close());
  ritaglio.addEventListener("close", () => { cropper?.destroy(); cropper = null; tela.onload = tela.onerror = null; tela.removeAttribute("src"); });
  ritaglio.querySelector("[data-usa]").addEventListener("click", () => {
    cropper?.getCroppedCanvas({ maxWidth: 1920, maxHeight: 1080, fillColor: "#fff", imageSmoothingQuality: "high" }).toBlob((blob) => {
      copertina = blob;
      mostraFoto(URL.createObjectURL(blob));
      ritaglio.close();
      cambiato();
    }, "image/jpeg", 0.88);
  });
  const inputFoto = $("[data-copertina]");
  inputFoto.addEventListener("change", () => { prendiFoto(inputFoto.files[0]); inputFoto.value = ""; });
  $("[data-cambia]").addEventListener("click", () => inputFoto.click());
  $("[data-ritaglia]").addEventListener("click", () => apriRitaglio(daRitagliare || foto.src));
  $("[data-togli]").addEventListener("click", () => {
    copertina = zona.dataset.foto ? undefined : null;
    daRitagliare = null;
    mostraFoto("");
    cambiato();
  });
  mostraFoto(zona.dataset.foto);

  /* ---------- Documenti ---------- */
  const lista = $(".scr-documenti");
  const peso = (b) => (b >= MB ? `${(b / MB).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  const est = (nome) => (nome.match(/\.[^.]+$/)?.[0] || "").toLowerCase();
  function disegna(d) {
    const nome = document.createElement("span");
    nome.append(Object.assign(document.createElement("b"), { textContent: d.nome }));
    nome.append(Object.assign(document.createElement("small"), { textContent: d.via ? "Verrà tolto al salvataggio" : d.id ? peso(d.dimensione) : `${peso(d.dimensione)}, si carica al salvataggio` }));
    const tasto = Object.assign(document.createElement("button"), { type: "button", textContent: d.via ? "Rimetti" : "Togli" });
    tasto.setAttribute("aria-label", `${tasto.textContent} ${d.nome}`);
    tasto.addEventListener("click", () => {
      if (d.id) { d.via = !d.via; disegna(d); }
      else { documenti.splice(documenti.indexOf(d), 1); d.riga.remove(); }
      cambiato();
    });
    const tipoFile = Object.assign(document.createElement("i"), { textContent: est(d.nome).slice(1) });
    tipoFile.setAttribute("aria-hidden", "true");
    d.riga.className = d.via ? "is-via" : "";
    d.riga.replaceChildren(tipoFile, nome, tasto, document.createElement("progress"));
    d.riga.querySelector("progress").max = 1;
    d.riga.querySelector("progress").hidden = true;
  }
  lista.querySelectorAll("li").forEach((riga) => {
    const d = { id: riga.dataset.id, nome: riga.dataset.nome, dimensione: Number(riga.dataset.dimensione), riga };
    documenti.push(d);
    disegna(d);
  });
  function aggiungiDocumenti(files) {
    errore("");
    const scartati = [];
    for (const file of files) {
      if (!ESTENSIONI.includes(est(file.name))) scartati.push(`${file.name}: formato non ammesso`);
      else if (file.size > 15 * MB) scartati.push(`${file.name}: supera i 15 MB`);
      else if (!file.size) scartati.push(`${file.name}: è vuoto`);
      else if (documenti.filter((d) => !d.via).length >= 10) scartati.push(`${file.name}: hai già 10 documenti`);
      else {
        const d = { nome: file.name, dimensione: file.size, file, riga: document.createElement("li") };
        documenti.push(d);
        lista.append(d.riga);
        disegna(d);
        cambiato();
      }
    }
    if (scartati.length) errore(scartati.join(". ") + ".");
  }
  const inputDoc = $("[data-documenti]");
  inputDoc.addEventListener("change", () => { aggiungiDocumenti([...inputDoc.files]); inputDoc.value = ""; });

  // Trascinamento: fuori dalle zone il file non deve aprirsi al posto della pagina
  for (const nome of ["dragover", "drop"]) addEventListener(nome, (e) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); });
  form.querySelectorAll(".scr-carica").forEach((z) => {
    const input = $("input", z);
    z.addEventListener("dragover", () => z.classList.add("is-sopra"));
    z.addEventListener("dragleave", () => z.classList.remove("is-sopra"));
    z.addEventListener("drop", (e) => {
      e.preventDefault();
      z.classList.remove("is-sopra");
      input === inputFoto ? prendiFoto(e.dataTransfer.files[0]) : aggiungiDocumenti([...e.dataTransfer.files]);
    });
  });

  /** XMLHttpRequest e non fetch: serve l'avanzamento del caricamento */
  const caricaDocumento = (d) =>
    new Promise((ok, no) => {
      const barra = d.riga.querySelector("progress");
      const x = new XMLHttpRequest();
      const dati = new FormData();
      dati.append("documento", d.file);
      x.open("POST", `/allegati/${tipo}/${id}`);
      x.setRequestHeader("Accept", "application/json");
      x.responseType = "json";
      barra.hidden = false;
      x.upload.onprogress = (e) => { if (e.lengthComputable) barra.value = e.loaded / e.total; };
      x.onerror = () => { barra.hidden = true; no(new Error(`${d.nome}: connessione assente, riprova.`)); };
      x.onload = () => {
        barra.hidden = true;
        if (x.status !== 201) return no(new Error(`${d.nome}: ${x.response?.error || "caricamento non riuscito, riprova."}`));
        d.id = String(x.response.allegato.id);
        d.file = undefined;
        disegna(d);
        ok();
      };
      x.send(dati);
    });

  /* ---------- Salvataggio ---------- */
  function controlla() {
    const mancanti = [];
    const segna = (campo, testo) => { campo.setAttribute("aria-invalid", "true"); mancanti.push([campo, testo]); };
    const t = document.getElementById("titolo");
    if (!t.value.trim()) segna(t, "Scrivi il titolo.");
    if (!evento && !quill.getText().trim()) segna(quill.root, "Scrivi il testo della notizia.");
    else quill.root.removeAttribute("aria-invalid");
    if (evento) {
      const { data_inizio: da, data_fine: a, luogo, max_partecipanti: max } = form.elements;
      if (!da.value) segna(da, "Indica quando inizia.");
      if (a.value && a.value <= da.value) segna(a, "La fine deve essere dopo l'inizio.");
      if (!luogo.value.trim()) segna(luogo, "Indica il luogo.");
      if (!max.validity.valid) segna(max, "I posti devono essere un numero.");
    }
    if (!mancanti.length) return true;
    errore(mancanti.map(([, m]) => m).join(" "));
    mancanti[0][0].focus({ preventScroll: true });
    return false;
  }

  async function salvaTesto(pubblica) {
    const v = valori();
    const corpo = evento
      ? { titolo: v.titolo, descrizione: testoHtml(), data_inizio: v.data_inizio, data_fine: v.data_fine, luogo: v.luogo, tipo_evento: v.tipo_evento || "", squadra_id: v.squadra_id, campo_id: v.campo_id, max_partecipanti: v.max_partecipanti, pubblicato: pubblica }
      : { titolo: v.titolo, sottotitolo: v.sottotitolo, contenuto: testoHtml(), pubblicato: pubblica, pubblicata: pubblica };
    const r = await chiedi(id ? `/${tipo}/${id}` : evento ? "/evento/nuovo" : "/notizie/nuova", {
      method: id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });
    if (!id) {
      dimentica();
      id = String(evento ? r.eventoId : r.notiziaId);
      // Se si ricarica o si riprova dopo un errore si modifica questa, non se ne crea un'altra
      history.replaceState(null, "", evento ? `/evento/crea-evento/${id}` : `/notizie/edit/${id}`);
      Object.assign($(".scr-anteprima"), { href: `/${tipo}/${id}`, hidden: false });
    }
    pubblicata = pubblica && !approva;
    attesa = pubblica && approva;
  }

  async function salvaFile() {
    if (copertina) {
      const dati = new FormData();
      dati.append("immagine", copertina, "copertina.jpg");
      const { imageUrl } = await chiedi(`/${tipo}/${id}/upload-immagine`, { method: "POST", body: dati });
      zona.dataset.foto = imageUrl;
      copertina = null;
    } else if (copertina === undefined) {
      await chiedi(`/${tipo}/${id}/immagine`, { method: "DELETE" });
      zona.dataset.foto = "";
      copertina = null;
    }
    for (const d of documenti.filter((x) => x.via)) {
      await chiedi(`/allegati/${tipo}/${id}/${d.id}`, { method: "DELETE" });
      documenti.splice(documenti.indexOf(d), 1);
      d.riga.remove();
    }
    for (const d of documenti.filter((x) => x.file)) await caricaDocumento(d);
  }

  const tasti = [...form.querySelectorAll("[data-salva]")];
  function aggiornaBarra() {
    $("[data-stato]").textContent = pubblicata ? (evento ? "Pubblicato" : "Pubblicata") : attesa ? "In revisione" : "Bozza";
    $('[data-salva="bozza"]').textContent = pubblicata || attesa ? "Riporta in bozza" : "Salva bozza";
    $('[data-salva="pubblica"]').textContent = approva ? "Manda in revisione" : pubblicata ? "Aggiorna" : "Pubblica";
  }

  async function salva(pubblica) {
    if (salvataggio) return;
    errore("");
    if (!controlla()) return;
    salvataggio = true;
    form.setAttribute("aria-busy", "true");
    tasti.forEach((t) => (t.disabled = true));
    salvato("Salvo…");
    try {
      const file = copertina !== null || documenti.some((d) => d.file || d.via);
      // Ciò che è già online resta online mentre arrivano i file; una revisione invece parte solo completa
      const subito = pubblica && ((pubblicata && !approva) || !file);
      await salvaTesto(subito);
      if (file) await salvaFile();
      if (pubblica && !subito) await salvaTesto(true);
      dimentica();
      modificato = false;
      if (pubblica) return void (location.href = `/${tipo}/${id}`);
      salvato(`Salvata alle ${new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`);
    } catch (e) {
      salvato("Non tutto è stato salvato");
      errore(e.message);
    } finally {
      salvataggio = false;
      form.removeAttribute("aria-busy");
      tasti.forEach((t) => (t.disabled = false));
      aggiornaBarra();
    }
  }
  form.addEventListener("submit", (e) => { e.preventDefault(); salva(true); });
  $('[data-salva="bozza"]').addEventListener("click", () => salva(false));
  // Invio in un campo non deve pubblicare
  $(".scr-lato").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input:not([type=file])")) e.preventDefault(); });
  addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); salva(pubblicata || attesa); }
  });
  addEventListener("beforeunload", (e) => { if (modificato || salvataggio) e.preventDefault(); });
});
