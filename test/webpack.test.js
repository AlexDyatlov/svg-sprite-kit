import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SvgSpritePlugin } from '../dist/webpack.js';

import { ICON_WITH_VIEW_BOX, createProject } from './helpers.js';

/** A minimal Compiler double: only what the plugin actually uses. */
function createFakeCompiler() {
  const taps = { beforeCompile: [], afterCompile: [] };
  const logs = [];

  const createHook = (name) => ({
    tap: (_pluginName, callback) => taps[name].push(callback)
  });

  return {
    logs,
    taps,

    compiler: {
      hooks: {
        beforeCompile: createHook('beforeCompile'),
        afterCompile: createHook('afterCompile')
      },
      getInfrastructureLogger: () => ({ warn: (message) => logs.push(message) })
    },

    compile() {
      for (const callback of taps.beforeCompile) callback();
    },

    finishCompile() {
      const contextDependencies = new Set();

      for (const callback of taps.afterCompile) callback({ contextDependencies });

      return [...contextDependencies];
    }
  };
}

function createPlugin(project, overrides = {}) {
  return new SvgSpritePlugin({
    root: project.root,
    iconsDirectory: './icons',
    spriteFilePath: './public/sprite.svg',
    ...overrides
  });
}

test('beforeCompile builds the sprite', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  const fake = createFakeCompiler();

  createPlugin(project).apply(fake.compiler);
  fake.compile();

  assert.match(project.readSprite(), /<symbol id="icon" viewBox="0 0 24 24">/);
});

test('afterCompile registers every icons folder in contextDependencies', (t) => {
  const project = createProject(t);

  project.writeIcon('first.svg', ICON_WITH_VIEW_BOX);
  project.writeExtraIcon('second.svg', ICON_WITH_VIEW_BOX);

  const fake = createFakeCompiler();

  createPlugin(project, { iconsDirectory: ['./icons', './extra-icons'] }).apply(fake.compiler);
  fake.compile();

  assert.deepEqual(fake.finishCompile(), [project.iconsFolder, project.extraIconsFolder]);
});

test('watch: false registers no folders but still builds the sprite', (t) => {
  const project = createProject(t);

  project.writeIcon('icon.svg', ICON_WITH_VIEW_BOX);

  const fake = createFakeCompiler();

  createPlugin(project, { watch: false }).apply(fake.compiler);
  fake.compile();

  assert.deepEqual(fake.taps.afterCompile, []);
  assert.match(project.readSprite(), /id="icon"/);
});

test("warnings go to webpack's logger", (t) => {
  const project = createProject(t);
  const fake = createFakeCompiler();

  createPlugin(project, { iconsDirectory: './missing' }).apply(fake.compiler);
  fake.compile();

  assert.equal(fake.logs.length, 1);
  assert.match(fake.logs[0], /^\[svg-sprite-kit\] /);
  assert.match(fake.logs[0], /not found/);
});

test("onWarn from the options overrides webpack's logger", (t) => {
  const project = createProject(t);
  const fake = createFakeCompiler();
  const warnings = [];

  createPlugin(project, {
    iconsDirectory: './missing',
    onWarn: (message) => warnings.push(message)
  }).apply(fake.compiler);

  fake.compile();

  assert.deepEqual(fake.logs, []);
  assert.equal(warnings.length, 1);
});
