import { createSpriteGenerator } from './generator.js';

import type { SpriteOptions } from './generator.js';

/**
 * Structural types instead of `import type { Plugin } from 'vite'`: the package
 * must not pull vite into either dependencies or peerDependencies.
 *
 * Every hook is declared as a method rather than an arrow property. TypeScript
 * compares method parameters bivariantly, so these narrow types stay assignable
 * to vite's real types under `strictFunctionTypes`.
 */
export interface ViteLoggerLike {
  warn(message: string): void;
}

export interface ViteResolvedConfigLike {
  logger: ViteLoggerLike;
}

export interface ViteFileWatcherLike {
  add(paths: string): unknown;
  on(event: 'add' | 'change' | 'unlink', listener: (path: string) => void): unknown;
}

export interface ViteWebSocketLike {
  send(payload: { type: 'full-reload' }): void;
}

export interface ViteDevServerLike {
  watcher: ViteFileWatcherLike;
  ws: ViteWebSocketLike;
}

export interface VitePluginLike {
  name: string;
  configResolved?(config: ViteResolvedConfigLike): void;
  buildStart?(): void;
  configureServer?(server: ViteDevServerLike): void;
}

/**
 * The adapter's options are the core's options: one and the same object works
 * for both `svgSprite()` and `createSpriteGenerator()`.
 */
export type SvgSpritePluginOptions = SpriteOptions;

export function svgSprite(options: SvgSpritePluginOptions): VitePluginLike {
  // Here `watch` suppresses the subscription to vite's watcher. The option is passed
  // to the core as well, in case the same object also creates a generator for Next.js.
  const watchIcons = options.watch ?? true;

  let logger: ViteLoggerLike | undefined;

  const generator = createSpriteGenerator({
    ...options,
    onWarn: (message: string): void => {
      if (options.onWarn !== undefined) {
        options.onWarn(message);

        return;
      }

      const prefixed = `[svg-sprite-kit] ${message}`;

      if (logger === undefined) console.warn(prefixed);
      else logger.warn(prefixed);
    }
  });

  return {
    name: 'svg-sprite-kit',

    configResolved(config: ViteResolvedConfigLike): void {
      logger = config.logger;
    },

    buildStart(): void {
      generator.generate();
    },

    // Watching is done by vite's own watcher rather than generator.watch(): that way
    // the plugin does not set up a second watcher and honors the server.watch settings.
    configureServer(server: ViteDevServerLike): void {
      if (!watchIcons) return;

      for (const folder of generator.iconsFolders) server.watcher.add(folder);

      const handleIconChange = (filePath: string): void => {
        if (!generator.isIconFile(filePath)) return;
        if (generator.generate()) server.ws.send({ type: 'full-reload' });
      };

      server.watcher.on('add', handleIconChange);
      server.watcher.on('change', handleIconChange);
      server.watcher.on('unlink', handleIconChange);
    }
  };
}
