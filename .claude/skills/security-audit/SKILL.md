---
name: security-audit
description: Security review del repo BorgoVercelli con la skill cloudflare/security-audit-skill installata in .agents/skills/security-audit. Usala per domande di sicurezza, review mirate (auth, sessioni, JWT, OAuth, upload, prenotazioni, dati personali, push), triage di vulnerabilità o audit completi su richiesta esplicita.
---

# Security audit (wrapper)

La skill vera è in `.agents/skills/security-audit/` (sorgente: https://github.com/cloudflare/security-audit-skill, versione bloccata in `skills-lock.json`). Questo file la rende visibile a Claude Code senza duplicarla.

1. Leggi `.agents/skills/security-audit/SKILL.md` e segui le sue regole. I link relativi (`HUNTING.md`, `ATTACK-CLASSES.md`, `WEB-PROTOCOL-AND-AUTH.md`, `CLIENT-SIDE.md`, `DATA-ISOLATION-AND-LIFECYCLE.md`, ...) si risolvono in quella cartella. `$SKILL_DIR` = quella cartella.
2. **Scegli la modalità** (sezione `Choose a workflow` della skill):
   - **Guidance** (default): domande e review mirate. Solo le parti pertinenti, nessun file di audit.
   - **Diff review**: review di sicurezza di una modifica (lavoro non committato, branch, PR). Segui `DIFF-REVIEW.md` nella variante "dentro la propria sessione": `OUT` è una cartella nuova **fuori dal repo** (lo scratchpad), base `main` (il target delle PR in CI):
     ```bash
     SKILL_DIR=.agents/skills/security-audit
     node "$SKILL_DIR/diff-review/build-packet.cjs" --base main --head WORKTREE --threat-model THREAT-MODEL.md --out "$OUT/review-packet.md" --meta "$OUT/review-meta.json"
     # leggi il packet e fai la review solo in lettura, scrivi il JSON in $OUT/review-output.txt
     node "$SKILL_DIR/diff-review/gate.cjs" --input "$OUT/review-output.txt" --meta "$OUT/review-meta.json" --repo . --markdown "$OUT/review-comment.md"
     ```
     `--threat-model THREAT-MODEL.md` è obbligatorio: senza, il builder sceglie `.agents/skills/security-audit/THREAT-MODEL.md`, che è la guida al formato e non il threat model del repo. Finché `THREAT-MODEL.md` non esiste nella root, la review gira senza threat model.
     Per un branch già committato usa `--head HEAD`. Exit 10 = niente da rivedere, 2 = la review non è stata fatta (mai "nessun problema"), 4 = copertura parziale.
   - **Threat model**: solo se richiesto, una bozza `THREAT-MODEL.md` (vedi `THREAT-MODEL.md` della skill); la diff review la usa quando esiste.
   - **Audit completo** (unit review, o sei fasi): solo su richiesta esplicita; prima esegui `node "$SKILL_DIR/advise.cjs" --repo .` e mostra il piano e i costi all'utente. Se la richiesta è ambigua, chiedi.
3. La cartella di output di un audit completo sta **fuori** dal repo (default `~/security-audit-skill/BorgoVercelli/run-<N>`).
4. Il **dependency check** (`deps/scan-deps.cjs`) manda nomi e versioni dei pacchetti a OSV e ai registri: chiedi sempre all'utente prima.
5. Niente probe su ambienti deployati (Railway, DB/Redis di produzione): solo sorgente e test locali con dati fittizi. Niente `.env` reale.

Superfici rilevanti per questo repo (punto di partenza per la ricognizione):
- Autenticazione e sessioni: `src/core/middlewares/{auth,jwt,getUser}.js`, `src/features/auth`, passport (local, Google, Facebook, Apple), `express-session` + Redis, reset password.
- Autorizzazione per ruolo/proprietario: `src/features/admin`, `src/features/prenotazioni` (prenotazioni, annullamento, documento d'identità), `src/features/users`.
- Input: `express-validator` in `validators.js`, upload (`multer`, `express-fileupload`) verso `src/public/uploads`, editor Quill (HTML salvato e mostrato con EJS).
- Query SQL nei DAO `services/dao-*.js` (`pg`).
- Lato client: `src/public/assets/scripts`, `service-worker.js`, web push (`src/shared/services/webpush.js`).
- Email (`email-service.js`, nodemailer/resend): header e contenuti con input utente.
