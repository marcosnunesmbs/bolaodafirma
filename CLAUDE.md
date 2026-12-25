# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Web app for private lottery pools (bolões). The admin (`ADMIN_EMAIL`) registers people and creates pools inside the site; participants log in with an emailed code, sign the pool's term and vote for numbers; the most voted form a single bet. UI text, API routes, JSON fields and error messages (`{ erro }`) are in Brazilian Portuguese.

## Commands

- `npm run dev`: API and React front with hot reload on http://localhost:3000, loading `.env` (copy from `.env.example`). Restarts when `src/` changes. Without `SMTP_HOST`, login codes are printed to the terminal (development only; production refuses to start).
- `npm start`: builds the front into `dist/` and serves it like production. `npm run build` only builds.
- `npm test`: runs all tests (`node --test`).
- Single test: `node --test --test-name-pattern="fluxo completo" test/app.test.js`

There is no linter. Node >= 22.13 is required because the app uses the built-in `node:sqlite`.

## Architecture

- `src/server.js` validates config and wires up email; `src/app.js` exports `createApp({ sendCode, now })`, which holds auth and all routes. `sendCode` and `now` are injected so tests can capture codes and control time.
- `src/config.js` reads `process.env` once at import. Tests must set env vars (including `DB_PATH=':memory:'`) before dynamically importing `src/`.
- `src/db.js` has the schema and the one-time import of the old single-pool database (`signatures`/`paid`/`state` tables plus the legacy env vars in `config.legacy`).
- `src/rules.js` has the pure logic: lotteries (`MODALIDADES`), term text (`termOf`), CPF validation, vote tally and tie-break. `src/document.js` renders the final printable HTML, where all user data must go through `esc()`.
- `web/` is the React front, built by Vite into `dist/`, which Express serves. With `--dev`, `src/server.js` mounts Vite as middleware instead, so there is one process and one port. Routing is by URL hash (`useRota` in `api.js`); `useDados` fetches and `useAcao` runs mutations and reports errors. No router, state or CSS library.
- The voting ticket is `web/src/Volante.jsx`; its rules (marking, "surpresinha" quick pick that keeps hand-picked numbers) are in `web/src/voto.js`, free of React so `node --test` can cover them. Lottery colors come from `data-loteria` in `style.css`; a new entry in `MODALIDADES` also needs a color there, a column count in `COLUNAS`, and an entry in `VISUAL` (`src/document.js`), which repeats the color for the final document.

Data model: `pessoas` is who may log in; `membros` links people to a pool (`boloes`) and holds the Pix flag; `assinaturas` is one signature and vote per person per pool; `comprovantes` is an optional Pix receipt per person per pool; `bilhetes` is the lottery ticket receipt, one per pool.

## Invariants spanning several files

- **The term is versioned by hash.** `termOf()` interpolates pool fields, and each signature stores the term's hash; `signatures(b)` ignores rows with another hash. Any wording change in `termOf()` or `MODALIDADES[].faixas` therefore silently invalidates existing signatures. To change the text, add a version: each pool stores its `versao`, new pools use `VERSAO_TERMO`, and an old pool only moves up when nobody has signed, when the edit already invalidates signatures, or when the admin asks for it (`/termo`). Rows with an old hash are kept and returned as `anterior`/`reassinar`, so the person re-signs with the previous vote prefilled. Edits to a pool that change the hash need `confirmar: true`, and signing must send back the term the person saw.
- **Only confirmed votes count**: signed the current term, still a member, and marked as paid. Use `signatures(b)` rather than querying the table. The exception is the "Mais votados" tab (`ranking(b)`), which previews every signed vote while the pool is open.
- **Closing is one-way.** `closed(b)` is true once the admin closes the pool or its deadline passes. Mutating pool routes use `openOnly` (except the draw date, `sorteio`, which is not part of the term and may be postponed); the result and document only become available after closing, except that the admin gets the document earlier as a watermarked preview.
- **The tie-break must stay reproducible.** Ties at the cutoff are ordered by `sha256("seed:number")`. From term version 3 the seed is the server time when the admin closes (`sementeDe`, Brasília time, digits with milliseconds), recorded once by `/encerrar`; if the deadline passed first, the admin still confirms the closing when there is a tie. Versions 1 and 2 use an external number typed in `/semente`. The term describes this algorithm, so the two must change together.
- **`SECRET_KEY` also derives the key that encrypts CPFs and Pix receipts** (AES-256-GCM). Changing it makes them unreadable.
- Pix receipts are visible only to the admin and their owner; others see just the file hash in the document. A receipt sent by the participant starts as `pendente` and only counts (and marks the Pix) once the admin approves that exact `id`; replacing the file creates a new id. `recusado` rows keep no file. PDFs are rasterized to JPEG in the browser (`web/src/comprovante.js`, pdf.js loaded on demand) because an embedded PDF does not print. Both `/comprovante` routes and `/bilhete` parse their own large JSON body, after the access checks.
- The ticket receipt (`/bilhete`) is the opposite: the admin attaches it only after closing, once the bet is defined, and every member of the pool can open it. It appears in the final document but stays out of the records hash, which must not change after closing.
- Archived pools (`arquivado_em`) are read-only and visible only to the admin; `loadPool` enforces both. Deleting a pool with signatures or payments requires archiving it first and repeating its name.
- Non-members get 404 for a pool. CPFs in the document are masked except for the viewer's own and for the admin, but the records hash covers the full data so it is identical for every viewer.
- POST requests must be JSON (otherwise 415), and `/api/codigo` answers the same whether or not the email is registered.

- **Money is in integer cents**, except `cota`, which stays as text (`"63,00"`) because it is part of the hashed term. `precoAposta()` derives ticket prices from the single-bet price in `MODALIDADES`; each pool stores its own `valor`, so a later price change does not rewrite old pools.

## Deployment

Coolify builds the `Dockerfile` (port 3000). It needs `NODE_ENV=production`, SMTP settings, HTTPS (the session cookie is `secure` in production) and a persistent volume at `/app/data`; without the volume, a redeploy erases the signatures. `data/` contains real personal data (CPFs).
