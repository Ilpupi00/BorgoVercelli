class GestoreUtente {
  constructor() {
    this.originalUtenti = [];
    this.initialize();
  }

  initialize() {
    this.loadUtentiData();
    this.setupEventListeners();
  }

  loadUtentiData() {
    const rows = document.querySelectorAll(
      "#utentiTableBody tr[data-utente-id]"
    );
    this.originalUtenti = Array.from(rows).map((row) => ({
      element: row,
      id: row.dataset.utenteId,
      nome: row.dataset.nome || "",
      cognome: row.dataset.cognome || "",
      email: row.dataset.email || "",
      telefono: row.dataset.telefono || "",
      tipo: row.dataset.tipo || "",
    }));
  }

  setupEventListeners() {
    const searchInput = document.getElementById("searchInput");
    const clearSearch = document.getElementById("clearSearch");

    if (searchInput) {
      searchInput.addEventListener("input", () => this.filtraUtenti());
    }

    if (clearSearch) {
      clearSearch.addEventListener("click", () => {
        if (searchInput) {
          searchInput.value = "";
          this.filtraUtenti();
          searchInput.focus();
        }
      });
    }
  }

  filtraUtenti() {
    const searchTerm = document
      .getElementById("searchInput")
      .value.toLowerCase()
      .trim();
    let visibleCount = 0;

    this.originalUtenti.forEach((utente) => {
      const matchesSearch =
        !searchTerm ||
        utente.id.includes(searchTerm) ||
        utente.nome.includes(searchTerm) ||
        utente.cognome.includes(searchTerm) ||
        utente.email.includes(searchTerm) ||
        utente.telefono.includes(searchTerm);

      if (matchesSearch) {
        utente.element.style.display = "";
        visibleCount++;
      } else {
        utente.element.style.display = "none";
      }
    });

    this.updateFilteredCount(visibleCount);
  }

  updateFilteredCount(count) {
    const totalCount = this.originalUtenti.length;
    document.getElementById("totalCount").textContent = totalCount;
    document.getElementById(
      "filteredCount"
    ).textContent = `(${count} filtrati)`;
  }
  static showNotification(message, type = "info") {
    const modal = document.getElementById("notificaModal");
    const header = document.getElementById("notificaHeader");
    const body = document.getElementById("notificaBody");
    const title = document.getElementById("notificaModalLabel");

    header.className = "modal-header";
    switch (type) {
      case "success":
        header.classList.add("bg-success", "text-white");
        title.textContent = "Successo";
        break;
      case "error":
        header.classList.add("bg-danger", "text-white");
        title.textContent = "Errore";
        break;
      case "warning":
        header.classList.add("bg-warning");
        title.textContent = "Attenzione";
        break;
      default:
        header.classList.add("bg-info", "text-white");
        title.textContent = "Informazione";
    }
    body.textContent = message;
    const bsModal = new bootstrap.Modal(modal);
    bsModal.show();
  }

  static async visualizzaUtente(id) {
    try {
      // Carica dati utente - usa endpoint API per JSON
      const responseUtente = await fetch(`/api/admin/utenti/${id}`);
      if (!responseUtente.ok) {
        throw new Error("Errore nel caricamento dei dettagli utente");
      }
      const utente = await responseUtente.json();

      // Carica prenotazioni utente
      const responsePrenotazioni = await fetch(
        `/prenotazione/prenotazioni/user/${id}`
      );
      let prenotazioni = [];
      if (responsePrenotazioni.ok) {
        prenotazioni = await responsePrenotazioni.json();
      }

      // Genera HTML prenotazioni
      let prenotazioniHTML = "";
      if (prenotazioni && prenotazioni.length > 0) {
        prenotazioniHTML = `
                    <div class="mt-4">
                        <h5><i class="bi bi-calendar-check me-2"></i>Prenotazioni (${
                          prenotazioni.length
                        })</h5>
                        <div class="table-responsive" style="max-height: 400px; overflow-y: auto;">
                            <table class="table table-sm table-hover">
                                <thead class="sticky-top bg-light">
                                    <tr>
                                        <th>Campo</th>
                                        <th>Data</th>
                                        <th>Orario</th>
                                        <th>Stato</th>
                                        <th>Telefono</th>
                                        <th>Documento</th>
                                        <th>Azioni</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${prenotazioni
                                      .map((p) => {
                                        const stato = p.stato || "in_attesa";
                                        const statoBadge =
                                          {
                                            in_attesa:
                                              '<span class="badge bg-warning">In Attesa</span>',
                                            confermata:
                                              '<span class="badge bg-success">Confermata</span>',
                                            annullata:
                                              '<span class="badge bg-danger">Annullata</span>',
                                            completata:
                                              '<span class="badge bg-info">Completata</span>',
                                            scaduta:
                                              '<span class="badge bg-secondary">Scaduta</span>',
                                          }[stato] ||
                                          `<span class="badge bg-secondary">${escHtml(stato)}</span>`;

                                        const dataFormatted = new Date(
                                          p.data_prenotazione
                                        ).toLocaleDateString("it-IT");
                                        const telefono = p.telefono || "N/D";

                                        let documentoInfo = "N/D";
                                        if (
                                          p.tipo_documento === "CF" &&
                                          p.codice_fiscale
                                        ) {
                                          documentoInfo = `<small>CF: ${escHtml(p.codice_fiscale)}</small>`;
                                        } else if (
                                          p.tipo_documento === "ID" &&
                                          p.numero_documento
                                        ) {
                                          documentoInfo = `<small>ID: ${escHtml(p.numero_documento)}</small>`;
                                        }

                                        return `
                                            <tr>
                                                <td>${
                                                  escHtml(p.campo_nome) ||
                                                  "Campo " + p.campo_id
                                                }</td>
                                                <td>${dataFormatted}</td>
                                                <td>${p.ora_inizio} - ${
                                          p.ora_fine
                                        }</td>
                                                <td>${statoBadge}</td>
                                                <td><small>${escHtml(telefono)}</small></td>
                                                <td>${documentoInfo}</td>
                                                <td>
                                                    <a class="btn btn-sm btn-outline-primary" href="/admin/prenotazioni/${p.id}/modifica" title="Modifica">
                                                        <i class="bi bi-pencil"></i>
                                                    </a>
                                                </td>
                                            </tr>
                                        `;
                                      })
                                      .join("")}
                                </tbody>
                            </table>
                        </div>
                    </div>
                `;
      } else {
        prenotazioniHTML = `
                    <div class="mt-4 text-center text-muted">
                        <i class="bi bi-calendar-x fs-1"></i>
                        <p>Nessuna prenotazione trovata</p>
                    </div>
                `;
      }

      // Determina stato utente
      let statoHTML = "";
      if (utente.stato === "bannato") {
        statoHTML = `
                    <div class="alert alert-danger mb-3">
                        <h6 class="alert-heading"><i class="bi bi-ban me-2"></i>Utente Bannato</h6>
                        <p class="mb-1"><strong>Motivo:</strong> ${
                          escHtml(utente.motivo_sospensione) || "Non specificato"
                        }</p>
                        ${
                          utente.data_inizio_sospensione
                            ? `<p class="mb-0"><small>Data ban: ${new Date(
                                utente.data_inizio_sospensione
                              ).toLocaleDateString("it-IT")}</small></p>`
                            : ""
                        }
                    </div>
                `;
      } else if (
        utente.stato === "sospeso" &&
        utente.data_fine_sospensione &&
        new Date(utente.data_fine_sospensione) > new Date()
      ) {
        const dataFine = new Date(utente.data_fine_sospensione);
        statoHTML = `
                    <div class="alert alert-warning mb-3">
                        <h6 class="alert-heading"><i class="bi bi-clock-history me-2"></i>Utente Sospeso</h6>
                        <p class="mb-1"><strong>Motivo:</strong> ${
                          escHtml(utente.motivo_sospensione) || "Non specificato"
                        }</p>
                        <p class="mb-1"><strong>Fino al:</strong> ${dataFine.toLocaleDateString(
                          "it-IT"
                        )} ${dataFine.toLocaleTimeString("it-IT", {
          hour: "2-digit",
          minute: "2-digit",
        })}</p>
                        ${
                          utente.data_inizio_sospensione
                            ? `<p class="mb-0"><small>Data inizio: ${new Date(
                                utente.data_inizio_sospensione
                              ).toLocaleDateString("it-IT")}</small></p>`
                            : ""
                        }
                    </div>
                `;
      } else {
        statoHTML = `
                    <div class="alert alert-success mb-3">
                        <h6 class="alert-heading mb-0"><i class="bi bi-check-circle me-2"></i>Utente Attivo</h6>
                    </div>
                `;
      }

      // Calcola statistiche prenotazioni
      const prenotazioniStats = {
        totali: prenotazioni.length,
        confermate: prenotazioni.filter((p) => p.stato === "confermata").length,
        inAttesa: prenotazioni.filter((p) => p.stato === "in_attesa").length,
        annullate: prenotazioni.filter((p) => p.stato === "annullata").length,
        completate: prenotazioni.filter((p) => p.stato === "completata").length,
      };

      // Calcola durata account
      const dataRegistrazione = new Date(utente.data_registrazione);
      const oggi = new Date();
      const differenzaGiorni = Math.floor(
        (oggi - dataRegistrazione) / (1000 * 60 * 60 * 24)
      );
      let durataAccount = "";
      if (differenzaGiorni === 0) {
        durataAccount = "Oggi";
      } else if (differenzaGiorni === 1) {
        durataAccount = "1 giorno fa";
      } else if (differenzaGiorni < 30) {
        durataAccount = `${differenzaGiorni} giorni fa`;
      } else if (differenzaGiorni < 365) {
        const mesi = Math.floor(differenzaGiorni / 30);
        durataAccount = `${mesi} ${mesi === 1 ? "mese" : "mesi"} fa`;
      } else {
        const anni = Math.floor(differenzaGiorni / 365);
        durataAccount = `${anni} ${anni === 1 ? "anno" : "anni"} fa`;
      }

      const content = `
                ${statoHTML}
                
                <!-- Profilo principale -->
                <div class="row mb-4 align-items-start">
                    <div class="col-md-8 mb-3 mb-md-0">
                        <h4 class="mb-3"><i class="bi bi-person-circle me-2"></i>${
                          escHtml(utente.nome)
                        } ${escHtml(utente.cognome)}</h4>
                        <div class="row g-3">
                            <div class="col-12 col-sm-6">
                                <div class="d-flex flex-column p-2 bg-light rounded">
                                    <strong class="mb-1"><i class="bi bi-envelope me-2 text-primary"></i>Email:</strong>
                                    <span class="ms-4 text-break small">${
                                      escHtml(utente.email)
                                    }</span>
                                </div>
                            </div>
                            <div class="col-12 col-sm-6">
                                <div class="d-flex flex-column p-2 bg-light rounded">
                                    <strong class="mb-1"><i class="bi bi-telephone me-2 text-success"></i>Telefono:</strong>
                                    <span class="ms-4 small">${
                                      escHtml(utente.telefono) ||
                                      '<span class="text-muted">Non specificato</span>'
                                    }</span>
                                </div>
                            </div>
                            <div class="col-12 col-sm-6">
                                <div class="d-flex flex-column p-2 bg-light rounded">
                                    <strong class="mb-1"><i class="bi bi-person-badge me-2 text-info"></i>Tipo Utente:</strong>
                                    <span class="ms-4 small">${GestoreUtente.getTipoUtenteLabel(
                                      utente.tipo_utente_id
                                    )}</span>
                                </div>
                            </div>
                            <div class="col-12 col-sm-6">
                                <div class="d-flex flex-column p-2 bg-light rounded">
                                    <strong class="mb-1"><i class="bi bi-hash me-2 text-secondary"></i>ID Utente:</strong>
                                    <span class="ms-4 small">#${
                                      utente.id
                                    }</span>
                                </div>
                            </div>
                            <div class="col-12 col-sm-6">
                                <div class="d-flex flex-column p-2 bg-light rounded">
                                    <strong class="mb-1"><i class="bi bi-calendar-check me-2 text-warning"></i>Registrato:</strong>
                                    <span class="ms-4 small">${dataRegistrazione.toLocaleDateString(
                                      "it-IT"
                                    )} <span class="text-muted">(${durataAccount})</span></span>
                                </div>
                            </div>
                            <div class="col-12 col-sm-6">
                                <div class="d-flex flex-column p-2 bg-light rounded">
                                    <strong class="mb-1"><i class="bi bi-shield-check me-2 text-primary"></i>Stato:</strong>
                                    <span class="ms-4 small">${
                                      utente.stato === "bannato"
                                        ? '<span class="badge bg-danger">Bannato</span>'
                                        : utente.stato === "sospeso"
                                        ? '<span class="badge bg-warning">Sospeso</span>'
                                        : '<span class="badge bg-success">Attivo</span>'
                                    }</span>
                                </div>
                            </div>
                            ${
                              utente.data_nascita
                                ? `
                            <div class="col-12 col-sm-6">
                                <div class="d-flex flex-column p-2 bg-light rounded">
                                    <strong class="mb-1"><i class="bi bi-calendar-event me-2 text-danger"></i>Data di Nascita:</strong>
                                    <span class="ms-4 small">${new Date(
                                      utente.data_nascita
                                    ).toLocaleDateString("it-IT")}</span>
                                </div>
                            </div>
                            `
                                : ""
                            }
                            ${
                              utente.codice_fiscale
                                ? `
                            <div class="col-12 col-sm-6">
                                <div class="d-flex flex-column p-2 bg-light rounded">
                                    <strong class="mb-1"><i class="bi bi-person-vcard me-2 text-secondary"></i>Codice Fiscale:</strong>
                                    <span class="ms-4 small text-uppercase">${escHtml(utente.codice_fiscale)}</span>
                                </div>
                            </div>
                            `
                                : ""
                            }
                            ${
                              utente.ruolo_preferito
                                ? `
                            <div class="col-12 col-sm-6">
                                <div class="d-flex flex-column p-2 bg-light rounded">
                                    <strong class="mb-1"><i class="bi bi-trophy me-2 text-primary"></i>Ruolo Preferito:</strong>
                                    <span class="ms-4 small">${escHtml(utente.ruolo_preferito)}</span>
                                </div>
                            </div>
                            `
                                : ""
                            }
                            ${
                              utente.piede_preferito
                                ? `
                            <div class="col-12 col-sm-6">
                                <div class="d-flex flex-column p-2 bg-light rounded">
                                    <strong class="mb-1"><i class="bi bi-shoe me-2 text-success"></i>Piede Preferito:</strong>
                                    <span class="ms-4 small">${escHtml(utente.piede_preferito)}</span>
                                </div>
                            </div>
                            `
                                : ""
                            }
                            ${
                              utente.livello_abilita
                                ? `
                            <div class="col-12 col-sm-6">
                                <div class="d-flex flex-column p-2 bg-light rounded">
                                    <strong class="mb-1"><i class="bi bi-star me-2 text-warning"></i>Livello:</strong>
                                    <span class="ms-4 small">${escHtml(utente.livello_abilita)}</span>
                                </div>
                            </div>
                            `
                                : ""
                            }
                            ${
                              utente.eta
                                ? `
                            <div class="col-12 col-sm-6">
                                <div class="d-flex flex-column p-2 bg-light rounded">
                                    <strong class="mb-1"><i class="bi bi-cake me-2 text-danger"></i>Età:</strong>
                                    <span class="ms-4 small">${escHtml(utente.eta)} anni</span>
                                </div>
                            </div>
                            `
                                : ""
                            }
                            ${
                              utente.citta
                                ? `
                            <div class="col-12 col-sm-6">
                                <div class="d-flex flex-column p-2 bg-light rounded">
                                    <strong class="mb-1"><i class="bi bi-geo-alt me-2 text-info"></i>Città:</strong>
                                    <span class="ms-4 small">${escHtml(utente.citta)}</span>
                                </div>
                            </div>
                            `
                                : ""
                            }
                        </div>
                    </div>
                    <div class="col-md-4 text-center d-flex flex-column align-items-center">
                        <img src="${
                          escHtml(utente.immagine_profilo) || "/assets/images/Logo.png"
                        }" 
                             alt="Foto profilo" 
                             class="img-fluid rounded-circle shadow-lg mb-3" 
                             style="width: 150px; height: 150px; object-fit: cover; border: 4px solid #f8f9fa;">
                        <h5 class="mb-1">${escHtml(utente.nome)} ${escHtml(utente.cognome)}</h5>
                        <small class="text-muted">ID: #${utente.id}</small>
                        ${
                          utente.ultimo_accesso
                            ? `
                        <div class="mt-2 text-center">
                            <small class="text-muted">
                                <i class="bi bi-clock-history me-1"></i>
                                Ultimo accesso: ${new Date(
                                  utente.ultimo_accesso
                                ).toLocaleString("it-IT")}
                            </small>
                        </div>
                        `
                            : ""
                        }
                    </div>
                </div>

                <!-- Statistiche Prenotazioni -->
                ${
                  prenotazioniStats.totali > 0
                    ? `
                <div class="row mb-4 g-3">
                    <div class="col-12">
                        <h5 class="mb-3"><i class="bi bi-bar-chart me-2"></i>Statistiche Prenotazioni</h5>
                    </div>
                    <div class="col-6 col-md-2">
                        <div class="card text-center border-0 shadow-sm">
                            <div class="card-body py-3">
                                <h3 class="mb-1 text-primary">${prenotazioniStats.totali}</h3>
                                <small class="text-muted">Totali</small>
                            </div>
                        </div>
                    </div>
                    <div class="col-6 col-md-2">
                        <div class="card text-center border-0 shadow-sm">
                            <div class="card-body py-3">
                                <h3 class="mb-1 text-success">${prenotazioniStats.confermate}</h3>
                                <small class="text-muted">Confermate</small>
                            </div>
                        </div>
                    </div>
                    <div class="col-6 col-md-2">
                        <div class="card text-center border-0 shadow-sm">
                            <div class="card-body py-3">
                                <h3 class="mb-1 text-warning">${prenotazioniStats.inAttesa}</h3>
                                <small class="text-muted">In Attesa</small>
                            </div>
                        </div>
                    </div>
                    <div class="col-6 col-md-2">
                        <div class="card text-center border-0 shadow-sm">
                            <div class="card-body py-3">
                                <h3 class="mb-1 text-info">${prenotazioniStats.completate}</h3>
                                <small class="text-muted">Completate</small>
                            </div>
                        </div>
                    </div>
                    <div class="col-6 col-md-2">
                        <div class="card text-center border-0 shadow-sm">
                            <div class="card-body py-3">
                                <h3 class="mb-1 text-danger">${prenotazioniStats.annullate}</h3>
                                <small class="text-muted">Annullate</small>
                            </div>
                        </div>
                    </div>
                </div>
                `
                    : ""
                }

                ${prenotazioniHTML}
            `;
      document.getElementById("visualizzaContent").innerHTML = content;
      const modal = new bootstrap.Modal(
        document.getElementById("visualizzaModal")
      );
      modal.show();
    } catch (error) {
      console.error("Errore:", error);
      GestoreUtente.showNotification(
        "Errore nel caricamento dei dettagli utente",
        "error"
      );
    }
  }

  // Prima modifico, poi salvo: l'eliminazione va in coda e parte con "Salva modifiche".
  static eliminaUtente(id) {
    const chiave = `utente-elimina-${id}`;
    if (window.ModificheAdmin.rimuovi(chiave)) return;
    const righe = document.querySelectorAll(`tr[data-user-id="${id}"], tr[data-id="${id}"], [data-utente-id="${id}"]`);
    window.ModificheAdmin.accoda({
      chiave,
      etichetta: `Utente #${id}: elimina`,
      url: `/admin/utenti/${id}`,
      metodo: "DELETE",
      tipo: "elimina",
      riga: righe.length ? righe : null,
    });
  }

  static getTipoUtenteLabel(tipoId) {
    switch (Number(tipoId)) {
      case 0:
        return "Utente";
      case 1:
        return "Admin";
      case 2:
        return "Presidente";
      case 3:
        return "Vice Presidente";
      case 4:
        return "Dirigente";
      case 5:
        return "Segretario";
      case 6:
        return "Gestore Campo";
      case 7:
        return "Redattore";
      default:
        return "Utente";
    }
  }

  // ==================== GESTIONE SOSPENSIONE/BAN ====================

  static revocaSospensioneBan(id, nome, cognome) {
    const nomeCompleto = `${nome} ${cognome}`;
    document.getElementById("revocaUtenteId").value = id;
    document.getElementById("revocaUtenteNome").textContent = nomeCompleto;

    const modal = new bootstrap.Modal(document.getElementById("revocaModal"));
    modal.show();
  }

  static async confermaRevoca() {
    const id = document.getElementById("revocaUtenteId").value;

    try {
      const response = await fetch(`/api/admin/utenti/${id}/revoca`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Errore nella revoca");
      }

      bootstrap.Modal.getInstance(
        document.getElementById("revocaModal")
      ).hide();

      if (typeof ShowModal !== "undefined" && ShowModal.showModalSuccess) {
        await ShowModal.showModalSuccess(
          "Operazione completata",
          "Sospensione/Ban revocato con successo. Email di notifica inviata."
        );
        setTimeout(() => location.reload(), 1000);
      } else {
        GestoreUtente.showNotification(
          "Revoca completata con successo",
          "success"
        );
        setTimeout(() => location.reload(), 1500);
      }
    } catch (error) {
      console.error("Errore:", error);
      GestoreUtente.showNotification(error.message, "error");
    }
  }

  // ==================== GESTIONE MODIFICA PRENOTAZIONE ADMIN ====================

}

window.visualizzaUtente = GestoreUtente.visualizzaUtente;
window.eliminaUtente = GestoreUtente.eliminaUtente;
window.showNotification = GestoreUtente.showNotification;

// Sospensione/Ban functions
window.revocaSospensioneBan = GestoreUtente.revocaSospensioneBan;
window.confermaRevoca = GestoreUtente.confermaRevoca;

// Istanza globale
const gestoreUtente = new GestoreUtente();
