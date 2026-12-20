import { barTicks } from '@kvadrat/domain/music';
import type { Project } from '@kvadrat/domain/project';
import { createProject } from '@kvadrat/domain/project';
import { resolveTimeline, songTicks, timelineEventStart } from '@kvadrat/domain/timeline';
import * as E from 'fp-ts/lib/Either.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { ParseResult } from '../src/json-errors.ts';
import { parseJsonSongBytes, parseJsonSongText, parseJsonSongValue } from '../src/json-song.ts';
import { parseJsonDocument } from '../src/json-syntax.ts';
import type { SongError } from '../src/song-errors.ts';
import { renderSongErrors } from '../src/song-errors.ts';
import { rightOf } from './notation-fixtures.ts';
import { fixtureBytes, songWith, TEST_CATALOG } from './song-fixtures.ts';

/**
 * What anything accepted must satisfy, checked independently of the
 * parser: the domain revalidates it, placements are unique, inside their
 * clip and the song, and non-overlapping on a track, and the timeline is
 * sorted and inside the song. What anything refused must satisfy: at
 * least one renderable error, and never `domain-rejected`, because that
 * variant is the parser reporting its own bug.
 */
const judged = (result: ParseResult<SongError, Project>): void => {
  if (E.isLeft(result)) {
    expect(result.left.length).toBeGreaterThan(0);
    expect(result.left.every((error) => error.detail.kind !== 'domain-rejected')).toBe(true);
    expect(renderSongErrors(result.left).length).toBeGreaterThan(0);
    return;
  }
  const project = result.right;
  expect(E.isRight(createProject(project))).toBe(true);
  expect(project.tracks).toHaveLength(8);
  expect(project.presets).toHaveLength(256);
  expect(new Set(project.placements.map((p) => p.id)).size).toBe(project.placements.length);
  const bar = barTicks(project.timeSignature);
  project.placements.forEach((placement) => {
    const clip = project.clips.find((candidate) => candidate.id === placement.clip);
    expect(clip).toBeDefined();
    expect(placement.offset + placement.length).toBeLessThanOrEqual((clip?.bars ?? 0) * bar);
    expect(placement.start).toBeGreaterThanOrEqual(0);
    expect(placement.start + placement.length).toBeLessThanOrEqual(songTicks(project));
    expect(placement.length).toBeGreaterThan(0);
  });
  project.tracks.forEach((track) => {
    const own = project.placements
      .filter((placement) => placement.track === track.index)
      .toSorted((a, b) => a.start - b.start);
    own.forEach((placement, index) => {
      const next = own[index + 1];
      if (next !== undefined) {
        expect(placement.start + placement.length).toBeLessThanOrEqual(next.start);
      }
    });
  });
  const starts = resolveTimeline(project).map(timelineEventStart);
  expect(starts).toEqual([...starts].toSorted((a, b) => a - b));
  starts.forEach((start) => {
    expect(start).toBeLessThan(songTicks(project));
  });
};

describe('fuzzing: arbitrary input never throws and always returns Either', () => {
  it('arbitrary JSON values', async () => {
    await fc.assert(
      fc.property(fc.jsonValue({ maxDepth: 5 }), (value) => {
        judged(parseJsonSongValue(TEST_CATALOG, value));
      }),
      { numRuns: 300, seed: 20261219 },
    );
  }, 30_000);

  it('arbitrary strings and bytes, and JSON-shaped strings', async () => {
    await fc.assert(
      fc.property(
        fc.oneof(
          fc.string({ maxLength: 400 }),
          fc.jsonValue({ maxDepth: 5 }).map((value) => JSON.stringify(value)),
          fc
            .array(
              fc.constantFrom('{', '}', '[', ']', '"tempo"', ':', ',', '120', '"x"', 'null', 'true', '\\', ' '),
              { maxLength: 60 },
            )
            .map((parts) => parts.join('')),
        ),
        (text) => {
          judged(parseJsonSongText(TEST_CATALOG, text));
        },
      ),
      { numRuns: 300, seed: 20261219 },
    );
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: 400 }), (bytes) => {
        judged(parseJsonSongBytes(TEST_CATALOG, bytes));
      }),
      { numRuns: 200, seed: 20261219 },
    );
  }, 30_000);

  it('the syntax scanner agrees with the engine on generated JSON objects', async () => {
    await fc.assert(
      fc.property(
        fc.dictionary(fc.string({ maxLength: 12 }), fc.jsonValue({ maxDepth: 4 }), { maxKeys: 8 }),
        (value) => {
          const text = JSON.stringify(value);
          const parsed = parseJsonDocument(new TextEncoder().encode(text));
          expect(rightOf(parsed)).toEqual(JSON.parse(text));
        },
      ),
      { numRuns: 200, seed: 20261219 },
    );
  }, 30_000);

  it('song-shaped documents with arbitrary fields', async () => {
    const anything = fc.oneof(
      fc.jsonValue({ maxDepth: 3 }),
      fc.constantFrom(120, 1, 'kvadrat', '4/4', '7/8', 100000, -1, 1.5, null, [], {}),
    );
    await fc.assert(
      fc.property(
        fc.dictionary(
          fc.constantFrom(
            'format', 'version', 'title', 'tempo', 'timeSignature', 'key', 'swing', 'drumKit',
            'tracks', 'presets', 'clips', 'sections', 'scenes', 'effects', 'surprise',
          ),
          anything,
          { maxKeys: 15 },
        ),
        (fields) => {
          judged(parseJsonSongValue(TEST_CATALOG, { ...songWith({}), ...fields }));
        },
      ),
      { numRuns: 300, seed: 20261219 },
    );
  }, 30_000);
});

/**
 * A record a mutation can reach into, absent for anything else.
 */
const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : undefined;

/**
 * One mutation of a valid song: a field deleted, replaced, or grown past
 * a limit, a reference broken, notation garbled. Applied to a copy, in
 * the imperative style a test may use.
 */
const mutate = (
  song: Record<string, unknown>,
  mutation: { readonly kind: string; readonly n: number; readonly value: unknown },
): Record<string, unknown> => {
  const cloned: unknown = JSON.parse(JSON.stringify(song));
  const copy = record(cloned) ?? {};
  const keys = Object.keys(copy);
  const key = keys[Math.abs(mutation.n) % Math.max(keys.length, 1)] ?? 'tempo';
  const sections: readonly unknown[] = Array.isArray(copy['sections']) ? copy['sections'] : [];
  const section = record(sections[0]);
  const clips = record(copy['clips']);
  switch (mutation.kind) {
    case 'delete':
      return Object.fromEntries(Object.entries(copy).filter(([name]) => name !== key));
    case 'replace':
      copy[key] = mutation.value;
      break;
    case 'huge-count':
      copy['clips'] = Object.fromEntries(
        Array.from({ length: 250 + (Math.abs(mutation.n) % 40) }, (_, index) => [
          `clip-${String(index)}`,
          { bars: 1, notes: 'C5 1n' },
        ]),
      );
      break;
    case 'repeat-sections':
      copy['sections'] = Array.from(
        { length: 1 + (Math.abs(mutation.n) % 70) },
        () => sections[0],
      );
      break;
    case 'break-reference':
      if (section !== undefined) {
        section['clips'] = { lead: `missing-${String(Math.abs(mutation.n) % 5)}` };
        copy['sections'] = [section, ...sections.slice(1)];
      }
      break;
    case 'garble-notation':
      if (clips !== undefined) {
        const first = Object.keys(clips)[0];
        if (first !== undefined) {
          clips[first] = { bars: 1 + (Math.abs(mutation.n) % 40), notes: mutation.value };
          copy['clips'] = clips;
        }
      }
      break;
    case 'override':
      if (section !== undefined) {
        section['overrides'] = [
          { bar: 1 + (Math.abs(mutation.n) % 70), track: 'lead', clip: mutation.value },
          { bar: 1 + (Math.abs(mutation.n) % 8), track: 'lead', clip: null },
        ];
        copy['sections'] = [section, ...sections.slice(1)];
      }
      break;
    case 'unknown-field':
      copy[`surprise-${String(Math.abs(mutation.n) % 5)}`] = mutation.value;
      break;
    default:
      copy['tempo'] = mutation.n;
  }
  return copy;
};

describe('fuzzing: mutated valid fixtures', () => {
  it('deletions, wrong types, huge counts, and broken references never throw', async () => {
    const fixtures = ['valid/minimal.json', 'valid/neon-commute.json', 'valid/odd-meter.json'].map(
      (file) => {
        const parsed: unknown = JSON.parse(new TextDecoder().decode(fixtureBytes(file)));
        return record(parsed) ?? {};
      },
    );
    const accepted = { count: 0 };
    await fc.assert(
      fc.property(
        fc.constantFrom(...fixtures),
        fc.array(
          fc.record({
            kind: fc.constantFrom(
              'delete', 'replace', 'huge-count', 'repeat-sections', 'break-reference',
              'garble-notation', 'override', 'unknown-field', 'tempo',
            ),
            n: fc.integer({ min: -100000, max: 100000 }),
            value: fc.oneof(
              fc.jsonValue({ maxDepth: 2 }),
              fc.constantFrom('C5 1n', 'melody', null, 120, 'x'.repeat(200)),
            ),
          }),
          { maxLength: 3 },
        ),
        (fixture, mutations) => {
          const song = mutations.reduce(mutate, fixture);
          const result = parseJsonSongValue(TEST_CATALOG, song);
          if (E.isRight(result)) {
            accepted.count += 1;
          }
          judged(result);
          // The same song as text takes the syntax layer too.
          judged(parseJsonSongText(TEST_CATALOG, JSON.stringify(song)));
        },
      ),
      // Fewer runs than the rest: each one imports a whole song twice,
      // once as a value and once as text, and CI time is a budget.
      { numRuns: 120, seed: 20261219 },
    );
    // The generator is not degenerate: unmutated and harmlessly mutated
    // songs are accepted, so the accepted invariants above really ran.
    expect(accepted.count).toBeGreaterThan(0);
  }, 30_000);
});

describe('generated valid arrangements, against a bar-by-bar oracle', () => {
  it('every bar sounds what section 6 says: base, truncation, fill, or gap', async () => {
    await fc.assert(
      fc.property(
        fc.record({
          sectionBars: fc.integer({ min: 1, max: 16 }),
          clipBars: fc.integer({ min: 1, max: 5 }),
          overrideAt: fc.integer({ min: 0, max: 31 }),
          override: fc.constantFrom('none', 'fill', 'null'),
        }),
        ({ sectionBars, clipBars, overrideAt, override }) => {
          const bar = overrideAt % sectionBars;
          const project = rightOf(
            parseJsonSongValue(
              TEST_CATALOG,
              songWith({
                clips: {
                  base: {
                    bars: clipBars,
                    notes: Array.from({ length: clipBars }, () => 'A3 1n').join(' | '),
                  },
                  fill: { bars: 1, notes: 'E5 1n' },
                },
                sections: [
                  {
                    name: 'main',
                    bars: sectionBars,
                    clips: { lead: 'base' },
                    ...(override === 'none'
                      ? {}
                      : {
                          overrides: [
                            {
                              bar: bar + 1,
                              track: 'lead',
                              clip: override === 'fill' ? 'fill' : null,
                            },
                          ],
                        }),
                  },
                ],
              }),
            ),
          );
          // The oracle, written from the specification a bar at a time,
          // in a different shape from the span arithmetic that expanded it.
          Array.from({ length: sectionBars }, (_, index) => index).forEach((index) => {
            const sounding = project.placements.find(
              (p) => p.start <= index * 1920 && index * 1920 < p.start + p.length,
            );
            if (override !== 'none' && index === bar) {
              expect(sounding?.clip).toBe(override === 'fill' ? 'fill' : undefined);
            } else {
              expect(sounding?.clip).toBe('base');
              // The clip position at this bar is the one repetition alone
              // would have reached, override or not: the resume rule.
              expect(((sounding?.offset ?? 0) + index * 1920 - (sounding?.start ?? 0)) / 1920).toBe(
                index % clipBars,
              );
            }
          });
          judged(E.right(project));
        },
      ),
      { numRuns: 200, seed: 20261219 },
    );
  }, 30_000);
});
