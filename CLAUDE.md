# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```
npm run build   # tsc -> dist
npm test        # build + node --test over an explicit file list
npm run demo    # build + rebuild the GitHub Pages demo in docs/
npm pack --dry-run           # inspect the tarball before publishing
docker compose run --rm node18   # run the tests on the minimum supported Node
```

A single test: `node --test --test-name-pattern "part of the name" test/generator.test.js`
(after `npm run build` — the tests import from the built `dist/`, not from the sources).

There is no test runner in devDependencies; the built-in `node:test` is used. The `test/` folder
is deliberately plain JavaScript: `node --test` over `.ts` requires Node 22.18+, and the tests
have to run on the minimum supported version.

**Test files are listed explicitly in the `test` script, without a glob.** Glob support landed in
`node --test` only in Node 21, and the script must work on 18. Adding a test file means adding it
to the script too.

`@types/node` is pinned to `^18` on purpose: the types must describe the minimum supported
version, otherwise `tsc` silently accepts an API that Node 18 does not have.

## Architecture

Pure modules with no filesystem access, a generator facade on top of them, thin adapters around
that. The boundary is drawn so that the package has neither `dependencies` nor `peerDependencies`.

- [src/svg.ts](src/svg.ts) — string-based parsing of a single icon and `id` isolation. Pure functions.
- [src/scan.ts](src/scan.ts) — recursive folder traversal, the `symbolId` template, collision
  resolution, and enumerating subfolders for watching.
- [src/build.ts](src/build.ts) — the text of every generated file: sprite, types module, demo page.
  Knows nothing about the filesystem.
- [src/generator.ts](src/generator.ts) — the facade: path resolution, write-if-changed, watching.
  Zero bundler imports.
- [src/vite.ts](src/vite.ts) — the Vite adapter. Declares Vite's structural types itself instead of
  importing `vite`.
- [src/webpack.ts](src/webpack.ts) — the webpack adapter, class `SvgSpritePlugin`. Structural types
  as well.
- [src/cli.ts](src/cli.ts) — the CLI, the `bin` entry point. Hand-written argument parser.

The mark has exactly one source, [docs/logo.svg](docs/logo.svg): the page header links to it, so
does the favicon, and `docs/logo.png` is rasterised from it by hand. Neither file is generated —
the build only writes `index.html` and the sprites. The PNG exists because the README needs
a raster: npm rewrites relative image paths onto `raw.githubusercontent.com`, which serves `.svg`
as `text/plain`, and an `<img>` pointing at one shows nothing on the package page. Redraw the SVG,
and the PNG has to be re-rasterised with it.

Outside the published package: [demo/icons](demo/icons) holds the icon set for the demo,
[scripts/build-demo.mjs](scripts/build-demo.mjs) builds three sprites from it through the package's
own API and inlines them into [scripts/demo-template.html](scripts/demo-template.html), and the
result lands in `docs/` for GitHub Pages. None of it ships to npm — `files` covers only `dist`
and `src`. The demo icons deliberately keep `fill`/`stroke` on the root `<svg>`, the way real icon
sets ship them, so the page also proves the carried-attribute whitelist works. One thing the demo
learned the hard way: the inlined sprites sit in a zero-sized container rather than a `hidden` one,
because `display: none` stops the browser from resolving gradients referenced through `<use>`.

### Key decisions

- **A closure instead of a class.** `createSpriteGenerator` resolves `iconsFolders`/`spriteFile`
  once, and every helper is declared inside it and reaches them through the closure. New logic goes
  there, not into module scope.
- **Pure modules are kept away from the filesystem on purpose.** `svg.ts`, `scan.ts` (apart from
  reading a directory) and `build.ts` are tested without temporary projects. Logic that can be
  expressed as "string → string" belongs there rather than in the generator.
- **The guard against endless regeneration is the most fragile part.** Writing the sprite triggers
  a watcher event of its own, so the loop is broken at two levels: `isIconFile()` rejects anything
  outside `iconsFolders` as well as every generated file (`generatedFiles` — sprite, types, demo),
  and `generate()` compares the new content against what was written and returns `false` when
  nothing changed. Only a `true` makes an adapter send `full-reload`. Any change here calls for
  running the tests on `isIconFile` and on a repeated `generate()`.
- **Core, adapters and CLI share one options type.** `SvgSpritePluginOptions` and
  `SvgSpriteWebpackPluginOptions` are aliases of `SpriteOptions`; the adapters add no fields.
  The `watch` flag lives in the core: there it suppresses `generator.watch()`, in the adapters it
  cancels the subscription to the bundler's watcher. A new option goes into `SpriteOptions`, or the
  sets drift apart.
- **In the adapters, watching is done by the bundler's watcher, not by `generator.watch()`.**
  In Vite that is `server.watcher`, in webpack `contextDependencies`. Otherwise one folder ends up
  with two watchers and `server.watch` / `watchOptions` get ignored. `generator.watch()` exists for
  Next.js and the CLI, which have no watcher of their own.
- **One watcher per subfolder, not `fs.watch(recursive: true)`.** Recursive `fs.watch` only works
  on Linux from Node 20 on, and the floor here is 18. The watcher set is resynced after every
  rebuild, so a subfolder created on the fly gets watched too. An event on a non-`.svg` path wakes
  a rebuild only when it is not an existing file — that is how folders appearing and disappearing
  are caught.
- **Watchers are shared per set of paths** through the module-level `activeWatchEntries` map.
  Next.js loads `next.config.mjs` several times within one process; without this, every repeated
  `watch()` would set up another `fs.watch`. Subscribers are counted, and `close()` is idempotent.
- **`watcher.unref()`** — the watcher must not keep the process alive, or a stray `watch()` during
  a build would stop it from finishing. Because of that, the CLI's `--watch` mode is held open by
  a separate `setInterval`.
- **A 50 ms debounce** — editors write a file in several operations, and `fs.watch` emits `rename`
  followed by `change`.
- **Folder existence is checked on call, not when the generator is created.** The folder may appear
  later. A missing folder is not an error: `onWarn` and return. If at least one folder in the set
  exists, the build runs over it.
- **Deterministic order.** `collectIcons` sorts by `symbolId` — otherwise the sprite shifts between
  machines and breaks the content comparison. The comparison is character-by-character rather than
  `localeCompare`, which depends on the locale.
- **The traversal in `walk` is deterministic too, and sorting the result is not enough.**
  `readdirSync` returns entries in filesystem order: sorted on NTFS, hashed on ext4. Traversal
  order decides which file wins a `symbolId` collision, and the loser is dropped before the sort
  ever runs — hence entries are sorted before traversal, and subfolders are pushed onto the stack
  in reverse so `pop()` reaches them alphabetically. The rule, fixed in the README and the tests:
  `iconsDirectory` folders in the order listed, files before subfolders within a folder,
  subfolders alphabetically.
- **The shared-watcher key is joined with NUL.** It has to be written as the escape sequence
  `'\u0000'`, otherwise the control character lands in the source verbatim and tools start treating
  the file as binary.
- **SVG parsing is string-based, without a DOM parser.** A deliberate limitation, documented in
  the README.
- **From the root `<svg>` the symbol inherits `viewBox` plus a whitelist of presentation
  attributes** (`CARRIED_ATTRIBUTES` in [src/svg.ts](src/svg.ts)). Without it, sets that keep
  `fill="none" stroke="currentColor"` on the root tag — Lucide, Feather, Tabler — turn into black
  silhouettes, and open paths such as a cross or a magnifier vanish entirely. The whitelist is not
  an oversight waiting to be widened: `width`/`height` define a symbol's own viewport and would
  break `<use>` scaling, `class`/`style` pull the page's stylesheet into the sprite.
- **Those carried attributes pass through the transformations together with the content**, as one
  string in `buildSymbol` with the closing bracket inside it. A `url(#…)` reference can sit on the
  root tag while the id it names is declared in the content; isolating the halves separately would
  rename the declaration and leave the reference pointing at nothing.
- **`id` isolation only rewrites `id`s declared in the same icon.** References to unknown `id`s are
  left alone, or references to elements outside the sprite would break.
- **Classes are isolated by the same rule — `isolateClasses`.** CSS inside a `<symbol>` is not
  scoped by the document: rules from a `<style>` block apply to the whole sprite, and Illustrator
  gives every icon `.st0`, so without a prefix the last rule wins and every icon comes out in one
  color (verified in a browser). Only classes with a rule in the icon's own `<style>` are renamed;
  a class without a rule is a hook for the page's stylesheet. The class-name regex requires a letter
  after the dot, otherwise `stroke-width:.5` would be read as a selector.
- **`currentColor` is off by default.** The replacement destroys multi-color icons. `none`,
  `url(...)` and `stop-color` are left alone — otherwise outlined icons would be filled solid and
  gradients would vanish or collapse. In the character set before `fill`/`stroke` in CSS a quote is
  mandatory: that is where the value of `style="fill:…"` begins, and without it the first
  declaration is never found.
- **The types file is a normal `.ts`, not a `.d.ts`.** A declaration without an implementation would
  need a separate runtime module; one file yields both `IconName` and the `iconNames` array.
- **The file format follows the extension — `isTypeScriptFile()`.** `.ts` and `.mts` get TypeScript,
  everything else plain ESM with the list of names and no type: `as const` and `export type` would
  not run in a `.js` file. A companion `.d.ts` for the JS variant is deliberately **not** generated:
  in a project without TypeScript there is nowhere to apply the type, and an extra generated file
  would have to be explained and gitignored. One `typesFilePath` means exactly one output file.
- **The CLI has its own argument parser.** `util.parseArgs` arrived in Node 18.3, and the floor
  is 18.0.

## Publishing

- Package name `svg-sprite-kit`, unscoped. The `bin` command carries the same name — deliberately
  not `svg-sprite`, which belongs to an unrelated popular package.
- ESM-only, `exports` without `main`. `types` comes first in every block, otherwise TypeScript
  silently fails to find the types.
- `files: ["dist", "src"]`. `src` is in the tarball on purpose: without it `declarationMap` is
  useless and "Go to Definition" lands on a missing file.
- No `publishConfig` is needed — unscoped packages are public by default. The field would only come
  back if the name became `@scope/…` again.
- **The build hangs off `prepack`, not `prepublishOnly`.** `prepublishOnly` does not fire on
  `npm pack`, so with it the tarball check ran against a stale (or missing) `dist/` and silently
  produced a tarball without code. `prepare` does not fit either: it also runs on `npm ci`, and in
  the [Dockerfile](Dockerfile) dependencies are installed before `src/` is copied, so the build
  would fail.
- Do not add paths to `exports` for files that are not built — that breaks resolution for consumers.
  A new entry point is added together with its source, not ahead of it.
- `bin` points at `./dist/cli.js`. The shebang lives in [src/cli.ts](src/cli.ts) — `tsc` carries it
  into the output. npm sets the execute bit on install.
- `engines: >=18.0.0`. A deliberate trade-off: `require()` of an ESM module works only on
  20.19/22.12, so on Node 18 the package can only be pulled into ESM configs. The limitation is
  documented in the README — when editing `engines`, edit that too.
- `repository` points at `AlexDyatlov/svg-sprite-kit`. It is not decoration: `npm publish
  --provenance` fails without it, and npm rewrites relative paths in the README against it — which
  is what the planned `docs/media/demo.gif` depends on.

## TypeScript constraints

- `module`/`moduleResolution: nodenext` — which is why relative imports carry the `.js` extension:
  `from './generator.js'`.
- `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` are on. `any` is not used, and
  `paths` are not used (tsc does not rewrite them in the output).
- **The hooks in [src/vite.ts](src/vite.ts) and [src/webpack.ts](src/webpack.ts) are declared as
  methods, not as arrow properties.** TypeScript compares method parameters bivariantly, so these
  narrow structural types stay assignable to the bundlers' real types under `strictFunctionTypes`.
  Rewriting them as arrow properties would break assignability for consumers.
- Neither `vite` nor `webpack` is in devDependencies, so structural assignability is **not checked
  automatically**. When editing the adapters, keep the types minimal — only the members actually
  called. Separately: `contextDependencies` in webpack 5 is a `LazySet`, not a `Set`, which is why
  it is declared as `add(path): unknown` rather than `Set<string>`.

## Language

The whole project is in English, with no exceptions: source comments, JSDoc, warning messages,
CLI text, test names, the content of generated files, the README, CONTRIBUTING and the container
files. Anything added here is written in English too.
