#!/usr/bin/env node
import { readFileSync } from 'node:fs';

import { createSpriteGenerator } from './generator.js';

interface CliOptions {
  readonly directories: readonly string[];
  readonly output: string | undefined;
  readonly types: string | undefined;
  readonly demo: string | undefined;
  readonly symbolId: string | undefined;
  readonly isolateIds: boolean;
  readonly isolateClasses: boolean;
  readonly currentColor: boolean;
  readonly watch: boolean;
  readonly help: boolean;
  readonly version: boolean;
}

interface CliError {
  readonly error: string;
}

const HELP = `Bundles SVG icons from a folder into a single SVG sprite file. Zero dependencies,
recursive scanning, id isolation, IconName types. React, Vue, Svelte and Angular —
through Vite, webpack, a CLI, or Next.js without a plugin.

Usage:
  svg-sprite-kit <folder...> --output <file> [options]

Options:
  -o, --output <file>      path to the generated sprite (required)
  -t, --types <file>       generate a module holding the IconName type
                           (an extension other than .ts/.mts — plain JS, no type)
  -d, --demo <file>        generate a demo page listing every icon
      --symbol-id <template>  symbol id template, defaults to [dir]-[name]
      --no-isolate-ids     do not prefix ids inside icons
      --no-isolate-classes do not prefix classes from <style> inside icons
      --current-color      replace hard-coded colors with currentColor
  -w, --watch              watch for changes and rebuild
  -h, --help               show this help
  -v, --version            show the version

Examples:
  svg-sprite-kit ./src/icons -o ./public/sprite.svg
  svg-sprite-kit ./icons ./vendor-icons -o ./public/sprite.svg -t ./src/icons.ts -w
`;

main(process.argv.slice(2));

function main(argv: readonly string[]): void {
  const parsed = parseArgs(argv);

  if ('error' in parsed) {
    fail(parsed.error);

    return;
  }

  if (parsed.help) {
    process.stdout.write(HELP);

    return;
  }

  if (parsed.version) {
    process.stdout.write(`${readVersion()}\n`);

    return;
  }

  if (parsed.directories.length === 0) {
    fail('no icons folder given');

    return;
  }

  if (parsed.output === undefined) {
    fail('no sprite path given, --output is required');

    return;
  }

  const generator = createSpriteGenerator({
    iconsDirectory: parsed.directories,
    spriteFilePath: parsed.output,
    isolateIds: parsed.isolateIds,
    isolateClasses: parsed.isolateClasses,
    currentColor: parsed.currentColor,
    watch: parsed.watch,
    // `exactOptionalPropertyTypes` forbids assigning undefined to an optional field,
    // so the optional paths are spread in only when they are actually set.
    ...(parsed.types === undefined ? {} : { typesFilePath: parsed.types }),
    ...(parsed.demo === undefined ? {} : { demoFilePath: parsed.demo }),
    ...(parsed.symbolId === undefined ? {} : { symbolId: parsed.symbolId })
  });

  generator.generate();

  if (!parsed.watch) return;

  process.stdout.write(`Watching for changes. Press Ctrl+C to stop.\n`);

  const close = generator.watch((changed) => {
    if (changed) process.stdout.write(`Sprite rebuilt: ${generator.spriteFile}\n`);
  });

  // The watcher is marked unref() and does not keep the process alive on its own —
  // builds need that, but in --watch mode the process has to live until it is stopped.
  const keepAlive = setInterval((): void => {}, 1 << 30);

  process.on('SIGINT', () => {
    close();
    clearInterval(keepAlive);
  });
}

function parseArgs(argv: readonly string[]): CliOptions | CliError {
  const directories: string[] = [];

  let output: string | undefined;
  let types: string | undefined;
  let demo: string | undefined;
  let symbolId: string | undefined;
  let isolateIds = true;
  let isolateClasses = true;
  let currentColor = false;
  let watch = false;
  let help = false;
  let version = false;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === undefined) continue;

    if (arg === '-' || !arg.startsWith('-')) {
      directories.push(arg);

      continue;
    }

    // Both spellings are supported: `--output file` and `--output=file`.
    const separatorIndex = arg.indexOf('=');
    const flag = separatorIndex === -1 ? arg : arg.slice(0, separatorIndex);
    const inlineValue = separatorIndex === -1 ? undefined : arg.slice(separatorIndex + 1);
    const takeValue = (): string | undefined => {
      if (inlineValue !== undefined) return inlineValue;

      index += 1;

      return argv[index];
    };

    const missingValue: CliError = { error: `missing value for ${flag}` };

    switch (flag) {
      case '-o':
      case '--output':
        output = takeValue();

        if (output === undefined) return missingValue;

        break;
      case '-t':
      case '--types':
        types = takeValue();

        if (types === undefined) return missingValue;

        break;
      case '-d':
      case '--demo':
        demo = takeValue();

        if (demo === undefined) return missingValue;

        break;
      case '--symbol-id':
        symbolId = takeValue();

        if (symbolId === undefined) return missingValue;

        break;
      case '--no-isolate-ids':
        isolateIds = false;
        break;
      case '--no-isolate-classes':
        isolateClasses = false;
        break;
      case '--current-color':
        currentColor = true;
        break;
      case '-w':
      case '--watch':
        watch = true;
        break;
      case '-h':
      case '--help':
        help = true;
        break;
      case '-v':
      case '--version':
        version = true;
        break;
      default:
        return { error: `unknown argument: ${flag}` };
    }
  }

  return {
    directories,
    output,
    types,
    demo,
    symbolId,
    isolateIds,
    isolateClasses,
    currentColor,
    watch,
    help,
    version
  };
}

function fail(message: string): void {
  process.stderr.write(`svg-sprite-kit: ${message}\n\n${HELP}`);
  process.exitCode = 1;
}

/** The version is read from the manifest next to dist, so the two cannot drift apart. */
function readVersion(): string {
  try {
    const manifest = readFileSync(new URL('../package.json', import.meta.url), 'utf-8');

    // A regular expression instead of JSON.parse: the latter returns `any`,
    // which this project does not use.
    return /"version"\s*:\s*"([^"]+)"/.exec(manifest)?.[1] ?? 'unknown';
  } catch {
    return 'unknown';
  }
}
