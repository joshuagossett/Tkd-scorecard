// Writes the app icons into public/icons before a build.
// The PNGs are stored as text in scripts/icons.json so the whole project stays plain text.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'public', 'icons');
const icons = JSON.parse(readFileSync(join(here, 'icons.json'), 'utf8'));

mkdirSync(out, { recursive: true });
for (const [name, b64] of Object.entries(icons)) {
  writeFileSync(join(out, name), Buffer.from(b64, 'base64'));
}
console.log(`wrote ${Object.keys(icons).length} icons to public/icons`);
