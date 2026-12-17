/**
 * Dati identificativi dell'A.S.D., mostrati nel footer e nell'informativa privacy
 * (D.lgs. 70/2003 art. 7; con partita IVA anche DPR 633/1972 art. 35).
 * Disponibili nelle view come `asd` (app.locals).
 *
 * shortcut: codice fiscale e partita IVA non sono ancora noti. Finché sono vuoti le pagine
 * mostrano "da completare": inserirli qui prima di considerare il sito in regola.
 */
module.exports = Object.freeze({
  denominazione: "A.S.D. BorgoVercelli 2022",
  sede: "Via Repubblica, 13012 Borgo Vercelli (VC)",
  email: "info.asdborgovercelli2022@gmail.com",
  telefono: "+39 352 0380073",
  codiceFiscale: "",
  partitaIva: "",
});
