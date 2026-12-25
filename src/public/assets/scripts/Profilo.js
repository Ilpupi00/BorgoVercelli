const anteprima = (html) => {
  const testo = testoDaHtml(html);
  return testo.length > 80 ? testo.substring(0, 80) + "..." : testo;
};

class Profilo {
  constructor() {
    this.init();
  }

  init() {
    this.setupEventListeners();
    this.setupPushNotifications();
    this.caricaRecensioniUtente();
    this.caricaNotizieEventiUtente();
  }

  setupEventListeners() {
    // Conferma eliminazione recensione
    const confirmDeleteReview = document.getElementById("confirmDeleteReview");
    if (confirmDeleteReview) {
      confirmDeleteReview.addEventListener("click", () =>
        this.handleDeleteReview()
      );
    }

    // Fallback: assicurati che i pulsanti con data-bs-dismiss chiudano effettivamente il modal
    try {
      const dismissBtns = document.querySelectorAll(
        '[data-bs-dismiss="modal"]'
      );
      dismissBtns.forEach((btn) => {
        // Evitiamo di aggiungere più listener se già presenti
        if (btn.__profiloDismissBound) return;
        btn.__profiloDismissBound = true;

        btn.addEventListener("click", (ev) => {
          try {
            // Cerca il modal più vicino
            const modalEl = btn.closest(".modal");
            if (
              modalEl &&
              window.bootstrap &&
              typeof window.bootstrap.Modal !== "undefined"
            ) {
              const instance =
                window.bootstrap.Modal.getInstance(modalEl) ||
                new window.bootstrap.Modal(modalEl);
              instance.hide();
            }
          } catch (err) {
            // Non blocchiamo l'esecuzione per eventuali errori
            console.warn("Profilo fallback dismiss error:", err);
          }
        });
      });
    } catch (err) {
      // lasciare silenzioso: il fallback è opzionale
      console.warn("Profilo: impossibile applicare fallback dismiss", err);
    }
  }

  async caricaRecensioniUtente() {
    try {
      const response = await fetch("/recensioni/mie");
      const data = await response.json();

      if (data.success) {
        this.mostraRecensioniUtente(data.recensioni);
      } else {
        document.getElementById("userReviewsContainer").innerHTML =
          '<div class="alert alert-danger">Errore nel caricamento delle recensioni</div>';
      }
    } catch (error) {
      console.error("Errore caricamento recensioni:", error);
      document.getElementById("userReviewsContainer").innerHTML =
        '<div class="alert alert-danger">Errore di connessione</div>';
    }
  }

  mostraRecensioniUtente(recensioni) {
    const container = document.getElementById("userReviewsContainer");

    if (!recensioni || recensioni.length === 0) {
      container.innerHTML = `
                <div class="text-center py-4">
                    <i class="bi bi-star text-muted display-4 mb-3"></i>
                    <p class="text-muted">Non hai ancora scritto nessuna recensione.</p>
                    <a href="/scrivi/Recensione" class="btn btn-outline-info">Scrivi la tua prima recensione</a>
                </div>
            `;
      return;
    }

    let html = '<div class="reviews-list">';
    recensioni.forEach((recensione) => {
      const stelle =
        "★".repeat(recensione.valutazione) +
        "☆".repeat(5 - recensione.valutazione);
      const data = new Date(recensione.data_recensione).toLocaleDateString(
        "it-IT"
      );

      html += `
                <div class="review-item border rounded p-3 mb-3">
                    <div class="d-flex justify-content-between align-items-start">
                        <div class="flex-grow-1">
                            <div class="d-flex align-items-center mb-2">
                                <span class="stars text-warning me-2">${stelle}</span>
                                <small class="text-muted">${data}</small>
                            </div>
                            <h6 class="mb-2">${escHtml(recensione.titolo)}</h6>
                            <p class="mb-2">${escHtml(recensione.contenuto)}</p>
                            <small class="text-muted">
                                <i class="bi bi-tag me-1"></i>${escHtml(recensione.entita_tipo)} #${escHtml(recensione.entita_id)}
                            </small>
                        </div>
                        <div class="btn-group" role="group">
                            <a class="btn btn-sm btn-outline-warning" href="/profilo/recensioni/${recensione.id}" title="Modifica">
                                <i class="bi bi-pencil"></i>
                            </a>
                            <button class="btn btn-sm btn-outline-danger" data-titolo="${escHtml(recensione.titolo)}" onclick="profilo.confermaEliminaRecensione(${recensione.id}, this.dataset.titolo)" title="Elimina">
                                <i class="bi bi-trash"></i>
                            </button>
                        </div>
                    </div>
                </div>
            `;
    });
    html += "</div>";
    container.innerHTML = html;
  }

  async caricaNotizieEventiUtente() {
    const container = document.getElementById("userNewsEventsContainer");
    const countBadge = document.getElementById("contentCount");

    // Se il container non esiste (pagina diversa) evitiamo di lanciare eccezioni
    if (!container) {
      console.warn(
        "Profilo.caricaNotizieEventiUtente: #userNewsEventsContainer non trovato, skip."
      );
      if (countBadge) {
        countBadge.textContent = "N/D";
      }
      return;
    }

    // Show loading state
    if (countBadge) {
      countBadge.textContent = "Caricamento...";
      countBadge.className = "badge bg-secondary text-light";
    }

    container.innerHTML = `
            <div class="text-center py-4">
                <div class="spinner-border text-success" role="status">
                    <span class="visually-hidden">Caricamento contenuti...</span>
                </div>
                <p class="text-muted mt-2">Caricamento dei tuoi contenuti...</p>
            </div>
        `;

    try {
      const [notizieResponse, eventiResponse] = await Promise.all([
        fetch("/notizie/mie"),
        fetch("/eventi/miei"),
      ]);

      const notizieData = await notizieResponse.json();
      const eventiData = await eventiResponse.json();

      const notizie = (notizieData.success ? notizieData.notizie : []) || [];
      const eventi = eventiData.eventi || [];

      this.mostraNotizieEventiUtente(notizie, eventi);
    } catch (error) {
      console.error("Errore caricamento notizie ed eventi:", error);
      container.innerHTML = `
                <div class="alert alert-danger d-flex align-items-center" role="alert">
                    <i class="bi bi-exclamation-triangle-fill me-2"></i>
                    <div>
                        <strong>Errore di connessione</strong>
                        <br>
                        <small>Impossibile caricare i contenuti. <button class="btn btn-link p-0 ms-1" onclick="profilo.caricaNotizieEventiUtente()">Riprova</button></small>
                    </div>
                </div>
            `;
      if (countBadge) {
        countBadge.textContent = "Errore";
        countBadge.className = "badge bg-danger text-white";
      }
    }
  }

  mostraNotizieEventiUtente(notizie, eventi) {
    const container = document.getElementById("userNewsEventsContainer");
    const countBadge = document.getElementById("contentCount");

    if (!container) {
      console.warn(
        "Profilo.mostraNotizieEventiUtente: #userNewsEventsContainer non trovato, skip rendering."
      );
      if (countBadge) {
        const totalItems =
          (notizie ? notizie.length : 0) + (eventi ? eventi.length : 0);
        countBadge.textContent = `${totalItems} ${
          totalItems !== 1 ? "elementi" : "elemento"
        }`;
      }
      return;
    }

    const totalItems = notizie.length + eventi.length;

    // Update counter
    if (countBadge) {
      countBadge.textContent = `${totalItems} ${
        totalItems !== 1 ? "elementi" : "elemento"
      }`;
      countBadge.className =
        totalItems > 0
          ? "badge bg-light text-dark"
          : "badge bg-warning text-dark";
    }

    if (totalItems === 0) {
      container.innerHTML = `
                <div class="text-center py-5">
                    <div class="empty-state-icon mb-3">
                        <i class="bi bi-plus-circle text-muted" style="font-size: 4rem;"></i>
                    </div>
                    <h6 class="text-muted mb-3">Nessun contenuto creato</h6>
                    <p class="text-muted small mb-4">Inizia creando il tuo primo evento o notizia per la comunità.</p>
                    <div class="d-flex justify-content-center gap-2">
                        <a href="/evento/crea-evento" class="btn btn-outline-success">
                            <i class="bi bi-calendar-plus me-2"></i>Crea Evento
                        </a>
                        <a href="/notizie/crea_notizie" class="btn btn-outline-primary">
                            <i class="bi bi-newspaper me-2"></i>Crea Notizia
                        </a>
                    </div>
                </div>
            `;
      return;
    }

    let html = '<div class="news-events-list">';

    // Mostra prima gli eventi
    eventi.forEach((evento) => {
      const data = new Date(
        evento.data_inizio || evento.data_evento
      ).toLocaleDateString("it-IT");
      const ora = evento.ora_inizio ? `alle ${String(evento.ora_inizio).slice(0, 5)}` : "";
      const pubblicato = evento.pubblicato === 1 || evento.pubblicato === true;

      html += `
                <div class="news-event-item d-flex align-items-center justify-content-between p-3 border-bottom hover-shadow">
                    <div class="d-flex align-items-center flex-grow-1">
                        <div class="news-event-icon bg-success text-white rounded-circle d-flex align-items-center justify-content-center me-3" style="width: 50px; height: 50px;">
                            <i class="bi bi-calendar-event fs-5"></i>
                        </div>
                        <div class="flex-grow-1">
                            <h6 class="mb-1 text-truncate">${escHtml(evento.titolo)}</h6>
                            <p class="mb-1 text-muted small text-truncate">${
                              evento.descrizione
                                ? escHtml(anteprima(evento.descrizione))
                                : "Nessuna descrizione"
                            }</p>
                            <small class="text-muted">
                                <i class="bi bi-calendar me-1"></i>${data} ${ora}
                                ${
                                  evento.luogo
                                    ? `<i class="bi bi-geo-alt ms-2 me-1"></i>${escHtml(evento.luogo)}`
                                    : ""
                                }
                                ${
                                  pubblicato
                                    ? '<span class="badge bg-success ms-2">Pubblicato</span>'
                                    : '<span class="badge bg-warning ms-2">Bozza</span>'
                                }
                            </small>
                        </div>
                    </div>
                    <div class="btn-group" role="group">
                        ${
                          evento.id || evento.E_id
                            ? `
                            <a href="/evento/crea-evento/${
                              evento.id || evento.E_id
                            }" class="btn btn-sm btn-outline-success" title="Modifica evento">
                                <i class="bi bi-pencil"></i>
                            </a>
                            <button class="btn btn-sm btn-outline-info" title="Visualizza" onclick="window.open('/evento/${
                              evento.id || evento.E_id
                            }', '_blank')">
                                <i class="bi bi-eye"></i>
                            </button>
                        `
                            : `
                            <button class="btn btn-sm btn-outline-secondary" disabled title="ID evento non valido">
                                <i class="bi bi-eye-slash"></i>
                            </button>
                        `
                        }
                    </div>
                </div>
            `;
    });

    // Poi le notizie
    notizie.forEach((notizia) => {
      const data = new Date(notizia.data_pubblicazione).toLocaleDateString(
        "it-IT"
      );
      const pubblicato = notizia.pubblicata === 1 || notizia.pubblicata === true;

      html += `
                <div class="news-event-item d-flex align-items-center justify-content-between p-3 border-bottom hover-shadow">
                    <div class="d-flex align-items-center flex-grow-1">
                        <div class="news-event-icon bg-primary text-white rounded-circle d-flex align-items-center justify-content-center me-3" style="width: 50px; height: 50px;">
                            <i class="bi bi-newspaper fs-5"></i>
                        </div>
                        <div class="flex-grow-1">
                            <h6 class="mb-1 text-truncate">${
                              escHtml(notizia.titolo)
                            }</h6>
                            <p class="mb-1 text-muted small text-truncate">${
                              escHtml(notizia.sottotitolo || anteprima(notizia.contenuto))
                            }</p>
                            <small class="text-muted">
                                <i class="bi bi-calendar me-1"></i>${data}
                                ${
                                  pubblicato
                                    ? '<span class="badge bg-success ms-2">Pubblicato</span>'
                                    : '<span class="badge bg-warning ms-2">Bozza</span>'
                                }
                            </small>
                        </div>
                    </div>
                    <div class="btn-group" role="group">
                        ${
                          notizia.id || notizia.N_id
                            ? `
                            <a href="/notizie/edit/${
                              notizia.id || notizia.N_id
                            }" class="btn btn-sm btn-outline-primary" title="Modifica notizia">
                                <i class="bi bi-pencil"></i>
                            </a>
                            <button class="btn btn-sm btn-outline-info" title="Visualizza" onclick="window.open('/notizia/${
                              notizia.id || notizia.N_id
                            }', '_blank')">
                                <i class="bi bi-eye"></i>
                            </button>
                        `
                            : `
                            <button class="btn btn-sm btn-outline-secondary" disabled title="ID notizia non valido">
                                <i class="bi bi-eye-slash"></i>
                            </button>
                        `
                        }
                    </div>
                </div>
            `;
    });

    html += "</div>";
    container.innerHTML = html;
  }

  confermaEliminaRecensione(recensioneId, titolo) {
    document.getElementById("deleteReviewId").value = recensioneId;
    document.getElementById("deleteReviewTitle").textContent = titolo;

    const modal = new bootstrap.Modal(
      document.getElementById("deleteReviewModal")
    );
    modal.show();
  }

  async handleDeleteReview() {
    const recensioneId = document.getElementById("deleteReviewId").value;

    try {
      const response = await fetch(`/recensioni/${recensioneId}`, {
        method: "DELETE",
      });

      const result = await response.json();

      if (response.ok && result.success) {
        const modal = bootstrap.Modal.getInstance(
          document.getElementById("deleteReviewModal")
        );
        if (modal) modal.hide();
        this.caricaRecensioniUtente();
      } else {
        alert(
          "Errore nell'eliminazione: " + (result.error || "Errore sconosciuto")
        );
      }
    } catch (error) {
      console.error("Errore eliminazione recensione:", error);
      alert("Errore di connessione");
    }
  }

  // ──────────────────────────────────────────────
  // Push notifications dal profilo
  // ──────────────────────────────────────────────
  setupPushNotifications() {
    const btn = document.getElementById("enablePushBtn");
    if (btn) {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        this.showProfileNotificationPrompt();
      });
    }
  }

  createNotificationModal() {
    if (document.getElementById("notificationModal")) return;
    const modalHtml = `
      <div class="modal fade" id="notificationModal" tabindex="-1" aria-labelledby="notificationModalLabel" aria-hidden="true" data-bs-backdrop="static" data-bs-keyboard="false">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-header border-0">
              <h5 class="modal-title fw-bold" id="notificationModalLabel">
                <i class="bi bi-bell-fill text-primary me-2"></i>Abilita le Notifiche
              </h5>
            </div>
            <div class="modal-body text-center py-4">
              <div class="mb-3">
                <i class="bi bi-calendar-check display-1 text-primary"></i>
              </div>
              <h6 class="mb-3">Resta aggiornato sulle tue prenotazioni!</h6>
              <p class="text-muted mb-0">Riceverai notifiche quando:</p>
              <ul class="list-unstyled mt-3">
                <li class="mb-2"><i class="bi bi-check-circle-fill text-success me-2"></i>Una prenotazione viene confermata</li>
                <li class="mb-2"><i class="bi bi-x-circle-fill text-danger me-2"></i>Una prenotazione viene annullata</li>
                <li class="mb-2"><i class="bi bi-bell-fill text-info me-2"></i>Nuove comunicazioni importanti</li>
              </ul>
            </div>
            <div class="modal-footer border-0 d-flex gap-2">
              <button type="button" class="btn btn-outline-secondary flex-fill" id="skipNotifications">Più tardi</button>
              <button type="button" class="btn btn-primary flex-fill" id="enableNotifications">Abilita</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", modalHtml);
  }

  async showProfileNotificationPrompt() {
    if (!("Notification" in window) || !("serviceWorker" in navigator)) {
      this.showNotificationResult(
        "error",
        "Browser non supportato",
        "Il tuo browser non supporta le notifiche push."
      );
      return;
    }

    if (Notification.permission === "granted") {
      try {
        const checkRes = await fetch("/push/my-subscriptions", {
          credentials: "include",
        });
        const checkData = await checkRes.json();
        // Conta solo questo dispositivo, non gli altri dell'utente
        const reg = await navigator.serviceWorker.getRegistration("/");
        const localSub = reg && (await reg.pushManager.getSubscription());
        if (
          localSub &&
          (checkData.subscriptions || []).some((s) => s.endpoint === localSub.endpoint)
        ) {
          this.showNotificationResult(
            "info",
            "Notifiche già abilitate",
            "Hai già abilitato le notifiche per questo dispositivo."
          );
          return;
        }
        if (window.initPushNotifications) {
          await window.initPushNotifications();
          this.showNotificationResult(
            "success",
            "Notifiche abilitate!",
            "Riceverai notifiche per aggiornamenti importanti."
          );
        }
      } catch (err) {
        console.error("Errore verifica subscription:", err);
        if (window.initPushNotifications) await window.initPushNotifications();
      }
      return;
    }

    if (Notification.permission === "denied") {
      this.showNotificationResult(
        "error",
        "Permessi negati",
        "Hai bloccato le notifiche. Abilitale nelle impostazioni del browser."
      );
      return;
    }

    this.createNotificationModal();
    const modalEl = document.getElementById("notificationModal");
    const bsModal = new bootstrap.Modal(modalEl);
    const enableBtn = document.getElementById("enableNotifications");
    const skipBtn = document.getElementById("skipNotifications");

    enableBtn.addEventListener(
      "click",
      async () => {
        bsModal.hide();
        try {
          if (window.initPushNotifications) {
            await window.initPushNotifications();
            this.showNotificationResult(
              "success",
              "Notifiche abilitate!",
              "Riceverai notifiche per aggiornamenti importanti."
            );
          }
        } catch (err) {
          console.error("Errore attivazione notifiche:", err);
          this.showNotificationResult(
            "error",
            "Errore attivazione",
            "Si è verificato un errore. Riprova più tardi."
          );
        }
      },
      { once: true }
    );

    skipBtn.addEventListener("click", () => bsModal.hide(), { once: true });
    modalEl.addEventListener("hidden.bs.modal", function () {
      this.remove();
    });
    bsModal.show();
  }

  showNotificationResult(type, title, message) {
    const iconMap = {
      success: "check-circle-fill",
      error: "x-circle-fill",
      info: "info-circle-fill",
    };
    const colorMap = { success: "success", error: "danger", info: "primary" };
    const resultHtml = `
      <div class="modal fade" id="notificationResultModal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-body text-center py-4">
              <i class="bi bi-${iconMap[type]} text-${colorMap[type]}" style="font-size: 3rem;"></i>
              <h5 class="mt-3 fw-bold">${escHtml(title)}</h5>
              <p class="text-muted">${escHtml(message)}</p>
              <button type="button" class="btn btn-${colorMap[type]} mt-2" data-bs-dismiss="modal">OK</button>
            </div>
          </div>
        </div>
      </div>`;
    const existingModal = document.getElementById("notificationResultModal");
    if (existingModal) existingModal.remove();
    document.body.insertAdjacentHTML("beforeend", resultHtml);
    const modalEl = document.getElementById("notificationResultModal");
    const bsModal = new bootstrap.Modal(modalEl);
    modalEl.addEventListener("hidden.bs.modal", function () {
      this.remove();
    });
    bsModal.show();
  }
}

// Istanza globale per compatibilità con onclick
const profilo = new Profilo();
window.profilo = profilo;
