# Changelog

Le versioni del sito dell'A.S.D. BorgoVercelli 2022, dalla più recente.

Questo file viene letto dalla pagina [/changelog](https://asdborgovercelli.app/changelog). Ogni versione inizia con `## [numero] - data`, con la data nel formato `2026-12-24`: le sezioni scritte in un altro modo non compaiono nella pagina. Le versioni scritte dal pannello admin restano nel database e non finiscono qui. Le voci sotto `### Solo per gli admin` nella pagina le vedono solo gli admin.

## [2.10.0] - 2026-12-29

### Novità
- Nuova pagina "Calendario", nel menu Altro: allenamenti e partite di tutte le squadre, settimana per settimana.
- Calendario dei campi per gli allenatori: per ogni giorno si vede chi si allena, su quale campo e su quale parte.
- Gli allenatori prenotano il campo toccando il disegno: quello a 5 intero, quello a 9 a metà, quello a 11 a quarti. Una volta sola oppure ogni settimana fino a fine stagione.

![Il campo a 11 diviso in quattro parti, con un quarto già occupato](/assets/images/changelog/2.10.0-campo.jpg)

### Migliorato
- Quando una squadra si allena, quell'orario non è più prenotabile dal pubblico.
- Gli allenamenti già inseriti che non hanno ancora un campo compaiono nel calendario, pronti da sistemare.

### Corretto
- I dati completi dei giocatori li legge solo la dirigenza.
- Le notifiche si riattivano da sole quando il sito cambia le sue chiavi.

### Solo per gli admin
- Nella modifica di un campo si sceglie in quante parti dividerlo per gli allenamenti.
- La direzione può spostare o liberare gli orari di tutte le squadre dal calendario dei campi.

## [2.9.0] - 2026-12-26

### Novità
- Nuova pagina "Notifiche", nel menu Altro: riconosce il tuo dispositivo e spiega passo per passo come attivarle su iPhone, iPad, Android, Windows e Mac.
- Dalla stessa pagina le attivi, ti mandi una prova o le spegni.

![La guida alle notifiche su iPhone, nel tema chiaro e scuro](/assets/images/changelog/2.9.0-notifiche.jpg)

### Migliorato
- Il sito è più veloce: le pagine scaricano meno della metà dei dati alla prima visita e quasi nulla alle successive.
- L'icona sulla schermata Home ha lo stemma su sfondo bianco.

### Corretto
- Su iPhone il sito proponeva di attivare le notifiche anche dove Apple non le permette. Ora spiega che va prima aggiunto alla schermata Home.
- Le notifiche possono essere mandate solo ai servizi ufficiali di Google, Apple, Mozilla e Microsoft.

## [2.8.0] - 2026-12-26

### Novità
- Profilo tutto nuovo: le prossime partite in cima, poi badge, dati, sicurezza, notifiche e tema in una pagina sola, comoda anche da telefono.

![Pagina del profilo con le prossime partite, i badge e i dati personali](/assets/images/changelog/2.8.0-profilo.jpg)

- "Aggiungi al calendario" per le tue prenotazioni e per gli eventi: finiscono nell'agenda del telefono o del computer.
- Gli eventi si condividono su WhatsApp e Facebook, oppure copiando il link.
- "Prenota di nuovo" sulle prenotazioni passate: riapre subito lo stesso campo.

### Solo per gli admin
- In cima al pannello trovi le partite di oggi, le prenotazioni da confermare, gli eventi vicini e i nuovi utenti.
- Avvisi: mandi una notifica a tutti o solo allo staff, dopo averla provata su di te.
- Dalla scheda di un utente puoi disconnetterlo da tutti i suoi dispositivi.

## [2.7.0] - 2026-12-26

### Novità
- I campi che non si prenotano online ora si vedono lo stesso nel sito, con l'invito a contattare la segreteria.

### Corretto
- Il titolo della pagina "Modifica campo" si legge anche con il tema chiaro.

### Solo per gli admin
- "Da approvare" è anche nel pannello, con il numero di contenuti in attesa.
- Campi: "Visibile sul sito" e "Prenotabile online" sono due scelte separate.
- Badge: dal pannello modifichi quelli che ci sono, ne crei di nuovi e scegli nome, icona, metallo e regola. Alcuni puoi assegnarli tu a mano.

![Pagina per modificare un badge, con la scelta dell'icona e l'anteprima della figurina](/assets/images/changelog/2.7.0-badge.jpg)

## [2.6.0] - 2026-12-26

### Novità
- Area della squadra per gli allenatori: il prossimo allenamento, gli appelli da fare, l'andamento delle presenze e chi viene poco, tutto in una pagina.

![Panoramica della squadra con il prossimo allenamento, la settimana tipo e il grafico delle presenze](/assets/images/changelog/2.6.0-panoramica.jpg)

- Giorni di allenamento tipici: li scegli una volta e gli appelli si preparano da soli. Partite, allenamenti extra e giorni annullati si gestiscono a parte.
- Appello da bordo campo: presente, ritardo, assente o giustificato con un tocco, più voto e nota per ogni giocatore.

![Appello di un allenamento con presenze, voti e note](/assets/images/changelog/2.6.0-appello.jpg)

- Foglio presenze mese per mese, con i totali della stagione. Si scarica in Excel, con i totali già calcolati e un foglio per i voti.

![Foglio presenze di novembre con presenze e voti dei giocatori](/assets/images/changelog/2.6.0-presenze.jpg)

- Scheda di ogni giocatore: presenze, andamento dei voti e note dello staff.
- Tornei sul sito: gironi con la classifica che si aggiorna da sola, calendario delle partite e fase finale fino alla coppa.

![Pagina di un torneo con le classifiche dei gironi e il tabellone delle finali](/assets/images/changelog/2.6.0-torneo.jpg)

- Agli eventi ci si iscrive con un tocco, finché ci sono posti.
- Convocati per partite e tornei: l'allenatore sceglie chi gioca, copia l'elenco e fa l'appello il giorno stesso.
- Badge: un album di figurine da completare giocando, partecipando e scrivendo. Quella che preferisci può comparire accanto al tuo nome nelle recensioni.

![Album dei badge con le figurine ottenute e quelle ancora da conquistare](/assets/images/changelog/2.6.0-badge.jpg)


### Migliorato
- Nel menu in alto c'è "Altro": badge, novità, recensioni, regolamento e contatti in un tocco.
- La gestione della squadra ha pagine separate per rosa, allenamenti e staff, comode anche da telefono.
- Voti e note li leggono solo lo staff di quella squadra e la dirigenza.

### Corretto
- Gli allenatori aprono di nuovo la pagina della loro squadra.
- Chi gestisce una squadra non può modificare i giocatori di un'altra.
- Un incarico scaduto non dà più accesso alla squadra.

### Solo per gli admin
- Solo la dirigenza può aggiungere o togliere persone dallo staff di una squadra.
- Nome, categoria e logo della squadra si cambiano da una pagina dedicata.
- Nuovo ruolo Redattore: scrive solo notizie ed eventi e vede solo i propri. Quello che scrive va online dopo l'approvazione di un admin.
- Pagina "Da approvare": leggi, pubblichi o chiedi una correzione con una nota. Quando ti fidi di un redattore attivi "Fidato" e pubblica da solo.

![Pagina Da approvare con una notizia in attesa e l'elenco dei redattori](/assets/images/changelog/2.6.0-revisione.jpg)

- Tornei: squadre, sorteggio dei gironi, calendario automatico, risultati e registro degli iscritti.

## [2.5.0] - 2026-12-25

### Novità
- Documenti negli eventi e nelle notizie: volantini, moduli e regolamenti si aprono o si scaricano in fondo alla pagina.
- Pagina Eventi rifatta: i prossimi appuntamenti sono in ordine di data e un pallone passa da un giorno all'altro mentre scorri. Quelli passati hanno un elenco a parte.

![Pagina Eventi con il pallone che va dal 6 al 9 gennaio lungo la linea tratteggiata](/assets/images/changelog/2.5.0-eventi.jpg)

- Pagina Squadre rifatta: scorrendo, le maglie prendono posto in campo. Sotto trovi la rosa divisa per ruolo, la ricerca e lo staff. Ogni squadra ha il suo indirizzo da condividere.
- Categorie delle squadre, dalla scuola calcio alla prima squadra, con quanti giocano in campo: 5 nei Primi calci, 7 nei Pulcini, 9 negli Esordienti e 11 dalle categorie successive. In campo non vedi sempre gli stessi: la formazione cambia a ogni visita e ogni tanto entra qualcuno dalla panchina.

![Prima squadra schierata sul campo con numeri e cognomi](/assets/images/changelog/2.5.0-squadre.jpg)

- Galleria rifatta: la pila di foto si apre mentre scorri, le foto sono divise per mese e non vengono più tagliate in quadrati. A schermo intero le sfogli con le frecce, la tastiera o il dito.

![Apertura della galleria con le foto sparse intorno al titolo](/assets/images/changelog/2.5.0-galleria.jpg)

- Mappa 3D del centro sportivo: giri intorno ai campi, tocchi la tribuna e trovi il bar e la segreteria, tocchi il tetto rosso e vedi gli spogliatoi. Con il tema scuro si accendono le luci.

![Mappa 3D del centro sportivo con i nomi dei campi, del bar e degli spogliatoi](/assets/images/changelog/2.5.0-mappa.jpg)

- Animazioni che seguono lo scroll in tutte le pagine pubbliche. Per chi ha scelto meno animazioni le pagine restano ferme e complete.

### Migliorato
- Le ultime notizie si impilano una sull'altra mentre scorri; ricerca e filtri comprendono tutte le notizie.
- Profilo, prenotazioni e altri moduli hanno una pagina tutta loro, con gli errori scritti sotto il campo giusto e un avviso se esci senza salvare.

### Corretto
- Da telefono i titoli delle pagine si vedono sempre.
- La pagina Privacy non è più larga dello schermo.
- Le bozze di eventi e notizie non si aprono più con l'indirizzo diretto.

### Solo per gli admin
- Nuova pagina per scrivere eventi e notizie: testo a sinistra, dettagli a destra, copertina da ritagliare, documenti da trascinare, bozze e recupero del testo se chiudi per sbaglio.

![Pagina per scrivere un evento con testo, data, luogo e tipo](/assets/images/changelog/2.5.0-scrivi.jpg)

- Gestione di eventi e notizie rifatta: prossimi, passati, bozze e in evidenza, con ricerca, duplicazione e numero di documenti allegati.

![Elenco admin degli eventi con date, stato e pulsanti](/assets/images/changelog/2.5.0-gestione.jpg)

- "Scarica elenco" nella pagina Prenotazioni: un file Excel con tutte le prenotazioni, i totali e il programma diviso per giorno da stampare.
- Utenti, campi, squadre, giocatori, galleria e campionati si modificano in pagine dedicate, non più in finestre.
- Il ruolo scelto creando un utente viene assegnato davvero e i campionati si salvano.
- Recensioni, Campionati e Crea notizia non danno più errore.
- Aggiornando una notizia restano la copertina, l'autore e la data della prima pubblicazione.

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
