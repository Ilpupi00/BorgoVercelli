---
name: security-checks
description: Checklist di sicurezza pre-rilascio per BorgoVercelli, adattata da codemyhobby100/security-checks. Usala prima di un rilascio o di un merge su main, quando l'utente chiede una checklist di sicurezza o "è pronto per la produzione?", o per verificare configurazione e hardening (header, cookie, rate limit, segreti, log, upload). Per trovare vulnerabilità vere usa invece la skill security-audit.
---

# Security checks (checklist pre-rilascio)

Fonte: https://github.com/codemyhobby100/security-checks (checklist in 86 punti più un prompt di audit). La repo non ha licenza: qui c'è una riscrittura adattata a questo repo, con i numeri originali tra parentesi `[#n]` per risalire al testo completo.

## Come si combina con security-audit

- **security-checks** = copertura: ogni voce ha uno stato (PASS / FAIL / PARTIAL / N/A) con file e riga come prova. Trova anche hardening mancante e configurazione.
- **security-audit** (Cloudflare) = vulnerabilità: solo problemi con attaccante, confine violato e danno concreto.
- Regola: una voce FAIL di questa checklist **non** è automaticamente una vulnerabilità. Se attraversa un confine di fiducia, passala a security-audit (guidance mode) per confermarla e darle una severità; altrimenti riportala come "hardening mancante".
- Quello che dipende da Railway, DNS, proxy o configurazione non nel repo è `DA VERIFICARE` (equivale a `needs_validation`), non PASS né FAIL.

## Modo d'uso

1. Una sezione alla volta, nell'ordine. Per ogni voce apri i file reali, non rispondere a memoria.
2. Stato per voce: **PASS** (con `file:riga`), **FAIL** (cosa manca e come si abusa), **PARTIAL** (la lacuna), **N/A** (perché), **DA VERIFICARE** (quale fatto esterno serve). Nel dubbio, non PASS.
3. Per FAIL/PARTIAL proponi il fix minimo nello stile del repo (§4 della skill borgovercelli), con un test Jest se è logica.
4. Report: `SECURITY_CHECKS_REPORT.md` **fuori dal repo** (scratchpad o cartella scelta dall'utente) o almeno in `.gitignore`: contiene dettagli sulle vulnerabilità. Struttura: sommario con conteggi e top 5, tabella per sezione (`# | Stato | Prova | Fix`), ordine dei fix.
5. Se il contesto non basta per tutte le sezioni, fermati e scrivi quali restano da fare.
6. Niente test su produzione/Railway: solo lettura del codice e prove locali.

## Checklist adattata

### A. Autenticazione e sessioni — `src/features/auth`, `src/core/middlewares/{auth,jwt,getUser}.js`, `src/app.js` (sessione)
- Password con bcrypt e policy minima di lunghezza in registrazione e reset [#1 #2].
- Rate limit sul login, registrazione e richiesta reset (express-rate-limit) [#3 #28].
- Cookie di sessione `httpOnly`, `secure` in produzione, `sameSite`; secret forte da env [#4 #8].
- Sessione rigenerata al login (no session fixation) e distrutta lato server al logout; rotazione dopo cambio password o ruolo [#5 #12].
- Token di reset password: casuali, monouso, scadenza breve, confronto sicuro [#6].
- JWT: secret da env, scadenza impostata, nessun dato sensibile nel payload, algoritmo fissato in verifica [#8 #9 #10].
- OAuth (Google, Facebook, Apple): callback URL fisse, `state` verificato, nessun redirect aperto dopo il login [#11].
- MFA per admin: probabilmente N/A, ma scrivilo [#7].

### B. Autorizzazione — `src/features/admin`, `src/features/prenotazioni`, `src/features/users`
- **IDOR**: ogni route con un id (prenotazione, utente, documento d'identità, recensione, notizia, evento) controlla proprietario o ruolo lato server [#13 #16].
- Ruoli verificati dal server (sessione/DB), mai da campi del body o da script client [#14 #17].
- Pannello admin dietro autenticazione e controllo ruolo su **ogni** route, API JSON comprese [#15].
- Nessun admin o password di default: vedi `src/server/create-admin.js` e i seed SQL [#18].
- Mass assignment: gli UPDATE nei DAO scelgono le colonne esplicitamente; un utente non può impostare `ruolo`/`stato` via body [#33].

### C. Input e injection
- Query SQL parametrizzate in tutti i `dao-*.js`, compresi ORDER BY e nomi di colonna dinamici [#24].
- XSS: view EJS con `<%= %>`; ogni `<%- %>` giustificato; HTML di Quill sanificato prima del salvataggio o della resa; script client senza `innerHTML` con dati utente [#19].
- CSRF sulle richieste che cambiano stato (POST/PUT/DELETE, `method-override`): token o almeno `sameSite` + controllo Origin [#20].
- Upload (`src/core/config/multer.js`, express-fileupload): tipo controllato sul contenuto, limite di dimensione, nome file generato dal server, niente esecuzione da `src/public/uploads` [#21 #22].
- Nessun percorso di file costruito con input utente [#22]. Nessun `exec`/`eval` con input utente [#25].
- Chiamate in uscita con URL forniti dall'utente (axios, node-fetch, cheerio): rischio SSRF [#23].
- Validazione server con express-validator su tutte le route, non solo nel client [#26 #32].

### D. API e backend
- Rate limit anche su ricerca, prenotazioni, invio email e push [#28].
- Pagina di errore (`src/shared/views/error.ejs`) senza stack trace in produzione; route di test (`test-push.ejs`, ecc.) non raggiungibili in produzione [#29].
- CORS: assente o con origini precise, mai `*` con credenziali [#30].
- #31, #35, sezione 10 (pagamenti), #64-68: N/A salvo nuove funzioni.

### E. Segreti
- Nessun segreto nel repo né nella storia git (`.env`, chiavi VAPID in `src/data/webpush.json*`, credenziali OAuth, SMTP/Resend). Scansione storia: `gitleaks`, se l'utente lo installa [#36].
- Segreti solo da variabili d'ambiente su Railway; credenziali diverse tra sviluppo e produzione [#37 #38 #40].

### F. Infrastruttura — `src/app.js` (helmet), `Dockerfile`, `docker-compose.yml`, `railway.toml`
- helmet attivo con CSP sensata (niente `unsafe-inline` se evitabile), `nosniff`, `frame-ancestors`, `Referrer-Policy`, HSTS [#41 #42 #61].
- `trust proxy` corretto dietro Railway, altrimenti rate limit e `secure` dei cookie sbagliano [#41 #28].
- Postgres e Redis non esposti pubblicamente (porte in `docker-compose.yml`, impostazioni Railway: DA VERIFICARE) [#43].
- Immagine Docker e Node aggiornati [#46].

### G. Dati personali
- Documenti d'identità e dati personali: chi può leggerli, dove sono salvati, se sono cifrati o almeno non pubblici in `uploads` [#47 #49].
- Log (morgan, `console.log`) senza password, token, dati del documento [#50].
- Nessuna source map o file di debug serviti da `src/public` [#51].
- Cancellazione account e dati (GDPR) [#53]; privacy policy aggiornata (`src/shared/views/privacy.ejs`) [#83]; consenso cookie se ci sono cookie non tecnici [#84].

### H. Dipendenze e CI — `package.json`, `package-lock.json`, `.github/workflows/ci.yml`
- `npm audit --omit=dev` senza vulnerabilità alte non gestite [#54]. (Il dependency check di security-audit invia dati a OSV: chiedi prima.)
- `package-lock.json` committato; dipendenze inutilizzate segnalate (es. `moment`, `sqlite3`, doppio client Redis) [#55 #56].
- Script da CDN con SRI [#57]. Codice generato da AI rivisto riga per riga [#58].
- Segreti CI solo in GitHub Secrets; protezione del branch `main`; scansioni di sicurezza nella CI [#73 #74 #75].

### I. Monitoraggio e trasparenza
- Log delle azioni admin (chi ha annullato/modificato una prenotazione, chi ha cambiato un ruolo) [#69 #72].
- Piano minimo in caso di incidente: come ruotare i segreti, chi avvisare [#71].
- `/.well-known/security.txt` [#86].

## Riepilogo da incollare in una PR di rilascio

- [ ] Login, logout, registrazione, reset password e OAuth provati
- [ ] IDOR provato sulle route con id (prenotazioni, utenti, documenti)
- [ ] Route admin con controllo ruolo lato server
- [ ] XSS (EJS, Quill), CSRF, SQLi, path traversal controllati
- [ ] Upload limitati e validati
- [ ] Rate limit su auth e operazioni costose
- [ ] Nessuno stack trace o route di test in produzione
- [ ] Nessun segreto in git; segreti solo in Railway
- [ ] helmet/CSP/HSTS e cookie sicuri
- [ ] DB e Redis non pubblici
- [ ] Log senza dati personali o token
- [ ] `npm audit` senza critici aperti
- [ ] Privacy policy aggiornata
