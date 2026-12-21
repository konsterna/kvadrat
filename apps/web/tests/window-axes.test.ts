import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  ANY_COARSE_POINTER_QUERY,
  COARSE_POINTER_QUERY,
  HOVER_QUERY,
  MEDIUM_WINDOW_QUERY,
  NO_HOVER_QUERY,
  SMALL_WINDOW_QUERY,
  VERY_SMALL_WINDOW_QUERY,
} from '../src/state/window-axes';

/**
 * The two window axes held apart in the stylesheets themselves
 * (ADR 0039). CSS states its media queries where it stands, so the
 * constants and the modules can drift; this reading is what keeps
 * them one contract: every width block carries layout alone, the
 * finger's rules stand under pointer queries, and hover dress
 * stands only where hover does. A token reading, not a rendering:
 * it proves no rule conflates the axes, and nothing about how any
 * window looks - the browser smoke measures that.
 */

/** One media block as written: its query, and everything inside it. */
type MediaBlock = { readonly file: string; readonly query: string; readonly body: string };

/** One stylesheet of the application, whole. */
type Stylesheet = { readonly file: string; readonly text: string };

/** Every stylesheet the application dresses itself from. */
const stylesheets: readonly Stylesheet[] = readdirSync(
  new URL('../src/app/', import.meta.url),
)
  .filter((name) => name.endsWith('.css'))
  .sort()
  .map((file) => ({
    file,
    text: readFileSync(new URL(`../src/app/${file}`, import.meta.url), 'utf8'),
  }));

/**
 * Where the brace opened at one index closes, counted through the
 * nesting. The stylesheets carry no brace inside a string, so the
 * count is the structure.
 */
const closingBrace = (text: string, at: number, depth: number): number => {
  const character = text.charAt(at);
  const standing = character === '{' ? depth + 1 : character === '}' ? depth - 1 : depth;
  return standing === 0 && character === '}'
    ? at
    : closingBrace(text, at + 1, standing);
};

/** The media blocks of one stylesheet, from one index onward. */
const blocksFrom = (sheet: Stylesheet, from: number): readonly MediaBlock[] => {
  const at = sheet.text.indexOf('@media', from);
  if (at < 0) {
    return [];
  }
  const opens = sheet.text.indexOf('{', at);
  const closes = closingBrace(sheet.text, opens, 0);
  return [
    {
      file: sheet.file,
      query: sheet.text.slice(at + '@media'.length, opens).trim(),
      body: sheet.text.slice(opens + 1, closes),
    },
    ...blocksFrom(sheet, closes + 1),
  ];
};

/** Every media block in the application. */
const blocks: readonly MediaBlock[] = stylesheets.flatMap((sheet) => blocksFrom(sheet, 0));

/** Whether a query reads the window's width, however it is spelled. */
const readsWidth = (query: string): boolean => query.includes('width');

/**
 * The widths a layout may break at: the shared axes, and the
 * content widths two surfaces state for themselves - a header word
 * giving ground, the synth modules re-flowing. A new width is a
 * decision stated here, never a number typed into a module alone.
 */
const LAYOUT_QUERIES: readonly string[] = [
  SMALL_WINDOW_QUERY,
  VERY_SMALL_WINDOW_QUERY,
  MEDIUM_WINDOW_QUERY,
  '(max-width: 56rem)',
  '(width < 78rem)',
  '(width < 62.5rem)',
];

/** The input queries, the whole vocabulary of the hand. */
const INPUT_QUERIES: readonly string[] = [
  COARSE_POINTER_QUERY,
  ANY_COARSE_POINTER_QUERY,
  HOVER_QUERY,
  NO_HOVER_QUERY,
];

/**
 * What belongs to the finger and may never stand in a width block:
 * the 44-pixel target, the touch actions, the safe-area insets
 * (the platform's own numbers, zero where none stand, so they are
 * unconditional), and a pointer or hover reading smuggled beside a
 * width.
 */
const FINGER_TOKENS: readonly string[] = [
  '2.75rem',
  'touch-action',
  'safe-area',
  'pointer:',
  'hover:',
  '-webkit-tap-highlight',
];

describe('the window axes', () => {
  it('states every width from the shared contract, in rem', () => {
    const widths = blocks.filter((block) => readsWidth(block.query));
    expect(widths.length).toBeGreaterThan(10);
    expect(
      widths
        .filter((block) => !LAYOUT_QUERIES.includes(block.query))
        .map((block) => `${block.file}: ${block.query}`),
    ).toEqual([]);
  });

  it('keeps every width block layout alone, no finger rule inside', () => {
    expect(
      blocks
        .filter((block) => readsWidth(block.query))
        .flatMap((block) =>
          FINGER_TOKENS.filter((token) => block.body.includes(token)).map(
            (token) => `${block.file} ${block.query}: ${token}`,
          ),
        ),
    ).toEqual([]);
  });

  it('reads the hand only through the shared input queries', () => {
    const input = blocks.filter(
      (block) => block.query.includes('pointer') || block.query.includes('hover'),
    );
    expect(
      input
        .filter((block) => !INPUT_QUERIES.includes(block.query))
        .map((block) => `${block.file}: ${block.query}`),
    ).toEqual([]);
    // The density stands at every size or it stands nowhere: the
    // coarse blocks carry no width, which the query list above
    // already refuses, and they exist across the surfaces.
    expect(
      new Set(input.filter((block) => block.query === COARSE_POINTER_QUERY).map((b) => b.file))
        .size,
    ).toBeGreaterThan(8);
    expect(input.some((block) => block.query === ANY_COARSE_POINTER_QUERY)).toBe(true);
    expect(input.some((block) => block.query === NO_HOVER_QUERY)).toBe(true);
  });

  it('dresses hover only where hover stands', () => {
    // A hover rule outside its query is a sticky state after a tap,
    // dressed like a selection nobody made.
    const stray = stylesheets.flatMap((sheet) => {
      const hovered = blocksFrom(sheet, 0)
        .filter((block) => block.query === HOVER_QUERY)
        .map((block) => block.body)
        .join('\n');
      const whole = sheet.text.split(':hover').length - 1;
      const kept = hovered.split(':hover').length - 1;
      return whole === kept ? [] : [`${sheet.file}: ${String(whole - kept)} stray`];
    });
    expect(stray).toEqual([]);
  });

  it('holds the script and the stylesheets to the one small window', () => {
    const stated = blocks.filter((block) => block.query === SMALL_WINDOW_QUERY);
    expect(stated.length).toBeGreaterThan(8);
    expect(SMALL_WINDOW_QUERY).toBe('(max-width: 48rem)');
    expect(MEDIUM_WINDOW_QUERY).toBe('(max-width: 72rem)');
  });
});
