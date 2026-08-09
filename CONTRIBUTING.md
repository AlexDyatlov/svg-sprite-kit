# Contributing

## How to contribute

Open an issue or a pull request, it's that easy!

## Development

```
npm run build   # tsc -> dist
npm test        # build + node --test
```

A single test:

```
node --test --test-name-pattern "part of the name" test/generator.test.js
```

Run `npm run build` first — the tests import from the built `dist/`, not from the sources.

Tests have to pass on the minimum supported Node version, while development usually happens on
a newer one. To run them on Node 18:

```
docker compose run --rm node18
```

## Things worth knowing before a pull request

- **The package has no dependencies, and that is the point.** Both bundler adapters describe
  Vite's and webpack's types structurally instead of importing them. A pull request that adds
  a dependency needs a strong reason.
- **Adding a test file means adding it to the `test` script too.** The files are listed there
  explicitly, without a glob: glob support landed in `node --test` only in Node 21, and the script
  has to work on 18.
- **Node 18 is the floor.** `@types/node` is pinned to `^18` on purpose, so that TypeScript rejects
  APIs that the minimum supported version does not have.
- **Logic that can be written as "string → string" belongs in `svg.ts`, `scan.ts` or `build.ts`.**
  Those modules stay away from the filesystem and are tested without temporary projects.
