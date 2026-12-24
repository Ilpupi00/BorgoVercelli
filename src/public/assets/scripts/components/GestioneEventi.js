class GestioneEventi {
  constructor() {
    this.originalEventi = [];
    this.initialize();
  }

  initialize() {
    this.loadEventiData();
    this.setupEventListeners();
    console.log(
      "Gestione eventi caricata con",
      this.originalEventi.length,
      "eventi"
    );
  }

  loadEventiData() {
    const rows = document.querySelectorAll(
      "#eventiTableBody tr[data-evento-id]"
    );
    this.originalEventi = Array.from(rows).map((row) => ({
      element: row,
      id: row.dataset.eventoId,
      titolo: row.dataset.titolo || "",
      descrizione: row.dataset.descrizione || "",
      stato: row.dataset.stato || "",
      dataInizio: row.dataset.dataInizio || "",
      dataFine: row.dataset.dataFine || "",
      luogo: row.dataset.luogo || "",
      tipo: row.dataset.tipo || "",
    }));
  }

  setupEventListeners() {
    const searchInput = document.getElementById("searchInput");
    const clearSearch = document.getElementById("clearSearch");
    const statusFilter = document.getElementById("statusFilter");
    const typeFilter = document.getElementById("typeFilter");
    const dateFilter = document.getElementById("dateFilter");

    if (searchInput) {
      searchInput.addEventListener("input", () => this.filterEventi());
    }

    if (clearSearch) {
      clearSearch.addEventListener("click", () => {
        if (searchInput) {
          searchInput.value = "";
          this.filterEventi();
          searchInput.focus();
        }
      });
    }

    if (statusFilter) {
      statusFilter.addEventListener("change", () => this.filterEventi());
    }

    if (typeFilter) {
      typeFilter.addEventListener("change", () => this.filterEventi());
    }

    if (dateFilter) {
      dateFilter.addEventListener("change", () => this.filterEventi());
    }

    // Event listener per i pulsanti di modifica
    document.querySelectorAll(".btn-modifica-evento").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const eventoId = e.currentTarget.dataset.eventoId;
        this.modificaEvento(eventoId);
      });
    });

    // Event listener per i pulsanti di eliminazione
    document.querySelectorAll(".btn-elimina-evento").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const eventoId = e.currentTarget.dataset.eventoId;
        this.eliminaEvento(eventoId);
      });
    });

    // Event listener per i pulsanti di toggle pubblicazione
    document.querySelectorAll(".toggle-pubblicazione").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const eventoId = e.currentTarget.dataset.eventoId;
        const currentStatus =
          parseInt(e.currentTarget.dataset.currentStatus) === 1;
        this.togglePubblicazione(eventoId, currentStatus);
      });
    });
  }

  filterEventi() {
    const searchInput = document.getElementById("searchInput");
    const statusFilter = document.getElementById("statusFilter");
    const typeFilter = document.getElementById("typeFilter");
    const dateFilter = document.getElementById("dateFilter");

    const searchTerm = searchInput
      ? searchInput.value.toLowerCase().trim()
      : "";
    const statusValue = statusFilter ? statusFilter.value : "all";
    const typeValue = typeFilter ? typeFilter.value : "all";
    const dateValue = dateFilter ? dateFilter.value : "all";

    const tableBody = document.getElementById("eventiTableBody");
    const noResultsRow = document.getElementById("noResultsRow");
    let visibleCount = 0;

    // Filtra gli eventi
    this.originalEventi.forEach((evento) => {
      let isVisible = true;

      // Filtro ricerca
      if (
        searchTerm &&
        !(
          evento.titolo.includes(searchTerm) ||
          evento.descrizione.includes(searchTerm) ||
          evento.luogo.includes(searchTerm) ||
          evento.id.includes(searchTerm)
        )
      ) {
        isVisible = false;
      }

      // Filtro stato
      if (statusValue !== "all" && evento.stato !== statusValue) {
        isVisible = false;
      }

      // Filtro tipo
      if (typeValue !== "all" && evento.tipo !== typeValue) {
        isVisible = false;
      }

      // Filtro data
      if (dateValue !== "all" && evento.dataInizio) {
        const eventoDate = new Date(evento.dataInizio);
        const now = new Date();
        let isInRange = false;

        switch (dateValue) {
          case "today":
            isInRange = eventoDate.toDateString() === now.toDateString();
            break;
          case "week":
            const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            isInRange = eventoDate >= weekAgo;
            break;
          case "month":
            const monthAgo = new Date(
              now.getFullYear(),
              now.getMonth() - 1,
              now.getDate()
            );
            isInRange = eventoDate >= monthAgo;
            break;
          case "year":
            const yearAgo = new Date(
              now.getFullYear() - 1,
              now.getMonth(),
              now.getDate()
            );
            isInRange = eventoDate >= yearAgo;
            break;
          case "upcoming":
            isInRange = eventoDate >= now;
            break;
          case "past":
            isInRange = eventoDate < now;
            break;
        }

        if (!isInRange) {
          isVisible = false;
        }
      }

      // Mostra/nascondi la riga
      if (isVisible) {
        evento.element.style.display = "";
        visibleCount++;
      } else {
        evento.element.style.display = "none";
      }
    });

    // Gestisci la riga "nessun risultato"
    if (noResultsRow) {
      if (visibleCount === 0 && this.originalEventi.length > 0) {
        noResultsRow.style.display = "";
        noResultsRow.innerHTML = `
                    <td colspan="9" class="text-center text-muted py-4">
                        <i class="bi bi-search display-4 mb-3"></i>
                        <p>Nessun evento corrisponde ai filtri selezionati.</p>
                        <button class="btn btn-outline-secondary" onclick="gestioneEventi.clearAllFilters()">Rimuovi filtri</button>
                    </td>
                `;
      } else {
        noResultsRow.style.display = "none";
      }
    }

    // Aggiorna i contatori
    this.updateCounters(visibleCount);
  }

  clearAllFilters() {
    const searchInput = document.getElementById("searchInput");
    const statusFilter = document.getElementById("statusFilter");
    const typeFilter = document.getElementById("typeFilter");
    const dateFilter = document.getElementById("dateFilter");

    if (searchInput) searchInput.value = "";
    if (statusFilter) statusFilter.value = "all";
    if (typeFilter) typeFilter.value = "all";
    if (dateFilter) dateFilter.value = "all";

    this.filterEventi();
  }

  updateCounters(visibleCount) {
    const totalCount = document.getElementById("totalCount");
    const filteredCount = document.getElementById("filteredCount");

    if (totalCount) {
      totalCount.textContent = this.originalEventi.length;
    }

    if (filteredCount) {
      filteredCount.textContent = `(${visibleCount} filtrate)`;
    }
  }

  modificaEvento(id) {
    // Reindirizza alla pagina di modifica evento
    window.location.href = "/evento/crea-evento/" + id;
  }

  // Prima modifico, poi salvo: le azioni vanno in coda e partono con "Salva modifiche".
  righeEvento(id) {
    return document.querySelectorAll(`.admin-mobile-card[data-evento-id="${id}"], tr[data-evento-id="${id}"]`);
  }

  eliminaEvento(id) {
    const chiave = `evento-elimina-${id}`;
    if (window.ModificheAdmin.rimuovi(chiave)) return;
    window.ModificheAdmin.accoda({
      chiave,
      etichetta: `Evento #${id}: elimina`,
      url: "/evento/" + id,
      metodo: "DELETE",
      tipo: "elimina",
      riga: this.righeEvento(id),
    });
  }

  togglePubblicazione(id, currentStatus) {
    const chiave = `evento-pubblica-${id}`;
    // Aggiorna solo il badge dello stato (tabella e scheda mobile)
    const badge = (stato) => {
      const testo = stato ? "Pubblicato" : "Bozza";
      const icona = stato ? "bi-check-circle" : "bi-pencil";
      document
        .querySelectorAll(`tr[data-evento-id="${id}"] .badge-success, tr[data-evento-id="${id}"] .badge-warning`)
        .forEach((b) => {
          b.className = `badge ${stato ? "badge-success" : "badge-warning"}`;
          b.innerHTML = `<i class="bi ${icona} me-1"></i>${testo}`;
        });
      document
        .querySelectorAll(`.admin-mobile-card[data-evento-id="${id}"] .mobile-badge-pubblicato, .admin-mobile-card[data-evento-id="${id}"] .mobile-badge-bozza`)
        .forEach((b) => {
          b.className = `mobile-badge ${stato ? "mobile-badge-pubblicato" : "mobile-badge-bozza"}`;
          b.innerHTML = `<i class="bi ${icona} me-1"></i>${testo}`;
        });
    };
    // Secondo clic: si torna allo stato salvato
    if (window.ModificheAdmin.rimuovi(chiave)) {
      badge(currentStatus);
      return;
    }
    badge(!currentStatus);
    window.ModificheAdmin.accoda({
      chiave,
      etichetta: `Evento #${id}: ${currentStatus ? "rimetti in bozza" : "pubblica"}`,
      url: "/evento/" + id + "/publish",
      metodo: "PUT",
      body: { pubblicato: !currentStatus },
      riga: this.righeEvento(id),
      annulla: () => badge(currentStatus),
    });
  }

  showAlert(message, type = "info") {
    // Preferisci usare il ToastManager globale per coerenza e compatibilità col tema
    try {
      if (window.AdminGlobal && window.AdminGlobal.ToastManager) {
        const tm = window.AdminGlobal.ToastManager;
        switch (type) {
          case "success":
            tm.success(message);
            break;
          case "danger":
          case "error":
            tm.error(message);
            break;
          case "warning":
            tm.warning(message);
            break;
          default:
            tm.info(message);
            break;
        }
        return;
      }
      if (typeof toastManager !== "undefined") {
        const tm = toastManager;
        switch (type) {
          case "success":
            tm.success(message);
            break;
          case "danger":
          case "error":
            tm.error(message);
            break;
          case "warning":
            tm.warning(message);
            break;
          default:
            tm.info(message);
            break;
        }
        return;
      }
    } catch (e) {
      console.warn("ToastManager non disponibile, uso fallback DOM alert", e);
    }

    // Fallback originale se ToastManager non è disponibile
    const existingAlerts = document.querySelectorAll(".alert");
    existingAlerts.forEach((alert) => alert.remove());

    const alert = document.createElement("div");
    alert.className = `alert alert-${type} alert-dismissible fade show position-fixed`;
    alert.style.cssText =
      "top: 20px; right: 20px; z-index: 9999; min-width: 300px;";
    alert.innerHTML = `
            <i class="bi bi-${
              type === "success"
                ? "check-circle"
                : type === "danger"
                ? "exclamation-triangle"
                : "info-circle"
            } me-2"></i>
            ${escHtml(message)}
            <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
        `;

    document.body.appendChild(alert);

    setTimeout(() => {
      if (alert.parentNode) alert.remove();
    }, 5000);
  }
}

// Inizializza la classe quando il DOM è pronto
let gestioneEventi;
document.addEventListener("DOMContentLoaded", function () {
  gestioneEventi = new GestioneEventi();
});

// Esporta le funzioni globali per essere usate negli onclick degli elementi HTML
window.modificaEvento = function (id) {
  gestioneEventi.modificaEvento(id);
};

window.eliminaEvento = function (id) {
  gestioneEventi.eliminaEvento(id);
};

window.togglePubblicazioneEvento = function (id, currentStatus) {
  gestioneEventi.togglePubblicazione(id, currentStatus);
};
