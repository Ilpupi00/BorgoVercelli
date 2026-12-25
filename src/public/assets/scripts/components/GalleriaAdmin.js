class GalleriaAdmin {
  constructor() {
    this.currentImageId = null;
    this.init();
  }

  init() {
    this.bindEvents();
  }

  bindEvents() {
    document.querySelectorAll(".elimina-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const id = e.currentTarget.dataset.id;
        this.eliminaImmagine(id);
      });
    });

    const confirmDeleteBtn = document.getElementById("confirmDeleteBtn");
    if (confirmDeleteBtn) {
      confirmDeleteBtn.addEventListener("click", () =>
        this.confermaEliminazione()
      );
    }
  }

  visualizzaImmagine(url) {
    const img = document.getElementById("modalImage");
    if (img) img.src = url;
    const el = document.getElementById("imageModal");
    if (el && typeof bootstrap !== "undefined") new bootstrap.Modal(el).show();
  }

  async performDelete() {
    if (!this.currentImageId) {
      if (typeof ShowModal !== "undefined")
        await ShowModal.showModalError("ID immagine non trovato", "Errore");
      else alert("Errore: ID immagine non trovato");
      return;
    }

    try {
      const res = await fetch(`/DeleteImmagine/${this.currentImageId}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok && (data.message || data.success)) {
        if (typeof ShowModal !== "undefined") {
          await ShowModal.showModalSuccess(
            "Eliminazione completata",
            "Immagine eliminata con successo!"
          );
          // dopo che il modal di successo viene nascosto, ricarica la pagina
          const successModal = document.getElementById("modalSuccess");
          if (successModal && typeof bootstrap !== "undefined") {
            const onHidden = () => {
              location.reload();
            };
            successModal.addEventListener("hidden.bs.modal", onHidden, {
              once: true,
            });
          } else {
            // fallback: ricarica comunque
            setTimeout(() => location.reload(), 600);
          }
        } else {
          alert("Immagine eliminata con successo!");
          location.reload();
        }

        // Hide the dynamic delete modal created by ShowModal (id: 'modalDelete')
        const dynamicModalEl = document.getElementById("modalDelete");
        if (dynamicModalEl && typeof bootstrap !== "undefined") {
          const bs = bootstrap.Modal.getInstance(dynamicModalEl);
          if (bs) bs.hide();
        }
      } else {
        if (typeof ShowModal !== "undefined")
          await ShowModal.showModalError(
            data.error || "Errore sconosciuto",
            "Errore durante l'eliminazione"
          );
        else
          alert(
            "Errore durante l'eliminazione: " +
              (data.error || "Errore sconosciuto")
          );
      }
    } catch (err) {
      console.error("Errore:", err);
      if (typeof ShowModal !== "undefined")
        await ShowModal.showModalError(
          "Errore durante l'eliminazione dell'immagine",
          "Errore"
        );
      else alert("Errore durante l'eliminazione dell'immagine");
    }
  }

  // Prima modifico, poi salvo: l'eliminazione va in coda e parte con "Salva modifiche".
  eliminaImmagine(id) {
    const chiave = `immagine-elimina-${id}`;
    if (window.ModificheAdmin.rimuovi(chiave)) return;
    const btn = document.querySelector(`.gallery-item [data-id="${id}"]`);
    window.ModificheAdmin.accoda({
      chiave,
      etichetta: `Immagine #${id}: elimina`,
      url: `/DeleteImmagine/${id}`,
      metodo: "DELETE",
      tipo: "elimina",
      riga: btn && btn.closest(".gallery-item"),
    });
  }

  confermaEliminazione() {
    this.performDelete();
  }

}

document.addEventListener("DOMContentLoaded", () => {
  window.galleriaAdmin = new GalleriaAdmin();
});
