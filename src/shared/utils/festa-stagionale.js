/**
 * Stile delle feste: quale festa è in corso (data di Roma) e se l'utente l'ha spento.
 *
 * Le feste cambiano solo colori e decori sopra il tema scelto (data-festa sul <html>,
 * stili in feste.css). L'utente può tornare al suo stile: il cookie COOKIE_FESTA_OFF
 * contiene la chiave della festa spenta (es. "natale-2026"), quindi la festa
 * successiva torna attiva da sola. Niente database.
 */

const COOKIE_FESTA_OFF = "stile_festa_off";

const FESTE = {
  natale: { id: "natale", nome: "natalizio", icona: "🎄" },
  pasqua: { id: "pasqua", nome: "pasquale", icona: "🐣" },
  tricolore: { id: "tricolore", nome: "tricolore", icona: "🇮🇹" },
};

/** Data di oggi a Roma come { anno, mese (1-12), giorno }, indipendente dal fuso del server. */
function dataRoma(data) {
  const parti = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(data);
  const valore = (tipo) => Number(parti.find((p) => p.type === tipo).value);
  return { anno: valore("year"), mese: valore("month"), giorno: valore("day") };
}

/** Domenica di Pasqua (calendario gregoriano, algoritmo di Meeus/Jones/Butcher), in UTC. */
function domenicaDiPasqua(anno) {
  const a = anno % 19;
  const b = Math.floor(anno / 100);
  const c = anno % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mese = Math.floor((h + l - 7 * m + 114) / 31);
  const giorno = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(anno, mese - 1, giorno);
}

const GIORNO_MS = 24 * 60 * 60 * 1000;

/**
 * Festa in corso alla data indicata, o null.
 * - Natale: dal 1 dicembre al 6 gennaio (la chiave usa l'anno del dicembre).
 * - Pasqua: dal Giovedì santo al Lunedì dell'Angelo.
 * - Tricolore: 25 aprile e 2 giugno.
 * @param {Date} [data]
 * @returns {{id: string, nome: string, icona: string, chiave: string} | null}
 */
function getFesta(data = new Date()) {
  const { anno, mese, giorno } = dataRoma(data);
  const con = (festa, annoChiave) => ({ ...festa, chiave: `${festa.id}-${annoChiave}` });

  if (mese === 12) return con(FESTE.natale, anno);
  if (mese === 1 && giorno <= 6) return con(FESTE.natale, anno - 1);

  const oggi = Date.UTC(anno, mese - 1, giorno);
  const pasqua = domenicaDiPasqua(anno);
  if (oggi >= pasqua - 3 * GIORNO_MS && oggi <= pasqua + GIORNO_MS) return con(FESTE.pasqua, anno);

  if ((mese === 4 && giorno === 25) || (mese === 6 && giorno === 2)) {
    return con(FESTE.tricolore, `${anno}-${mese}`);
  }
  return null;
}

/**
 * Middleware: res.locals.festa = festa in corso (o null) con `attiva` false se l'utente
 * l'ha spenta col cookie. Nel pannello admin niente feste: lì conta la precisione.
 */
function caricaFesta(req, res, next) {
  const festa = req.path.startsWith("/admin") ? null : getFesta();
  res.locals.festa = festa
    ? { ...festa, attiva: !(req.cookies && req.cookies[COOKIE_FESTA_OFF] === festa.chiave) }
    : null;
  next();
}

module.exports = { getFesta, domenicaDiPasqua, caricaFesta, COOKIE_FESTA_OFF };
