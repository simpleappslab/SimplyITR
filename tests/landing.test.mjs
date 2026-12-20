/* The landing page promises that nothing leaves the device, so it must not load
   anything from another site itself, and its links into the app must resolve. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const dir = resolve(dirname(fileURLToPath(import.meta.url)), '../public/welcome');
const html = readFileSync(resolve(dir, 'index.html'), 'utf8');

test('landing page loads nothing from another origin', () => {
  // rel=canonical names the page's own address; it is not a load.
  const loads = [...html.matchAll(/<(?:script|img|link|iframe|source|video|audio)\b[^>]*?\s(?:src|href)="([^"]+)"[^>]*>/gi)]
    .filter(m => !/rel="canonical"/.test(m[0])).map(m => m[1]);
  assert.ok(loads.length > 0);
  for (const u of loads) assert.ok(!/^(https?:)?\/\//i.test(u), 'external resource: ' + u);
  assert.ok(!/@import|url\(\s*["']?(https?:)?\/\//i.test(html), 'external CSS resource');
});

test('images and links into the app resolve', () => {
  for (const m of html.matchAll(/<img\b[^>]*\ssrc="([^"]+)"/gi)) assert.ok(existsSync(resolve(dir, m[1])), 'missing image ' + m[1]);
  const hrefs = [...html.matchAll(/<a\b[^>]*\shref="([^"]+)"/gi)].map(m => m[1]);
  assert.ok(hrefs.includes('../'), 'no link into the app');
  for (const h of hrefs) {
    if (/^https:\/\//.test(h)) continue;
    if (h.startsWith('#')) {
      assert.ok(html.includes('id="' + h.slice(1) + '"'), 'missing anchor ' + h);
      continue;
    }
    const target = resolve(dir, h.endsWith('/') ? h + 'index.html' : h);
    assert.ok(existsSync(target), 'broken link ' + h);
  }
});
