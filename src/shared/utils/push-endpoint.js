"use strict";

/**
 * Il server scrive all'indirizzo che il browser gli consegna: si accettano solo i servizi di notifica
 * di Google, Mozilla, Apple e Microsoft, così nessuno può farlo scrivere a un indirizzo a piacere.
 */
const SERVIZI = /^(?:fcm\.googleapis\.com|android\.googleapis\.com|jmt17\.google\.com|(?:[a-z0-9-]+\.)*(?:push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))$/;

function endpointValido(endpoint) {
  if (typeof endpoint !== "string" || endpoint.length > 2048) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && SERVIZI.test(u.hostname);
  } catch {
    return false;
  }
}

module.exports = { endpointValido };
