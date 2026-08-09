import { basename, dirname, join, relative } from 'node:path';
import { readdirSync } from 'node:fs';

export interface IconFile {
  /** Absolute path to the icon file. */
  readonly absolutePath: string;
  /** The resulting `id` of the symbol in the sprite. */
  readonly symbolId: string;
}

/** `[dir]` is empty for files at the root, so a flat set yields just the file name. */
export const DEFAULT_SYMBOL_ID_TEMPLATE = '[dir]-[name]';

/** Characters that would break an XML attribute or an `#id` reference. */
const UNSAFE_ID_CHARS = /["'<>&#\s/\\]+/g;

/**
 * Collects icons from the given folders in a deterministic order.
 *
 * The folders must exist: the caller checks for that, because a missing folder
 * is a warning rather than an error.
 */
export function collectIcons(
  iconsFolders: readonly string[],
  symbolIdTemplate: string,
  warn: (message: string) => void
): IconFile[] {
  const bySymbolId = new Map<string, IconFile>();

  for (const folder of iconsFolders) {
    for (const absolutePath of listSvgFiles(folder)) {
      const symbolId = buildSymbolId(symbolIdTemplate, folder, absolutePath);

      if (symbolId === '') {
        warn(`symbol id came out empty, file skipped: ${absolutePath}`);

        continue;
      }

      const existing = bySymbolId.get(symbolId);

      if (existing !== undefined) {
        warn(
          `id "${symbolId}" is already taken by ${existing.absolutePath}, skipped: ${absolutePath}`
        );

        continue;
      }

      bySymbolId.set(symbolId, { absolutePath, symbolId });
    }
  }

  // Sort by id: the file system traversal order differs between machines, while the
  // sprite has to match byte for byte — the content comparison relies on that.
  return [...bySymbolId.values()].sort(compareBySymbolId);
}

/**
 * A folder together with all of its subfolders.
 *
 * Needed for watching: `fs.watch` with `recursive: true` only works on Linux from
 * Node 20 on, so a separate watcher is set up for each folder.
 */
export function listFolders(folder: string): string[] {
  const folders: string[] = [];

  walk(folder, (entryPath, isDirectory) => {
    if (isDirectory) folders.push(entryPath);
  });

  return [folder, ...folders];
}

function listSvgFiles(folder: string): string[] {
  const files: string[] = [];

  walk(folder, (entryPath, isDirectory) => {
    if (!isDirectory && entryPath.endsWith('.svg')) files.push(entryPath);
  });

  return files;
}

/**
 * The recursive traversal is written by hand: the `recursive` flag of `readdirSync`
 * only arrived in Node 18.17, and the minimum supported version is 18.0.
 *
 * Entries are sorted and subfolders are pushed in reverse, so that `pop()` reaches
 * them alphabetically. Both steps are required for determinism: `readdirSync` returns
 * entries in filesystem order — sorted on NTFS, hashed on ext4 — and the traversal
 * order decides which file wins an id collision. Sorting the result of `collectIcons`
 * does not cover that: by then the loser has already been dropped.
 */
function walk(folder: string, visit: (entryPath: string, isDirectory: boolean) => void): void {
  const stack: string[] = [folder];

  while (stack.length > 0) {
    const current = stack.pop();

    if (current === undefined) break;

    const entries = readdirSync(current, { withFileTypes: true }).sort((first, second) =>
      compareStrings(first.name, second.name)
    );
    const subfolders: string[] = [];

    for (const entry of entries) {
      const entryPath = join(current, entry.name);

      if (entry.isDirectory()) {
        subfolders.push(entryPath);
        visit(entryPath, true);
      } else if (entry.isFile()) {
        visit(entryPath, false);
      }
    }

    for (const subfolder of subfolders.reverse()) stack.push(subfolder);
  }
}

function buildSymbolId(template: string, folder: string, absolutePath: string): string {
  const relativePath = relative(folder, absolutePath);
  const name = basename(relativePath, '.svg');
  const folderPath = dirname(relativePath);
  // Both kinds of separator: `path.relative` yields `\` on Windows and `/` elsewhere.
  const dir = folderPath === '.' ? '' : folderPath.split(/[\\/]/).join('-');

  return normalizeId(template.replace(/\[dir\]/g, dir).replace(/\[name\]/g, name));
}

/**
 * Unsafe characters become a hyphen, repeats collapse, and the edges are trimmed.
 * Trimming the edges also removes the dangling hyphen for files at the root, where
 * the `[dir]-[name]` template would otherwise produce `-icon`.
 */
function normalizeId(rawId: string): string {
  return rawId
    .replace(UNSAFE_ID_CHARS, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Character-by-character rather than `localeCompare`: that one depends on the locale. */
function compareStrings(first: string, second: string): number {
  if (first < second) return -1;

  return first > second ? 1 : 0;
}

function compareBySymbolId(first: IconFile, second: IconFile): number {
  return compareStrings(first.symbolId, second.symbolId);
}
