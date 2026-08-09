import { dirname, join } from 'node:path';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

/**
 * A temporary project with an icons folder. `t.after` removes it, so the tests
 * do not depend on each other and may run in any order.
 */
export function createProject(t) {
  const root = mkdtempSync(join(tmpdir(), 'svg-sprite-'));

  mkdirSync(join(root, 'icons'), { recursive: true });
  mkdirSync(join(root, 'extra-icons'), { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const write = (folder, name, content) => {
    const filePath = join(root, folder, name);

    // The name may contain subfolders: the recursion tests write 'nested/icon.svg'.
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, content);

    return filePath;
  };

  return {
    root,
    iconsFolder: join(root, 'icons'),
    extraIconsFolder: join(root, 'extra-icons'),
    spriteFile: join(root, 'public', 'sprite.svg'),

    writeIcon(name, content) {
      return write('icons', name, content);
    },

    writeExtraIcon(name, content) {
      return write('extra-icons', name, content);
    },

    removeIcon(name) {
      rmSync(join(root, 'icons', name), { force: true });
    },

    readSprite() {
      return readFileSync(join(root, 'public', 'sprite.svg'), 'utf-8');
    },

    read(relativePath) {
      return readFileSync(join(root, relativePath), 'utf-8');
    }
  };
}

export const ICON_WITH_VIEW_BOX =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>';

export const ICON_WITHOUT_VIEW_BOX =
  '<svg xmlns="http://www.w3.org/2000/svg"><circle cx="8" cy="8" r="4"/></svg>';

/**
 * An icon styled through a class — that is how Illustrator exports them.
 * `COLOR` is substituted in the test to produce two conflicting icons.
 */
export const ICON_WITH_CLASS =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
  '<style type="text/css">.st0{fill:COLOR;}</style>' +
  '<circle class="st0" cx="12" cy="12" r="10"/></svg>';

/** An icon with hard-coded colors and an outline — for checking `currentColor`. */
export const ICON_WITH_COLORS =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
  '<path fill="#333333" d="M0 0h24v24H0z"/>' +
  '<path fill="none" stroke="#000000" d="M4 12h16"/></svg>';

/** An icon with an internal `id` and a reference to it — for checking isolation. */
export const ICON_WITH_INNER_ID =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
  '<linearGradient id="grad"><stop offset="0"/></linearGradient>' +
  '<path fill="url(#grad)" d="M0 0h24v24H0z"/></svg>';

/** Waits for a condition — file system events arrive asynchronously. */
export async function waitFor(predicate, timeoutMs = 5000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (predicate()) return;

    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  throw new Error('the condition was not met within the allotted time');
}
