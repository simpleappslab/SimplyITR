/* Seven palettes times two modes is fourteen combinations, too many to check by
   eye. Every pair that carries text is asserted here, so a new palette is a seed
   plus a passing run rather than an audit. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Themes = require('../public/themes.js');

const PAIRS = [
  ['primary ink on the ground',   'ink-primary',    'surface-sunken', 4.5],
  ['primary ink on a card',       'ink-primary',    'surface-base',   4.5],
  ['secondary ink on a card',     'ink-secondary',  'surface-base',   4.5],
  ['secondary ink on an inset',   'ink-secondary',  'surface-inset',  4.5],
  ['muted ink on a card',         'ink-muted',      'surface-base',   4.5],
  ['muted ink on an inset',       'ink-muted',      'surface-inset',  4.5],
  ['muted ink on the ground',     'ink-muted',      'surface-sunken', 4.5],
  ['accent against a card',       'accent',         'surface-base',   3],
  ['label on a solid accent',     'accent-ink',     'accent',         4.5],
  ['positive label on its wash',  'positive-ink',   'positive-wash',  4.5],
  ['caution label on its wash',   'caution-ink',    'caution-wash',   4.5],
  ['critical label on its wash',  'critical-ink',   'critical-wash',  4.5],
  ['next-stage label on its wash','chev-next-ink',  'accent-wash',    4.5],
  ['later-stage label on inset',  'chev-later-ink', 'surface-inset',  4.5],
  ['a border against its card',   'border-default', 'surface-base',   1.25],
];

for (const id of Themes.ORDER){
  for (const mode of ['light','dark']){
    test(`${Themes.THEMES[id].name}, ${mode}`, () => {
      const t = Themes.expand(Themes.THEMES[id], mode);
      for (const [what, fg, bg, want] of PAIRS){
        const got = Themes.ratio(t[fg], t[bg]);
        assert.ok(got >= want,
          `${what}: ${t[fg]} on ${t[bg]} is ${got.toFixed(2)}:1, needs ${want}:1`);
      }
    });
  }
}

test('every palette offers both modes and a name', () => {
  for (const id of Themes.ORDER){
    const th = Themes.THEMES[id];
    assert.ok(th.name && th.blurb, `${id} is missing its name or blurb`);
    assert.ok(th.light && th.dark, `${id} is missing a mode`);
  }
});
