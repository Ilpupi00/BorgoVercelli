/**
 * Testo scritto dagli utenti: va sempre trattato come testo, mai come HTML.
 * Caricato da theme-includes.ejs prima di tutti gli altri script.
 */
window.escHtml = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Solo il testo di un contenuto HTML (anteprime), senza eseguirlo: va comunque passato a escHtml */
window.testoDaHtml = (html) =>
  new DOMParser().parseFromString(String(html ?? ""), "text/html").body.textContent;
