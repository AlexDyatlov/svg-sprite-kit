import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildDemo,
  buildJsModule,
  buildSprite,
  buildTypes,
  isTypeScriptFile
} from '../dist/build.js';

test('buildSprite wraps the symbols in a root <svg>', () => {
  const sprite = buildSprite(['<symbol id="a"/>', '<symbol id="b"/>']);

  assert.equal(
    sprite,
    '<svg xmlns="http://www.w3.org/2000/svg"><symbol id="a"/><symbol id="b"/></svg>'
  );
});

test('buildSprite yields a valid empty sprite for an empty list', () => {
  assert.equal(buildSprite([]), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
});

test('buildTypes lists every name and derives the type from them', () => {
  const types = buildTypes(['arrow-left', 'close']);

  assert.match(types, /export const iconNames = \[/);
  assert.match(types, /'arrow-left'/);
  assert.match(types, /'close'/);
  assert.match(types, /\] as const;/);
  assert.match(types, /export type IconName = \(typeof iconNames\)\[number\];/);
  assert.match(types, /Do not edit by hand/);
});

test('buildTypes stays a valid module for an empty list', () => {
  const types = buildTypes([]);

  assert.match(types, /export const iconNames = \[\] as const;/);
  assert.match(types, /export type IconName = \(typeof iconNames\)\[number\];/);
});

test('buildJsModule contains no TypeScript syntax', () => {
  const module = buildJsModule(['arrow-left', 'close']);

  assert.match(module, /export const iconNames = \[/);
  assert.match(module, /'arrow-left'/);
  assert.match(module, /'close'/);
  assert.doesNotMatch(module, /as const/);
  assert.doesNotMatch(module, /export type/);
  assert.match(module, /Do not edit by hand/);
});

test('buildJsModule stays a valid module for an empty list', () => {
  assert.match(buildJsModule([]), /export const iconNames = \[\];/);
});

test('isTypeScriptFile tells files apart by extension', () => {
  assert.equal(isTypeScriptFile('/project/src/icons.ts'), true);
  assert.equal(isTypeScriptFile('/project/src/icons.mts'), true);

  // Everything else gets plain ESM: type syntax would not run there.
  assert.equal(isTypeScriptFile('/project/src/icons.js'), false);
  assert.equal(isTypeScriptFile('/project/src/icons.mjs'), false);
});

test('buildDemo emits a <use> for every icon', () => {
  const demo = buildDemo(['arrow-left', 'close'], 'sprite.svg');

  assert.match(demo, /<use href="sprite\.svg#arrow-left"/);
  assert.match(demo, /<use href="sprite\.svg#close"/);
  assert.match(demo, /<!doctype html>/i);
});

test('buildDemo pulls in no external resources', () => {
  const demo = buildDemo(['icon'], 'sprite.svg');

  assert.doesNotMatch(demo, /https?:\/\/(?!www\.w3\.org)/);
});

test('buildDemo reports an empty set of icons', () => {
  assert.match(buildDemo([], 'sprite.svg'), /No icons found/);
});

test('buildDemo carries the rule without which search does not hide tiles', () => {
  // `tile.hidden = true` works through [hidden] { display: none } from the browser's
  // stylesheet, which is overridden by `display: flex` on the `.tile` class. Without
  // an explicit `.tile[hidden]` the search visibly does nothing.
  assert.match(buildDemo(['icon'], 'sprite.svg'), /\.tile\[hidden\]\s*\{\s*display:\s*none/);
});
