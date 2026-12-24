// Testo inserito dagli utenti: va sempre trattato come testo, mai come HTML.
const escHtml = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

class Profilo {
  constructor() {
    this.currentUser = window.currentUser || {};
    this.init();
  }

  init() {
    this.setupEventListeners();
    this.setupTelefonoValidation();
    this.setupPushNotifications();
    this.setupSelectPrefill();
    this.caricaRecensioniUtente();
    this.caricaNotizieEventiUtente();
  }

  setupEventListeners() {
    // Azioni profilo (menu / link). Supporta più trigger.
    const editProfileTriggers = document.querySelectorAll(
      '[data-action="edit-profile"], [onclick="modificaPreferenze()"]'
    );
    editProfileTriggers.forEach((el) => {
      el.addEventListener("click", (e) => {
        if (el.tagName === "A") e.preventDefault();
        this.modificaPreferenze();
      });
    });

    const changePasswordTriggers = document.querySelectorAll(
      '[data-action="change-password"], [onclick="cambiaPassword()"]'
    );
    changePasswordTriggers.forEach((el) => {
      el.addEventListener("click", (e) => {
        if (el.tagName === "A") e.preventDefault();
        this.cambiaPassword();
      });
    });

    // Form modifica profilo
    const editProfileForm = document.getElementById("editProfileForm");
    if (editProfileForm) {
      editProfileForm.addEventListener("submit", (e) =>
        this.handleEditProfile(e)
      );
    }

    // Form cambio password
    const changePasswordForm = document.getElementById("changePasswordForm");
    if (changePasswordForm) {
      changePasswordForm.addEventListener("submit", (e) =>
        this.handleChangePassword(e)
      );
    }

    // Form modifica recensione
    const editReviewForm = document.getElementById("editReviewForm");
    if (editReviewForm) {
      editReviewForm.addEventListener("submit", (e) =>
        this.handleEditReview(e)
      );
    }

    // Conferma eliminazione recensione
    const confirmDeleteReview = document.getElementById("confirmDeleteReview");
    if (confirmDeleteReview) {
      confirmDeleteReview.addEventListener("click", () =>
        this.handleDeleteReview()
      );
    }

    // Upload foto profilo
    const profilePicForm = document.getElementById("profilePicForm");
    if (profilePicForm) {
      profilePicForm.addEventListener("submit", (e) => this.handleUploadPic(e));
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

  modificaPreferenze() {
    const modal = new bootstrap.Modal(
      document.getElementById("editProfileModal")
    );
    modal.show();

    if (this.currentUser) {
      document.getElementById("editNome").value = this.currentUser.nome || "";
      document.getElementById("editCognome").value =
        this.currentUser.cognome || "";
      document.getElementById("editEmail").value = this.currentUser.email || "";
      document.getElementById("editTelefono").value =
        this.currentUser.telefono || "";

      // Data di nascita: usa la stringa diretta (evita shift di timezone con new Date())
      if (this.currentUser.data_nascita) {
        document.getElementById("editDataNascita").value =
          String(this.currentUser.data_nascita).split("T")[0];
      }

      // Codice fiscale
      if (this.currentUser.codice_fiscale) {
        document.getElementById("editCodiceFiscale").value =
          this.currentUser.codice_fiscale.toUpperCase();
      }

      // Preferenze sportive
      document.getElementById("ruoloPreferito").value =
        this.currentUser.ruolo_preferito || "";
      document.getElementById("piedePreferito").value =
        this.currentUser.piede_preferito || "";
    }

    setTimeout(() => {
      document.getElementById("ruoloPreferito").focus();
    }, 500);
  }

  cambiaPassword() {
    const modal = new bootstrap.Modal(
      document.getElementById("changePasswordModal")
    );
    modal.show();
    document.getElementById("changePasswordForm").reset();
    document.getElementById("changePasswordMsg").innerHTML = "";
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
                            <button class="btn btn-sm btn-outline-warning" onclick="profilo.modificaRecensione(${recensione.id})" title="Modifica">
                                <i class="bi bi-pencil"></i>
                            </button>
                            <button class="btn btn-sm btn-outline-danger" onclick="profilo.confermaEliminaRecensione(${recensione.id}, '${recensione.titolo}')" title="Elimina">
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
                            <h6 class="mb-1 text-truncate">${evento.titolo}</h6>
                            <p class="mb-1 text-muted small text-truncate">${
                              evento.descrizione
                                ? evento.descrizione.substring(0, 80) +
                                  (evento.descrizione.length > 80 ? "..." : "")
                                : "Nessuna descrizione"
                            }</p>
                            <small class="text-muted">
                                <i class="bi bi-calendar me-1"></i>${data} ${ora}
                                ${
                                  evento.luogo
                                    ? `<i class="bi bi-geo-alt ms-2 me-1"></i>${evento.luogo}`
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
                              notizia.titolo
                            }</h6>
                            <p class="mb-1 text-muted small text-truncate">${
                              notizia.sottotitolo ||
                              notizia.contenuto.substring(0, 80) +
                                (notizia.contenuto.length > 80 ? "..." : "")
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

  modificaRecensione(recensioneId) {
    fetch("/recensioni/mie")
      .then((response) => response.json())
      .then((data) => {
        if (data.success) {
          const recensione = data.recensioni.find((r) => r.id == recensioneId);
          if (recensione) {
            document.getElementById("editReviewId").value = recensione.id;
            document.getElementById("editReviewRating").value =
              recensione.valutazione;
            document.getElementById("editReviewTitle").value =
              recensione.titolo;
            document.getElementById("editReviewContent").value =
              recensione.contenuto;

            const modal = new bootstrap.Modal(
              document.getElementById("editReviewModal")
            );
            modal.show();
          }
        }
      })
      .catch((error) => console.error("Errore caricamento recensione:", error));
  }

  confermaEliminaRecensione(recensioneId, titolo) {
    document.getElementById("deleteReviewId").value = recensioneId;
    document.getElementById("deleteReviewTitle").textContent = titolo;

    const modal = new bootstrap.Modal(
      document.getElementById("deleteReviewModal")
    );
    modal.show();
  }

  async handleEditReview(e) {
    e.preventDefault();

    const formData = new FormData(e.target);
    const data = Object.fromEntries(formData);
    const recensioneId = document.getElementById("editReviewId").value;

    try {
      const response = await fetch(`/recensioni/${recensioneId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });

      const result = await response.json();

      if (response.ok && result.success) {
        document.getElementById("editReviewMsg").innerHTML =
          '<div class="alert alert-success">Recensione aggiornata con successo!</div>';

        setTimeout(() => {
          const modal = bootstrap.Modal.getInstance(
            document.getElementById("editReviewModal")
          );
          if (modal) modal.hide();
          this.caricaRecensioniUtente();
        }, 1500);
      } else {
        document.getElementById("editReviewMsg").innerHTML =
          '<div class="alert alert-danger">Errore: ' +
          (result.error || "Errore sconosciuto") +
          "</div>";
      }
    } catch (error) {
      console.error("Errore modifica recensione:", error);
      document.getElementById("editReviewMsg").innerHTML =
        '<div class="alert alert-danger">Errore di connessione</div>';
    }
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

  async handleEditProfile(e) {
    e.preventDefault();

    const formData = new FormData(e.target);
    const data = Object.fromEntries(formData);

    // La validazione è già gestita dal pattern HTML5 del form

    try {
      const response = await fetch("/profilo", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });

      const result = await response.json();

      if (response.ok) {
        document.getElementById("editProfileMsg").innerHTML =
          '<div class="alert alert-success">Profilo aggiornato con successo!</div>';
        setTimeout(() => {
          location.reload();
        }, 1500);
      } else {
        document.getElementById("editProfileMsg").innerHTML =
          '<div class="alert alert-danger">Errore: ' + result.error + "</div>";
      }
    } catch (error) {
      document.getElementById("editProfileMsg").innerHTML =
        '<div class="alert alert-danger">Errore di connessione</div>';
    }
  }

  async handleChangePassword(e) {
    e.preventDefault();

    const currentPassword = document.getElementById("currentPassword").value;
    const newPassword = document.getElementById("newPassword").value;
    const confirmPassword = document.getElementById("confirmPassword").value;

    if (newPassword !== confirmPassword) {
      document.getElementById("changePasswordMsg").innerHTML =
        '<div class="alert alert-danger">Le password non coincidono.</div>';
      return;
    }

    if (newPassword.length < 6) {
      document.getElementById("changePasswordMsg").innerHTML =
        '<div class="alert alert-danger">La password deve essere di almeno 6 caratteri.</div>';
      return;
    }

    try {
      const response = await fetch("/api/user/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          currentPassword: currentPassword,
          newPassword: newPassword,
        }),
      });

      const result = await response.json();

      if (response.ok) {
        document.getElementById("changePasswordMsg").innerHTML =
          '<div class="alert alert-success">Password cambiata con successo!</div>';
        setTimeout(() => {
          bootstrap.Modal.getInstance(
            document.getElementById("changePasswordModal")
          ).hide();
        }, 2000);
      } else {
        document.getElementById("changePasswordMsg").innerHTML =
          '<div class="alert alert-danger">Errore: ' + result.error + "</div>";
      }
    } catch (error) {
      document.getElementById("changePasswordMsg").innerHTML =
        '<div class="alert alert-danger">Errore di connessione</div>';
    }
  }

  async handleUploadPic(e) {
    e.preventDefault();

    const formData = new FormData(e.target);
    const file = formData.get("profilePic");

    if (!file || file.size === 0) {
      document.getElementById("uploadPicMsg").innerHTML =
        '<div class="alert alert-warning">Seleziona un file valido</div>';
      return;
    }

    // Validazione lato client
    const maxSize = 5 * 1024 * 1024; // 5MB
    if (file.size > maxSize) {
      document.getElementById("uploadPicMsg").innerHTML =
        '<div class="alert alert-danger">File troppo grande. Massimo 5MB.</div>';
      return;
    }

    const allowedTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      document.getElementById("uploadPicMsg").innerHTML =
        '<div class="alert alert-danger">Tipo file non supportato. Usa JPEG, PNG, GIF o WebP.</div>';
      return;
    }

    // Mostra loading
    document.getElementById("uploadPicMsg").innerHTML =
      '<div class="alert alert-info">Caricamento in corso...</div>';

    try {
      const response = await fetch("/update-profile-pic", {
        method: "POST",
        body: formData,
        credentials: "same-origin",
      });

      let result;
      try {
        result = await response.json();
      } catch (parseError) {
        throw new Error("Risposta non valida dal server");
      }

      if (response.ok && result.success) {
        document.getElementById("uploadPicMsg").innerHTML =
          '<div class="alert alert-success">Foto profilo aggiornata con successo!</div>';

        setTimeout(() => {
          const modal = bootstrap.Modal.getInstance(
            document.getElementById("uploadPicModal")
          );
          if (modal) {
            modal.hide();
          }
          location.reload();
        }, 1500);
      } else {
        const errorMsg = result.error || "Errore sconosciuto";
        document.getElementById(
          "uploadPicMsg"
        ).innerHTML = `<div class="alert alert-danger">Errore: ${errorMsg}</div>`;
      }
    } catch (error) {
      console.error("Errore upload:", error);
      document.getElementById("uploadPicMsg").innerHTML =
        '<div class="alert alert-danger">Errore di connessione. Riprova più tardi.</div>';
    }
  }
  // ──────────────────────────────────────────────
  // Validazione telefono in tempo reale
  // ──────────────────────────────────────────────
  setupTelefonoValidation() {
    const telefonoInput = document.getElementById("editTelefono");
    if (!telefonoInput) return;

    // Auto-normalizza con +39
    telefonoInput.addEventListener("input", function () {
      let val = this.value.trim();
      if (val.length > 0 && !val.startsWith("+")) {
        this.value = "+39" + val.replace(/^0/, "");
      }
      // Rimuovi caratteri non validi (permetti solo +, numeri e spazi)
      this.value = this.value.replace(/[^+0-9\s]/g, "");
    });

    // Valida al blur
    telefonoInput.addEventListener("blur", function () {
      let val = this.value.trim();
      if (val && !val.startsWith("+39")) {
        this.value = "+39" + val.replace(/^0/, "");
      }
      const phoneRegex = /^\+39\s?[0-9]{9,10}$/;
      if (val && !phoneRegex.test(this.value)) {
        this.classList.add("is-invalid");
        this.classList.remove("is-valid");
      } else if (val) {
        this.classList.remove("is-invalid");
        this.classList.add("is-valid");
      }
    });

    // Pre-normalizza il valore esistente
    if (telefonoInput.value) {
      let tel = telefonoInput.value.trim();
      if (tel && !tel.startsWith("+39")) {
        telefonoInput.value = "+39" + tel.replace(/^0/, "");
      }
    }
  }

  // ──────────────────────────────────────────────
  // Prefill dei select sportivi da window.currentUser
  // ──────────────────────────────────────────────
  setupSelectPrefill() {
    const cu = window.currentUser || {};
    if (cu.ruolo_preferito) {
      const ruoloSelect = document.getElementById("ruoloPreferito");
      if (ruoloSelect) ruoloSelect.value = cu.ruolo_preferito;
    }
    if (cu.piede_preferito) {
      const piedeSelect = document.getElementById("piedePreferito");
      if (piedeSelect) piedeSelect.value = cu.piede_preferito;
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
              <h5 class="mt-3 fw-bold">${title}</h5>
              <p class="text-muted">${message}</p>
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
