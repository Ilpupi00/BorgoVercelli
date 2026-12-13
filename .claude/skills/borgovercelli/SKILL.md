---
name: borgovercelli
description: Come lavorare nel repo BorgoVercelli (sito Express 4 + EJS + PostgreSQL + Redis, frontend JS vanilla, PWA con web push). Usala per qualunque task di codice, review, bugfix o domanda sull'architettura di questo repo. Combina ponytail (cambio minimo), karpathy-guidelines (pensa, semplifica, cambi chirurgici, verifica), graphify (orientarsi nel codice), awesome-claude-code e modern-web-guidance (API web native per HTML/CSS/JS lato client).
---

# BorgoVercelli: modo di lavorare

| Fonte | Cosa ne prendiamo |
|---|---|
| [ponytail](https://github.com/dietrichgebert/ponytail) | Scala del "cambio minimo", lista "mai tagliare", commenti `shortcut:`, riga finale sui rischi |
| [andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills) | Pensare prima di scrivere, semplicità, cambi chirurgici, esecuzione guidata da verifiche |
| [graphify](https://github.com/Graphify-Labs/graphify) | Orientarsi nel codice tramite knowledge graph invece di grep alla cieca |
| [awesome-claude-code](https://github.com/hesreallyhim/awesome-claude-code) | Hook per i vincoli rigidi, review separata delle PR |
| [modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance) | Preferire le API native del browser a pattern e librerie vecchie, nel codice lato client (§6) |
| [security-audit-skill](https://github.com/cloudflare/security-audit-skill) | Review di sicurezza basata su confini di fiducia, evidenze dal sorgente e fix minimo (§7) |
| [security-checks](https://github.com/codemyhobby100/security-checks) | Checklist pre-rilascio con stato PASS/FAIL per voce (§7) |
| [freellmapi](https://github.com/tashfeenahmed/freellmapi) | Solo come regola di cosa **non** fare (§10) |

## 1. Mappa del repo (leggi solo la parte che tocchi)

| Percorso | Contenuto |
|---|---|
| `src/app.js`, `src/server/www` | Bootstrap Express (helmet, sessioni Redis, passport, rate limit) |
| `src/features/<feature>/{routes,services,views}` | Una cartella per dominio: `prenotazioni`, `eventi`, `notizie`, `squadre`, `campionati`, `galleria`, `recensioni`, `users`, `auth`, `admin`, `temi`. I DAO stanno in `services/dao-*.js` |
| `src/core/{config,middlewares,models}` | DB (`config/database.js`), auth/JWT/validators, modelli |
| `src/shared/{routes,services,views,utils}` | Router comuni, email (`email-service.js`), web push, partial EJS |
| `src/public/` | Asset statici: `assets/scripts` (JS vanilla), `assets/styles`, `service-worker.js`, `manifest.json`. `uploads/` è dato utente: non toccarlo |
| `database/migrations/*.sql` | Migrazioni SQL scritte a mano; `create_postgres_db.sql` è lo schema completo |
| `__tests__/*.test.js` | Jest + supertest |
| `scripts/`, `src/server/workers` | Worker notifiche, script di diagnosi |
| `docs/` | Note di progetto: leggi quella pertinente (es. `SISTEMA_ANNULLAMENTO_PRENOTAZIONI.md`) prima di cambiare un flusso |

Comandi:
- Test: `npm test` (CI: Node 18 e 20, Postgres 15, Redis 6, vedi `.github/workflows/ci.yml`). Per un file solo: `npx cross-env NODE_ENV=test jest __tests__/<file>.test.js`.
- Avvio: `npm start`; servizi locali: `docker compose up -d`.
- Formattazione: Prettier (`.prettierrc`); formatta solo i file che modifichi.

Vincoli del repo:
- Il codice deve girare su **Node 18** (vedi `engines` e la CI): niente API Node più recenti senza fallback.
- Query SQL **sempre parametrizzate** (`$1, $2`) nei DAO; niente concatenazione di input.
- Ogni modifica allo schema = nuovo file in `database/migrations/` **e** aggiornamento di `create_postgres_db.sql`, così un DB nuovo e uno esistente arrivano allo stesso stato.
- Input HTTP validati con `express-validator` (`src/core/middlewares/validators.js`); autorizzazione via `auth.js`/`jwt.js`.
- Le view EJS usano `<%= %>` (escape). `<%- %>` solo per partial o HTML già sanificato.
- Branch `feat/...`, `fix/...`, `chore/...`, `docs/...`; commit in Conventional Commits. Mai commit diretti su `main`.
- **Niente riga `Co-Authored-By: Claude ...`** nei commit e niente firma "Generated with Claude Code" nelle PR: l'autore è solo l'utente.

## 2. Orientarsi prima di scrivere (graphify)

1. Se esiste `graphify-out/graph.json`, interroga il grafo prima di fare grep: `/graphify query "..."`, `/graphify path "A" "B"`, `/graphify explain "X"`.
2. Senza grafo, per una ricerca mirata bastano Grep e Read. Costruisci il grafo (`/graphify .`, poi `/graphify . --update`) solo per domande trasversali, per esempio route → DAO → tabella → view → script client.
3. Non inventare collegamenti: se una relazione non è certa, dillo.
4. `graphify-out/` non va committato: aggiungilo a `.gitignore` la prima volta che lo generi.

## 3. Prima di scrivere codice (karpathy: Think Before Coding)

- Leggi il task e il codice che tocca. Elenca **tutti** i punti da raggiungere: route, DAO, view EJS, script in `src/public/assets/scripts`, test, migrazione SQL, email/push collegate, service worker (cache!).
- Esplicita le assunzioni. Se ci sono due interpretazioni plausibili, chiedi invece di sceglierne una in silenzio.
- Se il task attraversa più strati (DB + route + view + JS client), scrivi un piano breve con una verifica per ogni passo.

## 4. Scrivere il minimo (ponytail + karpathy: Simplicity First)

Prendi il primo gradino che risolve davvero:
1. Serve davvero?
2. Esiste già nel repo? (DAO, helper in `src/shared/utils`, middleware, partial EJS, componenti in `assets/scripts/components`)
3. Lo fa già la piattaforma: Node/Postgres lato server, **browser** lato client (vedi §6)?
4. Lo fa una dipendenza già installata (express-validator, moment, choices.js, chart.js)?
5. Basta una riga leggibile al primo colpo?
6. Solo allora: il codice minimo che funziona.

Regole:
- **Cambi chirurgici:** ogni riga modificata deve risalire alla richiesta. Niente refactor, rinomine o riformattazioni non richieste; segui lo stile del file. Codice morto: segnalalo, non cancellarlo.
- **Bugfix:** trova con grep tutti i chiamanti della funzione toccata e correggi la causa una volta sola, nel codice condiviso.
- **Scorciatoie consapevoli:** `// shortcut: <limite>, <quando migliorarlo>`.
- **Mai tagliare:** validazione degli input (form, query string, upload), query parametrizzate, controlli di ruolo/proprietà su prenotazioni e dati personali, CSRF/rate limit/helmet, gestione errori che evita perdita di dati (prenotazioni, notifiche in coda), accessibilità delle UI.

## 5. Verificare (karpathy: Goal-Driven Execution)

- Trasforma il task in un obiettivo verificabile. Per un bug, prima un test che lo riproduce.
- Ogni logica nuova non banale (fasce orarie, sovrapposizioni prenotazioni, permessi, parsing) ha almeno un test Jest piccolo, sul modello dei `__tests__/dao-*.test.js` e `*-router.test.js`.
- Esegui solo i test delle parti toccate, poi `npm test` prima di dichiarare finito.
- Per modifiche UI, verifica nella pagina reale (avvio locale + browser) e controlla la console.
- Non dichiarare "fatto" senza aver eseguito i test. Se qualcosa non è verificato, scrivilo.

## 6. Frontend: modern-web-guidance (HTML/CSS/JS lato client)

Vale per `src/public/**` e per il markup nelle view `*.ejs`. Non vale per backend, test o tooling.

Prima di aggiungere o correggere una funzione UI:
1. Cerca la guida: `npx.cmd -y modern-web-guidance@latest search "<2-5 parole, es. modal confirm dialog>"` (Node 22+ in locale).
2. Leggila: `npx.cmd -y modern-web-guidance@latest retrieve "<id>"`.
3. Implementa e controlla il risultato rispetto alla guida; nel riepilogo cita quale guida hai seguito.

Regole sempre valide:
- Le funzioni Baseline "Widely available" si usano senza fallback; le altre solo con il fallback indicato dalla guida.
- **Modali:** `<dialog>` con `showModal()` (o `command="show-modal"` + `commandfor`, con feature detection). Niente `role="dialog"`/`aria-modal`/focus trap/Esc gestiti a mano, niente `overflow:hidden` su `body`: usa `overscroll-behavior: contain` su `dialog:modal`. Menu, tooltip e toast: attributo `popover`. Nome con `aria-labelledby`, `autofocus` sul primo campo (o sull'azione sicura nelle conferme distruttive).
- **CSS:** `:has()` invece di classi messe da JS, `:not()` invece di override, `@layer`/`:where()` per gestire la specificità, design token su `:root` (coerente con il sistema temi in `docs/DARK_THEME_SYSTEM.md`), niente reset globali su `*`.
- **JS:** `structuredClone`, `toSorted`/`toSpliced`/`with`, `Object.groupBy`, `AbortSignal.timeout()` per i fetch, `new Error(msg, { cause })`, `URLSearchParams`, `replaceChildren()` invece di `innerHTML = ''`. HTML da fonti non fidate: mai in `innerHTML` senza sanificazione.
- **Modernizzazione in blocco** (`legacy-scan`) solo se richiesta esplicitamente: altrimenti si cambia solo ciò che il task tocca (§4).

## 7. Sicurezza: security-audit (Cloudflare)

Skill in `.agents/skills/security-audit/`, resa invocabile da `.claude/skills/security-audit/` (`/security-audit`).

- **Quando:** ogni modifica che tocca auth/sessioni/JWT/OAuth, ruoli e permessi, upload, query SQL, HTML salvato dagli utenti (Quill), dati personali o documenti, email e push. Prima di chiudere il task esegui la **diff review** della skill sul lavoro non committato (`--head WORKTREE`, output nello scratchpad, comandi in `.claude/skills/security-audit/SKILL.md`) e riporta l'esito del gate. Per domande puntuali basta la **guidance mode** (nessun file).
- **Regola d'oro:** un problema è una vulnerabilità solo se si può nominare chi attacca (principale con meno fiducia), l'input, il controllo previsto, il confine attraversato e il danno concreto a un altro utente o risorsa. Altrimenti è un consiglio di hardening, e va presentato come tale.
- **Fix:** la modifica più piccola nel punto dove avviene l'ultima decisione fidata (middleware, DAO, route), con un test di regressione Jest.
- **Evidenze:** solo sorgente e test locali con utenti/dati fittizi. Mai prove su Railway, DB o Redis reali.
- **Severità** solo per problemi confermati; ciò che dipende da configurazione non nel repo (proxy, Railway, header) è `needs_validation`.
- **Audit completo** (unit review o sei fasi, report fuori dal repo) solo su richiesta esplicita, dopo aver mostrato il piano di `advise.cjs`. Il dependency check invia dati a OSV: sempre previa conferma.
- **Prima di un rilascio o di un merge su `main`:** passa la checklist di `.claude/skills/security-checks/SKILL.md` (`/security-checks`), una sezione alla volta, con il report fuori dal repo. Una voce FAIL è "hardening mancante" finché security-audit non la conferma come vulnerabilità.

## 8. Commit e PR

- Commit in Conventional Commits (`fix(prenotazioni): ...`), messaggio senza riga `Co-Authored-By` di Claude.
- Descrizioni PR senza firma "Generated with Claude Code".
- Mai merge delle PR, mai push forzati.

## 9. Chiudere ogni risposta

Termina con una o due righe: cosa hai saltato, cosa non hai verificato e quali rischi restano (regola ponytail).

## 10. Cose da non fare

- **Non instradare codice, `.env` o dati del progetto verso proxy LLM di terze parti come freellmapi.**
- Non leggere né committare `.env`; i valori di esempio stanno in `.env.example`.
- Non toccare `node_modules/`, `coverage/`, `src/public/uploads/`, `dump.rdb`, `src/data/webpush.json*`.
- Non eseguire `database/migrations/drop.sql` o `clear.sql` su un DB che non sia locale/di test.

## 11. Strumenti opzionali

Installali solo se servono; la skill funziona anche senza.
- **modern-web-guidance:** `/plugin marketplace add GoogleChrome/modern-web-guidance` → `/plugin install modern-web-guidance@googlechrome`. In alternativa basta `npx` come in §6.
- **ponytail:** `/plugin marketplace add DietrichGebert/ponytail` → `/plugin install ponytail@ponytail`; `/ponytail-review branch` prima di una PR.
- **graphify:** già installato a livello utente (`~/.claude/skills/graphify`).
- **security-audit:** vedi §7. In più `/security-review` di Claude Code sulle PR che toccano auth, sessioni, upload o dati personali.
