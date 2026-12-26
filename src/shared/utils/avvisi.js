"use strict";

/** Avvisi push dell'admin: dove portano (solo pagine del sito) e a chi arrivano. */
const PAGINE = { "/homepage": "Homepage", "/notizie/all": "Notizie", "/eventi": "Eventi", "/prenotazione": "Prenota un campo", "/squadre": "Squadre", "/galleria": "Galleria", "/badge": "Badge", "/changelog": "Novità del sito" };
const DESTINATARI = { io: "Solo io (prova)", staff: "Lo staff", tutti: "Tutti" };

module.exports = { PAGINE, DESTINATARI };
