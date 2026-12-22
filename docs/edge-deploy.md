# Deploying an Edge Function without the Supabase CLI

There is no CLI in this environment, and the repo has no workflow that ships functions, so a
function goes out through the Management API directly. It is the same request the CLI makes.

## The shape of it

`POST https://api.supabase.com/v1/projects/<ref>/functions/deploy?slug=<slug>` with
`Authorization: Bearer <management token>` and `multipart/form-data`:

- one part named `metadata` holding the JSON
  `{"entrypoint_path":"index.ts","name":"<slug>","verify_jwt":true}`
- one `file` part per source file, the part's filename being the path inside the function

Keep `verify_jwt` the same as the deployed version or the browser's calls start failing.

## The thing that costs an hour

**The entrypoint must be `index.ts` at the root of the source.** A part named
`functions/play-caf/index.ts` is rejected with `Entrypoint path does not exist`, because the
API unpacks the parts into a folder and looks for `index.ts` in it.

Our functions import the shared engine as `../_shared/...`, which points one level above that
folder, so for the upload only:

1. copy the function's `index.ts` to a temp folder as `index.ts`,
2. rewrite `"../_shared/` to `"./_shared/` in that copy,
3. copy `supabase/functions/_shared` into the same temp folder,
4. upload those files, each named by its path inside the temp folder (`index.ts`,
   `_shared/src/lib/football/continental.ts`, ...).

The repo keeps the real `../_shared` paths. Run `node scripts/build-edge.mjs` first so the
shared tree matches `lib/` exactly, and commit that if it changed.

## Proving it, not assuming it

- `GET /v1/projects/<ref>/functions` → the new `version` and `status: ACTIVE`.
- `GET /v1/projects/<ref>/functions/<slug>/body` → the eszip bundle. The source text is in
  there, so search the bytes for a string only the new version contains.
- Call the deployed function with the project's publishable key (it is in the client bundle,
  `sb_publishable_...`) and a body it will refuse. A `401 {"error":"Sign in first."}` is the
  function's own line: the module loaded, its imports resolved and the handler ran. A broken
  bundle answers with a boot error instead.

## The exact sequence (as used on 2026-12-21)

`supabase/functions/_shared/src` is checked in and generated: `scripts/build-edge.mjs` regenerates it
from `lib/` (rewriting the `@/` imports). Commit it with the same change, so the repo copy, the
uploaded copy and `lib/` are the same code; `scripts/deploy-edge.mjs` uploads whatever is on disk.

```sh
cd <repo>                                  # needs node_modules for esbuild
node scripts/build-edge.mjs                # regenerate the shared tree from lib/football

export SUPABASE_ACCESS_TOKEN=<management token>   # sbp_... from the vault entry
node scripts/deploy-edge.mjs \
  play-friendly play-matchday play-matchday-v2 play-round \
  play-halftime season-turn-v2 play-caf train-v2 \
  contract-v2 room-leaders sign-v2 settle-sales wallet-v2
```

That list is every function that imports `_shared/src/lib/football`, which is every function in the
project except `send-push`; add a slug here when a new one imports the shared engine. Pass only the
slugs you changed, but keep the whole list here: it is the record of what carries the engine. Each
deploy prints its new version and status, and the caller is the only one who needs to hold the
token, so run it where the token file is readable.

## Why this list has to stay complete

Nothing ships a function by itself. A function only goes out when someone runs the command above,
so this file is the only record of what is deployed where, and a slug missing from it reads as a
function that was never shipped.

That happened on 2026-12-21. `train-v2` went out at 22:12 UTC with the new training curve, after the
last commit, and was not added here. The next morning the repo looked as though the training change
had never reached the server, and the live server looked as though it were still on the old
rating-based curve. It was not: `train-v2` version 5 carries the 0.74 age-only `sessionGain` from
`lib/football/development.ts`. Add the slug in the same sitting as the deploy.

The same lag shows up inside functions that were deployed before a shared-file change: `play-friendly`
(version 94) and `contract-v2` (version 4) both carry an older copy of `development.ts` in their
bundle. Neither calls `sessionGain`, so nothing computes with it, and the copy refreshes the next
time either one is deployed for its own reasons. Worth knowing before a stale copy is mistaken for a
live bug.

## What is deployed today

As of 2026-12-22, read from `GET /v1/projects/<ref>/functions`:

- `play-round` 101, `play-matchday` 90, `play-friendly` 94, `play-caf` 21, `play-matchday-v2` 10,
  deployed 2026-12-21 21:43 UTC
- `room-leaders` 3, `play-halftime` 86, `sign-v2` 3, `train-v2` 6, `season-turn-v2` 7,
  `settle-sales` 59, all deployed 2026-12-22 16:24 UTC with the code-review fixes (PR #25, merge
  `490d494`). `settle-sales` keeps `verify_jwt: false`
- `contract-v2` 4, 2026-12-19 22:33 UTC
- `wallet-v2` 1, 2026-12-19 22:06 UTC
- `send-push` 8, 2026-12-02 20:45 UTC, the one function that does not import `_shared`

Fourteen functions, which is every one in the repo. The versions are a snapshot: check the API
before relying on them.

Verify after deploying (all in this file, above): `version` bumped and `ACTIVE`, then download
`/body` and grep the bytes for a string only the new engine has, e.g. `TACTIC_WEIGHT`,
`STRENGTH_FLOOR`, `HOME_ADVANTAGE`, `planForSquad`. The browser copy in `lib/football` is the
source of truth; a change there is not live anywhere until this sequence runs.
