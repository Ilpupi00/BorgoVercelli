<div align="center">

<img src="../src/public/assets/images/Logo.png" alt="Stemma dell'A.S.D. BorgoVercelli 2022" width="120">

# A.S.D. BorgoVercelli 2022

Il sito ufficiale della società: squadre, notizie, eventi e prenotazione dei campi.

[Vai al sito](https://www.asdborgovercelli.app/) · [Novità di ogni versione](../CHANGELOG.md) · [Documentazione](INDEX.md)

![Versione](https://img.shields.io/github/package-json/v/Ilpupi00/BorgoVercelli?label=versione&color=2a27a0)
[![Test](https://github.com/Ilpupi00/BorgoVercelli/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Ilpupi00/BorgoVercelli/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-18%2B-2a27a0)

</div>

## Cosa si può fare

**Sul sito**

- Prenotare un campo, con conferma via email e promemoria due ore prima.
- Leggere notizie ed eventi, seguire squadre, campionati e classifica.
- Sfogliare la galleria, filtrata per categoria e anno.
- Lasciare una recensione.
- Accedere con email, Google, Facebook o Apple.
- Scegliere il tema (chiaro, scuro, sport o natura) e installare il sito sul telefono come app.

**Dal pannello admin**

- Gestire prenotazioni, campi e orari, con un cestino per recuperare quelle eliminate.
- Pubblicare notizie, eventi, foto, squadre, campionati e messaggi in homepage.
- Gestire utenti, ruoli e recensioni.
- Vedere le statistiche ed esportare i report in Excel.
- Scrivere il changelog.

## Con cosa è fatto

| Parte | Tecnologia |
| --- | --- |
| Server | Node.js 18, Express 4 |
| Pagine | EJS, Bootstrap 5, CSS e JavaScript senza framework |
| Database | PostgreSQL 15 |
| Sessioni e coda delle notifiche | Redis |
| Accesso | Passport (email, Google, Facebook, Apple) |
| Email e notifiche | Nodemailer, Resend, Web Push |
| Test | Jest, Supertest, GitHub Actions su Node 18 e 20 |
| Hosting | Railway, con Docker |

## Avvio in locale

Servono [Node.js 18 o successivo](https://nodejs.org/) e [Docker](https://www.docker.com/).

1. Scarica il progetto e installa le dipendenze.

   ```bash
   git clone https://github.com/Ilpupi00/BorgoVercelli.git
   cd BorgoVercelli
   npm install
   ```

2. Crea il file `.env`.

   ```bash
   cp .env.example .env
   ```

   Aggiungi la connessione al database. Con i valori predefiniti di `docker-compose.yml` è questa:

   ```env
   DATABASE_URL=postgresql://borgovercelli:password@localhost:5434/borgovercelli
   REDIS_URL=redis://localhost:6379
   ```

   Se nel `.env` cambi `DB_USER`, `DB_PASSWORD`, `DB_NAME` o `REDIS_PASSWORD`, usa gli stessi valori anche qui.

3. Avvia PostgreSQL e Redis. Al primo avvio lo schema del database viene creato da solo.

   ```bash
   docker compose up -d postgres redis
   ```

4. Avvia il sito e apri <http://localhost:3000>.

   ```bash
   npm start
   ```

Per entrare nel pannello, registrati dal sito e poi rendi admin il tuo account:

```bash
docker compose exec postgres psql -U borgovercelli -c "UPDATE UTENTI SET tipo_utente_id = 1 WHERE email = 'tua@email.it'"
```

### Variabili principali

| Variabile | A cosa serve |
| --- | --- |
| `DATABASE_URL` | Connessione a PostgreSQL. Obbligatoria |
| `REDIS_URL` | Connessione a Redis |
| `SESSION_SECRET`, `JWT_SECRET` | Firmano sessioni e "Ricordami". Obbligatorie in produzione |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_EMAIL` | Notifiche push |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` oppure `RESEND_API_KEY` | Invio delle email |

Le altre sono in [`.env.example`](../.env.example). L'accesso con Google, Facebook e Apple e il captcha Turnstile richiedono anche le chiavi dei rispettivi servizi. Il file `.env` contiene segreti: non va mai committato.

## Comandi

| Comando | Cosa fa |
| --- | --- |
| `npm start` | Avvia il sito |
| `npm test` | Esegue tutti i test |
| `npm run build:stemma` | Ricompila lo stemma 3D dopo una modifica in `tools/stemma-3d` |
| `npm run format` | Formatta il codice con Prettier |

## Struttura

```text
src/
  app.js              configurazione di Express: sicurezza, sessioni, rotte
  server/             avvio del server e lavori in background
  core/               database, Redis, middleware, modelli
  features/           una cartella per funzione: routes, services, views
  shared/             parti comuni: email, notifiche, footer, menu
  public/             CSS, JavaScript, immagini, service worker
database/migrations/  schema completo e migrazioni SQL
__tests__/            test
docs/                 note tecniche
CHANGELOG.md          storico delle versioni
```

## Changelog

La pagina [/changelog](https://asdborgovercelli.app/changelog) è pubblica e unisce due fonti:

- **`CHANGELOG.md`**, lo storico che sta nel repository.
- **Il pannello admin** (Strumenti, Changelog), dove solo un admin può scrivere o correggere una versione in markdown. Questi testi stanno nel database, quindi non si perdono a ogni pubblicazione.

Se la stessa versione è in entrambi, vale quella scritta dal pannello.

## Pubblicazione

Railway pubblica il ramo `main` usando il [`Dockerfile`](../Dockerfile). Servono un database PostgreSQL, un Redis e un volume montato su `/data` per le foto caricate.

Le migrazioni non partono da sole. Prima di pubblicare una versione che ne aggiunge una, esegui sul database il nuovo file di `database/migrations/`. Non usare `create_postgres_db.sql` su un database con dati: cancella e ricrea tutte le tabelle.

## Contribuire

1. Crea un ramo da `main`: `feat/...` per una novità, `fix/...` per una correzione.
2. Aggiungi o aggiorna i test e controlla che `npm test` passi.
3. Apri una pull request verso `main`.

Per segnalare un problema apri una [issue](https://github.com/Ilpupi00/BorgoVercelli/issues). Se riguarda la sicurezza, scrivi invece a info.asdborgovercelli2022@gmail.com, senza pubblicarlo.

## Contatti e licenza

A.S.D. BorgoVercelli 2022, Via Repubblica, 13012 Borgo Vercelli (VC)
[info.asdborgovercelli2022@gmail.com](mailto:info.asdborgovercelli2022@gmail.com) · [Facebook](https://www.facebook.com/ASDBORGOVERCELLI2022/)

Sviluppato da [Ilpupi00](https://github.com/Ilpupi00). Codice distribuito con licenza MIT. Lo stemma e il nome appartengono alla società.
