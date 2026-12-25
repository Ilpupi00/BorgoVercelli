class GestioneSquadreAdmin {
  constructor() {
    this.currentSquadraId = null;
    this.init();
  }

  init() {
    this.bindEvents();
  }

  bindEvents() {
    // Event listeners per i bottoni di visualizzazione
    document.querySelectorAll(".visualizza-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const id = e.currentTarget.dataset.id;
        this.visualizzaSquadra(id);
      });
    });

    // Event listeners per i bottoni di eliminazione
    document.querySelectorAll(".elimina-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const id = e.currentTarget.dataset.id;
        const nome = e.currentTarget.dataset.nome;
        this.eliminaSquadra(id, nome);
      });
    });

    // Event listener per conferma eliminazione
    const confirmDeleteBtn = document.getElementById("confirmDeleteBtn");
    if (confirmDeleteBtn) {
      confirmDeleteBtn.addEventListener("click", () => {
        this.confermaEliminazione();
      });
    }
  }

  visualizzaSquadra(id) {
    // Carica i dettagli della squadra via API
    fetch(`/getsquadra/${id}`)
      .then((response) => response.json())
      .then((data) => {
        if (data.error) {
          alert("Errore nel caricamento dei dettagli: " + data.error);
          return;
        }

        // Costruisci il contenuto del modal
        const content = `
                <div class="row">
                    <div class="col-md-6">
                        <h6>Informazioni Generali</h6>
                        <p><strong>Nome:</strong> ${escHtml(data.nome)}</p>
                        <p><strong>Anno Fondazione:</strong> ${escHtml(data.Anno)}</p>
                    </div>
                    <div class="col-md-6">
                        <h6>Dirigenti</h6>
                        ${
                          data.dirigenti && data.dirigenti.length > 0
                            ? `<ul class="list-unstyled">
                                ${data.dirigenti
                                  .map(
                                    (dir) =>
                                      `<li>${escHtml(dir.nome)} ${escHtml(dir.cognome)}</li>`
                                  )
                                  .join("")}
                            </ul>`
                            : '<p class="text-muted">Nessun dirigente assegnato</p>'
                        }
                    </div>
                </div>
                <div class="row mt-3">
                    <div class="col-12">
                        <h6>Giocatori</h6>
                        <p class="text-muted">Totale giocatori attivi: <strong>${
                          data.giocatori ? data.giocatori.length : 0
                        }</strong></p>
                        ${
                          data.giocatori && data.giocatori.length > 0
                            ? `<ul class="list-unstyled">
                                ${data.giocatori
                                  .map(
                                    (giocatore) =>
                                      `<li>${escHtml(giocatore.nome)} ${
                                        escHtml(giocatore.cognome)
                                      } ${
                                        giocatore.numero_maglia
                                          ? `(N. ${giocatore.numero_maglia})`
                                          : ""
                                      }</li>`
                                  )
                                  .join("")}
                            </ul>`
                            : '<p class="text-muted">Nessun giocatore attivo in questa squadra</p>'
                        }
                    </div>
                </div>
            `;

        document.getElementById(
          "viewModalTitle"
        ).textContent = `Dettagli Squadra: ${data.nome}`;
        document.getElementById("viewModalBody").innerHTML = content;
        new bootstrap.Modal(document.getElementById("viewModal")).show();
      })
      .catch((error) => {
        console.error("Errore:", error);
        alert("Errore nel caricamento dei dettagli della squadra");
      });
  }

  // Prima modifico, poi salvo: l'eliminazione va in coda e parte con "Salva modifiche".
  eliminaSquadra(id, nome) {
    const chiave = `squadra-elimina-${id}`;
    if (window.ModificheAdmin.rimuovi(chiave)) return;
    const btn = document.querySelector(`.elimina-btn[data-id="${id}"]`);
    window.ModificheAdmin.accoda({
      chiave,
      etichetta: `Squadra "${nome || id}": elimina`,
      url: `/deletesquadra/${id}`,
      metodo: "DELETE",
      tipo: "elimina",
      riga: btn && btn.closest("tr"),
    });
  }

  confermaEliminazione() {
    if (!this.currentSquadraId) {
      alert("Errore: ID squadra non trovato");
      return;
    }

    fetch(`/deletesquadra/${this.currentSquadraId}`, {
      method: "DELETE",
      credentials: "include",
    })
      .then((response) => response.json())
      .then((data) => {
        if (data.message) {
          alert("Squadra eliminata con successo!");
          bootstrap.Modal.getInstance(
            document.getElementById("deleteModal")
          ).hide();
          location.reload();
        } else {
          alert(
            "Errore durante l'eliminazione: " +
              (data.error || "Errore sconosciuto")
          );
        }
      })
      .catch((error) => {
        console.error("Errore:", error);
        alert("Errore durante l'eliminazione della squadra");
      });
  }
}

// Inizializza la classe quando il DOM è pronto
document.addEventListener("DOMContentLoaded", () => {
  window.gestioneSquadreAdmin = new GestioneSquadreAdmin();
});
