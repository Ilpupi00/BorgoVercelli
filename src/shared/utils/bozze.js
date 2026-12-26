"use strict";

/** Chi lavora a notizie ed eventi: staff (1, 2, 3, 5), dirigenti (4) e redattori (7) */
const STAFF = [1, 2, 3, 5];

const utente = (req) => (req.isAuthenticated && req.isAuthenticated() ? req.user : null);

/** Una bozza la vede solo lo staff o chi l'ha scritta: per gli altri la pagina non esiste */
const puoVedereBozza = (req, autoreId) => {
  const u = utente(req);
  return Boolean(u && (STAFF.includes(u.tipo_utente_id) || (autoreId != null && String(autoreId) === String(u.id))));
};

const puoScrivere = (req, res, next) => {
  const u = utente(req);
  if (u && [...STAFF, 4, 7].includes(u.tipo_utente_id)) return next();
  res.status(403).json({ error: "Non hai il permesso di scrivere contenuti." });
};

module.exports = { puoVedereBozza, puoScrivere };
