# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Quattro gruppi, tutti prioritari:
- **Chi prenota i campi**: soci ed esterni che prenotano un campo, spesso dal telefono.
- **Tifosi e famiglie**: leggono notizie, eventi, squadre e galleria della società.
- **Giocatori e dirigenti**: gestiscono il proprio profilo e, se dirigenti, pubblicano eventi e notizie.
- **Admin della società**: gestiscono ogni giorno prenotazioni, utenti, contenuti, campi, orari e statistiche.

## Product Purpose
Sito ufficiale dell'A.S.D. BorgoVercelli 2022 (calcio, Borgo Vercelli VC). Racconta la società (squadre, notizie, eventi, galleria, recensioni), permette di prenotare i campi e dà agli admin un pannello per gestire tutto. Successo: prenotare un campo in pochi passaggi, trovare subito le notizie della società, gestione admin senza errori.

## Operating Context
- Sito pubblico + area personale (profilo, prenotazioni, recensioni) + pannello admin.
- PWA installabile con notifiche push (promemoria prenotazioni).
- Quattro temi scelti dall'utente: chiaro, scuro, sport, natura (preferenza salvata nel DB).
- Admin: carrello prenotazioni e "prima modifico, poi salvo" nelle sezioni di gestione.

## Capabilities and Constraints
- Express 4 + EJS + PostgreSQL + Redis, JS e CSS vanilla in `src/public/`, Bootstrap 5 come base; Node 18 in produzione (Railway).
- CSP con helmet in `src/app.js`: ogni script, font o CDN esterno va aggiunto lì. Font self-hosted.
- Contenuti scritti dagli utenti (Quill) sanificati con `pulisciHtml`.
- Nome da usare: "A.S.D. BorgoVercelli 2022".

## Brand Commitments
- Stemma ufficiale `src/public/assets/images/Logo.png`: blu indaco e giallo-limone su bianco. Confermato: il nuovo stile usa i colori dello stemma.
- Lingua del sito: italiano.
- Stile scelto (16/12/2026): lo standard dei siti di club sportivi, fatto con la massima cura, moderno e sofisticato; niente direzioni "a tema" (giornale, bacheca, album). Riferimento di livello: i siti dei club di Serie A (es. inter.it, atalanta.it).

## Evidence on Hand
- Foto reali: `src/public/assets/images/Campo.png` (campo e tribuna), immagini delle squadre e caricamenti degli utenti in `src/public/uploads/` (dati utente, non toccare).
- Non ci sono testimonianze, numeri o premi verificati da mostrare: non inventarli.

## Product Principles
1. Prenotare un campo deve essere la cosa più facile del sito, anche da telefono.
2. L'identità è quella della società (stemma, colori, Borgo Vercelli), non un template sportivo generico.
3. Nell'area admin contano precisione e coerenza: stessi componenti in tutte le sezioni.
4. Ogni tema (chiaro, scuro, sport, natura) deve essere leggibile e completo.

## Accessibility & Inclusion
Contrasto leggibile in tutti e quattro i temi, uso completo da tastiera e da mobile.
