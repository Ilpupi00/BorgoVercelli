"use strict";

/**
 * @fileoverview Categorie delle squadre, quanti giocano in campo e formazione sorteggiata
 * @module shared/utils/categorie-squadra
 */

// In ordine d'età. `inCampo` comprende il portiere; `nome` è il valore salvato in SQUADRE.categoria
const CATEGORIE = [
  { nome: "Primi calci", gruppo: "Scuola calcio", inCampo: 5, finoA: 9, parole: /primi\s*calci|piccoli\s*amici|scuola\s*calcio/i },
  { nome: "Pulcini", gruppo: "Scuola calcio", inCampo: 7, finoA: 11, parole: /pulcini/i },
  { nome: "Esordienti", gruppo: "Scuola calcio", inCampo: 9, finoA: 13, parole: /esordienti/i },
  { nome: "Giovanissimi", gruppo: "Settore giovanile", inCampo: 11, finoA: 15, parole: /giovanissimi/i },
  { nome: "Allievi", gruppo: "Settore giovanile", inCampo: 11, finoA: 17, parole: /allievi/i },
  { nome: "Juniores", gruppo: "Settore giovanile", inCampo: 11, finoA: 21, parole: /juniores/i },
  { nome: "Prima squadra", gruppo: "Prima squadra", inCampo: 11, finoA: 0, parole: /prima\s*squadra/i },
];

const RUOLI = ["portiere", "difensore", "centrocampista", "attaccante"];
// Quanti per riga: portiere, difesa, centrocampo, attacco
const MODULI = { 5: [1, 2, 1, 1], 7: [1, 2, 3, 1], 9: [1, 3, 3, 2], 11: [1, 4, 3, 3] };
const ALTEZZE = [86, 65, 45, 25];

const daTesto = (testo) => {
  const t = String(testo || "");
  const perNome = CATEGORIE.find((c) => c.parole.test(t));
  if (perNome) return perNome;
  const under = t.match(/\b(?:under|u)[\s.-]*(\d{1,2})\b/i);
  return (under && CATEGORIE.find((c) => Number(under[1]) <= c.finoA)) || null;
};

/** Categoria scelta dall'admin; se manca si ricava dal nome ("Under 13"), altrimenti null */
const categoriaDi = (squadra) => (squadra && (daTesto(squadra.categoria) || daTesto(squadra.nome))) || null;

/** Le squadre dalla scuola calcio alla prima squadra; in fondo quelle senza categoria */
const perCategoria = (squadre) => {
  const posto = (s) => (CATEGORIE.indexOf(categoriaDi(s)) + CATEGORIE.length + 1) % (CATEGORIE.length + 1);
  return [...squadre].sort((a, b) => posto(a) - posto(b));
};

const mescola = (elenco, caso) => {
  const a = [...elenco];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(caso() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/**
 * Sorteggia chi va in campo rispettando i ruoli, così ogni visita mostra giocatori diversi.
 * @returns {{campo: Array<{g: Object, ruolo: number, x: number, y: number}>, panchina: Array<{g: Object, ruolo: number}>}}
 *   ruolo: 0 portiere … 3 attaccante, -1 non indicato
 */
function formazione(giocatori, inCampo, caso = Math.random) {
  const liberi = mescola(giocatori, caso).map((g) => ({ g, ruolo: RUOLI.indexOf(String(g.ruolo || "").toLowerCase()) }));
  const prendi = (va) => {
    const i = liberi.findIndex(va);
    return i < 0 ? null : liberi.splice(i, 1)[0];
  };
  const modulo = MODULI[inCampo];
  const righe = modulo.map((quanti, r) => Array.from({ length: quanti }, () => prendi((v) => v.ruolo === r)).filter(Boolean));
  // Posti rimasti vuoti: prima chi non ha un ruolo, poi gli altri; un secondo portiere non gioca in movimento
  modulo.forEach((quanti, r) => {
    while (righe[r].length < quanti) {
      const v = prendi((x) => x.ruolo === -1) || prendi((x) => x.ruolo > 0);
      if (!v) break;
      righe[r].push(v);
    }
  });
  const campo = righe.flatMap((riga, r) => {
    const largo = 58 + ALTEZZE[r] * 0.3; // in alto le righe si stringono, come in prospettiva
    const passo = largo / Math.max(modulo[r] - 1, 2);
    return riga.map((v, k) => ({ ...v, y: ALTEZZE[r], x: 50 + (k - (riga.length - 1) / 2) * passo }));
  });
  return { campo, panchina: liberi };
}

module.exports = { CATEGORIE, categoriaDi, perCategoria, formazione };
