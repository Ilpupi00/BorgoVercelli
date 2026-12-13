/**
 * @fileoverview Configurazione temi dinamici - BorgoVercelli
 * @module core/config/themes.config
 * @description Definisce i 4 temi predefiniti dell'applicazione e le funzioni
 *   utilitarie per generare CSS dinamico tramite variabili CSS personalizzabili.
 *
 * TEMI DISPONIBILI:
 *   - light  : Tema chiaro (default)
 *   - dark   : Tema scuro
 *   - sport  : Blu scuro + verde vivace (squadre/sport)
 *   - nature : Verde naturale + sfondo crema
 */

"use strict";

// ==================== TEMI PREDEFINITI ====================

/**
 * Mappa di tutti i temi predefiniti.
 * Ogni tema espone una palette di variabili CSS che il middleware
 * inietterà come <style> inline nell'<head> di ogni pagina.
 *
 * @type {Object.<string, ThemeDefinition>}
 *
 * @typedef {Object} ThemeColors
 * @property {string} primary               - Colore primario (btn, link)
 * @property {string} primary_hover         - Colore primario al hover
 * @property {string} secondary             - Colore secondario
 * @property {string} success               - Colore successo
 * @property {string} danger                - Colore pericolo
 * @property {string} warning               - Colore avvertimento
 * @property {string} info                  - Colore informativo
 * @property {string} background            - Sfondo principale del body
 * @property {string} surface              - Sfondo secondario (cards, sidebar)
 * @property {string} text_primary          - Testo principale
 * @property {string} text_secondary        - Testo secondario
 * @property {string} border               - Colore bordi
 * @property {string} card_background      - Sfondo card
 * @property {string} card_border          - Bordo card
 * @property {string} card_shadow          - Ombra card
 * @property {string} btn_primary_bg       - Sfondo bottone primario
 * @property {string} btn_primary_text     - Testo bottone primario
 * @property {string} btn_primary_hover    - Hover bottone primario
 * @property {string} input_border         - Bordo input
 * @property {string} input_bg             - Sfondo input
 * @property {string} input_text           - Testo input
 * @property {string} navbar_bg            - Sfondo navbar (può essere gradiente)
 * @property {string} navbar_text          - Testo navbar
 * @property {string} footer_bg            - Sfondo footer
 * @property {string} footer_text          - Testo footer
 * @property {string} gradient_primary     - Gradiente primario
 * @property {string} gradient_success     - Gradiente successo
 *
 * @typedef {Object} ThemeDefinition
 * @property {string}      id          - Identificatore univoco
 * @property {string}      nome        - Nome leggibile
 * @property {string}      descrizione - Breve descrizione
 * @property {string}      icona       - Icona Bootstrap Icons
 * @property {ThemeColors} colori      - Palette colori completa
 */
const THEMES = {

  // ── LIGHT ──────────────────────────────────────────────────────────────────
  light: {
    id: "light",
    nome: "Tema Chiaro",
    descrizione: "Chiaro e luminoso: blu Borgo e verde campo",
    icona: "bi-sun-fill",
    colori: {
      primary:            "#1f5eff",
      primary_hover:      "#1748d6",
      secondary:          "#1aa652",
      success:            "#138a44",
      danger:             "#d92d20",
      warning:            "#b86e00",
      info:               "#0b7fd1",
      background:         "#f6f7f9",
      surface:            "#f1f3f6",
      text_primary:       "#0b1220",
      text_secondary:     "#5b6475",
      border:             "#e4e7ec",
      card_background:    "#ffffff",
      card_border:        "#e4e7ec",
      card_shadow:        "0 1px 2px rgba(16,24,40,0.05)",
      btn_primary_bg:     "#1f5eff",
      btn_primary_text:   "#ffffff",
      btn_primary_hover:  "#1748d6",
      input_border:       "#d3d8e0",
      input_bg:           "#ffffff",
      input_text:         "#0b1220",
      navbar_bg:          "rgba(255,255,255,0.72)",
      navbar_text:        "#0b1220",
      footer_bg:          "#ffffff",
      footer_text:        "#5b6475",
      gradient_primary:   "linear-gradient(135deg,#1f5eff 0%,#1aa652 100%)",
      gradient_success:   "linear-gradient(135deg,#1aa652 0%,#138a44 100%)",
    },
  },

  // ── DARK ───────────────────────────────────────────────────────────────────
  dark: {
    id: "dark",
    nome: "Tema Scuro",
    descrizione: "Scuro e profondo, con gli stessi blu e verde",
    icona: "bi-moon-stars-fill",
    colori: {
      primary:            "#5b8cff",
      primary_hover:      "#7aa2ff",
      secondary:          "#35cc78",
      success:            "#35cc78",
      danger:             "#ff6b5e",
      warning:            "#f5b544",
      info:               "#4cb3ff",
      background:         "#07090e",
      surface:            "#141924",
      text_primary:       "#edf1f7",
      text_secondary:     "#9aa4b6",
      border:             "#1f2633",
      card_background:    "#0e121a",
      card_border:        "#1f2633",
      card_shadow:        "0 1px 2px rgba(0,0,0,0.4)",
      btn_primary_bg:     "#5b8cff",
      btn_primary_text:   "#06102a",
      btn_primary_hover:  "#7aa2ff",
      input_border:       "#2b3445",
      input_bg:           "#0e121a",
      input_text:         "#edf1f7",
      navbar_bg:          "rgba(14,18,26,0.72)",
      navbar_text:        "#edf1f7",
      footer_bg:          "#0e121a",
      footer_text:        "#9aa4b6",
      gradient_primary:   "linear-gradient(135deg,#5b8cff 0%,#35cc78 100%)",
      gradient_success:   "linear-gradient(135deg,#35cc78 0%,#1aa652 100%)",
    },
  },

  // ── SPORT — Royal Navy (Palette C) ────────────────────────────────────────
  sport: {
    id: "sport",
    nome: "Tema Sport",
    descrizione: "Blu navy e ambra",
    icona: "bi-trophy-fill",
    colori: {
      primary:            "#1e3a8a",
      primary_hover:      "#172f72",
      secondary:          "#d97706",
      success:            "#15803d",
      danger:             "#dc2626",
      warning:            "#b45309",
      info:               "#0369a1",
      background:         "#f6f7fb",
      surface:            "#eef1f8",
      text_primary:       "#0f172a",
      text_secondary:     "#475569",
      border:             "#dfe4f0",
      card_background:    "#ffffff",
      card_border:        "#dfe4f0",
      card_shadow:        "0 1px 2px rgba(15,23,42,0.06)",
      btn_primary_bg:     "#1e3a8a",
      btn_primary_text:   "#ffffff",
      btn_primary_hover:  "#172f72",
      input_border:       "#c9d1e3",
      input_bg:           "#ffffff",
      input_text:         "#0f172a",
      navbar_bg:          "rgba(255,255,255,0.72)",
      navbar_text:        "#0f172a",
      footer_bg:          "#ffffff",
      footer_text:        "#475569",
      gradient_primary:   "linear-gradient(135deg,#1e3a8a 0%,#d97706 100%)",
      gradient_success:   "linear-gradient(135deg,#d97706 0%,#b45309 100%)",
    },
  },

  // ── NATURE — Emerald Bloom (Palette C) ────────────────────────────────────
  nature: {
    id: "nature",
    nome: "Tema Natura",
    descrizione: "Verde smeraldo e oro",
    icona: "bi-tree-fill",
    colori: {
      primary:            "#15803d",
      primary_hover:      "#116a32",
      secondary:          "#ca8a04",
      success:            "#15803d",
      danger:             "#dc2626",
      warning:            "#b45309",
      info:               "#0e7490",
      background:         "#f6faf7",
      surface:            "#edf5ef",
      text_primary:       "#12301d",
      text_secondary:     "#4b6354",
      border:             "#dbe8de",
      card_background:    "#ffffff",
      card_border:        "#dbe8de",
      card_shadow:        "0 1px 2px rgba(18,48,29,0.06)",
      btn_primary_bg:     "#15803d",
      btn_primary_text:   "#ffffff",
      btn_primary_hover:  "#116a32",
      input_border:       "#c3d8c8",
      input_bg:           "#ffffff",
      input_text:         "#12301d",
      navbar_bg:          "rgba(255,255,255,0.72)",
      navbar_text:        "#12301d",
      footer_bg:          "#ffffff",
      footer_text:        "#4b6354",
      gradient_primary:   "linear-gradient(135deg,#15803d 0%,#ca8a04 100%)",
      gradient_success:   "linear-gradient(135deg,#ca8a04 0%,#a16207 100%)",
    },
  },
};

// ==================== COSTANTI ====================

/** Tema di fallback se nessuna preferenza è impostata */
const DEFAULT_THEME = "light";

/** Lista degli ID temi predefiniti validi */
const VALID_THEME_IDS = Object.keys(THEMES);

// ==================== FUNZIONI UTILITARIE ====================

/**
 * Recupera la definizione di un tema predefinito per ID.
 *
 * @param {string} id - ID del tema (es. 'light', 'dark', 'sport', 'nature')
 * @returns {ThemeDefinition|null} Oggetto tema o null se non trovato
 *
 * @example
 * const tema = getTheme('sport');
 * console.log(tema.nome); // "Tema Sport"
 */
function getTheme(id) {
  if (!id || typeof id !== "string") return THEMES[DEFAULT_THEME];
  return THEMES[id.toLowerCase()] || null;
}

/**
 * Restituisce la lista di tutti i temi predefiniti come array.
 *
 * @returns {ThemeDefinition[]} Array di definizioni tema
 */
function getAllThemes() {
  return Object.values(THEMES);
}

/**
 * Verifica se un ID tema è un tema predefinito valido.
 *
 * @param {string} id - ID da verificare
 * @returns {boolean}
 */
function isValidThemeId(id) {
  return VALID_THEME_IDS.includes(id);
}

/**
 * Genera il blocco CSS con le variabili CSS a partire da un oggetto tema.
 * Il CSS viene iniettato inline nell'<head> per evitare FOUC (Flash Of Unstyled Content).
 *
 * Le variabili seguono la convenzione già usata nel progetto (theme-variables.css):
 *   --primary-color, --bg-primary, --card-bg, ecc.
 *
 * @param {ThemeDefinition|Object} tema - Oggetto tema (predefinito o personalizzato)
 * @returns {string} Stringa CSS completa con :root { ... }
 *
 * @example
 * const css = generateThemeCSS(getTheme('nature'));
 * // → ":root { --primary-color: #27ae60; ... }"
 */
function generateThemeCSS(tema) {
  if (!tema || !tema.colori) {
    // Fallback sicuro: genera CSS dal tema light
    tema = THEMES[DEFAULT_THEME];
  }

  const c = tema.colori;

  // Mappa le chiavi del tema alle variabili CSS usate nel progetto
  const vars = {
    // ── Colori primari ──
    "--primary-color":        c.primary,
    "--primary-variant":      c.primary_hover,
    "--primary-hover":        c.primary_hover,
    "--primary-active":       c.primary_hover,
    "--btn-primary-bg":       c.btn_primary_bg      || c.primary,
    "--btn-primary-text":     c.btn_primary_text    || "#ffffff",
    "--btn-primary-hover":    c.btn_primary_hover   || c.primary_hover,

    // ── Colori secondari / stato ──
    "--secondary-color":      c.secondary,
    "--success":              c.success,
    "--danger":               c.danger,
    "--warning":              c.warning,
    "--info":                 c.info,

    // ── Background ──
    "--bg-primary":           c.background,
    "--bg-secondary":         c.surface,
    "--bg-tertiary":          c.surface,
    "--bg-elevated":          c.card_background     || c.surface,
    "--bg-hover":             c.surface,

    // ── Testo ──
    "--text-primary":         c.text_primary,
    "--text-secondary":       c.text_secondary,
    "--text-tertiary":        c.text_secondary,
    "--text-on-primary":      c.btn_primary_text    || "#ffffff",
    "--text-muted":           c.text_secondary,

    // ── Bordi ──
    "--border-color":         c.border,
    "--border-hover":         c.border,
    "--border-focus":         c.primary,

    // ── Card ──
    "--card-bg":              c.card_background     || c.background,
    "--card-border":          c.card_border         || c.border,
    "--card-shadow":          c.card_shadow         || "0 1px 3px rgba(0,0,0,0.1)",

    // ── Shadow ──
    "--shadow-sm":            "0 1px 2px rgba(0,0,0,0.08)",
    "--shadow-md":            "0 4px 6px rgba(0,0,0,0.1)",
    "--shadow-lg":            "0 10px 15px rgba(0,0,0,0.1)",

    // ── Input ──
    "--input-bg":             c.input_bg            || c.background,
    "--input-border":         c.input_border        || c.border,
    "--input-text":           c.input_text          || c.text_primary,
    "--input-placeholder":    c.text_secondary,
    "--input-focus-border":   c.primary,

    // ── Navbar ──
    "--navbar-bg":            c.navbar_bg,
    "--navbar-text":          c.navbar_text         || "#ffffff",
    "--navbar-hover":         "rgba(255,255,255,0.1)",
    "--navbar-active":        "rgba(255,255,255,0.2)",

    // ── Footer ──
    "--footer-bg":            c.footer_bg,
    "--footer-text":          c.footer_text,
    "--footer-heading":       "#ffffff",

    // ── Gradienti ──
    "--gradient-primary":     c.gradient_primary    || `linear-gradient(135deg,${c.primary} 0%,${c.primary_hover} 100%)`,
    "--gradient-success":     c.gradient_success    || `linear-gradient(135deg,${c.success} 0%,${c.secondary} 100%)`,

    // ── Misc ──
    "--border-radius-sm":     "0.375rem",
    "--border-radius-md":     "0.5rem",
    "--border-radius-lg":     "0.75rem",
    "--transition-speed":     "0.3s",
  };

  // Costruisce il blocco :root { ... }
  const varLines = Object.entries(vars)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join("\n");
  return `:root, :root[data-theme="${tema.id}"] {\n${varLines}\n}`;
}

/**
 * Genera CSS per un tema personalizzato a partire da un oggetto colori.
 * Usato quando il tema è creato dall'admin e non rientra nei predefiniti.
 *
 * @param {ThemeColors} colori - Oggetto colori (può essere parziale; mancanti → light)
 * @param {string}      [nomeSlug="custom"] - Slug del tema per commenti CSS
 * @returns {string} CSS generato
 */
function generateCustomThemeCSS(colori, nomeSlug = "custom") {
  if (!colori || typeof colori !== "object") {
    return generateThemeCSS(THEMES[DEFAULT_THEME]);
  }

  // Merge con il tema light come base per le variabili mancanti
  const base = { ...THEMES[DEFAULT_THEME].colori, ...colori };
  const temaFittizio = {
    id: nomeSlug,
    nome: nomeSlug,
    colori: base,
  };

  return `/* Tema personalizzato: ${nomeSlug} */\n${generateThemeCSS(temaFittizio)}`;
}

// ==================== EXPORT ====================

module.exports = {
  THEMES,
  DEFAULT_THEME,
  VALID_THEME_IDS,
  getTheme,
  getAllThemes,
  isValidThemeId,
  generateThemeCSS,
  generateCustomThemeCSS,
};
