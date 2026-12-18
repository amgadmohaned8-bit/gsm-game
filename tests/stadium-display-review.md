# Stadium Display review and release checks

Phase 1 adds `/game/stadium` as a separate editor. Nothing reads tifos in any match yet. Do not wire the match entrance or change friendlies, fixtures, runners, or scoring as part of this release.

## Storage and service configuration

- Apply `supabase/migrations/20261218203200_stadium_tifos.sql` to the approved target once a release is authorized. The migration is additive and runs in a transaction. Do not run it twice.
- The Node API needs the project's existing `NEXT_PUBLIC_SUPABASE_URL` and a server-only `SUPABASE_SECRET_KEY` (preferred) or `SUPABASE_SERVICE_ROLE_KEY`. Never use that key as a public URL parameter or in a `NEXT_PUBLIC_` variable. The Management API token is only for applying the database migration; it is not the API's Storage credential.
- Check the private bucket flag, file size and WebP whitelist. Anonymous and authenticated clients cannot fetch the metadata table or directly manage the bucket; verify app reads through short-lived signed URLs only. Ensure the deployed API returns `401` without auth and not `503` for an eligible manager with the correct config.
- Signed access lasts 10 minutes. Replacing/removing swaps metadata first and retires the previous private object. Unconfirmed RPC outcomes keep the new object so a lost response cannot delete a file after commit. If provider cleanup fails, the ignored object is unreferenced and remains private; reconcile orphaned storage separately using the supported Storage API, never deleting referenced objects.
- For rollback, remove the navigation/API via reverting the application release first. Leave the private bucket and metadata intact; do not use destructive schema rollback to undo an app release.

## Local and staging checks

- `npm run build`; `npx tsc --noEmit` after Next type generation; `git diff --check`.
- `node tests/stadium-tifo-policy.pglite.cjs` with optional `@electric-sql/pglite` installed outside the app or supplied in `NODE_PATH`. It creates a disposable Postgres instance and checks scope, stale edits, duplicate artwork, and the restrictive Storage policy even in the presence of an unrelated permissive policy. Never point this harness at production.
- Browser: open via the game menu and by deep link. A still shows until the first valid WebGL draw, and persists without WebGL. Verify 390×844, 844×390, and desktop, plus a rotation. Drag or use arrow keys; switch all three sections. Ensure that each sheet crosses both tiers continuously and does not cover the opponent's half.
- In a staging/approved test career, add three different files; verify all three persist after reload. Replace one and verify the others keep their versions; then remove one with confirmation. Reject a stale edit from another tab, a duplicate normalized image, an oversized file, and malformed/animated artwork. Verify two users in different rooms and two distinct solo careers cannot see or overwrite one another's tifos. Open a friendly and confirm no Stadium Display request is issued on match entry.
- Browser and local Postgres tests do not substitute for a staging test with a real authenticated manager and Storage, or the physical Oppo performance check.

## Assets

`public/stadium-display/crowd-v1.webp` is generated from original procedural artwork with `python scripts/make-stadium-crowd.py` (Pillow). It is not derived from the licensed visual reference. It is a single static atlas on the stadium's existing materials. Only user tifos get separate cloth meshes. The independent camera video is not gameplay footage or part of the app bundle.
