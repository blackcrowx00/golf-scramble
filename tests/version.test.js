// Phones only pick up a change when the version in sw.js changes. This makes sure it did.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const at = f => new URL('../' + f, import.meta.url);
const sw = readFileSync(at('sw.js'), 'utf8');
const files = [...sw.match(/FILES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]).filter(f => f !== './');
const hash = createHash('sha1');
files.forEach(f => hash.update(f).update(readFileSync(at(f))));
const want = `golf-scramble-${hash.digest('hex').slice(0, 10)}'`;

if (process.argv.includes('stamp')) writeFileSync(at('sw.js'), sw.replace(/golf-scramble-[0-9a-f]+'/, want));
else test('sw.js version matches the files (if not: npm run stamp)', () => assert.ok(sw.includes(want)));
