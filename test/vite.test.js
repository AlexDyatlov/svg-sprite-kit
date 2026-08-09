import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { svgSprite } from '../dist/vite.js';

import { ICON_WITH_VIEW_BOX, createProject } from './helpers.js';

/** A minimal ViteDevServer double: only what the plugin actually uses. */
function createFakeServer() {
  const handlers = { add: [], change: [], unlink: [] };

  return {
    watchedPaths: [],
    messages: [],
    handlers,

    get server() {
      return {
        watcher: {
          add: (path) => this.watchedPaths.push(path),
          on: (event, listener) => handlers[event].push(listener)
        },
        ws: { send: (payload) => this.messages.push(payload) }
      };
    },

    emit(event, path) {
      for (const listener of handlers[event]) listener(path);
    }
  };
}

function createPlugin(project, overrides = {}) {
  const warnings = [];
  const plugin = svgSprite({
    root: project.root,
    iconsDirectory: './icons',
    spriteFilePath: './public/sprite.svg',
    onWarn: (message) => warnings.push(message),
    ...overrides
  });

  return { plugin, warnings };
}

test('buildStart builds the sprite', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  const { plugin } = createPlugin(project);

  plugin.buildStart();

  assert.match(project.readSprite(), /<symbol id="icon" viewBox="0 0 24 24">/);
});

test("configureServer subscribes to vite's watcher and sends full-reload", (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  const { plugin } = createPlugin(project);
  const fake = createFakeServer();

  plugin.buildStart();
  plugin.configureServer(fake.server);

  assert.deepEqual(fake.watchedPaths, [project.iconsFolder]);

  project.writeIcon('second.svg', ICON_WITH_VIEW_BOX);
  fake.emit('add', join(project.iconsFolder, 'second.svg'));

  assert.deepEqual(fake.messages, [{ type: 'full-reload' }]);
  assert.match(project.readSprite(), /id="second"/);
});

test('no reload is sent when the sprite did not change', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  const { plugin } = createPlugin(project);
  const fake = createFakeServer();

  plugin.buildStart();
  plugin.configureServer(fake.server);

  // An event fired but the sprite content is unchanged — no regeneration loop starts.
  fake.emit('change', join(project.iconsFolder, 'icon.svg'));

  assert.deepEqual(fake.messages, []);
});

test('events on the sprite itself and on unrelated files are ignored', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  const { plugin } = createPlugin(project);
  const fake = createFakeServer();

  plugin.buildStart();
  plugin.configureServer(fake.server);

  project.writeIcon('second.svg', ICON_WITH_VIEW_BOX);

  fake.emit('change', project.spriteFile);
  fake.emit('change', join(project.root, 'src', 'App.tsx'));

  assert.deepEqual(fake.messages, []);
  assert.doesNotMatch(project.readSprite(), /id="second"/);
});

test("every icons folder is added to vite's watcher", (t) => {
  const project = createProject(t);

  project.writeIcon('first.svg', ICON_WITH_VIEW_BOX);
  project.writeExtraIcon('second.svg', ICON_WITH_VIEW_BOX);

  const { plugin } = createPlugin(project, { iconsDirectory: ['./icons', './extra-icons'] });
  const fake = createFakeServer();

  plugin.buildStart();
  plugin.configureServer(fake.server);

  assert.deepEqual(fake.watchedPaths, [project.iconsFolder, project.extraIconsFolder]);

  project.writeExtraIcon('third.svg', ICON_WITH_VIEW_BOX);
  fake.emit('add', join(project.extraIconsFolder, 'third.svg'));

  assert.deepEqual(fake.messages, [{ type: 'full-reload' }]);
  assert.match(project.readSprite(), /id="third"/);
});

test('watch: false disables the subscription', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  const { plugin } = createPlugin(project, { watch: false });
  const fake = createFakeServer();

  plugin.buildStart();
  plugin.configureServer(fake.server);

  assert.deepEqual(fake.watchedPaths, []);
  assert.deepEqual(fake.handlers.change, []);
});

test("warnings go to vite's logger", (t) => {
  const project = createProject(t);
  const messages = [];

  const plugin = svgSprite({
    root: project.root,
    iconsDirectory: './missing',
    spriteFilePath: './public/sprite.svg'
  });

  plugin.configResolved({ logger: { warn: (message) => messages.push(message) } });
  plugin.buildStart();

  assert.equal(messages.length, 1);
  assert.match(messages[0], /^\[svg-sprite-kit\] /);
  assert.match(messages[0], /not found/);
});
