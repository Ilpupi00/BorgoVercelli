"use strict";

/** File .ics: un appuntamento da aggiungere al calendario del telefono o del computer. */

const FUSO = [
  "BEGIN:VTIMEZONE", "TZID:Europe/Rome",
  "BEGIN:DAYLIGHT", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0200", "TZNAME:CEST", "DTSTART:19700329T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT",
  "BEGIN:STANDARD", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0100", "TZNAME:CET", "DTSTART:19701025T030000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD",
  "END:VTIMEZONE",
];
const due = (n) => String(n).padStart(2, "0");
/** Il database salva l'ora scritta sull'orologio, senza fuso: la si riporta così com'è */
const daData = (d) => `${d.getFullYear()}${due(d.getMonth() + 1)}${due(d.getDate())}T${due(d.getHours())}${due(d.getMinutes())}00`;
const daGiornoOra = (giorno, ora) =>
  `${giorno instanceof Date ? daData(giorno).slice(0, 8) : String(giorno).slice(0, 10).replace(/-/g, "")}T${String(ora).slice(0, 5).replace(":", "")}00`;

const testo = (t) => String(t || "").replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/([,;])/g, "\\$1");
/** Le righe non superano 75 byte: il resto va a capo con uno spazio davanti */
function piega(riga) {
  const righe = [""];
  let byte = 0;
  for (const c of riga) {
    const peso = Buffer.byteLength(c);
    if (byte + peso > 74) {
      righe.push(" ");
      byte = 1;
    }
    righe[righe.length - 1] += c;
    byte += peso;
  }
  return righe.join("\r\n");
}

/** @param {{uid: string, titolo: string, inizio: string, fine?: string, luogo?: string, note?: string, provvisorio?: boolean}} a */
function appuntamento(a) {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ASD BorgoVercelli 2022//Sito//IT", "METHOD:PUBLISH", ...FUSO,
    "BEGIN:VEVENT",
    `UID:${a.uid}@asdborgovercelli.app`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, "")}`,
    `DTSTART;TZID=Europe/Rome:${a.inizio}`,
    a.fine && a.fine > a.inizio && `DTEND;TZID=Europe/Rome:${a.fine}`,
    `SUMMARY:${testo(a.titolo)}`,
    a.luogo && `LOCATION:${testo(a.luogo)}`,
    a.note && `DESCRIPTION:${testo(a.note)}`,
    `STATUS:${a.provvisorio ? "TENTATIVE" : "CONFIRMED"}`,
    "END:VEVENT", "END:VCALENDAR",
  ].filter(Boolean).map(piega).join("\r\n") + "\r\n";
}

const invia = (res, nome, dati) =>
  res.set({ "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}.ics"`, "Cache-Control": "private, no-store" }).send(appuntamento(dati));

module.exports = { appuntamento, invia, daData, daGiornoOra };
