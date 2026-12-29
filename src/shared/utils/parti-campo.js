"use strict";

/**
 * @fileoverview Parti di un campo (intero, metà, quarti) e orario della giornata.
 * Nel database le parti sono bit: 1, 2, 4, 8. I quarti 1 e 2 sono la metà A, 3 e 4 la metà B.
 * @module shared/utils/parti-campo
 */

const tutte = (n) => (1 << n) - 1;
const elenco = (bit, n) => Array.from({ length: n }, (_, i) => i + 1).filter((p) => bit & (1 << (p - 1)));
const inBit = (parti) => parti.reduce((b, p) => b | (1 << (p - 1)), 0);
const nomeParte = (p, n) => (n === 1 ? "Tutto" : n === 2 ? `Metà ${"AB"[p - 1]}` : `Quarto ${p}`);

function nome(bit, n) {
  const parti = elenco(bit, n);
  if (parti.length === n) return "Tutto il campo";
  if (n === 4 && bit === 0b0011) return "Metà A";
  if (n === 4 && bit === 0b1100) return "Metà B";
  if (parti.length === 1) return nomeParte(parti[0], n);
  return `Quarti ${parti.slice(0, -1).join(", ")} e ${parti.at(-1)}`;
}

/** Parti vicine unite in un solo riquadro: [{ da: 0, larga: 2 }] */
function strisce(bit, n) {
  const uscita = [];
  for (const p of elenco(bit, n)) {
    const ultima = uscita.at(-1);
    if (ultima && ultima.da + ultima.larga === p - 1) ultima.larga++;
    else uscita.push({ da: p - 1, larga: 1 });
  }
  return uscita;
}

const minuti = (ora) => Number(ora.slice(0, 2)) * 60 + Number(ora.slice(3, 5));

/** Ore da mostrare: il pomeriggio e la sera (nel fine settimana tutto il giorno), più gli impegni fuori */
function fascia(impegni, festivo) {
  const da = Math.min((festivo ? 9 : 14) * 60, ...impegni.map((i) => minuti(i.ora_inizio)));
  const a = Math.max(23 * 60, ...impegni.map((i) => minuti(i.ora_fine)));
  return { da: Math.floor(da / 60), a: Math.ceil(a / 60) };
}

module.exports = { tutte, elenco, inBit, nomeParte, nome, strisce, minuti, fascia };
