import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  ICON_WITH_CLASS,
  ICON_WITH_INNER_ID,
  ICON_WITH_VIEW_BOX,
  createProject
} from './helpers.js';

const CLI = fileURLToPath(new URL('../dist/cli.js', import.meta.url));

/** Returns stdout, stderr and the exit code without throwing on a non-zero code. */
function runCli(project, args) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], {
      cwd: project.root,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe']
    });

    return { stdout, stderr: '', status: 0 };
  } catch (error) {
    return { stdout: error.stdout ?? '', stderr: error.stderr ?? '', status: error.status };
  }
}

test('builds the sprite from the given folder', (t) => {
  const project = createProject(t);

  project.writeIcon('arrow-left.svg', ICON_WITH_VIEW_BOX);

  const result = runCli(project, ['./icons', '--output', './public/sprite.svg']);

  assert.equal(result.status, 0);
  assert.match(project.readSprite(), /<symbol id="arrow-left" viewBox="0 0 24 24">/);
});

test('accepts short flags and the equals-sign spelling', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  assert.equal(runCli(project, ['./icons', '-o=./public/sprite.svg']).status, 0);
  assert.match(project.readSprite(), /id="icon"/);
});

test('merges several folders', (t) => {
  const project = createProject(t);

  project.writeIcon('first.svg', ICON_WITH_VIEW_BOX);
  project.writeExtraIcon('second.svg', ICON_WITH_VIEW_BOX);

  const result = runCli(project, ['./icons', './extra-icons', '-o', './public/sprite.svg']);

  assert.equal(result.status, 0);

  const sprite = project.readSprite();

  assert.match(sprite, /id="first"/);
  assert.match(sprite, /id="second"/);
});

test('--types and --demo create the companion files', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  const result = runCli(project, [
    './icons',
    '-o',
    './public/sprite.svg',
    '--types',
    './src/icons.ts',
    '--demo',
    './public/icons.html'
  ]);

  assert.equal(result.status, 0);
  assert.match(project.read(join('src', 'icons.ts')), /'icon'/);
  assert.match(project.read(join('public', 'icons.html')), /<use href="sprite\.svg#icon"\/>/);
});

test('--symbol-id changes the id template', (t) => {
  const project = createProject(t);

  project.writeIcon('close.svg', ICON_WITH_VIEW_BOX);

  runCli(project, ['./icons', '-o', './public/sprite.svg', '--symbol-id', 'icon-[name]']);

  assert.match(project.readSprite(), /id="icon-close"/);
});

test('--no-isolate-ids turns off prefixing of internal ids', (t) => {
  const project = createProject(t);

  project.writeIcon('sun.svg', ICON_WITH_INNER_ID);

  runCli(project, ['./icons', '-o', './public/sprite.svg']);
  assert.match(project.readSprite(), /id="sun-grad"/);

  runCli(project, ['./icons', '-o', './public/sprite.svg', '--no-isolate-ids']);
  assert.match(project.readSprite(), /id="grad"/);
});

test('--no-isolate-classes and --current-color work', (t) => {
  const project = createProject(t);

  project.writeIcon('red.svg', ICON_WITH_CLASS.replace('COLOR', '#E00000'));

  runCli(project, ['./icons', '-o', './public/sprite.svg']);
  assert.match(project.readSprite(), /\.red-st0\{/);

  runCli(project, ['./icons', '-o', './public/sprite.svg', '--no-isolate-classes']);
  assert.match(project.readSprite(), /\.st0\{/);

  runCli(project, ['./icons', '-o', './public/sprite.svg', '--current-color']);
  assert.match(project.readSprite(), /fill:currentColor/);
});

test('exits with code 1 and a hint when --output is missing', (t) => {
  const project = createProject(t);
  const result = runCli(project, ['./icons']);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /--output/);
});

test('exits with code 1 when no folders are given', (t) => {
  const project = createProject(t);
  const result = runCli(project, ['-o', './public/sprite.svg']);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /no icons folder/);
});

test('an unknown argument exits with code 1', (t) => {
  const project = createProject(t);
  const result = runCli(project, ['./icons', '-o', './public/sprite.svg', '--unknown']);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /unknown argument: --unknown/);
});

test('an argument without a value exits with code 1', (t) => {
  const project = createProject(t);
  const result = runCli(project, ['./icons', '--output']);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing value for/);
});

test('--help prints the help with code 0', (t) => {
  const project = createProject(t);
  const result = runCli(project, ['--help']);

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage:/);
  assert.match(result.stdout, /--symbol-id/);
});

test('--version prints the package version', (t) => {
  const project = createProject(t);
  const result = runCli(project, ['--version']);

  assert.equal(result.status, 0);
  assert.match(result.stdout, /^\d+\.\d+\.\d+/);
});
