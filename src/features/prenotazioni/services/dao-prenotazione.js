/**
 * @fileoverview Data Access Object per la gestione delle prenotazioni campi
 * @module features/prenotazioni/services/dao-prenotazione
 * @description Fornisce metodi per creare, leggere, aggiornare ed eliminare prenotazioni.
 * Gestisce anche la disponibilità dei campi, orari, e stati delle prenotazioni
 * (in attesa, accettata, rifiutata, scaduta).
 */

"use strict";

const crypto = require("crypto");
const db = require("../../../core/config/database");
const occupazioni = require("./dao-occupazioni");
// Wrapper di compatibilità: alcune parti del codice chiamavano nomi vecchi
// Esponiamo comunque funzioni con quei nomi per evitare regressioni.
exports.confermaPrenotazione = async (id) => {
  return exports.updateStatoPrenotazione(id, "confermata", null);
};

exports.deletePrenotazioneById = async (id) => {
  return exports.deletePrenotazione(id);
};

const Campo = require("../../../core/models/campo.js");
const Immagine = require("../../../core/models/immagine.js");
const campiDao = require("./dao-campi");

// ==================== FACTORY FUNCTIONS ====================

/**
 * Crea un oggetto Campo da una riga del database
 * @param {Object} row - Riga dal database
 * @returns {Campo} Oggetto Campo instanziato
 */
const makeCampo = (row) => {
  return new Campo(
    row.id,
    row.nome,
    row.indirizzo,
    row.tipo_superficie,
    row.dimensioni,
    row.illuminazione,
    row.coperto,
    row.spogliatoi,
    row.capienza_pubblico,
    row.attivo,
    row.created_at,
    row.updated_at,
    row.descrizione,
    row.docce,
  );
};

/**
 * Factory: crea un'istanza di Immagine da una riga DB
 * @param {Object} row - Riga del DB contenente i campi immagine
 * @returns {Immagine}
 */
const makeImmagini = (row) => {
  return new Immagine(
    row.id,
    row.descrizione,
    row.url,
    row.tipo,
    row.entita_riferimento,
    row.entita_id,
    row.ordine,
    row.created_at,
    row.updated_at,
  );
};

// Il token di verifica conferma o annulla la prenotazione: deve arrivare solo via email,
// mai nelle risposte delle API.
const omitTokenVerifica = (row) => {
  if (!row) return row;
  const { token_verifica, data_scadenza_token, ...rest } = row;
  return rest;
};

const normalizeDate = (dateStr) => {
  // Accetta sia Date che stringa, restituisce YYYY-MM-DD o null
  // IMPORTANTE: usa sempre il fuso Europe/Rome per evitare shift UTC
  // (es: '2026-05-08' interpretato come mezzanotte UTC diventa 07/05 in Italia)
  if (!dateStr || dateStr === "") return null;
  if (typeof dateStr === "string" && dateStr.match(/^\d{4}-\d{2}-\d{2}$/))
    return dateStr;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  // 'en-CA' garantisce sempre output YYYY-MM-DD, con timeZone Europe/Rome
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(d);
};

// Letta così la colonna "visibile" può anche non esserci ancora (vedi dao-campi)
const VISIBILE = "COALESCE((to_jsonb(C)->>'visibile')::boolean, C.attivo, FALSE)";

const leggiCampi = (dove) => new Promise((resolve, reject) => {
  db.all(`SELECT C.*, ${VISIBILE} AS si_vede FROM CAMPI C ${dove} ORDER BY C.id`, [], async (err, rows) => {
    if (err) return reject(err);
    // Per ogni campo, recupera le immagini associate
    resolve(await Promise.all(rows.map((row) => {
      const campo = makeCampo(row);
      campo.visibile = row.si_vede;
      return new Promise((resImg) => {
        db.all("SELECT * FROM IMMAGINI WHERE entita_id = ? AND tipo = ?", [row.id, "Campo"], (errImg, imgRows) => {
          campo.immagini = !errImg && Array.isArray(imgRows) ? imgRows.map(makeImmagini) : [];
          resImg(campo); // Se le immagini non si leggono, resta il campo senza foto
        });
      });
    })));
  });
});

/** Campi che si possono prenotare dal sito: visibili e attivi */
exports.getCampiAttivi = () => leggiCampi(`WHERE C.attivo = TRUE AND ${VISIBILE}`);

/** Per le pagine del sito: i campi da mostrare (prima i prenotabili) e i nomi di quelli nascosti apposta */
exports.getCampiDelSito = async () => {
  const tutti = await leggiCampi("");
  return {
    campi: tutti.filter((c) => c.visibile).sort((a, b) => Number(Boolean(b.attivo)) - Number(Boolean(a.attivo))),
    nascosti: tutti.filter((c) => !c.visibile).map((c) => c.nome || ""),
  };
};

/**
 * Restituisce gli orari disponibili per un campo in una data specifica
 * Filtra orari basandosi su orari base del campo e prenotazioni esistenti.
 * Se la data richiesta è oggi, rimuove slot nelle prossime 2 ore.
 *
 * @async
 * @param {number} campoId - ID del campo
 * @param {string|Date} data - Data richiesta (YYYY-MM-DD o Date)
 * @returns {Promise<Array<Object>>} Array di oggetti { inizio, fine } rappresentanti gli slot disponibili
 * @throws {Error} In caso di errore DB
 */
// Restituisce orari disponibili per un campo in una data
exports.getDisponibilitaCampo = async (campoId, data) => {
  const dataNorm = normalizeDate(data);
  // Ottieni il giorno della settimana (0 = Domenica, 1 = Lunedì, ..., 6 = Sabato)
  const dateObj = new Date(dataNorm + "T00:00:00");
  const giornoSettimana = dateObj.getDay(); // 0=Dom, 1=Lun, ..., 6=Sab

  // Ottieni orari disponibili per questo campo e giorno
  // Usa il DAO `dao-campi` che implementa la logica di fallback tra orari specifici
  // per il giorno della settimana e orari default (giorno_settimana IS NULL).
  let orariCampo = [];
  try {
    orariCampo = await campiDao.getOrariCampo(campoId, giornoSettimana);
  } catch (e) {
    console.error(
      "[PRENOTAZIONE] errore recupero orariCampo dal dao-campi:",
      e,
    );
    orariCampo = [];
  }

  let orariDisponibili = orariCampo.map((o) => ({
    inizio: o.ora_inizio,
    fine: o.ora_fine,
  }));

  // LOGICA: confronto date usando sempre il fuso Europe/Rome
  const now = new Date();
  // Calcola la data di "oggi" in ora italiana usando lo stesso formato di normalizeDate
  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(now);

  if (dataNorm === todayStr) {
    // Data di oggi: filtra orari almeno 2 ore dopo l'ora attuale italiana
    const timeParts = new Intl.DateTimeFormat("it-IT", {
      timeZone: "Europe/Rome",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const currentHour = Number(
      timeParts.find((part) => part.type === "hour")?.value || 0,
    );
    const currentMinute = Number(
      timeParts.find((part) => part.type === "minute")?.value || 0,
    );
    const nowMinutes = currentHour * 60 + currentMinute;

    orariDisponibili = orariDisponibili.filter((o) => {
      const [h, m] = o.inizio.split(":");
      const slotMinutes = Number(h) * 60 + Number(m);
      return slotMinutes - nowMinutes >= 2 * 60;
    });
  }
  // Se la data richiesta è nel passato non mostriamo disponibilità
  if (dataNorm < todayStr) {
    orariDisponibili = [];
  }

  const dalleSquadre = await occupazioni.orariOccupati(campoId, dataNorm);

  return new Promise((resolve, reject) => {
    // Esegui la query usando placeholder (il wrapper converte ? in $1 ecc.)
    // Le annullate non occupano il campo, come in checkOrarioCustom e nel vincolo del database
    const prenSql = `SELECT ora_inizio, ora_fine FROM PRENOTAZIONI WHERE campo_id = ? AND data_prenotazione = ? AND stato NOT IN ('annullata', 'rifiutata')`;
    db.all(prenSql, [campoId, dataNorm], (err, rows) => {
      if (err) return reject(err);
      const orariOccupati = [...rows, ...dalleSquadre].map((p) => ({
        inizio: p.ora_inizio,
        fine: p.ora_fine,
      }));
      function toMin(ora) {
        const [h, m] = ora.split(":").map(Number);
        return h * 60 + m;
      }
      const disponibili = orariDisponibili.filter((o) => {
        const inizioP = toMin(o.inizio);
        const fineP = toMin(o.fine);
        return !orariOccupati.some((oo) => {
          const inizioO = toMin(oo.inizio);
          const fineO = toMin(oo.fine);
          return inizioP < fineO && fineP > inizioO;
        });
      });
      resolve(disponibili);
    });
  });
};

/** Data di oggi in Italia, YYYY-MM-DD. */
exports.oggiInItalia = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());

/**
 * Primi giorni con orari liberi, per i riquadri dei campi.
 * Sabato e domenica sono esclusi: si prenotano per telefono.
 * @returns {Promise<Array<{data: string, etichetta: string, orari: Array}>>}
 */
exports.getPrimiLiberi = async (campoId, quanti = 2, entro = 7) => {
  const oggi = new Date(`${exports.oggiInItalia()}T12:00:00Z`);
  const giorni = Array.from({ length: entro }, (_, n) => {
    const d = new Date(oggi);
    d.setUTCDate(d.getUTCDate() + n);
    const nome = d.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
    return { d, data: d.toISOString().slice(0, 10), etichetta: ["Oggi", "Domani"][n] || nome };
  }).filter(({ d }) => ![0, 6].includes(d.getUTCDay()));
  const liberi = [];
  // Pochi giorni alla volta: di solito bastano i primi, e gli altri non si chiedono al database
  while (giorni.length && liberi.length < quanti) {
    const blocco = await Promise.all(
      giorni.splice(0, quanti).map(async ({ data, etichetta }) => ({
        data,
        etichetta,
        orari: (await exports.getDisponibilitaCampo(campoId, data)).map((o) => ({
          inizio: o.inizio.slice(0, 5),
          fine: o.fine.slice(0, 5),
        })),
      })),
    );
    liberi.push(...blocco.filter((g) => g.orari.length));
  }
  return liberi.slice(0, quanti);
};

/**
 * Crea una nuova prenotazione per un campo se lo slot è libero
 * Inserisce la prenotazione con stato iniziale 'in_attesa'.
 *
 * @async
 * @param {Object} params - Oggetto con i dati della prenotazione
 * @param {number} params.campo_id
 * @param {number|null} [params.utente_id]
 * @param {number|null} [params.squadra_id]
 * @param {string|Date} params.data_prenotazione
 * @param {string} params.ora_inizio - formato HH:mm
 * @param {string} params.ora_fine - formato HH:mm
 * @param {string|null} [params.tipo_attivita]
 * @param {string|null} [params.note]
 * @returns {Promise<Object>} { success: true, id } oppure { error: '...' }
 * @throws {Error} In caso di errore DB
 */
// Prenota un campo
exports.prenotaCampo = async ({
  campo_id,
  utente_id,
  squadra_id,
  data_prenotazione,
  ora_inizio,
  ora_fine,
  tipo_attivita,
  note,
  telefono,
  codice_fiscale,
  tipo_documento,
  numero_documento,
}) => {
  const dataNorm = normalizeDate(data_prenotazione);
  return new Promise((resolve, reject) => {
    db.get(
      `SELECT * FROM PRENOTAZIONI WHERE campo_id = ? AND data_prenotazione = ? AND ora_inizio = ? AND ora_fine = ? AND stato != 'annullata' AND stato != 'rifiutata'`,
      [campo_id, dataNorm, ora_inizio, ora_fine],
      (err, row) => {
        if (err) return reject(err);
        if (row)
          return resolve({ error: "Orario già prenotato (duplicato esatto)" });
        const tokenVerifica = crypto.randomBytes(16).toString("hex");
        
        // Nuove prenotazioni iniziano con stato 'in_attesa' e devono essere accettate dall'admin o confermate via email
        db.run(
          `INSERT INTO PRENOTAZIONI (campo_id, utente_id, squadra_id, data_prenotazione, ora_inizio, ora_fine, tipo_attivita, note, telefono, codice_fiscale, tipo_documento, numero_documento, stato, token_verifica, data_scadenza_token, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_attesa', ?, NOW() + INTERVAL '24 hours', NOW(), NOW()) RETURNING id`,
          [
            campo_id,
            utente_id || null,
            squadra_id || null,
            dataNorm,
            ora_inizio,
            ora_fine,
            tipo_attivita || null,
            note || null,
            telefono,
            codice_fiscale || null,
            tipo_documento || null,
            numero_documento || null,
            tokenVerifica,
          ],
          function (err, result) {
            if (err) {
              // Check for exclusion constraint violation (PostgreSQL error code 23P01)
              if (
                err.code === "23P01" ||
                (err.message && err.message.includes("prenotazioni_no_overlap"))
              ) {
                return resolve({
                  error: "Orario si sovrappone a una prenotazione esistente",
                });
              }
              return reject(err);
            }
            resolve({
              success: true,
              id: result.rows[0].id,
              utente_id: utente_id,
              token_verifica: tokenVerifica,
            });
          },
        );
      },
    );
  });
};

/**
 * Crea più prenotazioni insieme (carrello admin): un solo INSERT, quindi o
 * vengono salvate tutte o nessuna. Il vincolo prenotazioni_no_overlap blocca
 * anche le sovrapposizioni tra le prenotazioni dello stesso carrello.
 * Sono già confermate: l'admin le approva premendo "Conferma".
 *
 * @param {Array<Object>} items - { campo_id, data_prenotazione, ora_inizio, ora_fine, note, telefono, tipo_documento, codice_fiscale, numero_documento }
 * @param {number} utenteId - admin che prenota
 * @returns {Promise<{success: true, ids: number[]} | {error: string, conflict: true}>}
 */
exports.prenotaCarrello = async (items, utenteId) => {
  const righe = items.map((i) => ({
    campo_id: Number(i.campo_id),
    data_prenotazione: normalizeDate(i.data_prenotazione),
    ora_inizio: i.ora_inizio,
    ora_fine: i.ora_fine,
    note: i.note || null,
    telefono: i.telefono || null,
    tipo_documento: i.tipo_documento || null,
    codice_fiscale: i.codice_fiscale || null,
    numero_documento: i.numero_documento || null,
  }));
  return new Promise((resolve, reject) => {
    db.run(
      `INSERT INTO PRENOTAZIONI (campo_id, utente_id, data_prenotazione, ora_inizio, ora_fine, note, telefono, tipo_documento, codice_fiscale, numero_documento, stato, created_at, updated_at)
       SELECT r.campo_id, ?, r.data_prenotazione, r.ora_inizio, r.ora_fine, r.note, r.telefono, r.tipo_documento, r.codice_fiscale, r.numero_documento, 'confermata', NOW(), NOW()
       FROM jsonb_to_recordset(?::jsonb) AS r(campo_id INTEGER, data_prenotazione DATE, ora_inizio TIME, ora_fine TIME, note TEXT, telefono VARCHAR(20), tipo_documento VARCHAR(2), codice_fiscale VARCHAR(16), numero_documento VARCHAR(50))
       RETURNING id`,
      [utenteId, JSON.stringify(righe)],
      function (err, result) {
        if (err) {
          if (err.code === "23P01") {
            return resolve({
              error: "Una delle prenotazioni si sovrappone a un'altra già presente",
              conflict: true,
            });
          }
          return reject(err);
        }
        resolve({ success: true, ids: result.rows.map((r) => r.id) });
      },
    );
  });
};

/**
 * Recupera tutte le prenotazioni con dati correlati (campo, utente, squadra)
 * Ordinamento: data_prenotazione desc, ora_inizio desc
 *
 * @async
 * @returns {Promise<Array<Object>>} Array di prenotazioni
 * @throws {Object} { error: '...' } in caso di errore
 */
exports.getAllPrenotazioni = async () => {
  return new Promise((resolve, reject) => {
    // Ordina per data e ora ASC: le prenotazioni più prossime vengono prima.
    // Usa il cast esplicito a timestamp per un ordinamento corretto in PostgreSQL.
    const sql = `
            SELECT p.*, 
                   c.nome as campo_nome,
                   u.nome as utente_nome, u.cognome as utente_cognome,
                   s.nome as squadra_nome
            FROM PRENOTAZIONI p
            LEFT JOIN CAMPI c ON p.campo_id = c.id
            LEFT JOIN UTENTI u ON p.utente_id = u.id
            LEFT JOIN SQUADRE s ON p.squadra_id = s.id
            ORDER BY p.data_prenotazione ASC, p.ora_inizio ASC
        `;
    db.all(sql, [], (err, prenotazioni) => {
      if (err) {
        return reject({
          error: "Error retrieving prenotazioni: " + err.message,
        });
      }
      resolve((prenotazioni || []).map(omitTokenVerifica));
    });
  });
};

/**
 * Prenotazioni per il calendario admin e il report Excel, con campo, utente e squadra.
 * Nel DB "scaduta" vale sia per le prenotazioni già giocate sia per le richieste mai confermate:
 * qui le prime diventano "svolta". Una richiesta non confermata scade con il token (24 ore),
 * una confermata quando finisce l'orario.
 * @param {{dataInizio?: string, dataFine?: string, campo?: string|number, stato?: string}} filtri
 */
exports.getPrenotazioniCalendario = async ({ dataInizio, dataFine, campo, stato } = {}) => {
  const params = [];
  const condizioni = [];
  const filtra = (sql, valore) => {
    if (!valore) return;
    condizioni.push(sql);
    params.push(valore);
  };
  filtra("data >= ?", dataInizio);
  filtra("data <= ?", dataFine);
  filtra("campo_id = ?", campo);
  filtra("stato = ?", stato);

  const sql = `
    SELECT * FROM (
      SELECT p.id, p.campo_id, p.utente_id, p.data_prenotazione AS data, p.ora_inizio, p.ora_fine,
             p.tipo_attivita, p.note, p.telefono, p.tipo_documento, p.codice_fiscale, p.numero_documento,
             p.annullata_da, p.created_at,
             c.nome AS campo_nome, s.nome AS squadra_nome,
             u.nome AS utente_nome, u.cognome AS utente_cognome, u.email AS utente_email,
             CASE WHEN p.stato = 'scaduta'
                   AND p.updated_at::timestamptz >= f.fine
                   AND (p.data_scadenza_token IS NULL
                        OR p.data_scadenza_token::timestamptz <= f.fine
                        OR p.updated_at < p.data_scadenza_token)
                  THEN 'svolta' ELSE p.stato END AS stato
      FROM PRENOTAZIONI p
      CROSS JOIN LATERAL (SELECT (p.data_prenotazione + p.ora_fine) AT TIME ZONE 'Europe/Rome' AS fine) f
      LEFT JOIN CAMPI c ON p.campo_id = c.id
      LEFT JOIN UTENTI u ON p.utente_id = u.id
      LEFT JOIN SQUADRE s ON p.squadra_id = s.id
    ) t
    ${condizioni.length ? `WHERE ${condizioni.join(" AND ")}` : ""}
    ORDER BY data, ora_inizio, campo_nome, id
  `;
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, righe) => (err ? reject(err) : resolve(righe || [])));
  });
};

/**
 * Recupera una prenotazione per ID (inclusi campo, utente, squadra)
 * @async
 * @param {number} id - ID della prenotazione
 * @returns {Promise<Object|null>} Prenotazione o null se non trovata
 * @throws {Object} { error: '...' } in caso di errore
 */
exports.getPrenotazioneById = async (id) => {
  return new Promise((resolve, reject) => {
    const sql = `
            SELECT p.*, 
                   c.nome as campo_nome,
                   u.nome as utente_nome, u.cognome as utente_cognome,
                   s.nome as squadra_nome
            FROM PRENOTAZIONI p
            LEFT JOIN CAMPI c ON p.campo_id = c.id
            LEFT JOIN UTENTI u ON p.utente_id = u.id
            LEFT JOIN SQUADRE s ON p.squadra_id = s.id
            WHERE p.id = ?
        `;
    db.get(sql, [id], (err, row) => {
      if (err) {
        return reject({
          error: "Error retrieving prenotazione: " + err.message,
        });
      }
      resolve(omitTokenVerifica(row));
    });
  });
};

/**
 * Aggiorna lo stato di una prenotazione (es: in_attesa, confermata, rifiutata, scaduta)
 * @async
 * @param {number} id - ID della prenotazione
 * @param {string} stato - Nuovo stato
 * @param {string|null} [annullata_da] - Chi ha annullato: 'user' o 'admin' (solo per stato 'annullata')
 * @returns {Promise<Object>} { success: true, changes }
 * @throws {Error} In caso di errore DB
 */
exports.updateStatoPrenotazione = async (id, stato, annullata_da = null) => {
  return new Promise((resolve, reject) => {
    console.log(
      `[DAO] updateStatoPrenotazione CHIAMATA: id=${id}, stato=${stato}, annullata_da=${annullata_da}`,
    );

    // Se lo stato è 'annullata', aggiorna anche annullata_da
    // Se lo stato cambia in altro, resetta annullata_da a NULL
    let sql, params;
    if (stato === "annullata" && annullata_da) {
      sql = `UPDATE PRENOTAZIONI SET stato = ?, annullata_da = ?, updated_at = NOW() WHERE id = ?`;
      params = [stato, annullata_da, id];
      console.log(`[DAO] Query annullamento con annullata_da: ${sql}`, params);
    } else if (stato !== "annullata") {
      // Se non è più annullata, resetta annullata_da
      sql = `UPDATE PRENOTAZIONI SET stato = ?, annullata_da = NULL, updated_at = NOW() WHERE id = ?`;
      params = [stato, id];
      console.log(
        `[DAO] Query cambio stato (reset annullata_da): ${sql}`,
        params,
      );
    } else {
      // Stato annullata ma senza specificare chi (fallback - NON DOVREBBE SUCCEDERE)
      console.warn(
        `[DAO] ATTENZIONE: annullamento senza annullata_da specificato! id=${id}`,
      );
      sql = `UPDATE PRENOTAZIONI SET stato = ?, updated_at = NOW() WHERE id = ?`;
      params = [stato, id];
    }

    db.run(sql, params, function (err, result) {
      if (err) {
        console.error("[DAO] updateStatoPrenotazione ERROR:", err);
        return reject(err);
      }
      const changes =
        result && typeof result.rowCount === "number" ? result.rowCount : 0;
      console.log(
        `[DAO] updateStatoPrenotazione SUCCESS: changes=${changes}, rowCount=${result?.rowCount}`,
      );
      resolve({ success: true, changes });
    });
  });
};

/**
 * Recupera una prenotazione tramite il token di verifica.
 * @async
 * @param {string} token
 * @returns {Promise<Object|null>}
 */
exports.getPrenotazioneByToken = async (token) => {
  return new Promise((resolve, reject) => {
    const sql = `
            SELECT p.*, 
                   c.nome as campo_nome,
                   u.nome as utente_nome, u.cognome as utente_cognome, u.email as utente_email
            FROM PRENOTAZIONI p
            LEFT JOIN CAMPI c ON p.campo_id = c.id
            LEFT JOIN UTENTI u ON p.utente_id = u.id
            WHERE p.token_verifica = ?
        `;
    db.get(sql, [token], (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
};

/**
 * Verifica e conferma una prenotazione usando il token
 * @async
 * @param {string} token
 * @returns {Promise<Object>} { success: true, changes }
 */
exports.verifyPrenotazione = async (token) => {
  return new Promise((resolve, reject) => {
    db.run(
      `UPDATE PRENOTAZIONI SET stato = 'confermata', token_verifica = NULL, data_scadenza_token = NULL, updated_at = NOW() WHERE token_verifica = ? AND stato = 'in_attesa' AND data_scadenza_token > NOW()`,
      [token],
      function (err, result) {
        if (err) return reject(err);
        const changes = result && typeof result.rowCount === "number" ? result.rowCount : 0;
        resolve({ success: changes > 0, changes });
      }
    );
  });
};

/**
 * Annulla una prenotazione tramite token (es. annullamento dall'utente dall'email)
 * @async
 * @param {string} token
 * @returns {Promise<Object>} { success: true, changes }
 */
exports.cancelPrenotazioneByToken = async (token) => {
  return new Promise((resolve, reject) => {
    db.run(
      `UPDATE PRENOTAZIONI SET stato = 'annullata', token_verifica = NULL, data_scadenza_token = NULL, annullata_da = 'user', updated_at = NOW() WHERE token_verifica = ? AND stato = 'in_attesa'`,
      [token],
      function (err, result) {
        if (err) return reject(err);
        const changes = result && typeof result.rowCount === "number" ? result.rowCount : 0;
        resolve({ success: changes > 0, changes });
      }
    );
  });
};

/**
 * Aggiorna i dettagli di una prenotazione esistente
 * @async
 * @param {number} id - ID della prenotazione
 * @param {Object} data - Campi aggiornati
 * @returns {Promise<Object>} { success: true, changes }
 * @throws {Error} In caso di errore DB
 */
exports.updatePrenotazione = async (
  id,
  {
    campo_id,
    utente_id,
    squadra_id,
    data_prenotazione,
    ora_inizio,
    ora_fine,
    tipo_attivita,
    note,
    telefono,
    codice_fiscale,
    tipo_documento,
    numero_documento,
  },
) => {
  const dataNorm = normalizeDate(data_prenotazione);
  return new Promise((resolve, reject) => {
    db.run(
      `UPDATE PRENOTAZIONI SET campo_id = ?, utente_id = ?, squadra_id = ?, data_prenotazione = ?, ora_inizio = ?, ora_fine = ?, tipo_attivita = ?, note = ?, telefono = ?, codice_fiscale = ?, tipo_documento = ?, numero_documento = ?, updated_at = NOW() WHERE id = ?`,
      [
        campo_id,
        utente_id || null,
        squadra_id || null,
        dataNorm,
        ora_inizio,
        ora_fine,
        tipo_attivita || null,
        note || null,
        telefono || null,
        codice_fiscale || null,
        tipo_documento || null,
        numero_documento || null,
        id,
      ],
      function (err, result) {
        if (err) return reject(err);
        const changes =
          result && typeof result.rowCount === "number" ? result.rowCount : 0;
        resolve({ success: true, changes });
      },
    );
  });
};

/**
 * Elimina una prenotazione per ID spostandola nel cestino (PRENOTAZIONI_CESTINO).
 * Un'unica istruzione: la riga esce da PRENOTAZIONI ed entra nel cestino
 * insieme, quindi non può andare persa a metà.
 * @async
 * @param {number} id - ID della prenotazione
 * @param {number|null} [eliminataDa=null] - ID dell'utente che elimina
 * @returns {Promise<Object>} { success: true, changes }
 * @throws {Error} In caso di errore DB
 */
exports.deletePrenotazione = async (id, eliminataDa = null) => {
  return new Promise((resolve, reject) => {
    db.run(
      `WITH rimossa AS (
         DELETE FROM PRENOTAZIONI WHERE id = ? RETURNING *
       )
       INSERT INTO PRENOTAZIONI_CESTINO (prenotazione_id, dati, eliminata_da)
       SELECT rimossa.id, to_jsonb(rimossa), ? FROM rimossa`,
      [id, eliminataDa],
      function (err, result) {
        if (err) return reject(err);
        const changes =
          result && typeof result.rowCount === "number" ? result.rowCount : 0;
        resolve({ success: true, changes });
      },
    );
  });
};

/** Giorni di permanenza nel cestino prima della cancellazione definitiva. */
exports.CESTINO_RETENTION_DAYS = 30;

/**
 * Elenco del cestino, dal più recente. Non restituisce codice fiscale né
 * documento: per decidere se ripristinare bastano campo, data, orario e utente.
 * @returns {Promise<Array>}
 */
exports.getCestino = async () => {
  return new Promise((resolve, reject) => {
    db.all(
      `SELECT c.id,
              c.prenotazione_id,
              c.eliminata_il,
              c.eliminata_il + (?::int * INTERVAL '1 day') AS scade_il,
              c.dati->>'data_prenotazione' AS data_prenotazione,
              c.dati->>'ora_inizio' AS ora_inizio,
              c.dati->>'ora_fine' AS ora_fine,
              c.dati->>'stato' AS stato,
              c.dati->>'tipo_attivita' AS tipo_attivita,
              ca.nome AS campo_nome,
              TRIM(CONCAT(u.nome, ' ', u.cognome)) AS utente_nome,
              TRIM(CONCAT(e.nome, ' ', e.cognome)) AS eliminata_da_nome
         FROM PRENOTAZIONI_CESTINO c
         LEFT JOIN CAMPI ca ON ca.id = (c.dati->>'campo_id')::int
         LEFT JOIN UTENTI u ON u.id = (c.dati->>'utente_id')::int
         LEFT JOIN UTENTI e ON e.id = c.eliminata_da
        ORDER BY c.eliminata_il DESC`,
      [exports.CESTINO_RETENTION_DAYS],
      (err, rows) => (err ? reject(err) : resolve(rows || [])),
    );
  });
};

/**
 * Ripristina una prenotazione dal cestino con lo stesso ID di prima.
 * Se nel frattempo lo stesso orario è stato prenotato, il vincolo
 * prenotazioni_no_overlap rifiuta l'inserimento (errore 23P01) e il
 * cestino resta com'era.
 * @param {number} id - ID della riga nel cestino
 * @returns {Promise<{ success: boolean, prenotazioneId?: number }>}
 */
exports.ripristinaDalCestino = async (id) => {
  return new Promise((resolve, reject) => {
    db.run(
      `WITH ripristinata AS (
         INSERT INTO PRENOTAZIONI
         SELECT (jsonb_populate_record(NULL::PRENOTAZIONI, c.dati)).*
           FROM PRENOTAZIONI_CESTINO c
          WHERE c.id = ?
         RETURNING id
       )
       DELETE FROM PRENOTAZIONI_CESTINO
        WHERE id = ? AND EXISTS (SELECT 1 FROM ripristinata)
       RETURNING prenotazione_id`,
      [id, id],
      function (err, result) {
        if (err) return reject(err);
        const row = result && result.rows && result.rows[0];
        resolve(
          row
            ? { success: true, prenotazioneId: row.prenotazione_id }
            : { success: false },
        );
      },
    );
  });
};

/**
 * Elimina definitivamente una riga del cestino.
 * @param {number} id - ID della riga nel cestino
 * @returns {Promise<{ success: boolean, changes: number }>}
 */
exports.eliminaDalCestino = async (id) => {
  return new Promise((resolve, reject) => {
    db.run(
      `DELETE FROM PRENOTAZIONI_CESTINO WHERE id = ?`,
      [id],
      function (err, result) {
        if (err) return reject(err);
        const changes =
          result && typeof result.rowCount === "number" ? result.rowCount : 0;
        resolve({ success: changes > 0, changes });
      },
    );
  });
};

/**
 * Cancella definitivamente le righe nel cestino da più di `days` giorni.
 * @param {number} [days=30]
 * @returns {Promise<{ deleted: number }>}
 */
exports.purgeCestino = async (days = exports.CESTINO_RETENTION_DAYS) => {
  const giorni = Number.parseInt(days, 10) > 0 ? Number.parseInt(days, 10) : 30;
  return new Promise((resolve, reject) => {
    db.run(
      `DELETE FROM PRENOTAZIONI_CESTINO
        WHERE eliminata_il <= NOW() - (?::int * INTERVAL '1 day')`,
      [giorni],
      function (err, result) {
        if (err) return reject(err);
        resolve({
          deleted:
            result && typeof result.rowCount === "number" ? result.rowCount : 0,
        });
      },
    );
  });
};

/**
 * Marca come 'scaduta' le prenotazioni confermate la cui data+ora fine è passata
 * Utilizza confronti datetime lato SQLite per evitare problemi di timezone
 * @async
 * @returns {Promise<Object>} { success: true, updated }
 * @throws {Error} In caso di errore DB
 */
exports.checkAndUpdateScadute = async () => {
  // Confronta sempre usando il fuso orario Europe/Rome per evitare shift UTC.
  // data_prenotazione e ora_fine sono salvati come ora italiana, quindi
  // NOW() deve essere convertito in ora italiana per il confronto.
  return new Promise((resolve, reject) => {
    // Usa AT TIME ZONE 'Europe/Rome' per allineare NOW() all'ora italiana
    const updateSql = `
            UPDATE PRENOTAZIONI
            SET stato = 'scaduta', updated_at = NOW()
            WHERE (lower(trim(coalesce(stato, ''))) = 'confermata'
              AND (data_prenotazione + (COALESCE(ora_fine, '00:00')::time))
                  <= (NOW() AT TIME ZONE 'Europe/Rome')::timestamp)
              OR (lower(trim(coalesce(stato, ''))) = 'in_attesa' 
              AND data_scadenza_token IS NOT NULL 
              AND data_scadenza_token <= NOW())
        `;

    // Log current state before update
    db.get(
      `SELECT COUNT(*) as cnt FROM PRENOTAZIONI WHERE (lower(trim(coalesce(stato, ''))) = 'confermata' AND (data_prenotazione + (COALESCE(ora_fine, '00:00')::time)) <= (NOW() AT TIME ZONE 'Europe/Rome')::timestamp) OR (lower(trim(coalesce(stato, ''))) = 'in_attesa' AND data_scadenza_token IS NOT NULL AND data_scadenza_token <= NOW())`,
      [],
      (errBefore, rowBefore) => {
        const beforeCount = (rowBefore && rowBefore.cnt) || 0;
        console.error(
          `[DAO:${process.pid}] checkAndUpdateScadute - will update approx ${beforeCount} rows`,
        );

        db.run(updateSql, [], function (err, result) {
          if (err) {
            console.error(
              `[DAO:${process.pid}] checkAndUpdateScadute - ERROR:`,
              err,
            );
            return reject(err);
          }
          const changes =
            result && typeof result.rowCount === "number" ? result.rowCount : 0;
          console.error(
            `[DAO:${process.pid}] checkAndUpdateScadute - updated ${changes} rows`,
          );
          resolve({ success: true, updated: changes });
        });
      },
    );
  });
};

/**
 * Elimina dal DB le prenotazioni con stato 'scaduta'
 * Effettua log dei conteggi prima e dopo l'operazione
 * @async
 * @returns {Promise<Object>} { success: true, deleted, changes }
 * @throws {Error} In caso di errore DB
 */
exports.deleteScadute = async () => {
  return new Promise((resolve, reject) => {
    // Log count before delete
    db.get(
      `SELECT COUNT(*) as cnt FROM PRENOTAZIONI WHERE stato = 'scaduta'`,
      [],
      (errBefore, rowBefore) => {
        const before = (rowBefore && rowBefore.cnt) || 0;
        console.error(
          `[DAO:${process.pid}] deleteScadute - count before delete: ${before}`,
        );

        db.run(
          `DELETE FROM PRENOTAZIONI WHERE stato = 'scaduta'`,
          function (err, result) {
            if (err) {
              console.error(
                `[DAO:${process.pid}] deleteScadute: delete error`,
                err,
              );
              return reject(err);
            }
            const deleted =
              result && typeof result.rowCount === "number"
                ? result.rowCount
                : 0;
            console.error(
              `[DAO:${process.pid}] deleteScadute - deleted ${deleted} rows`,
            );

            // Log count after delete
            db.get(
              `SELECT COUNT(*) as cnt FROM PRENOTAZIONI WHERE stato = 'scaduta'`,
              [],
              (errAfter, rowAfter) => {
                const after = (rowAfter && rowAfter.cnt) || 0;
                console.error(
                  `[DAO:${process.pid}] deleteScadute - count after delete: ${after}`,
                );
                resolve({ success: true, deleted: deleted, changes: deleted });
              },
            );
          },
        );
      },
    );
  });
};

/**
 * Elimina dal DB le prenotazioni con stato 'scaduta' solo se scadute da N giorni
 * Usa `updated_at` (momento in cui sono state marcate scadute) e fallback su `created_at`
 * @async
 * @param {number} days - Giorni minimi di retention (default 14)
 * @returns {Promise<Object>} { success: true, deleted, changes, days }
 * @throws {Error} In caso di errore DB
 */
exports.deleteScaduteOlderThanDays = async (days = 14) => {
  const retentionDays =
    Number.isInteger(days) && days > 0 ? days : Number.parseInt(days, 10) || 14;

  return new Promise((resolve, reject) => {
    const countSql = `
      SELECT COUNT(*) as cnt
      FROM PRENOTAZIONI
      WHERE lower(trim(coalesce(stato, ''))) = 'scaduta'
        AND COALESCE(updated_at, created_at) <= NOW() - (?::int * INTERVAL '1 day')
    `;

    db.get(countSql, [retentionDays], (errBefore, rowBefore) => {
      if (errBefore) return reject(errBefore);
      const before = (rowBefore && rowBefore.cnt) || 0;
      console.error(
        `[DAO:${process.pid}] deleteScaduteOlderThanDays(${retentionDays}) - count before delete: ${before}`,
      );

      db.run(
        `
          DELETE FROM PRENOTAZIONI
          WHERE lower(trim(coalesce(stato, ''))) = 'scaduta'
            AND COALESCE(updated_at, created_at) <= NOW() - (?::int * INTERVAL '1 day')
        `,
        [retentionDays],
        function (err, result) {
          if (err) {
            console.error(
              `[DAO:${process.pid}] deleteScaduteOlderThanDays(${retentionDays}) - delete error`,
              err,
            );
            return reject(err);
          }

          const deleted =
            result && typeof result.rowCount === "number" ? result.rowCount : 0;
          console.error(
            `[DAO:${process.pid}] deleteScaduteOlderThanDays(${retentionDays}) - deleted ${deleted} rows`,
          );

          resolve({
            success: true,
            deleted,
            changes: deleted,
            days: retentionDays,
          });
        },
      );
    });
  });
};

/**
 * Recupera tutte le prenotazioni di un utente
 * @async
 * @param {number} userId - ID utente
 * @returns {Promise<Array<Object>>} Array di prenotazioni
 * @throws {Object} { error: '...' } in caso di errore
 */
exports.getPrenotazioniByUserId = async (userId) => {
  return new Promise((resolve, reject) => {
    const sql = `
            SELECT p.*, 
                   c.nome as campo_nome,
                   u.nome as utente_nome, u.cognome as utente_cognome,
                   s.nome as squadra_nome
            FROM PRENOTAZIONI p
            LEFT JOIN CAMPI c ON p.campo_id = c.id
            LEFT JOIN UTENTI u ON p.utente_id = u.id
            LEFT JOIN SQUADRE s ON p.squadra_id = s.id
            WHERE p.utente_id = ?
            ORDER BY p.data_prenotazione DESC, p.ora_inizio DESC
        `;
    db.all(sql, [userId], (err, prenotazioni) => {
      if (err) {
        return reject({
          error: "Error retrieving user prenotazioni: " + err.message,
        });
      }
      resolve((prenotazioni || []).map(omitTokenVerifica));
    });
  });
};

// Accetta automaticamente le prenotazioni in attesa da più di 3 giorni (tacito consenso)
/**
 * Accetta automaticamente prenotazioni in attesa da più di 3 giorni
 * Implementa il cosiddetto "tacito consenso" per prenotazioni non gestite
 * @async
 * @returns {Promise<Object>} { success: true, accepted }
 * @throws {Error} In caso di errore DB
 */
exports.autoAcceptPendingBookings = async () => {
  return new Promise((resolve, reject) => {
    // Calcola la data di 3 giorni fa
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
    const threeDaysAgoStr = threeDaysAgo
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");

    // Query per trovare prenotazioni in attesa da più di 3 giorni
    const sql = `
            SELECT id FROM PRENOTAZIONI 
            WHERE stato = 'in_attesa' 
            AND created_at <= ?
        `;

    db.all(sql, [threeDaysAgoStr], (err, rows) => {
      if (err) return reject(err);

      const ids = rows.map((row) => row.id);
      if (ids.length === 0) {
        return resolve({ success: true, accepted: 0 });
      }

      // Aggiorna lo stato a 'confermata' per tacito consenso
      const updateSql = `
                UPDATE PRENOTAZIONI 
                SET stato = 'confermata', updated_at = NOW() 
                WHERE id IN (${ids.map(() => "?").join(",")})
            `;

      db.run(updateSql, ids, function (err, result) {
        if (err) return reject(err);
        const changes =
          result && typeof result.rowCount === "number" ? result.rowCount : 0;
        console.log(
          `[AUTO-ACCEPT] ${changes} prenotazioni accettate automaticamente per tacito consenso`,
        );
        resolve({ success: true, accepted: changes });
      });
    });
  });
};

/**
 * Controlla se un orario personalizzato è valido per la prenotazione
 * Verifica duplicati esatti e sovrapposizioni con prenotazioni esistenti e orari default
 *
 * @async
 * @param {number} campo_id - ID del campo
 * @param {string} data - Data della prenotazione (YYYY-MM-DD)
 * @param {string} ora_inizio - Ora di inizio (HH:MM)
 * @param {string} ora_fine - Ora di fine (HH:MM)
 * @returns {Promise<Object>} { ok: true } se valido, { ok: false, message: string } se non valido
 */
exports.checkOrarioCustom = async (campo_id, data, ora_inizio, ora_fine) => {
  const dataNorm = normalizeDate(data);

  // 1. Controllo duplicato esatto
  const duplicato = await new Promise((resolve, reject) => {
    db.get(
      `SELECT id FROM PRENOTAZIONI 
             WHERE campo_id = ? AND data_prenotazione = ? 
             AND ora_inizio = ? AND ora_fine = ? 
             AND stato != 'annullata' AND stato != 'rifiutata'
             LIMIT 1`,
      [campo_id, dataNorm, ora_inizio, ora_fine],
      (err, row) => {
        if (err) return reject(err);
        resolve(row);
      },
    );
  });

  if (duplicato) {
    return { ok: false, message: "Orario già prenotato (duplicato esatto)" };
  }

  // 2. Controllo sovrapposizione con prenotazioni esistenti
  // Due intervalli [s1,f1) e [s2,f2) si sovrappongono se NOT (f1 <= s2 OR s1 >= f2)
  const sovrapposizione = await new Promise((resolve, reject) => {
    db.get(
      `SELECT id FROM PRENOTAZIONI 
             WHERE campo_id = ? AND data_prenotazione = ? 
             AND stato != 'annullata' AND stato != 'rifiutata'
             AND NOT (ora_fine <= ? OR ora_inizio >= ?)
             LIMIT 1`,
      [campo_id, dataNorm, ora_inizio, ora_fine],
      (err, row) => {
        if (err) return reject(err);
        resolve(row);
      },
    );
  });

  if (sovrapposizione) {
    return {
      ok: false,
      message: "Orario si sovrappone a una prenotazione esistente",
    };
  }

  // 3. Una squadra si allena: anche se occupa solo una parte, il campo non è prenotabile
  const oraMinuti = (ora) => String(ora).slice(0, 5);
  const allenamento = (await occupazioni.orariOccupati(campo_id, dataNorm)).some(
    (o) => oraMinuti(o.ora_inizio) < oraMinuti(ora_fine) && oraMinuti(ora_inizio) < oraMinuti(o.ora_fine),
  );
  if (allenamento) {
    return { ok: false, message: "Il campo è occupato in questo orario" };
  }

  // Gli orari custom sono dinamici - l'admin li accetterà o rifiuterà
  // Non blocchiamo in base agli ORARI_CAMPI (che sono solo suggerimenti per gli orari predefiniti)
  console.log(
    "[DAO] Orario custom validato: nessun duplicato o sovrapposizione trovata",
  );

  return { ok: true };
};

// Esporta l'oggetto exports per compatibilità e chiarezza
module.exports = exports;
