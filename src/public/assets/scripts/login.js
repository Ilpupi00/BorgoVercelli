class LoginPage {
  constructor() {
    this.init();
  }

  init() {
    document.addEventListener("DOMContentLoaded", () => {
      this.setupEventListeners();
      this.setupSocialButtons();
      this.checkUrlErrors();
    });
  }

  setupEventListeners() {
    const form = document.getElementById("authForm");
    const closeBtn = document.getElementById("closeLogin");
    const togglePasswordBtn = document.getElementById("togglePassword");

    if (form) {
      form.addEventListener("submit", (event) => {
        this.handleLogin(event);
      });
    }

    document.getElementById("codiceForm")?.addEventListener("submit", (event) => {
      this.handleLogin(event);
    });
    if (new URLSearchParams(window.location.search).has("codice")) this.mostraCodice();

    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        this.handleClose();
      });
    }

    if (togglePasswordBtn) {
      togglePasswordBtn.addEventListener("click", () => {
        this.togglePasswordVisibility();
      });
    }
  }

  setupSocialButtons() {
    const googleBtn = document.getElementById("googleLoginBtn");
    const facebookBtn = document.getElementById("facebookLoginBtn");
    const appleBtn = document.getElementById("appleLoginBtn");

    if (googleBtn) {
      googleBtn.addEventListener("click", () => {
        window.location.href = "/auth/google";
      });
    }
    if (facebookBtn) {
      facebookBtn.addEventListener("click", () => {
        window.location.href = "/auth/facebook";
      });
    }
    if (appleBtn) {
      appleBtn.addEventListener("click", () => {
        window.location.href = "/auth/apple";
      });
    }
  }

  setLoading(loading) {
    const btn = document.getElementById("loginSubmitBtn");
    if (!btn) return;
    const textEl = btn.querySelector(".btn-text");
    const loaderEl = btn.querySelector(".btn-loader");
    if (loading) {
      textEl.classList.add("d-none");
      loaderEl.classList.remove("d-none");
      btn.disabled = true;
    } else {
      textEl.classList.remove("d-none");
      loaderEl.classList.add("d-none");
      btn.disabled = false;
    }
  }

  /**
   * Controlla se nella URL ci sono parametri di errore (es. da OAuth redirect)
   */
  checkUrlErrors() {
    const params = new URLSearchParams(window.location.search);
    const error = params.get("error");
    if (error) {
      const messages = {
        google_failed: "Autenticazione con Google fallita. Riprova.",
        facebook_failed: "Autenticazione con Facebook fallita. Riprova.",
      };
      this.showError(messages[error] || decodeURIComponent(error));
      // Rimuovi il parametro dalla URL senza ricaricare
      window.history.replaceState({}, document.title, "/login");
    }
  }

  async handleLogin(event) {
    event.preventDefault();
    const email = document.getElementById("exampleInputEmail1").value;
    const password = document.getElementById("exampleInputPassword1").value;
    const remember = document.getElementById("rememberMe").checked;
    const codice = document.getElementById("codice2fa").value;
    const secondoPassaggio = event.target.id === "codiceForm";
    this.setLoading(true);
    try {
      const res = await fetch(secondoPassaggio ? "/session/2fa" : "/session", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(secondoPassaggio ? { codice } : { email, password, remember }),
      });
      if (res.ok) {
        const data = await res.json();

        // Mostra richiesta notifiche push dopo login
        let redirectUrl = data.isAdmin ? "/admin" : "/homepage";
        try {
          // Chi arriva dalla pagina di un campo o dalla guida alle notifiche torna lì (solo quegli indirizzi, mai altri siti)
          const tornaA = sessionStorage.getItem("tornaA");
          sessionStorage.removeItem("tornaA");
          if (/^(\/notifiche|\/prenotazione\/campo\/\d+(\?[\w=&:%-]*)?)$/.test(tornaA || "")) redirectUrl = tornaA;
        } catch (e) {
          console.warn("Impossibile accedere a sessionStorage:", e);
        }
        if (data.showNotificationPrompt && !data.isAdmin) {
          try {
            sessionStorage.setItem("showPushPrompt", "1");
          } catch (e) {
            console.warn("Impossibile accedere a sessionStorage:", e);
          }
        }
        // L'area admin non carica il footer: il dispositivo va riassegnato qui
        if (window.syncPushSubscription) await window.syncPushSubscription(false); // il rinnovo lo fa la pagina dopo
        window.location.href = redirectUrl;
      } else {
        const data = await res.json();

        // Password giusta, manca il codice dell'app
        if (data.type === "2fa") {
          this.mostraCodice();
        }
        // Attesa del codice scaduta: si riparte dalla password
        else if (data.type === "ricomincia") {
          window.location.href = "/login?error=" + encodeURIComponent(data.error);
        }
        // Gestione account bannato
        else if (data.type === "banned") {
          this.showError(
            data.message || "Il tuo account è stato bannato permanentemente."
          );
        }
        // Gestione account sospeso
        else if (data.type === "suspended") {
          const msg =
            data.message ||
            `Il tuo account è sospeso fino al ${
              data.dataFine || "data non specificata"
            }. Motivo: ${data.motivo || "Non specificato"}`;
          this.showError(msg);
        }
        // Errore generico
        else {
          this.showError(data.error || "Email o password errate. Riprova.");
        }
        this.setLoading(false);
      }
    } catch (error) {
      this.showError("Errore di connessione. Riprova più tardi.");
      this.setLoading(false);
    }
  }

  /** Secondo passaggio: al posto di email e password chiede il codice */
  mostraCodice() {
    document
      .querySelectorAll("#authForm, .social-login-section, .divider-wrapper, .auth-footer")
      .forEach((el) => (el.hidden = true));
    document.querySelector(".title").textContent = "Un ultimo passaggio";
    document.querySelector(".subtitle").textContent = "Il tuo account ha la verifica in due passaggi";
    const form = document.getElementById("codiceForm");
    form.hidden = false;
    form.prepend(document.getElementById("errorAlert"));
    document.getElementById("codice2fa").focus();
  }

  async showNotificationPrompt() {
    // Verifica supporto notifiche
    if (!("Notification" in window) || !("serviceWorker" in navigator)) {
      // Browser non supporta notifiche, vai alla homepage
      window.location.href = "/homepage";
      return;
    }

    // Se già concesso o negato, vai alla homepage
    if (Notification.permission === "granted") {
      // Sottoscrivi in background
      if (window.initPushNotifications) {
        window.initPushNotifications().catch(() => {});
      }
      window.location.href = "/homepage";
      return;
    }

    if (Notification.permission === "denied") {
      window.location.href = "/homepage";
      return;
    }

    // Mostra modal di richiesta personalizzata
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
                            <p class="text-muted mb-0">
                                Riceverai notifiche quando:
                            </p>
                            <ul class="list-unstyled mt-3">
                                <li class="mb-2"><i class="bi bi-check-circle-fill text-success me-2"></i>Una prenotazione viene confermata</li>
                                <li class="mb-2"><i class="bi bi-x-circle-fill text-danger me-2"></i>Una prenotazione viene annullata</li>
                                <li class="mb-2"><i class="bi bi-bell-fill text-info me-2"></i>Nuove comunicazioni importanti</li>
                            </ul>
                        </div>
                        <div class="modal-footer border-0 d-flex gap-2">
                            <button type="button" class="btn btn-outline-secondary flex-fill" id="skipNotifications">
                                Più tardi
                            </button>
                            <button type="button" class="btn btn-primary flex-fill" id="enableNotifications">
                                Abilita
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;

    // Aggiungi modal al DOM
    document.body.insertAdjacentHTML("beforeend", modalHtml);

    const modal = new bootstrap.Modal(
      document.getElementById("notificationModal")
    );
    const enableBtn = document.getElementById("enableNotifications");
    const skipBtn = document.getElementById("skipNotifications");

    enableBtn.addEventListener("click", async () => {
      modal.hide();
      try {
        // Inizializza notifiche push
        if (window.initPushNotifications) {
          await window.initPushNotifications();
        }
      } catch (err) {
        console.error("Errore attivazione notifiche:", err);
      } finally {
        window.location.href = "/homepage";
      }
    });

    skipBtn.addEventListener("click", () => {
      modal.hide();
      window.location.href = "/homepage";
    });

    // Rimuovi modal dal DOM quando viene chiuso
    document
      .getElementById("notificationModal")
      .addEventListener("hidden.bs.modal", function () {
        this.remove();
      });

    modal.show();
  }

  showError(message) {
    const errorAlert = document.getElementById("errorAlert");
    const errorMessage = document.getElementById("errorMessage");
    const passwordField = document.getElementById("exampleInputPassword1");
    errorMessage.textContent = message;
    errorAlert.classList.remove("d-none");
    // Resetta il campo password
    passwordField.value = "";
    document.getElementById("codice2fa").value = "";
    // Nasconde l'alert dopo 5 secondi
    setTimeout(() => {
      errorAlert.classList.add("d-none");
    }, 5000);
  }

  togglePasswordVisibility() {
    const passwordField = document.getElementById("exampleInputPassword1");
    const toggleBtn = document.getElementById("togglePassword");
    const icon = toggleBtn.querySelector("i");
    if (passwordField.type === "password") {
      passwordField.type = "text";
      icon.classList.remove("bi-eye");
      icon.classList.add("bi-eye-slash");
    } else {
      passwordField.type = "password";
      icon.classList.remove("bi-eye-slash");
      icon.classList.add("bi-eye");
    }
  }

  handleClose() {
    window.location.href = "/homepage";
  }
}

// Inizializza la pagina di login
new LoginPage();
