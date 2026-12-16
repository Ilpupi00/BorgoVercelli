import ShowModal from "../utils/showModal.js";
import { setupEmailFormListener } from "./send_email.js";

class Galleria {
  constructor(page) {
    this.page = page;
    this.perPagina = 12;
    this.mostrate = this.perPagina;
    this.filtri = { categoria: "tutte", anno: "", ordine: "recenti" };
    this.init();
  }

  init() {
    this.setupUploadButton();
    this.setupFilters();
    this.setupImageClicks();
    this.applica();
    setupEmailFormListener();
  }

  // Filtri lato client: le foto sono già tutte nella pagina, con categoria e anno.
  setupFilters() {
    this.page.querySelectorAll(".gal-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        this.page.querySelectorAll(".gal-chip").forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
        this.filtri.categoria = chip.dataset.categoria;
        this.mostrate = this.perPagina;
        this.applica();
      });
    });
    const anno = this.page.querySelector("#galAnno");
    anno?.addEventListener("change", () => {
      this.filtri.anno = anno.value;
      this.mostrate = this.perPagina;
      this.applica();
    });
    const ordine = this.page.querySelector("#galOrdine");
    ordine?.addEventListener("change", () => {
      this.filtri.ordine = ordine.value;
      this.applica();
    });
    this.page.querySelector("#loadMoreBtn")?.addEventListener("click", () => {
      this.mostrate += this.perPagina;
      this.applica();
    });
  }

  applica() {
    const griglia = this.page.querySelector(".gallery-container");
    if (!griglia) return;
    const { categoria, anno, ordine } = this.filtri;
    const tutte = [...griglia.querySelectorAll(".gallery-item")].toSorted((x, y) =>
      ordine === "vecchie" ? y.dataset.ordine - x.dataset.ordine : x.dataset.ordine - y.dataset.ordine
    );
    griglia.append(...tutte);
    const visibili = tutte.filter(
      (el) => (categoria === "tutte" || el.dataset.categoria === categoria) && (!anno || el.dataset.anno === anno)
    );
    tutte.forEach((el) => (el.hidden = true));
    visibili.slice(0, this.mostrate).forEach((el) => (el.hidden = false));
    const vuoto = this.page.querySelector(".gal-empty");
    if (vuoto) vuoto.hidden = visibili.length > 0;
    const altro = this.page.querySelector(".gal-more");
    if (altro) altro.hidden = visibili.length <= this.mostrate;
  }

  // Mostra la foto scelta in grande, con il collegamento alla notizia/evento/squadra.
  mostraInGrande(button) {
    const img = this.page.querySelector(".gal-feature .centered-image");
    if (!img) return;
    img.src = button.dataset.imageUrl;
    img.alt = button.dataset.imageAlt;
    const didascalia = this.page.querySelector(".gal-caption");
    if (didascalia) {
      const collegato = button.dataset.collegato;
      didascalia.hidden = !collegato;
      didascalia.querySelector(".gal-caption-tag").textContent = button.dataset.etichetta;
      const link = didascalia.querySelector(".gal-caption-link");
      link.href = button.dataset.link || "#";
      link.firstChild.textContent = collegato + " ";
    }
    this.page.querySelector(".gal-feature")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  setupUploadButton() {
    const uploadInput = this.page.querySelector("#uploadPhoto");
    const uploadBtn = this.page.querySelector(".upload-btn");
    if (!uploadInput || !uploadBtn) return;

    uploadInput.addEventListener("change", async (event) => {
      const file = event.target.files[0];
      if (!file) return;

      // Validazione lato client
      if (!file.type.startsWith("image/")) {
        ShowModal.showModalError(
          "File non valido",
          "Seleziona un file immagine valido."
        );
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        ShowModal.showModalError(
          "File troppo grande",
          "Il file è troppo grande. Dimensione massima: 5MB."
        );
        return;
      }

      ShowModal.showUploadModal(async (descrizione) => {
        const originalText = uploadBtn.innerHTML;
        uploadBtn.innerHTML =
          '<i class="bi bi-hourglass-split"></i> Caricamento...';
        uploadBtn.style.display = "none";

        const formData = new FormData();
        formData.append("image", file);
        formData.append("descrizione", descrizione);

        try {
          const response = await fetch("/UploadImmagine", {
            method: "POST",
            body: formData,
          });

          const result = await response.json();

          if (response.ok) {
            ShowModal.showModalSuccess(
              "Foto caricata",
              "La foto è stata caricata con successo!"
            );
            location.reload(); // Ricarica per mostrare la nuova immagine
          } else {
            ShowModal.showModalError(
              "Errore durante il caricamento",
              result.error || "Errore durante il caricamento"
            );
          }
        } catch (err) {
          console.error("Errore upload:", err);
          ShowModal.showModalError(
            "Errore di rete",
            "Errore durante il caricamento della foto. Riprova."
          );
        } finally {
          // Ripristina pulsante
          uploadBtn.innerHTML = originalText;
          uploadBtn.style.display = "";
          // Reset input file
          uploadInput.value = "";
        }
      });
    });
  }

  setupImageClicks() {
    this.page.querySelectorAll(".gallery-item .image-wrapper").forEach((button) => {
      button.addEventListener("click", () => this.mostraInGrande(button));
    });
  }
}
export default Galleria;
