import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

import { createSpriteGenerator } from '../dist/generator.js';

import {
  ICON_WITHOUT_VIEW_BOX,
  ICON_WITH_CLASS,
  ICON_WITH_COLORS,
  ICON_WITH_INNER_ID,
  ICON_WITH_VIEW_BOX,
  createProject,
  waitFor
} from './helpers.js';

function createGenerator(project, overrides = {}) {
  const warnings = [];
  const generator = createSpriteGenerator({
    root: project.root,
    iconsDirectory: './icons',
    spriteFilePath: './public/sprite.svg',
    onWarn: (message) => warnings.push(message),
    ...overrides
  });

  return { generator, warnings };
}

test('the symbol order does not depend on file creation order', (t) => {
  const project = createProject(t);

  project.writeIcon('zebra.svg', ICON_WITH_VIEW_BOX);
  project.writeIcon('alpha.svg', ICON_WITH_VIEW_BOX);
  project.writeIcon('mango.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project);

  assert.equal(generator.generate(), true);

  const sprite = project.readSprite();
  const ids = [...sprite.matchAll(/id="([^"]+)"/g)].map((match) => match[1]);

  assert.deepEqual(ids, ['alpha', 'mango', 'zebra']);
});

test('presentation attributes on the root svg reach the symbol', (t) => {
  const project = createProject(t);

  project.writeIcon(
    'outline.svg',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" ' +
      'fill="none" stroke="#334155" stroke-width="2"><path d="M4 12h16"/></svg>'
  );

  const { generator } = createGenerator(project);

  generator.generate();

  const sprite = project.readSprite();

  assert.match(
    sprite,
    /<symbol id="outline" viewBox="0 0 24 24" fill="none" stroke="#334155" stroke-width="2">/
  );
  assert.doesNotMatch(sprite, /width="24"/);
});

test('currentColor also reaches colors carried off the root svg', (t) => {
  const project = createProject(t);

  project.writeIcon(
    'outline.svg',
    '<svg viewBox="0 0 24 24" fill="none" stroke="#334155"><path d="M4 12h16"/></svg>'
  );

  const { generator } = createGenerator(project, { currentColor: true });

  generator.generate();

  const sprite = project.readSprite();

  // `fill="none"` stays: replacing it would fill an outlined icon solid.
  assert.match(sprite, /<symbol id="outline" viewBox="0 0 24 24" fill="none" stroke="currentColor">/);
});

test('a url(#id) reference on the root svg follows the isolated id', (t) => {
  const project = createProject(t);

  project.writeIcon(
    'badge.svg',
    '<svg viewBox="0 0 24 24" fill="url(#a)">' +
      '<linearGradient id="a"><stop offset="0" stop-color="#fff"/></linearGradient>' +
      '<circle cx="12" cy="12" r="10"/></svg>'
  );

  const { generator } = createGenerator(project);

  generator.generate();

  const sprite = project.readSprite();

  assert.match(sprite, /<symbol id="badge" viewBox="0 0 24 24" fill="url\(#badge-a\)">/);
  assert.match(sprite, /<linearGradient id="badge-a">/);
});

test('the symbol id is the file name without extension, viewBox is carried over', (t) => {
  const project = createProject(t);

  project.writeIcon('arrow-left.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project);

  generator.generate();

  const sprite = project.readSprite();

  assert.match(sprite, /<symbol id="arrow-left" viewBox="0 0 24 24">/);
  assert.match(sprite, /<\/symbol>/);
  assert.equal(sprite.startsWith('<svg xmlns="http://www.w3.org/2000/svg">'), true);
});

test('an icon without a viewBox gets no empty attribute', (t) => {
  const project = createProject(t);

  project.writeIcon('dot.svg', ICON_WITHOUT_VIEW_BOX);

  const { generator } = createGenerator(project);

  generator.generate();

  assert.match(project.readSprite(), /<symbol id="dot">/);
});

test('only .svg files reach the sprite', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);
  project.writeIcon('readme.txt', 'not an icon');

  const { generator } = createGenerator(project);

  generator.generate();

  const sprite = project.readSprite();

  assert.match(sprite, /id="icon"/);
  assert.doesNotMatch(sprite, /readme/);
});

test('a repeated generate() does not rewrite the file', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project);

  assert.equal(generator.generate(), true);
  assert.equal(generator.generate(), false);
  assert.equal(generator.generate(), false);
});

test('generate() rewrites the sprite when its content has drifted', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project);

  generator.generate();
  writeFileSync(generator.spriteFile, '<svg>corrupted</svg>');

  assert.equal(generator.generate(), true);
  assert.match(project.readSprite(), /id="icon"/);
});

test('creates the nested folders for the sprite file', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project, {
    spriteFilePath: './build/assets/icons/sprite.svg'
  });

  assert.equal(generator.generate(), true);
  assert.equal(existsSync(join(project.root, 'build', 'assets', 'icons', 'sprite.svg')), true);
});

test('an empty icons folder yields a correct empty sprite', (t) => {
  const project = createProject(t);
  const { generator } = createGenerator(project);

  assert.equal(generator.generate(), true);
  assert.equal(project.readSprite(), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
});

test('a missing icons folder is a warning, not an exception', (t) => {
  const project = createProject(t);
  const { generator, warnings } = createGenerator(project, { iconsDirectory: './missing' });

  assert.equal(generator.generate(), false);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /not found/);
  assert.equal(existsSync(generator.spriteFile), false);
});

test('a file with no root <svg> is skipped with a warning', (t) => {
  const project = createProject(t);

  project.writeIcon('broken.svg', 'just text');
  project.writeIcon('good.svg', ICON_WITH_VIEW_BOX);

  const { generator, warnings } = createGenerator(project);

  generator.generate();

  const sprite = project.readSprite();

  assert.match(sprite, /id="good"/);
  assert.doesNotMatch(sprite, /id="broken"/);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /broken\.svg/);
});

test('isIconFile filters out everything that is not a source icon', (t) => {
  const project = createProject(t);
  const { generator } = createGenerator(project);

  assert.equal(generator.isIconFile(join(project.iconsFolder, 'icon.svg')), true);
  assert.equal(generator.isIconFile(join(project.iconsFolder, 'nested', 'icon.svg')), true);

  assert.equal(generator.isIconFile(generator.spriteFile), false);
  assert.equal(generator.isIconFile(join(project.iconsFolder, 'notes.txt')), false);
  assert.equal(generator.isIconFile(join(project.root, 'outside.svg')), false);
  assert.equal(generator.isIconFile(project.iconsFolder), false);
});

test('isIconFile does not confuse a folder with another sharing its prefix', (t) => {
  const project = createProject(t);
  const { generator } = createGenerator(project);

  assert.equal(generator.isIconFile(join(project.root, 'icons-old', 'icon.svg')), false);
});

test('watch() rebuilds the sprite when an icon is added', async (t) => {
  const project = createProject(t);

  project.writeIcon('first.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project);
  const changes = [];
  const close = generator.watch((changed) => changes.push(changed));

  t.after(close);

  generator.generate();
  project.writeIcon('second.svg', ICON_WITH_VIEW_BOX);

  await waitFor(() => changes.length > 0);

  assert.equal(changes[0], true);
  assert.match(project.readSprite(), /id="second"/);
});

test('close() stops watching and survives being called again', async (t) => {
  const project = createProject(t);

  project.writeIcon('first.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project);

  generator.generate();

  const changes = [];
  const close = generator.watch((changed) => changes.push(changed));

  project.writeIcon('second.svg', ICON_WITH_VIEW_BOX);
  await waitFor(() => changes.length > 0);

  close();
  close();

  project.writeIcon('third.svg', ICON_WITH_VIEW_BOX);
  await new Promise((resolve) => setTimeout(resolve, 300));

  assert.equal(changes.length, 1);
  assert.doesNotMatch(project.readSprite(), /id="third"/);
});

test('two watch() calls on the same paths unsubscribe independently', async (t) => {
  const project = createProject(t);

  project.writeIcon('first.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project);

  generator.generate();

  const firstChanges = [];
  const secondChanges = [];
  const closeFirst = generator.watch(() => firstChanges.push(true));
  const closeSecond = generator.watch(() => secondChanges.push(true));

  t.after(closeSecond);

  project.writeIcon('second.svg', ICON_WITH_VIEW_BOX);
  await waitFor(() => firstChanges.length > 0 && secondChanges.length > 0);

  // One event means one rebuild shared by both subscribers, not two.
  assert.equal(firstChanges.length, 1);
  assert.equal(secondChanges.length, 1);

  closeFirst();

  project.writeIcon('third.svg', ICON_WITH_VIEW_BOX);
  await waitFor(() => secondChanges.length > 1);

  assert.equal(firstChanges.length, 1);
  assert.match(project.readSprite(), /id="third"/);
});

test('watch: false turns watch() into a no-op', async (t) => {
  const project = createProject(t);

  project.writeIcon('first.svg', ICON_WITH_VIEW_BOX);

  const { generator, warnings } = createGenerator(project, { watch: false });

  generator.generate();

  const changes = [];
  const close = generator.watch((changed) => changes.push(changed));

  t.after(close);

  project.writeIcon('second.svg', ICON_WITH_VIEW_BOX);
  await new Promise((resolve) => setTimeout(resolve, 300));

  assert.equal(changes.length, 0);
  assert.doesNotMatch(project.readSprite(), /id="second"/);
  // Watching being off is the user's choice, not something to warn about.
  assert.deepEqual(warnings, []);
  assert.doesNotThrow(close);
});

test('watch: false does not get in the way of generate()', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project, { watch: false });

  assert.equal(generator.generate(), true);
  assert.match(project.readSprite(), /id="icon"/);
});

test('watch: true is equivalent to the default', async (t) => {
  const project = createProject(t);

  project.writeIcon('first.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project, { watch: true });

  generator.generate();

  const changes = [];

  t.after(generator.watch((changed) => changes.push(changed)));

  project.writeIcon('second.svg', ICON_WITH_VIEW_BOX);
  await waitFor(() => changes.length > 0);

  assert.match(project.readSprite(), /id="second"/);
});

test('watch() on a missing folder warns and returns an empty close', (t) => {
  const project = createProject(t);
  const { generator, warnings } = createGenerator(project, { iconsDirectory: './missing' });

  const close = generator.watch();

  assert.equal(typeof close, 'function');
  assert.doesNotThrow(close);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /watching not started/);
});

test('nested folders reach the sprite with a prefix in the id', (t) => {
  const project = createProject(t);

  project.writeIcon('ui/nav/arrow.svg', ICON_WITH_VIEW_BOX);
  project.writeIcon('flat.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project);

  generator.generate();

  const sprite = project.readSprite();

  assert.match(sprite, /<symbol id="ui-nav-arrow"/);
  assert.match(sprite, /<symbol id="flat"/);
});

test('symbolId sets a custom id template', (t) => {
  const project = createProject(t);

  project.writeIcon('close.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project, { symbolId: 'icon-[name]' });

  generator.generate();

  assert.match(project.readSprite(), /<symbol id="icon-close"/);
});

test('several icon folders build into a single sprite', (t) => {
  const project = createProject(t);

  project.writeIcon('first.svg', ICON_WITH_VIEW_BOX);
  project.writeExtraIcon('second.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project, {
    iconsDirectory: ['./icons', './extra-icons']
  });

  assert.deepEqual(generator.iconsFolders, [project.iconsFolder, project.extraIconsFolder]);
  assert.equal(generator.generate(), true);

  const sprite = project.readSprite();

  assert.match(sprite, /id="first"/);
  assert.match(sprite, /id="second"/);
});

test('ids inside icons are isolated by default', (t) => {
  const project = createProject(t);

  project.writeIcon('sun.svg', ICON_WITH_INNER_ID);
  project.writeIcon('moon.svg', ICON_WITH_INNER_ID);

  const { generator } = createGenerator(project);

  generator.generate();

  const sprite = project.readSprite();

  assert.match(sprite, /<linearGradient id="sun-grad">/);
  assert.match(sprite, /<linearGradient id="moon-grad">/);
  assert.match(sprite, /fill="url\(#sun-grad\)"/);
  assert.match(sprite, /fill="url\(#moon-grad\)"/);
  // The original id must survive in no symbol at all — otherwise they collide.
  assert.doesNotMatch(sprite, /id="grad"/);
});

test('identically named classes of different icons are told apart', (t) => {
  const project = createProject(t);

  // Illustrator gives every icon the class .st0. Without isolation the last rule
  // in the sprite document would repaint both icons.
  project.writeIcon('red.svg', ICON_WITH_CLASS.replace('COLOR', '#E00000'));
  project.writeIcon('blue.svg', ICON_WITH_CLASS.replace('COLOR', '#0000E0'));

  const { generator } = createGenerator(project);

  generator.generate();

  const sprite = project.readSprite();

  assert.match(sprite, /\.red-st0\{fill:#E00000;\}/);
  assert.match(sprite, /\.blue-st0\{fill:#0000E0;\}/);
  assert.match(sprite, /class="red-st0"/);
  assert.match(sprite, /class="blue-st0"/);
  assert.doesNotMatch(sprite, /\.st0\{/);
});

test('isolateClasses: false leaves the classes as they are', (t) => {
  const project = createProject(t);

  project.writeIcon('red.svg', ICON_WITH_CLASS.replace('COLOR', '#E00000'));

  const { generator } = createGenerator(project, { isolateClasses: false });

  generator.generate();

  assert.match(project.readSprite(), /\.st0\{fill:#E00000;\}/);
});

test('currentColor: true replaces the hard-coded colors', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_COLORS);

  const { generator } = createGenerator(project, { currentColor: true });

  generator.generate();

  const sprite = project.readSprite();

  assert.match(sprite, /fill="currentColor"/);
  assert.match(sprite, /stroke="currentColor"/);
  // The outline must not get filled, and the gradient reference must survive.
  assert.match(sprite, /fill="none"/);
});

test('currentColor is off by default', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_COLORS);

  const { generator } = createGenerator(project);

  generator.generate();

  assert.match(project.readSprite(), /fill="#333333"/);
  assert.doesNotMatch(project.readSprite(), /currentColor/);
});

test('isolateIds: false leaves the internal ids as they are', (t) => {
  const project = createProject(t);

  project.writeIcon('sun.svg', ICON_WITH_INNER_ID);

  const { generator } = createGenerator(project, { isolateIds: false });

  generator.generate();

  assert.match(project.readSprite(), /<linearGradient id="grad">/);
});

test('without typesFilePath and demoFilePath only the sprite is written', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project);

  assert.equal(generator.generate(), true);

  // Both options are opt-in and have no default: a project that asked for neither
  // must not find generated files it never requested.
  const written = readdirSync(join(project.root, 'public'));

  assert.deepEqual(written, ['sprite.svg']);
});

test('typesFilePath generates a module with the icon names', (t) => {
  const project = createProject(t);

  project.writeIcon('arrow-left.svg', ICON_WITH_VIEW_BOX);
  project.writeIcon('ui/close.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project, { typesFilePath: './src/icons.ts' });

  generator.generate();

  const types = project.read(join('src', 'icons.ts'));

  assert.match(types, /'arrow-left'/);
  assert.match(types, /'ui-close'/);
  assert.match(types, /export type IconName = \(typeof iconNames\)\[number\];/);
});

test('typesFilePath with a .js extension yields plain JS without type syntax', (t) => {
  const project = createProject(t);

  project.writeIcon('arrow-left.svg', ICON_WITH_VIEW_BOX);
  project.writeIcon('ui/close.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project, { typesFilePath: './src/icons.js' });

  generator.generate();

  const module = project.read(join('src', 'icons.js'));

  assert.match(module, /export const iconNames = \[/);
  assert.match(module, /'ui-close'/);
  assert.doesNotMatch(module, /as const/);
  assert.doesNotMatch(module, /export type/);

  // No companion files: exactly what was asked for gets generated.
  assert.equal(existsSync(join(project.root, 'src', 'icons.d.ts')), false);
});

test('the generated .mjs really does import', async (t) => {
  const project = createProject(t);

  project.writeIcon('arrow-left.svg', ICON_WITH_VIEW_BOX);
  project.writeIcon('ui/close.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project, { typesFilePath: './src/icons.mjs' });

  generator.generate();

  // A real import: this is how we verify no TypeScript syntax is left in the file.
  // The check runs against .mjs rather than .js: the file sits in a folder without
  // a package.json, and Node 18 would treat .js as CommonJS — detecting ESM from
  // the syntax only arrived in Node 22.
  const { iconNames } = await import(pathToFileURL(join(project.root, 'src', 'icons.mjs')).href);

  assert.deepEqual(iconNames, ['arrow-left', 'ui-close']);
});

test('demoFilePath generates a page referencing the sprite', (t) => {
  const project = createProject(t);

  project.writeIcon('arrow-left.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project, { demoFilePath: './public/icons.html' });

  generator.generate();

  const demo = project.read(join('public', 'icons.html'));

  assert.match(demo, /<use href="sprite\.svg#arrow-left"\/>/);
});

test('generate() returns true when only a companion file changed', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project, { typesFilePath: './src/icons.ts' });

  assert.equal(generator.generate(), true);
  assert.equal(generator.generate(), false);

  // The sprite is untouched but the types file is gone — a rebuild must restore it.
  rmSync(join(project.root, 'src', 'icons.ts'));

  assert.equal(generator.generate(), true);
  assert.equal(existsSync(join(project.root, 'src', 'icons.ts')), true);
});

test('generated files inside the icons folder do not count as icons', (t) => {
  const project = createProject(t);
  const { generator } = createGenerator(project, {
    spriteFilePath: './icons/sprite.svg',
    demoFilePath: './icons/demo.svg'
  });

  assert.equal(generator.isIconFile(generator.spriteFile), false);
  assert.equal(generator.isIconFile(join(project.iconsFolder, 'demo.svg')), false);
  assert.equal(generator.isIconFile(join(project.iconsFolder, 'real.svg')), true);
});

test('watch() tracks every icons folder', async (t) => {
  const project = createProject(t);

  project.writeIcon('first.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project, {
    iconsDirectory: ['./icons', './extra-icons']
  });

  generator.generate();

  const changes = [];

  t.after(generator.watch((changed) => changes.push(changed)));

  project.writeExtraIcon('second.svg', ICON_WITH_VIEW_BOX);
  await waitFor(() => changes.length > 0);

  assert.match(project.readSprite(), /id="second"/);
});

test('watch() picks up icons in a subfolder created after startup', async (t) => {
  const project = createProject(t);

  project.writeIcon('first.svg', ICON_WITH_VIEW_BOX);

  const { generator } = createGenerator(project);

  generator.generate();

  const changes = [];

  t.after(generator.watch((changed) => changes.push(changed)));

  mkdirSync(join(project.iconsFolder, 'later'), { recursive: true });
  await waitFor(() => changes.length > 0);

  project.writeIcon('later/deep.svg', ICON_WITH_VIEW_BOX);
  await waitFor(() => project.readSprite().includes('later-deep'));

  assert.match(project.readSprite(), /id="later-deep"/);
});
