// Testo inserito dagli utenti: va sempre trattato come testo, mai come HTML.
const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

class Reviews {
  constructor() {
    this.allReviews = window.reviews || [];
    this.shownReviews = 6;
    this.reviewsContainer = document.getElementById("reviewsContainer");
    this.filterStars = document.getElementById("filterStars");
    this.loadMoreBtn = document.getElementById("loadMoreBtn");
    this.init();
  }

  init() {
    this.setupScrollButton();
    this.setupEventListeners();
    this.renderReviews();
  }

  setupScrollButton() {
    const scrollBtn = document.createElement("button");
    scrollBtn.textContent = "↑";
    scrollBtn.className = "scroll-top-btn";
    scrollBtn.title = "Torna su";
    document.body.appendChild(scrollBtn);

    const footer = document.getElementById("footer");
    const updateScrollBtnPosition = () => {
      const footerRect = footer.getBoundingClientRect();
      const windowHeight = window.innerHeight;
      if (window.scrollY > 300) {
        scrollBtn.style.display = "block";
      } else {
        scrollBtn.style.display = "none";
      }
      let targetBottom = 40;
      if (footerRect.top < windowHeight) {
        const overlap = windowHeight - footerRect.top;
        targetBottom = overlap + 40;
      }
      scrollBtn.style.transition = "bottom 0.3s cubic-bezier(.4,0,.2,1)";
      scrollBtn.style.bottom = targetBottom + "px";
    };

    window.addEventListener("scroll", updateScrollBtnPosition);
    window.addEventListener("resize", updateScrollBtnPosition);
    scrollBtn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    updateScrollBtnPosition();
  }

  setupEventListeners() {
    if (this.filterStars) {
      this.filterStars.addEventListener("change", () => {
        this.shownReviews = 6;
        this.renderReviews();
      });
    }

    if (this.loadMoreBtn) {
      this.loadMoreBtn.addEventListener("click", () => {
        this.shownReviews += 6;
        this.renderReviews();
      });
    }
  }

  generateStars(rating) {
    const fullStars = Math.floor(rating);
    const hasHalfStar = rating % 1 >= 0.5;
    const emptyStars = 5 - fullStars - (hasHalfStar ? 1 : 0);

    let starsHtml = "";

    // Stelle piene
    for (let i = 0; i < fullStars; i++) {
      starsHtml += '<i class="fas fa-star"></i>';
    }

    // Mezza stella
    if (hasHalfStar) {
      starsHtml += '<i class="fas fa-star-half-alt"></i>';
    }

    // Stelle vuote
    for (let i = 0; i < emptyStars; i++) {
      starsHtml += '<i class="far fa-star"></i>';
    }

    return starsHtml;
  }

  renderReviews() {
    if (!this.reviewsContainer) return;

    this.reviewsContainer.innerHTML = "";
    let filtered = this.allReviews;
    const selected = this.filterStars ? this.filterStars.value : "all";
    if (selected !== "all") {
      filtered = filtered.filter((r) => String(r.valutazione) === selected);
    }
    filtered.slice(0, this.shownReviews).forEach((review, index) => {
      const card = document.createElement("div");
      card.className = "review-card reveal reveal--fade-up";
      // stagger tramite transition-delay così il controller CSS può applicare l'effetto
      card.style.transitionDelay = `${index * 0.08}s`;
      card.setAttribute("data-rating", review.valutazione);

      const hasImage =
        review.immagine_utente &&
        review.immagine_utente.trim() &&
        review.immagine_utente !== "null";
      const avatarHtml = hasImage
        ? `<img src="${esc(
            review.immagine_utente
          )}" alt="Foto profilo" class="review-avatar-img" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
                <div class="review-avatar" style="display:none;">${esc((review.nome_utente &&
                review.cognome_utente
                  ? review.nome_utente.charAt(0) +
                    review.cognome_utente.charAt(0)
                  : "U"
                ).toUpperCase())}</div>`
        : `<div class="review-avatar">${esc((review.nome_utente &&
          review.cognome_utente
            ? review.nome_utente.charAt(0) + review.cognome_utente.charAt(0)
            : "U"
          ).toUpperCase())}</div>`;

      card.innerHTML = `
                <div class="card-body p-4">
                    <div class="review-header mb-3">
                        ${avatarHtml}
                        <div class="flex-grow-1">
                            <h6 class="mb-1 fw-bold">${esc(
                              review.nome_utente || "Utente"
                            )} ${esc(review.cognome_utente || "")}${review.badge ? ` ${scudetto(review.badge)}` : ""}</h6>
                            <div class="review-stars mb-2">
                                ${this.generateStars(review.valutazione)}
                            </div>
                        </div>
                        <small class="text-muted">${new Date(
                          review.data_recensione
                        ).toLocaleDateString("it-IT")}</small>
                    </div>
                    <h5 class="card-title mb-3">${esc(review.titolo)}</h5>
                    <p class="review-content card-text text-muted">${esc(
                      review.contenuto
                    )}</p>
                </div>
            `;
      this.reviewsContainer.appendChild(card);
    });
    // Segnala al controller delle reveal che ci sono nuovi elementi dinamici
    try {
      if (
        window.ScrollReveal &&
        typeof window.ScrollReveal.refresh === "function"
      ) {
        window.ScrollReveal.refresh();
      } else if (
        window.ScrollReveal &&
        typeof window.ScrollReveal.init === "function"
      ) {
        // fallback compatibile con versioni precedenti
        window.ScrollReveal.init();
      }
    } catch (e) {
      // non bloccare il rendering in caso di errore
      console.debug("[Recensioni] Errore chiamando ScrollReveal.refresh()", e);
    }
    if (this.loadMoreBtn) {
      this.loadMoreBtn.style.display =
        filtered.length > this.shownReviews ? "inline-block" : "none";
    }
  }
}

// Inizializza quando il DOM è pronto
document.addEventListener("DOMContentLoaded", () => {
  new Reviews();
});

/** Lo stesso scudetto di partials/badge.ejs */
const scudetto = (b) => `<span class="bdg bdg-${Number(b.metallo)}" role="img" title="${esc(b.nome)}" aria-label="Badge ${esc(b.nome)}"><svg viewBox="0 0 64 72" focusable="false"><path class="bdg-bordo" d="M32 1 61 9v29c0 17-12 28-29 33C15 66 3 55 3 38V9z"/><path class="bdg-luce" d="M32 1v70C15 66 3 55 3 38V9z"/><path class="bdg-campo" d="M32 8 55 14v24c0 13-9 21-23 26C18 59 9 51 9 38V14z"/></svg><i class="bi ${esc(b.icona)}"></i></span>`;
