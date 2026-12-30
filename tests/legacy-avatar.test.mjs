// The manager photos that used to sit behind a public address: where the picture is now, and
// what a screen is allowed to draw.
//
// Run: node --test tests/legacy-avatar.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const { legacyAvatarPath, isLegacyAvatar, legacyAvatarUrl, legacyAvatarSrc, LEGACY_AVATAR_PATH } =
  await import(new URL('../lib/avatar/legacy.ts', import.meta.url));

const UID = '23a4d754-f2aa-4667-87a1-8cb048e2deb4';
const PUBLIC = `https://sjalvvowzcokiyozcwrc.supabase.co/storage/v1/object/public/manager-avatars/${UID}/1795542482050.png`;

test('a stored public address resolves to its object path', () => {
  assert.equal(legacyAvatarPath(PUBLIC), `${UID}/1795542482050.png`);
  assert.equal(isLegacyAvatar(PUBLIC), true);
});

test('a bare path, a query string and a URL-encoded name all resolve', () => {
  assert.equal(legacyAvatarPath(`${UID}/photo.jpg`), `${UID}/photo.jpg`);
  assert.equal(legacyAvatarPath(`${PUBLIC}?download=1`), `${UID}/1795542482050.png`);
  assert.equal(legacyAvatarPath(`${UID}/my%20face.webp`), `${UID}/my face.webp`);
});

test('anything that is not a manager photo in that bucket is left alone', () => {
  for (const value of ['', '   ', null, undefined, 'data:image/png;base64,AAA',
    'https://example.com/avatar.png',
    'https://x.supabase.co/storage/v1/object/public/social-media/a.png',
    `${UID}/../../secret.png`,
    `${UID}/nested/deeper.png`,
    `${UID}/file.exe`]) {
    assert.equal(legacyAvatarPath(value), null, `should not resolve: ${value}`);
  }
});

test('the route address carries the path and the ticket, encoded', () => {
  const url = legacyAvatarUrl(`${UID}/my face.webp`, 'ticket.123');
  assert.match(url, /^\/api\/avatar\/legacy\?image=/);
  assert.ok(url.includes(encodeURIComponent(`${UID}/my face.webp`)));
  assert.ok(url.includes('t=ticket.123'));
});

test('no ticket, no picture: a legacy value never falls back to the dead public address', () => {
  assert.equal(legacyAvatarSrc(PUBLIC, null), null);
  assert.equal(legacyAvatarSrc(PUBLIC, ''), null);
  assert.equal(legacyAvatarSrc(PUBLIC, 'ticket.123'), legacyAvatarUrl(`${UID}/1795542482050.png`, 'ticket.123'));
});

test('a picture that is not a legacy one is drawn exactly as stored', () => {
  assert.equal(legacyAvatarSrc('https://example.com/a.png', null), 'https://example.com/a.png');
  assert.equal(legacyAvatarSrc('blob:https://gsm-game.vercel.app/123', null), 'blob:https://gsm-game.vercel.app/123');
  assert.equal(legacyAvatarSrc('', null), null);
  assert.equal(legacyAvatarSrc(null, 'ticket'), null);
});

test('the path shape is one folder, one file, one picture extension', () => {
  assert.ok(LEGACY_AVATAR_PATH.test(`${UID}/a.png`));
  assert.ok(!LEGACY_AVATAR_PATH.test(`${UID}/a.png/x`));
  assert.ok(!LEGACY_AVATAR_PATH.test(`notauid/a.png`));
});
