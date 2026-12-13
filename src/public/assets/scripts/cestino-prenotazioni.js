/**
 * Cestino prenotazioni (pagina admin Gestione Prenotazioni, solo amministratore).
 * Elenca le prenotazioni eliminate, le ripristina o le cancella per sempre.
 */
(() => {
  const sezione = document.getElementById("cestinoPrenotazioni");
  if (!sezione) return;

  const righe = document.getElementById("cestinoRighe");
  const vuoto = document.getElementById("cestinoVuoto");
  const conteggio = document.getElementById("cestinoConteggio");
  const dialog = document.getElementById("cestinoDialog");
  const dialogTitolo = document.getElementById("cestinoDialogTitolo");
  const dialogTesto = document.getElementById("cestinoDialogTesto");
  const dialogConferma = document.getElementById("cestinoDialogConferma");

  const dataIt = (valore, conOra = false) => {
    if (!valore) return "—";
    const d = new Date(valore);
    if (Number.isNaN(d.getTime())) return String(valore);
    return d.toLocaleDateString("it-IT", conOra
      ? { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }
      : { day: "2-digit", month: "short", year: "numeric" });
  };
  const ora = (v) => (v ? String(v).slice(0, 5) : "");

  const avviso = (messaggio, tipo = "success") => {
    const toast = window.AdminGlobal && window.AdminGlobal.ToastManager;
    if (toast) toast.show(messaggio, { type: tipo === "error" ? "danger" : tipo });
    else window.alert(messaggio);
  };

  const conferma = ({ titolo, testo, etichetta, pericolo = false }) =>
    new Promise((resolve) => {
      if (!dialog || typeof dialog.showModal !== "function") {
        resolve(window.confirm(`${titolo}\n\n${testo}`));
        return;
      }
      dialogTitolo.textContent = titolo;
      dialogTesto.textContent = testo;
      dialogConferma.textContent = etichetta;
      dialogConferma.className = pericolo ? "btn btn-danger" : "btn btn-primary";
      dialog.returnValue = "";
      dialog.addEventListener("close", () => resolve(dialog.returnValue === "conferma"), { once: true });
      dialog.showModal();
    });

  const cella = (testo, secondario) => {
    const td = document.createElement("td");
    td.textContent = testo;
    if (secondario) {
      const small = document.createElement("div");
      small.className = "text-muted small";
      small.textContent = secondario;
      td.appendChild(small);
    }
    return td;
  };

  const bottone = (testo, icona, classe, azione) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `btn btn-sm ${classe}`;
    b.dataset.azione = azione;
    const i = document.createElement("i");
    i.className = `bi ${icona}`;
    i.setAttribute("aria-hidden", "true");
    b.append(i, ` ${testo}`);
    return b;
  };

  const disegna = (elementi) => {
    righe.replaceChildren();
    conteggio.textContent = String(elementi.length);
    vuoto.hidden = elementi.length > 0;
    sezione.querySelector(".table-responsive").hidden = elementi.length === 0;

    for (const el of elementi) {
      const tr = document.createElement("tr");
      tr.dataset.id = el.id;
      tr.append(
        cella(el.campo_nome || "Campo eliminato", el.tipo_attivita || ""),
        cella(dataIt(el.data_prenotazione), `${ora(el.ora_inizio)}–${ora(el.ora_fine)}`),
        cella(el.utente_nome || "—", el.stato ? `Stato: ${el.stato.replace("_", " ")}` : ""),
        cella(dataIt(el.eliminata_il, true), el.eliminata_da_nome ? `da ${el.eliminata_da_nome}` : ""),
        cella(dataIt(el.scade_il)),
      );
      const azioni = document.createElement("td");
      azioni.className = "text-end text-nowrap";
      azioni.append(
        bottone("Ripristina", "bi-arrow-counterclockwise", "btn-soft", "ripristina"),
        " ",
        bottone("Elimina", "bi-x-lg", "btn-soft-danger", "elimina"),
      );
      tr.appendChild(azioni);
      righe.appendChild(tr);
    }
  };

  const carica = async () => {
    try {
      const res = await fetch("/admin/prenotazioni/cestino", {
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Errore nel caricamento del cestino");
      disegna(data.elementi || []);
    } catch (err) {
      console.error("[cestino]", err);
      avviso(err.message || "Errore nel caricamento del cestino", "error");
    }
  };

  righe.addEventListener("click", async (evento) => {
    const b = evento.target.closest("button[data-azione]");
    if (!b) return;
    const id = b.closest("tr").dataset.id;
    const ripristina = b.dataset.azione === "ripristina";

    const ok = await conferma(ripristina
      ? { titolo: "Ripristinare la prenotazione?", testo: "Torna nell'elenco con lo stato che aveva prima di essere eliminata.", etichetta: "Ripristina" }
      : { titolo: "Eliminare per sempre?", testo: "La prenotazione e i suoi dati verranno cancellati definitivamente. Non si può annullare.", etichetta: "Elimina per sempre", pericolo: true });
    if (!ok) return;

    b.disabled = true;
    try {
      const res = await fetch(
        ripristina ? `/admin/prenotazioni/cestino/${id}/ripristina` : `/admin/prenotazioni/cestino/${id}`,
        { method: ripristina ? "POST" : "DELETE", headers: { Accept: "application/json" }, credentials: "same-origin" },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Operazione non riuscita");
      if (ripristina) {
        avviso("Prenotazione ripristinata. Ricarico l'elenco…");
        setTimeout(() => location.reload(), 1200);
      } else {
        avviso("Prenotazione eliminata definitivamente.");
        await carica();
      }
    } catch (err) {
      b.disabled = false;
      avviso(err.message, "error");
    }
  });

  document.getElementById("cestinoAggiorna").addEventListener("click", carica);
  carica();
})();
