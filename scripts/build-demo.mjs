// Builds the GitHub Pages demo in docs/.
//
// Every sprite on the page is produced by the package itself, so a broken build shows up
// on the page rather than staying hidden. The sprites are inlined into the HTML: the page
// has to work when opened straight from disk, without a server.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createSpriteGenerator } from '../dist/generator.js';

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const root = join(scriptsDir, '..');
const iconsDirectory = join(root, 'demo', 'icons');
const docsDir = join(root, 'docs');

/**
 * Three builds of the same folder. The `symbolId` prefixes keep the variants apart:
 * inlined side by side they would otherwise share symbol ids, and the first one would win.
 */
const variants = [
  { file: 'sprite.svg', options: {} },
  {
    file: 'sprite-raw.svg',
    options: { symbolId: 'raw-[dir]-[name]', isolateIds: false, isolateClasses: false }
  },
  { file: 'sprite-current.svg', options: { symbolId: 'cc-[dir]-[name]', currentColor: true } }
];

mkdirSync(docsDir, { recursive: true });

const warnings = [];

for (const variant of variants) {
  createSpriteGenerator({
    iconsDirectory,
    spriteFilePath: join(docsDir, variant.file),
    watch: false,
    onWarn: (message) => warnings.push(`${variant.file}: ${message}`),
    ...variant.options
  }).generate();
}

if (warnings.length > 0) {
  for (const warning of warnings) console.warn(`[demo] ${warning}`);
}

const sprites = variants
  .map((variant) => readFileSync(join(docsDir, variant.file), 'utf8').trim())
  .join('\n');

const mainSprite = readFileSync(join(docsDir, 'sprite.svg'), 'utf8');
const names = [...mainSprite.matchAll(/<symbol id="([^"]+)"/g)].map((match) => match[1]);

const tiles = names
  .map(
    (name) =>
      `<button class="tile" data-name="${name}" type="button">` +
      `<svg><use href="#${name}" /></svg><code>#${name}</code></button>`
  )
  .join('\n    ');

const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const page = readFileSync(join(scriptsDir, 'demo-template.html'), 'utf8')
  .replace('{{SPRITES}}', sprites)
  .replace('{{ICON_TILES}}', tiles)
  .replace('{{ICON_COUNT}}', String(names.length))
  .replace('{{VERSION}}', version);

// docs/logo.svg and docs/logo.png are not generated: the mark is hand-drawn and committed,
// and the page links to it in place.
writeFileSync(join(docsDir, 'index.html'), page);

console.log(`[demo] ${names.length} icons, ${variants.length} sprites -> docs/index.html`);
