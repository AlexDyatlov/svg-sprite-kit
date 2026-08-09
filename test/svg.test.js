import assert from 'node:assert/strict';
import { test } from 'node:test';

import { applyCurrentColor, isolateClasses, isolateIds, parseIcon } from '../dist/svg.js';

test('parseIcon extracts the content and the viewBox', () => {
  const parsed = parseIcon(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0"/></svg>'
  );

  assert.notEqual(parsed, null);
  assert.equal(parsed.inner, '<path d="M0 0"/>');
  assert.equal(parsed.viewBox, '0 0 24 24');
});

test('parseIcon leaves viewBox undefined when the attribute is missing', () => {
  const parsed = parseIcon('<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>');

  assert.equal(parsed.viewBox, undefined);
  assert.equal(parsed.inner, '<circle r="4"/>');
});

test('parseIcon skips the XML prolog and comments before the root tag', () => {
  const parsed = parseIcon(
    '<?xml version="1.0"?>\n<!-- icon -->\n<svg viewBox="0 0 16 16"><g/></svg>\n'
  );

  assert.equal(parsed.viewBox, '0 0 16 16');
  assert.equal(parsed.inner, '<g/>');
});

test('parseIcon carries presentation attributes off the root <svg>', () => {
  const parsed = parseIcon(
    '<svg viewBox="0 0 24 24" fill="none" stroke="#334155" stroke-width="2">' +
      '<path d="M0 0"/></svg>'
  );

  assert.equal(parsed.presentation, ' fill="none" stroke="#334155" stroke-width="2"');
});

test('parseIcon drops root attributes that would misbehave on a symbol', () => {
  const parsed = parseIcon(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" ' +
      'id="icon" class="lucide" fill="none"><path d="M0 0"/></svg>'
  );

  assert.equal(parsed.presentation, ' fill="none"');
});

test('parseIcon leaves presentation empty when the root carries nothing paintable', () => {
  const parsed = parseIcon('<svg viewBox="0 0 24 24"><path d="M0 0"/></svg>');

  assert.equal(parsed.presentation, '');
});

test('parseIcon returns null for a file with no root <svg>', () => {
  assert.equal(parseIcon('just text'), null);
  assert.equal(parseIcon('<div>not an icon</div>'), null);
});

test('isolateIds prefixes the declared ids', () => {
  const isolated = isolateIds('<linearGradient id="a"/><path id="b"/>', 'arrow');

  assert.equal(isolated, '<linearGradient id="arrow-a"/><path id="arrow-b"/>');
});

test('isolateIds rewrites url(#id) references in any quoting', () => {
  const inner = '<linearGradient id="a"/><path fill="url(#a)" stroke="url(\'#a\')"/>';
  const isolated = isolateIds(inner, 'icon');

  assert.match(isolated, /fill="url\(#icon-a\)"/);
  assert.match(isolated, /stroke="url\('#icon-a'\)"/);
});

test('isolateIds rewrites href and xlink:href', () => {
  const inner = '<mask id="m"/><use href="#m"/><use xlink:href="#m"/>';
  const isolated = isolateIds(inner, 'icon');

  assert.match(isolated, /<use href="#icon-m"\/>/);
  assert.match(isolated, /<use xlink:href="#icon-m"\/>/);
});

test('isolateIds leaves references to undeclared ids alone', () => {
  const isolated = isolateIds('<path id="a" fill="url(#external)"/>', 'icon');

  assert.match(isolated, /id="icon-a"/);
  assert.match(isolated, /url\(#external\)/);
});

test('isolateIds does not mistake data-id for id', () => {
  const isolated = isolateIds('<path data-id="a" id="b"/>', 'icon');

  assert.match(isolated, /data-id="a"/);
  assert.match(isolated, /\sid="icon-b"/);
});

test('isolateIds returns the content unchanged when there are no ids', () => {
  const inner = '<path d="M0 0h24"/>';

  assert.equal(isolateIds(inner, 'icon'), inner);
});

test("isolateClasses prefixes classes declared in the icon's own <style>", () => {
  const inner = '<style type="text/css">.st0{fill:#333;}</style><path class="st0" d="M0 0"/>';
  const isolated = isolateClasses(inner, 'menu');

  assert.match(isolated, /\.menu-st0\{fill:#333;\}/);
  assert.match(isolated, /class="menu-st0"/);
});

test('isolateClasses tells identically named classes of different icons apart', () => {
  // Exactly the case that breaks a sprite: Illustrator gives every icon .st0.
  const first = isolateClasses('<style>.st0{fill:red}</style><circle class="st0"/>', 'red');
  const second = isolateClasses('<style>.st0{fill:blue}</style><rect class="st0"/>', 'blue');

  assert.match(first, /\.red-st0\{fill:red\}/);
  assert.match(second, /\.blue-st0\{fill:blue\}/);
});

test('isolateClasses leaves classes with no rule in the icon alone', () => {
  // Such a class is a hook for the page's own styles and must not be renamed.
  const inner = '<style>.st0{fill:#333}</style><path class="st0 external" d="M0 0"/>';

  assert.match(isolateClasses(inner, 'icon'), /class="icon-st0 external"/);
});

test('isolateClasses returns the content as is without a <style> block', () => {
  const inner = '<path class="external" d="M0 0"/>';

  assert.equal(isolateClasses(inner, 'icon'), inner);
});

test('isolateClasses does not mistake a decimal fraction for a class', () => {
  const inner = '<style>.st0{stroke-width:.5}</style><path class="st0"/>';

  assert.match(isolateClasses(inner, 'icon'), /stroke-width:\.5/);
});

test('applyCurrentColor replaces hard-coded colors in attributes', () => {
  const painted = applyCurrentColor('<path fill="#333" stroke="rgb(0,0,0)" d="M0 0"/>');

  assert.match(painted, /fill="currentColor"/);
  assert.match(painted, /stroke="currentColor"/);
});

test('applyCurrentColor preserves none and references', () => {
  const inner = '<path fill="none" stroke="none"/><rect fill="url(#grad)"/>';

  assert.equal(applyCurrentColor(inner), inner);
});

test("applyCurrentColor leaves a gradient's stop-color alone", () => {
  const inner = '<linearGradient><stop stop-color="#f00"/></linearGradient>';

  assert.equal(applyCurrentColor(inner), inner);
});

test('applyCurrentColor handles colors in style and in <style>', () => {
  const painted = applyCurrentColor(
    '<style>.a{fill:#333;stroke-width:2}</style><path style="fill:#0f0;stroke:#00f"/>'
  );

  assert.match(painted, /\.a\{fill:currentColor;stroke-width:2\}/);
  assert.match(painted, /style="fill:currentColor;stroke:currentColor"/);
});

test('applyCurrentColor leaves an already substituted currentColor alone', () => {
  const inner = '<path fill="currentColor"/>';

  assert.equal(applyCurrentColor(inner), inner);
});

test('applyCurrentColor does not mistake stroke-width for stroke', () => {
  const inner = '<path stroke-width="2" stroke-linecap="round"/>';

  assert.equal(applyCurrentColor(inner), inner);
});
