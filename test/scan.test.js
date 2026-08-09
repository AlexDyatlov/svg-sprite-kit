import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { DEFAULT_SYMBOL_ID_TEMPLATE, collectIcons, listFolders } from '../dist/scan.js';

import { ICON_WITH_VIEW_BOX, createProject } from './helpers.js';

function collect(project, folders = [project.iconsFolder], template = DEFAULT_SYMBOL_ID_TEMPLATE) {
  const warnings = [];
  const icons = collectIcons(folders, template, (message) => warnings.push(message));

  return { icons, warnings, ids: icons.map((icon) => icon.symbolId) };
}

test('the traversal is recursive, nested folders reach the sprite', (t) => {
  const project = createProject(t);

  project.writeIcon('flat.svg', ICON_WITH_VIEW_BOX);
  project.writeIcon('nested/deep/icon.svg', ICON_WITH_VIEW_BOX);

  const { ids } = collect(project);

  assert.deepEqual(ids, ['flat', 'nested-deep-icon']);
});

test('the default template leaves no dangling hyphen for files at the root', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  assert.deepEqual(collect(project).ids, ['icon']);
});

test('the symbolId template substitutes [dir] and [name]', (t) => {
  const project = createProject(t);

  project.writeIcon('ui/close.svg', ICON_WITH_VIEW_BOX);

  assert.deepEqual(collect(project, [project.iconsFolder], 'icon-[name]').ids, ['icon-close']);
  assert.deepEqual(collect(project, [project.iconsFolder], '[dir]_[name]').ids, ['ui_close']);
});

test('the order is sorted and independent of file creation order', (t) => {
  const project = createProject(t);

  project.writeIcon('zebra.svg', ICON_WITH_VIEW_BOX);
  project.writeIcon('nested/alpha.svg', ICON_WITH_VIEW_BOX);
  project.writeIcon('mango.svg', ICON_WITH_VIEW_BOX);

  assert.deepEqual(collect(project).ids, ['mango', 'nested-alpha', 'zebra']);
});

test('only .svg files make the list', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);
  project.writeIcon('nested/readme.txt', 'not an icon');

  assert.deepEqual(collect(project).ids, ['icon']);
});

test('several folders merge into one list', (t) => {
  const project = createProject(t);

  project.writeIcon('first.svg', ICON_WITH_VIEW_BOX);
  project.writeExtraIcon('second.svg', ICON_WITH_VIEW_BOX);

  const { ids } = collect(project, [project.iconsFolder, project.extraIconsFolder]);

  assert.deepEqual(ids, ['first', 'second']);
});

test('an id collision warns and skips the second file', (t) => {
  const project = createProject(t);

  project.writeIcon('close.svg', ICON_WITH_VIEW_BOX);
  project.writeExtraIcon('close.svg', ICON_WITH_VIEW_BOX);

  const { ids, warnings, icons } = collect(project, [
    project.iconsFolder,
    project.extraIconsFolder
  ]);

  assert.deepEqual(ids, ['close']);
  assert.equal(icons[0].absolutePath, join(project.iconsFolder, 'close.svg'));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /close/);
});

test('among sibling subfolders the collision is won by the alphabetically first path', (t) => {
  const project = createProject(t);

  // Written in reverse order on purpose: neither the creation order nor the order
  // readdirSync happens to return may decide the winner.
  project.writeIcon('b/close.svg', ICON_WITH_VIEW_BOX);
  project.writeIcon('a/close.svg', ICON_WITH_VIEW_BOX);

  const { ids, warnings, icons } = collect(project, [project.iconsFolder], 'icon-[name]');

  assert.deepEqual(ids, ['icon-close']);
  assert.equal(icons[0].absolutePath, join(project.iconsFolder, 'a', 'close.svg'));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /close/);
});

test('a file at the root wins a collision against one in a subfolder', (t) => {
  const project = createProject(t);

  project.writeIcon('ui/close.svg', ICON_WITH_VIEW_BOX);
  project.writeIcon('close.svg', ICON_WITH_VIEW_BOX);

  const { icons } = collect(project, [project.iconsFolder], 'icon-[name]');

  assert.equal(icons[0].absolutePath, join(project.iconsFolder, 'close.svg'));
});

test('characters unsafe for XML get replaced in the file name', (t) => {
  const project = createProject(t);

  project.writeIcon('arrow left.svg', ICON_WITH_VIEW_BOX);

  assert.deepEqual(collect(project).ids, ['arrow-left']);
});

test('listFolders returns the folder and all of its subfolders', (t) => {
  const project = createProject(t);

  project.writeIcon('nested/deep/icon.svg', ICON_WITH_VIEW_BOX);

  const folders = listFolders(project.iconsFolder);

  assert.deepEqual(folders.sort(), [
    project.iconsFolder,
    join(project.iconsFolder, 'nested'),
    join(project.iconsFolder, 'nested', 'deep')
  ]);
});
