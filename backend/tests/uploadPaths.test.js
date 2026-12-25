import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

// FILE-007: one absolute uploads location, random names for customers' photos
const P = await import('../config/uploadPaths.js');
const backendDir = path.resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

test('customer photo folders get random, unguessable file names; other folders keep the old pattern', () => {
  const a = P.uploadFileName('profiles', 'My Photo.JPG');
  const b = P.uploadFileName('profiles', 'My Photo.JPG');
  assert.match(a, /^[0-9a-f]{32}\.jpg$/);
  assert.notEqual(a, b);
  assert.match(P.uploadFileName('users', 'x.png'), /^[0-9a-f]{32}\.png$/);
  assert.match(P.uploadFileName('/profiles/', 'x.webp'), /^[0-9a-f]{32}\.webp$/);
  assert.equal(P.uploadFileName('gifts', 'Red Fan (1).jpeg', 1700000000000), '1700000000000_Red_Fan__1_.jpeg');
  assert.equal(P.uploadFileName('', 'a.png', 5), '5_a.png');
  assert.equal(P.isPrivateUploadFolder('profiles'), true);
  assert.equal(P.isPrivateUploadFolder('products'), false);
  assert.ok(!P.uploadFileName('profiles', 'evil.php.jpg').includes('evil'));
});

test('uploads folder is absolute and the same whatever directory the server is started from', () => {
  assert.ok(path.isAbsolute(P.UPLOADS_DIR));
  assert.equal(path.basename(P.UPLOADS_DIR), 'uploads');
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'cwd-'));
  try {
    const out = execFileSync(process.execPath, ['--input-type=module', '-e',
      `const m = await import(${JSON.stringify(new URL('../config/uploadPaths.js', import.meta.url).href)}); process.stdout.write(m.UPLOADS_DIR)`],
    { cwd: other }).toString();
    assert.equal(path.normalize(out), path.normalize(P.UPLOADS_DIR));
    assert.deepEqual(fs.readdirSync(other), []); // nothing was created next to the start directory
  } finally { fs.rmSync(other, { recursive: true, force: true }); }
});

test('no upload route or middleware writes to a folder relative to the start directory any more', () => {
  const files = ['middleware/upload.js', 'middleware/categoryUpload.js', 'routes/heroSliderRoutes.js', 'routes/categoryRoutes.js', 'routes/advertisementRoutes.js'];
  for (const f of files) {
    const src = fs.readFileSync(path.join(backendDir, f), 'utf8');
    assert.ok(!/['"`]\.?\/?uploads\/[a-z-]*['"`]/.test(src.replace(/\/uploads\/\$\{/g, '')), `${f} still has a cwd-relative uploads path`);
  }
});

test('the dead Cloudinary config (package not installed) is not imported anywhere', () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.name === 'node_modules' || e.name === 'tests' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []);
  const importers = walk(backendDir).filter((f) => /config\/cloudinary(\.js)?['"]/.test(fs.readFileSync(f, 'utf8')));
  assert.deepEqual(importers, []);
});
