# Changelog

Le versioni del sito dell'A.S.D. BorgoVercelli 2022, dalla più recente.

Questo file viene letto dalla pagina [/changelog](https://asdborgovercelli.app/changelog). Ogni versione inizia con `## [numero] - data`, con la data nel formato `2026-12-24`: le sezioni scritte in un altro modo non compaiono nella pagina. Le versioni scritte dal pannello admin restano nel database e non finiscono qui. Le voci sotto `### Solo per gli admin` nella pagina le vedono solo gli admin.

## [2.4.0] - 2026-12-24

### Novità
- In homepage un pallone segue lo scroll: attraversa il campo, la maglia e le foto, poi finisce nella busta dei contatti. Per chi ha scelto meno animazioni i disegni restano fermi.

![Homepage con il pallone che va dal campo alla maglia seguendo la linea tratteggiata](/assets/images/changelog/2.4.0-homepage.jpg)

### Migliorato
- Chi usa la verifica in due passaggi non resta più collegato per 7 giorni: l'accesso finisce quando chiudi il browser o dopo 24 ore senza attività. Per tutti gli altri non cambia nulla.
- L'informativa sui cookie spiega le nuove durate dell'accesso.

### Solo per gli admin
- Pulsante "Inserisci immagine" quando scrivi una versione di questa pagina: scegli il file, scrivi una descrizione e l'immagine si aggiunge nel testo.

![Finestra per inserire un'immagine nel pannello del changelog](/assets/images/changelog/2.4.0-immagine.jpg)

## [2.3.0] - 2026-12-24

### Novità
- Una pagina per ogni campo dove prenotare: scegli giorno e orario, lasci il telefono e controlli il riepilogo prima di confermare.
- I riquadri dei campi mostrano i primi orari liberi: ne tocchi uno e lo trovi già scelto.

![Pagina per prenotare il campo a 5: giorni, orari liberi e riepilogo](/assets/images/changelog/2.3.0-prenota.jpg)

- Mappa animata del centro sportivo nella pagina "Prenota un campo": tocchi un campo e la visuale si avvicina. Sul campo a 5 il tendone si solleva.

![Mappa del centro sportivo con la visuale sul campo a 5 e il tendone sollevato](/assets/images/changelog/2.3.0-mappa.jpg)

- Pagina "Sicurezza e dispositivi" nel profilo: cambio della password, dispositivi collegati e attività recente.
- Verifica in due passaggi: puoi proteggere l'accesso con un'app come Google Authenticator e i codici di recupero.
- Questa pagina: le novità del sito, versione per versione.
- Un effetto luminoso segue il mouse sulle pagine pubbliche. Si spegne da solo su telefono e per chi ha scelto meno animazioni.

### Migliorato
- Se accedi con email e password mentre prenoti, torni al campo con giorno e orario già scelti.
- Barra di navigazione più pulita e animata: foto profilo tonda, una riga che scorre tra le voci e un nuovo menu sul telefono.
- In homepage la barra resta sempre visibile mentre scorri la pagina.
- Grafica più pulita in tutto il sito e nel pannello admin.
- Notizie ed eventi senza foto mostrano lo stemma della società.
- Accesso, foto caricate e link per reimpostare la password sono più protetti.

### Corretto
- Quando una prenotazione viene annullata, il suo orario torna subito libero.
- Lo stato di una prenotazione può cambiarlo solo chi l'ha fatta o chi gestisce i campi.
- I pulsanti "Scrivi una recensione" e "Nuova prenotazione" non sono più coperti.
- Il pulsante "Modifica foto" del profilo si vede in tutti i temi.
- Le notifiche push seguono l'account connesso: un dispositivo non resta più legato a un utente vecchio o eliminato.
- Le notifiche di annullamento e modifica non vengono più rifiutate per un identificativo troppo lungo.
- I testi scritti dagli utenti compaiono correttamente nelle email.

### Solo per gli admin
- Calendario delle prenotazioni: viste mese, settimana e giorno, un colore per ogni stato e filtri per campo e stato.

![Calendario delle prenotazioni nella vista settimana, con nomi di esempio](/assets/images/changelog/2.3.0-calendario.jpg)

- Report Excel delle prenotazioni: riepilogo con i totali, elenco filtrabile e orari più richiesti. I documenti d'identità ci sono solo se richiesti.
- Le partite già giocate compaiono come "Svolte" nel calendario, non più come scadute.
- Il modulo per modificare una prenotazione dal pannello admin torna a funzionare e non perde più squadra e tipo di attività.

## [2.1.1] - 2026-12-17

### Migliorato
- Informativa privacy riscritta, con l'elenco dei cookie e i dati della società.
- Testi più chiari sulla privacy in registrazione, contatti e prenotazioni.

## [2.1.0] - 2026-12-16

### Novità
- Nuovo stile con i colori dello stemma.
- Homepage con il prossimo evento e le notizie in evidenza.
- Galleria con le foto di notizie, eventi e squadre, da filtrare per categoria e anno.
- Stemma in 3D nella pagina della società.
- Stile speciale a Natale, a Pasqua e nelle feste nazionali, con la possibilità di tornare al proprio tema.

## [2.0.0] - 2026-12-13

### Novità
- Sito ridisegnato, con quattro temi: chiaro, scuro, sport e natura.
- Conferma e annullamento della prenotazione dal link ricevuto via email.
- Per gli admin: più fasce orarie in una sola prenotazione, cestino delle prenotazioni e modifiche da salvare tutte insieme.

### Migliorato
- Pagine più comode da telefono.
- Maggiore protezione dei dati personali e dei moduli.

## [1.5.0] - 2026-08-06

### Novità
- Scelta del tema dal profilo e gestione dei temi dal pannello admin.

## [1.4.0] - 2026-07-18

### Novità
- Notizie fissate in alto.
- Messaggi periodici in homepage, con gli auguri per le feste italiane.

## [1.3.0] - 2026-04-05

### Migliorato
- Sicurezza del sito rafforzata: limite ai tentativi di accesso e controlli sui file caricati.

## [1.2.0] - 2025-11-01

### Novità
- Il sito si può installare sul telefono come un'app.
- Sospensione e blocco degli account da parte degli admin.
