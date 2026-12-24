/**
 * @fileoverview Gestione autenticazione JWT per "Ricordami"
 * @module core/middlewares/jwt
 * @description Fornisce funzionalità per generare, verificare e gestire token JWT.
 * Permette agli utenti di rimanere autenticati tra sessioni diverse tramite cookie.
 */

const crypto = require("crypto");
const { redisClient } = require("../config/redis");
const jwt = require("jsonwebtoken");
const userDao = require("../../features/users/services/dao-user");

/**
 * Chiave segreta per firmare i JWT
 * In produzione DEVE essere impostata tramite variabile d'ambiente JWT_SECRET.
 * Blocca l'avvio se mancante in produzione (prevenzione di secret deboli).
 * @constant {string}
 */
if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
  throw new Error("[SECURITY] JWT_SECRET non impostata: configura la variabile d'ambiente JWT_SECRET in produzione.");
}
const JWT_SECRET =
  process.env.JWT_SECRET || "dev-only-jwt-secret-change-in-production";

/**
 * Durata di validità del token JWT
 * @constant {string}
 */
const JWT_EXPIRY = "7d"; // Token valido per 7 giorni

/**
 * Impronta della password attuale: cambia quando cambia la password (o quando l'utente
 * chiude gli altri accessi), così sessioni e
 * token "Ricordami" emessi prima smettono di valere.
 *
 * @param {Object} user - Utente con password_hash (null per chi usa solo OAuth)
 * @returns {string} Impronta non reversibile
 */
function versioneSessione(user) {
  return crypto
    .createHmac("sha256", JWT_SECRET)
    .update(String(user.password_hash || "") + (user.accessi_versione ? `:${user.accessi_versione}` : ""))
    .digest("base64url")
    .slice(0, 22);
}

/**
 * Genera un token JWT per l'utente
 * Codifica informazioni base dell'utente nel payload
 *
 * @function generateToken
 * @param {Object} user - Oggetto utente con id, email e tipo_utente_id
 * @param {string} [id] - Identificativo del token, per poterlo revocare da solo
 * @returns {string} Token JWT firmato
 *
 * @example
 * const token = generateToken({ id: 1, email: 'user@example.com', tipo_utente_id: 3 });
 */
function generateToken(user, id) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      tipo_utente_id: user.tipo_utente_id,
      v: versioneSessione(user),
      ...(id && { jti: id }),
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRY }
  );
}

/**
 * Verifica e decodifica un token JWT
 *
 * @function verifyToken
 * @param {string} token - Token JWT da verificare
 * @returns {Object|null} Payload decodificato o null se token invalido
 */
function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
  } catch (err) {
    return null;
  }
}

/**
 * Middleware Express per autenticazione automatica tramite JWT
 * Se l'utente non è autenticato ma ha un token JWT valido, ripristina la sessione
 *
 * @async
 * @function jwtAuth
 * @param {Object} req - Oggetto richiesta Express
 * @param {Object} res - Oggetto risposta Express
 * @param {Function} next - Callback next di Express
 * @returns {Promise<void>}
 */
async function jwtAuth(req, res, next) {
  // Se l'utente è già autenticato tramite sessione, continua
  if (req.isAuthenticated()) {
    return next();
  }

  // Non applicare JWT auth durante logout
  if (req.path === "/Logout" || req.path === "/logout") {
    return next();
  }

  // Cerca il token JWT nei cookie
  const token = req.cookies.rememberToken;

  if (!token) {
    return next();
  }

  // Verifica il token
  const decoded = verifyToken(token);

  if (!decoded) {
    // Token non valido, rimuovi il cookie
    res.clearCookie("rememberToken");
    return next();
  }

  try {
    // Recupera l'utente dal database
    const user = await userDao.getUserById(decoded.id);

    if (!user || decoded.v !== versioneSessione(user)) {
      res.clearCookie("rememberToken");
      return next();
    }

    if (decoded.jti && (await redisClient.get(`ricordami-revocato:${decoded.jti}`))) {
      res.clearCookie("rememberToken");
      return next();
    }

    // Con la verifica in due passaggi il codice serve a ogni accesso: "Ricordami" non vale,
    // nemmeno se emesso prima di attivarla
    const { stato } = require("../../features/users/services/due-fattori"); // qui: i due moduli si richiamano
    if (await stato(user.id)) {
      res.clearCookie("rememberToken");
      return next();
    }

    // Effettua il login automatico
    req.idRicordami = decoded.jti;
    req.metodoAccesso = "Ricordami";
    req.logIn(user, (err) => {
      if (err) {
        console.error("Errore login automatico:", err);
        res.clearCookie("rememberToken");
        return next();
      }
      next();
    });
  } catch (err) {
    console.error("Errore JWT auth:", err);
    res.clearCookie("rememberToken");
    next();
  }
}

/** Chiave a 32 byte per uno scopo preciso, derivata da JWT_SECRET */
const chiaveDerivata = (scopo) => crypto.createHmac("sha256", JWT_SECRET).update(scopo).digest();

module.exports = {
  chiaveDerivata,
  versioneSessione,
  generateToken,
  verifyToken,
  jwtAuth,
};
