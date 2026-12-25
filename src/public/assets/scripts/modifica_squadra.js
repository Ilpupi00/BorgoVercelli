// OOP JavaScript for Team Management MVP

class NotificationManager {
  constructor() {
    this.successToast = new bootstrap.Toast(
      document.getElementById("successToast")
    );
    this.errorToast = new bootstrap.Toast(
      document.getElementById("errorToast")
    );
  }

  showSuccess(message) {
    document.getElementById("successToastBody").textContent = message;
    this.successToast.show();
  }

  showError(message) {
    document.getElementById("errorToastBody").textContent = message;
    this.errorToast.show();
  }
}

class LoadingManager {
  constructor() {
    this.overlay = document.getElementById("loadingOverlay");
  }

  show() {
    this.overlay.classList.add("show");
  }

  hide() {
    this.overlay.classList.remove("show");
  }
}

class TeamManager {
  constructor(notificationManager, loadingManager) {
    this.notificationManager = notificationManager;
    this.loadingManager = loadingManager;
    this.teamId =
      document.getElementById("teamId")?.value || this.extractTeamIdFromUrl();
    this.teamForm = document.getElementById("squadraForm");
    this.saveBtn = document.getElementById("salvaSquadra");
    this.deleteBtn = document.getElementById("deleteTeamBtn");
    this.logoUpload = document.getElementById("fotoSquadra");

    this.init();
  }

  extractTeamIdFromUrl() {
    const pathParts = window.location.pathname.split("/");
    return pathParts[pathParts.length - 1];
  }

  init() {
    if (this.teamForm) {
      this.teamForm.addEventListener("submit", (e) => this.handleSubmit(e));
    }
    if (this.deleteBtn) {
      this.deleteBtn.addEventListener("click", () =>
        this.showDeleteConfirmation()
      );
    }
    if (this.logoUpload) {
      this.logoUpload.addEventListener("change", (e) => this.validateLogo(e));
    }
  }

  async handleSubmit(e) {
    e.preventDefault();

    const formData = new FormData();
    formData.append("nome", document.getElementById("nome").value);
    formData.append("anno", document.getElementById("annoFondazione").value);
    formData.append("categoria", document.getElementById("categoria").value);

    if (this.logoUpload.files[0]) {
      formData.append("logo", this.logoUpload.files[0]);
    }

    this.loadingManager.show();

    try {
      const response = await fetch(`/squadre/${this.teamId}`, {
        method: "PUT",
        body: formData,
        credentials: "same-origin",
      });

      const contentType = response.headers.get("content-type") || "";
      const result = contentType.includes("application/json")
        ? await response.json()
        : { success: false, error: await response.text() };

      if (response.ok && result.success) {
        this.notificationManager.showSuccess(
          "Squadra aggiornata con successo!"
        );
        setTimeout(() => location.reload(), 1500);
      } else {
        throw new Error(result.error || "Errore durante l'aggiornamento");
      }
    } catch (error) {
      console.error("Errore:", error);
      this.notificationManager.showError(
        error.message || "Errore durante l'aggiornamento della squadra"
      );
    } finally {
      this.loadingManager.hide();
    }
  }

  showDeleteConfirmation() {
    const modal = new bootstrap.Modal(
      document.getElementById("deleteConfirmModal")
    );
    modal.show();
  }

  async confirmDelete() {
    this.loadingManager.show();

    try {
      const response = await fetch(`/squadre/${this.teamId}`, {
        method: "DELETE",
        credentials: "same-origin",
      });

      const contentType = response.headers.get("content-type") || "";
      const result = contentType.includes("application/json")
        ? await response.json()
        : { success: false, error: await response.text() };

      if (response.ok && result.success) {
        this.notificationManager.showSuccess("Squadra eliminata con successo!");
        setTimeout(
          () => (window.location.href = "/admin/gestione-squadre"),
          1500
        );
      } else {
        throw new Error(result.error || "Errore durante l'eliminazione");
      }
    } catch (error) {
      console.error("Errore:", error);
      this.notificationManager.showError(
        error.message || "Errore durante l'eliminazione della squadra"
      );
    } finally {
      this.loadingManager.hide();
      const modal = bootstrap.Modal.getInstance(
        document.getElementById("deleteConfirmModal")
      );
      if (modal) modal.hide();
    }
  }

  validateLogo(e) {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        this.notificationManager.showError(
          "Il file è troppo grande. Dimensione massima: 5MB"
        );
        e.target.value = "";
        return;
      }
      if (!file.type.startsWith("image/")) {
        this.notificationManager.showError("Seleziona un file immagine valido");
        e.target.value = "";
        return;
      }
      this.notificationManager.showSuccess("Logo selezionato con successo");
      // mostra anteprima
      try {
        const preview = document.getElementById("logoPreview");
        const container = document.getElementById("logoPreviewContainer");
        const current = document.getElementById("currentLogo");
        const placeholder = document.getElementById("noLogoPlaceholder");
        if (preview && container) {
          preview.src = URL.createObjectURL(file);
          container.style.display = "block";
          if (current) current.style.display = "none";
          if (placeholder) placeholder.style.display = "none";
        }
      } catch (err) {
        console.warn("Impossibile creare anteprima logo:", err);
      }
    }
  }

  // opzionale: pulisce anteprima logo
  clearLogoPreview() {
    const preview = document.getElementById("logoPreview");
    const container = document.getElementById("logoPreviewContainer");
    const current = document.getElementById("currentLogo");
    const placeholder = document.getElementById("noLogoPlaceholder");
    if (preview) preview.src = "";
    if (container) container.style.display = "none";
    if (current) current.style.display = "";
    if (placeholder) placeholder.style.display = "";
  }
}

class PlayerManager {
  constructor(notificationManager, loadingManager) {
    this.notificationManager = notificationManager;
    this.loadingManager = loadingManager;
    this.teamId =
      document.getElementById("teamId")?.value || this.extractTeamIdFromUrl();
    this.playersList = document.getElementById("playersList");

    this.init();
  }

  extractTeamIdFromUrl() {
    const pathParts = window.location.pathname.split("/");
    return pathParts[pathParts.length - 1];
  }

  init() {
    if (this.playersList) {
      this.playersList.addEventListener("click", (e) =>
        this.handlePlayerAction(e)
      );
    }

  }

  handlePlayerAction(e) {
    const target = e.target.closest("button");
    if (!target) return;

    const playerCard = target.closest(".player-card");
    const playerId =
      target.dataset.id || (playerCard ? playerCard.dataset.playerId : null);

    if (target.classList.contains("elimina-giocatore")) {
      this.removePlayer(playerId);
    }
  }

  async removePlayer(playerId) {
    // usa il modal custom se disponibile, altrimenti fallback a confirm()
    const ok = window.ShowModal
      ? await ShowModal.modalDelete(
          "Sei sicuro di voler rimuovere questo giocatore dalla squadra? Questa operazione è irreversibile.",
          "Conferma eliminazione"
        )
      : confirm(
          "Sei sicuro di voler rimuovere questo giocatore dalla squadra?"
        );

    if (!ok) return;

    this.loadingManager.show();

    try {
      const response = await fetch(
        `/squadre/${this.teamId}/giocatori/${playerId}`,
        {
          method: "DELETE",
          credentials: "same-origin",
        }
      );

      const contentType = response.headers.get("content-type") || "";
      const result = contentType.includes("application/json")
        ? await response.json()
        : { success: false, error: await response.text() };

      if (response.ok && result.success) {
        this.notificationManager.showSuccess("Giocatore rimosso con successo!");
        const el = document.querySelector(`[data-player-id="${playerId}"]`);
        if (el) el.remove();
      } else {
        throw new Error(
          result.error || "Errore durante la rimozione del giocatore"
        );
      }
    } catch (error) {
      console.error("Errore:", error);
      this.notificationManager.showError(
        error.message || "Errore durante la rimozione del giocatore"
      );
    } finally {
      this.loadingManager.hide();
    }
  }

}

class ManagerManager {
  constructor(notificationManager, loadingManager) {
    this.notificationManager = notificationManager;
    this.loadingManager = loadingManager;
    this.teamId = document.getElementById("teamId").value;
    this.managersList = document.getElementById("dirigentiList");

    this.init();
  }

  init() {
    if (this.managersList) {
      this.managersList.addEventListener("click", (e) =>
        this.handleManagerAction(e)
      );
    }
  }

  handleManagerAction(e) {
    const target = e.target.closest("button");
    if (!target) return;

    // Try to find manager id from several possible sources to be robust
    let managerId = null;
    const managerCard = target.closest(".manager-card, [data-manager-id]");
    if (managerCard && managerCard.dataset)
      managerId =
        managerCard.dataset.managerId || managerCard.dataset.managerId;

    // buttons in templates may carry data-id or data-manager-id attributes
    if (!managerId)
      managerId =
        target.dataset.id ||
        target.getAttribute("data-id") ||
        target.dataset.managerId ||
        null;

    // If still not found, try to find a parent element with data-id attribute
    if (!managerId) {
      const parentWithId = target.closest("[data-id], [data-manager-id]");
      if (parentWithId)
        managerId =
          parentWithId.dataset.id || parentWithId.dataset.managerId || null;
    }

    if (
      target.classList.contains("remove-manager-btn") ||
      target.classList.contains("elimina-dirigente") ||
      target.classList.contains("remove-manager")
    ) {
      if (!managerId) {
        console.warn("removeManager: managerId not found for target", target);
        return;
      }
      this.removeManager(managerId);
    }
  }

  async removeManager(managerId) {
    // Show confirmation modal and perform deletion only on confirm
    showEntityDeleteModal({
      message:
        "Sei sicuro di voler rimuovere questo dirigente dalla squadra? Questa operazione è irreversibile.",
      entityType: "dirigente",
      entityId: managerId,
      onConfirm: async (id) => {
        this.loadingManager.show();
        try {
          const response = await fetch(
            `/squadre/${this.teamId}/dirigenti/${id}`,
            {
              method: "DELETE",
              credentials: "same-origin",
            }
          );

          const contentType = response.headers.get("content-type") || "";
          const result = contentType.includes("application/json")
            ? await response.json()
            : { success: false, error: await response.text() };

          if (response.ok && result.success) {
            this.notificationManager.showSuccess(
              "Dirigente rimosso con successo!"
            );
            // try multiple selectors to find the DOM element representing the manager
            let el = document.querySelector(`[data-manager-id="${id}"]`);
            if (!el) el = document.querySelector(`[data-id="${id}"]`);
            if (!el) {
              // maybe the button carried the data-id; find the closest card column
              const btn =
                document.querySelector(`button[data-id="${id}"]`) ||
                document.querySelector(`.elimina-dirigente[data-id="${id}"]`);
              if (btn)
                el = btn.closest(
                  ".col-xl-3, .col-lg-4, .col-md-6, .card, .player-card, .manager-card"
                );
            }
            if (el) el.remove();
            else
              console.warn(
                "Could not find DOM element for manager id",
                id,
                "— consider reloading the page"
              );

            // Show a short-lived undo widget to allow restoring the dirigente
            try {
              const undoKey = `undo-restore-dirigente-${id}`;
              // remove existing if present
              const prev = document.getElementById(undoKey);
              if (prev) prev.remove();

              const undoDiv = document.createElement("div");
              undoDiv.id = undoKey;
              undoDiv.className =
                "shadow-lg rounded p-2 bg-white border position-fixed";
              undoDiv.style.zIndex = "12000";
              undoDiv.style.right = "1rem";
              undoDiv.style.top = "1rem";
              undoDiv.style.minWidth = "220px";
              undoDiv.innerHTML = `
                                <div class="d-flex align-items-center justify-content-between">
                                    <div class="me-2" style="font-size:0.95rem;">Dirigente rimosso</div>
                                    <div>
                                        <button class="btn btn-sm btn-link p-0 undo-restore-btn">Annulla</button>
                                        <button class="btn btn-sm btn-close ms-2 dismiss-undo" aria-label="Chiudi"></button>
                                    </div>
                                </div>
                            `;
              document.body.appendChild(undoDiv);

              const dismissBtn = undoDiv.querySelector(".dismiss-undo");
              if (dismissBtn)
                dismissBtn.addEventListener("click", () => undoDiv.remove());

              const undoBtn = undoDiv.querySelector(".undo-restore-btn");
              if (undoBtn) {
                undoBtn.addEventListener("click", async () => {
                  try {
                    // call restore endpoint
                    const resp = await fetch(
                      `/squadre/${this.teamId}/dirigenti/${id}/restore`,
                      {
                        method: "POST",
                        credentials: "same-origin",
                      }
                    );
                    const cT = resp.headers.get("content-type") || "";
                    const j = cT.includes("application/json")
                      ? await resp.json()
                      : {};
                    if (resp.ok && j.success) {
                      this.notificationManager.showSuccess(
                        "Dirigente ripristinato"
                      );
                      // reload to reflect restored item
                      setTimeout(() => location.reload(), 600);
                    } else {
                      throw new Error(j.error || "Errore ripristino");
                    }
                  } catch (err) {
                    console.error("Errore ripristino dirigente:", err);
                    this.notificationManager.showError(
                      err.message || "Errore durante il ripristino"
                    );
                  } finally {
                    if (undoDiv) undoDiv.remove();
                  }
                });
              }

              // auto-dismiss after 8s
              setTimeout(() => {
                if (document.getElementById(undoKey))
                  document.getElementById(undoKey).remove();
              }, 8000);
            } catch (err) {
              console.warn("Undo UI failed:", err);
            }
          } else {
            throw new Error(
              result.error || "Errore durante la rimozione del dirigente"
            );
          }
        } catch (error) {
          console.error("Errore:", error);
          this.notificationManager.showError(
            error.message || "Errore durante la rimozione del dirigente"
          );
        } finally {
          this.loadingManager.hide();
        }
      },
    });
  }

}

function confirmDelete() {
  if (window.teamApp && window.teamApp.teamManager) {
    window.teamApp.teamManager.confirmDelete();
  }
}

// Generic entity delete modal helper
function showEntityDeleteModal(options) {
  // options: { title, message, entityType, entityId, onConfirm }
  const modalEl = document.getElementById("entityDeleteModal");
  const body = document.getElementById("entityDeleteModalBody");
  const confirmBtn = document.getElementById("confirmDeleteEntityBtn");
  if (!modalEl || !body || !confirmBtn) {
    console.warn("Delete modal elements missing");
    return;
  }

  body.textContent =
    options.message || "Sei sicuro di voler eliminare questo elemento?";
  confirmBtn.dataset.entityType = options.entityType || "";
  confirmBtn.dataset.entityId = options.entityId || "";

  // remove previous handlers
  const newBtn = confirmBtn.cloneNode(true);
  confirmBtn.parentNode.replaceChild(newBtn, confirmBtn);
  newBtn.addEventListener("click", async () => {
    try {
      if (options.onConfirm) await options.onConfirm(options.entityId);
    } catch (err) {
      console.error("Error in delete onConfirm:", err);
    }
    const modal = bootstrap.Modal.getInstance(modalEl);
    if (modal) modal.hide();
  });

  const bm = new bootstrap.Modal(modalEl);
  bm.show();
}

// Main Application Class
class TeamManagementApp {
  constructor() {
    this.notificationManager = new NotificationManager();
    this.loadingManager = new LoadingManager();
    this.teamManager = new TeamManager(
      this.notificationManager,
      this.loadingManager
    );
    this.playerManager = new PlayerManager(
      this.notificationManager,
      this.loadingManager
    );
    this.managerManager = new ManagerManager(
      this.notificationManager,
      this.loadingManager
    );
  }
}

// Initialize when DOM is loaded
document.addEventListener("DOMContentLoaded", () => {
  // create a back button (X) that returns to previous page with fallbacks
  createBackButton();

  window.teamApp = new TeamManagementApp();
});

/**
 * Create a small 'X' back button in the top-left corner.
 * Uses history.back() when possible, falls back to document.referrer or /homepage.
 */
/**
 * Create a small 'X' back button in the top-left corner.
 * Uses history.back() when possible, falls back to document.referrer or /homepage.
 */
function createBackButton() {
  try {
    // don't duplicate
    if (document.getElementById("backButton")) return;

    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "backButton";
    btn.className =
      "btn position-fixed top-0 start-0 m-3 d-flex align-items-center justify-content-center";
    btn.setAttribute("aria-label", "Torna indietro");
    btn.style.zIndex = "1060";
    btn.innerHTML = `<i class="bi bi-x-lg" aria-hidden="true" style="color: #000000; font-size: 1.25rem;"></i>`;

    // Click handler with fallbacks
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      try {
        if (window.history && window.history.length > 1) {
          if (window.userType === 1) {
            window.location = "/admin/squadre";
          } else {
            window.location = "/profilo";
          }
        } else if (document.referrer) {
          window.location = document.referrer;
        } else {
          window.location = "/homepage";
        }
      } catch (err) {
        window.location = document.referrer || "/homepage";
      }
    });

    // Keyboard accessibility: Enter/Space
    btn.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        btn.click();
      }
    });

    document.body.appendChild(btn);
  } catch (err) {
    console.warn("Impossibile creare il pulsante back:", err);
  }
}
