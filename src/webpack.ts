import { createSpriteGenerator } from './generator.js';

import type { SpriteGenerator, SpriteOptions } from './generator.js';

/**
 * Structural types instead of `import type { Compiler } from 'webpack'`: the package
 * must not pull webpack into either dependencies or peerDependencies.
 *
 * Every member is declared as a method rather than an arrow property. TypeScript
 * compares method parameters bivariantly, so these narrow types stay assignable
 * to webpack's real types under `strictFunctionTypes`.
 */
export interface WebpackLoggerLike {
  warn(message: string): void;
}

/**
 * The set of paths webpack watches in watch mode. Described through `add` rather
 * than as a `Set`: in webpack 5 this is a `LazySet`, which does not extend `Set`.
 */
export interface WebpackPathSetLike {
  add(path: string): unknown;
}

export interface WebpackCompilationLike {
  contextDependencies: WebpackPathSetLike;
}

export interface WebpackHookLike<TArguments extends readonly unknown[]> {
  tap(name: string, callback: (...args: TArguments) => void): unknown;
}

export interface WebpackCompilerLike {
  hooks: {
    beforeCompile: WebpackHookLike<[]>;
    afterCompile: WebpackHookLike<[WebpackCompilationLike]>;
  };
  getInfrastructureLogger(name: string): WebpackLoggerLike;
}

/**
 * The adapter's options are the core's options: one and the same object works for
 * `SvgSpritePlugin`, for `svgSprite()` from the Vite adapter, and for
 * `createSpriteGenerator()`.
 */
export type SvgSpriteWebpackPluginOptions = SpriteOptions;

const PLUGIN_NAME = 'SvgSpritePlugin';

export class SvgSpritePlugin {
  readonly #generator: SpriteGenerator;
  readonly #watchIcons: boolean;

  #logger: WebpackLoggerLike | undefined;

  constructor(options: SvgSpriteWebpackPluginOptions) {
    // Here `watch` suppresses registering the folders in contextDependencies. The
    // option is passed to the core as well, in case the same object also creates
    // a generator for Next.js.
    this.#watchIcons = options.watch ?? true;

    this.#generator = createSpriteGenerator({
      ...options,
      onWarn: (message: string): void => {
        if (options.onWarn !== undefined) {
          options.onWarn(message);

          return;
        }

        const prefixed = `[svg-sprite-kit] ${message}`;

        if (this.#logger === undefined) console.warn(prefixed);
        else this.#logger.warn(prefixed);
      }
    });
  }

  apply(compiler: WebpackCompilerLike): void {
    this.#logger = compiler.getInfrastructureLogger(PLUGIN_NAME);

    compiler.hooks.beforeCompile.tap(PLUGIN_NAME, () => {
      this.#generator.generate();
    });

    if (!this.#watchIcons) return;

    // Watching is done by webpack's own watcher rather than generator.watch(): that
    // way the plugin does not set up a second watcher and honors the watchOptions
    // settings. A folder in contextDependencies makes webpack restart the build when
    // an icon changes, and beforeCompile then rebuilds the sprite.
    compiler.hooks.afterCompile.tap(PLUGIN_NAME, (compilation: WebpackCompilationLike) => {
      for (const folder of this.#generator.iconsFolders) {
        compilation.contextDependencies.add(folder);
      }
    });
  }
}
