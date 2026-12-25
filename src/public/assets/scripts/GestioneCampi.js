class CampoManager {
  init() {
    this.setupDeleteHandlers();
  }

  setupDeleteHandlers() {
    document.querySelectorAll(".btn-delete-campo").forEach((btn) => {
      btn.addEventListener("click", (e) => this.handleDelete(e, btn));
    });
  }

  // Prima modifico, poi salvo: l'eliminazione va in coda e parte con "Salva modifiche".
  handleDelete(e, btn) {
    const id = btn.getAttribute("data-id");
    if (!id) return;
    const chiave = `campo-elimina-${id}`;
    if (window.ModificheAdmin.rimuovi(chiave)) return;
    const riga = btn.closest("tr") || document.querySelector(`tr[data-campo-id="${id}"]`);
    const cellaNome = riga && riga.querySelector("td:nth-child(2)");
    const nome = cellaNome ? cellaNome.textContent.trim() : `#${id}`;
    window.ModificheAdmin.accoda({
      chiave,
      etichetta: `Campo "${nome}": elimina`,
      url: `/admin/campi/elimina/${id}`,
      metodo: "DELETE",
      tipo: "elimina",
      riga,
    });
  }

}

// Initialize when DOM is loaded
document.addEventListener("DOMContentLoaded", function () {
  const campoManager = new CampoManager();
  campoManager.init();
});
