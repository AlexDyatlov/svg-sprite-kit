/**
 * SVG parsing is string-based, without a DOM parser: any parser is a dependency,
 * and this package promises to have none. The limitations are documented in the README.
 */

export interface ParsedIcon {
  /** Content between the opening and closing `<svg>`. */
  readonly inner: string;
  /** The root `<svg>` element's `viewBox`, if the attribute is present. */
  readonly viewBox: string | undefined;
  /**
   * Presentation attributes taken off the root `<svg>`, ready to be appended to a tag:
   * each one is preceded by a space, and the whole string is empty when there are none.
   */
  readonly presentation: string;
}

const CLOSING_TAG = '</svg>';

/**
 * Attributes worth moving from the root `<svg>` onto the `<symbol>`. They are all
 * presentation attributes, so the children inherit them exactly as they did from the root.
 * Icon sets commonly keep `fill`, `stroke` and the stroke settings there — Lucide, Feather
 * and Tabler all do — and dropping them turns an outlined icon into a black silhouette.
 *
 * Everything else is deliberately left behind: `width`/`height` define a symbol's own
 * viewport and would break scaling through `<use>`, `class` and `style` drag the page's
 * stylesheet into the sprite, `id` would fight the symbol's own, and `xmlns` means nothing
 * on a symbol.
 */
const CARRIED_ATTRIBUTES = new Set([
  'clip-rule',
  'color',
  'fill',
  'fill-opacity',
  'fill-rule',
  'opacity',
  'stroke',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-opacity',
  'stroke-width',
  'vector-effect'
]);

/** Only double quotes, the same as the `viewBox` pattern below. */
const ATTRIBUTE = /([a-zA-Z-]+)\s*=\s*"([^"]*)"/g;

/** `null` when the content has no root `<svg>`. */
export function parseIcon(content: string): ParsedIcon | null {
  const startTagIndex = content.indexOf('<svg');
  const endTagIndex = content.lastIndexOf(CLOSING_TAG);

  if (startTagIndex === -1 || endTagIndex === -1 || endTagIndex < startTagIndex) return null;

  const openTagEnd = content.indexOf('>', startTagIndex);

  if (openTagEnd === -1 || openTagEnd > endTagIndex) return null;

  const openTag = content.slice(startTagIndex, openTagEnd + 1);

  return {
    inner: content.slice(openTagEnd + 1, endTagIndex),
    viewBox: /viewBox\s*=\s*"([^"]*)"/.exec(openTag)?.[1],
    presentation: carriedAttributes(openTag)
  };
}

/** Keeps the source order, so the result reads like the original tag. */
function carriedAttributes(openTag: string): string {
  let carried = '';

  for (const match of openTag.matchAll(ATTRIBUTE)) {
    const name = match[1];
    const value = match[2];

    if (name === undefined || value === undefined) continue;
    if (!CARRIED_ATTRIBUTES.has(name)) continue;

    carried += ` ${name}="${value}"`;
  }

  return carried;
}

/** A style block inside an icon, together with its content. */
const STYLE_BLOCK = /<style\b[^>]*>([\s\S]*?)<\/style>/g;

/**
 * A class name in a selector. The first character is a letter, `_` or `-`, so a
 * decimal fraction such as `stroke-width:.5` does not match.
 */
const CLASS_SELECTOR = /\.(-?[_a-zA-Z][\w-]*)/g;

/**
 * Prefixes classes declared in this icon's own `<style>`, along with references to them.
 *
 * CSS inside a `<symbol>` is not scoped to that symbol — the rules apply to the whole
 * sprite document. Illustrator gives every icon the same `.st0` name, so without a
 * prefix the last rule wins and every icon ends up painted with the last icon's color.
 *
 * Classes with no rule in the icon itself are left alone: those are hooks for the
 * page's own stylesheet, and renaming them would break it.
 */
export function isolateClasses(inner: string, prefix: string): string {
  const declaredClasses = new Set<string>();

  for (const styleMatch of inner.matchAll(STYLE_BLOCK)) {
    const body = styleMatch[1];

    if (body === undefined) continue;

    for (const classMatch of body.matchAll(CLASS_SELECTOR)) {
      const name = classMatch[1];

      if (name !== undefined) declaredClasses.add(name);
    }
  }

  if (declaredClasses.size === 0) return inner;

  const rename = (name: string): string => `${prefix}-${name}`;

  return inner
    .replace(STYLE_BLOCK, (block: string) =>
      block.replace(CLASS_SELECTOR, (match: string, name: string) =>
        declaredClasses.has(name) ? `.${rename(name)}` : match
      )
    )
    .replace(
      /(\sclass\s*=\s*")([^"]*)(")/g,
      (_match: string, before: string, value: string, after: string) => {
        const renamed = value
          .split(/\s+/)
          .filter((name) => name !== '')
          .map((name) => (declaredClasses.has(name) ? rename(name) : name))
          .join(' ');

        return `${before}${renamed}${after}`;
      }
    );
}

/** Values that must not be replaced: either not a color, or already the desired result. */
const KEPT_COLORS = new Set(['none', 'transparent', 'inherit', 'currentcolor']);

/**
 * Replaces hard-coded colors with `currentColor`, so an icon inherits the text color
 * and can be painted with the plain CSS `color` property.
 *
 * This transformation destroys multi-color icons, which is why it is off by default.
 * `none` is preserved — otherwise outlined icons would be filled solid; so is
 * `url(...)`, otherwise gradients would disappear. `stop-color` is left alone:
 * replacing it would collapse a gradient into a single color.
 */
export function applyCurrentColor(inner: string): string {
  return (
    inner
      // Attributes. `stroke-width` does not match: an `=` must follow the name.
      .replace(
        /(\s(?:fill|stroke)\s*=\s*")([^"]*)(")/g,
        (match: string, before: string, value: string, after: string) =>
          isPaintableColor(value) ? `${before}currentColor${after}` : match
      )
      // CSS declarations — both in a `style` attribute and inside a `<style>` block.
      // The quote in the set of preceding characters is required: an attribute value
      // starts with one, and without it the first declaration in `style="fill:…"`
      // would go unnoticed.
      .replace(
        /(^|[;{\s"'])(fill|stroke)(\s*:\s*)([^;}"']+)/g,
        (
          match: string,
          lead: string,
          property: string,
          colon: string,
          value: string
        ) => (isPaintableColor(value) ? `${lead}${property}${colon}currentColor` : match)
      )
  );
}

function isPaintableColor(value: string): boolean {
  const normalized = value.trim().toLowerCase();

  return normalized !== '' && !KEPT_COLORS.has(normalized) && !normalized.startsWith('url(');
}

/**
 * Prefixes `id`s declared inside an icon, along with every reference to them.
 *
 * In the shared sprite document, identical gradient and mask `id`s coming from
 * different icons collide: the first one wins and the rest lose their fill.
 *
 * Only references whose `id` is declared in this same icon are rewritten.
 * Otherwise references to elements outside the sprite would break.
 */
export function isolateIds(inner: string, prefix: string): string {
  const declaredIds = new Set<string>();

  // The leading whitespace before `id` is required: without it the pattern would
  // also catch `data-id`, `clip-path-id` and other attributes with that ending.
  for (const match of inner.matchAll(/\sid\s*=\s*"([^"]+)"/g)) {
    const id = match[1];

    if (id !== undefined) declaredIds.add(id);
  }

  if (declaredIds.size === 0) return inner;

  const rename = (id: string): string => `${prefix}-${id}`;

  return inner
    .replace(
      /(\sid\s*=\s*")([^"]+)(")/g,
      (match: string, before: string, id: string, after: string) =>
        declaredIds.has(id) ? `${before}${rename(id)}${after}` : match
    )
    .replace(
      /(\s(?:xlink:href|href)\s*=\s*")#([^"]+)(")/g,
      (match: string, before: string, id: string, after: string) =>
        declaredIds.has(id) ? `${before}#${rename(id)}${after}` : match
    )
    .replace(
      /url\((['"]?)#([^'")]+)\1\)/g,
      (match: string, quote: string, id: string) =>
        declaredIds.has(id) ? `url(${quote}#${rename(id)}${quote})` : match
    );
}
