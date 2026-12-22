import { readdirSync, readFileSync } from 'node:fs';

import { createEmptyProject } from '@kvadrat/domain/project';
import { Ajv2020 } from 'ajv/dist/2020.js';
import type { SchemaObject } from 'ajv/dist/2020.js';
import * as E from 'fp-ts/lib/Either.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parseJsonSongValue } from '../src/json-song.ts';
import { songWith, TEST_CATALOG } from './song-fixtures.ts';

/**
 * The public schema and the hand-written parser, executed against each
 * other (ADR 0012). ajv is a development dependency used only here: the
 * parser's errors stay hand-written, and no production code imports a
 * validator. This file is the drift insurance docs/verification.md
 * states as J8 to J10.
 *
 * Two layer placements differ by design, and the propositions below are
 * worded so they stay true rather than claiming layer-for-layer
 * identity. The schema states `formatVersion` as a pattern, where the parser
 * refuses an incompatible version semantically, naming both versions; and the
 * schema's chord-bar pattern stops at 32 slots, where the parser reads
 * any number of valid slots and refuses the count semantically against
 * the meter. Acceptance agrees in both places; the layer and the
 * message are the parser's. That is why the property says "schema
 * accepts implies the parser does not refuse structurally" and "parser
 * accepts implies schema accepts", and never "schema refuses implies
 * the parser refuses structurally".
 */

/**
 * One JSON document as plain data, the shape both judges take.
 */
type Document = Readonly<Record<string, unknown>>;

/**
 * How the parser judged a document. A refusal carrying at least one
 * structural error is structural, even when notation also collected a
 * semantic error beside it; a refusal with no structural error is
 * semantic. Syntax cannot arise here, because every document below is
 * already a value, and an object.
 */
type ParserOutcome = 'accepted' | 'structural' | 'semantic';

/**
 * Whether an unknown value is an object a schema can be read from. The
 * metaschema test below is what establishes that the object really is a
 * draft 2020-12 schema; this guard only narrows the parsed JSON.
 */
const isSchemaObject = (value: unknown): value is SchemaObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A JSON file of this package, read as a shell would read it.
 */
const readJson = (relative: string): unknown =>
  JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8'));

/**
 * The public schema, as published.
 */
const schema = ((): SchemaObject => {
  const parsed = readJson('../schema/kvadrat-song.schema.json');
  if (!isSchemaObject(parsed)) {
    throw new Error('The published schema was not an object');
  }
  return parsed;
})();

/**
 * ajv for draft 2020-12, strict, collecting every error so a failure
 * names all of what moved. Nothing is coerced, defaulted, or removed:
 * the schema's `default` annotations are documentation, and the parser
 * is the only thing that applies defaults.
 *
 * Two strict checks are off, for stated reasons, and both are ajv
 * linting schema style rather than judging documents.
 * `strictRequired` demands that every `required` name a property
 * defined in the same subschema, and this schema's conditionals
 * deliberately state `required` alone -- a drum track must not state
 * `preset`, a non-pulse preset must not state `duty` -- where the
 * property itself is defined once, on the object. `strictTypes`
 * demands a `type` beside every keyword, and the envelope refinements
 * state `properties` in an `allOf` branch whose sibling `$ref` already
 * states `type: object`, as enums and constants state their values
 * without restating their type. Both shapes are valid draft 2020-12
 * (the metaschema test below passes) and the clearer statement;
 * repeating properties and types to please one validator's lint would
 * give each constraint two homes that can drift, which is the defect
 * this file exists to catch. Every other strict check stays on:
 * unknown keywords, numbers, and tuples still fail compilation.
 */
const ajv = new Ajv2020({ strict: true, strictRequired: false, strictTypes: false, allErrors: true });

/**
 * The compiled schema: the structural contract, executed.
 */
const validate = ajv.compile(schema);

/**
 * Whether the schema accepts a document.
 */
const schemaAccepts = (document: unknown): boolean => validate(document);

/**
 * The schema's errors as text, for a failure message that names the rule.
 */
const schemaErrors = (): string => JSON.stringify(validate.errors ?? []);

/**
 * How the parser judged a document, in the terms above.
 */
const parserOutcome = (document: unknown): ParserOutcome => {
  const result = parseJsonSongValue(TEST_CATALOG, document);
  if (E.isRight(result)) {
    return 'accepted';
  }
  return result.left.some((error) => error.layer === 'structural') ? 'structural' : 'semantic';
};

/**
 * An astral-plane character, written as an escape so this file stays
 * plain ASCII: one Unicode code point, two UTF-16 code units. JSON
 * Schema counts string lengths in code points, so a length limit judged
 * with JavaScript's `.length` refuses titles the schema accepts.
 */
const ASTRAL = '\u{1F600}';

/**
 * The fixture names of one directory, in order, so a new fixture is
 * judged by being added and a deleted one is noticed by the counts.
 */
const fixtureNames = (directory: string): readonly string[] =>
  readdirSync(new URL(`../fixtures/json/${directory}/`, import.meta.url))
    .filter((name) => name.endsWith('.json'))
    .toSorted();

describe('the schema itself', () => {
  it('is a valid draft 2020-12 schema, judged against the metaschema', () => {
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(ajv.validateSchema(schema), JSON.stringify(ajv.errors ?? [])).toBe(true);
  });
});

describe('the shared fixtures, through both judges', () => {
  it('holds nineteen fixtures: three valid, nine invalid-schema, seven invalid-semantic', () => {
    expect(fixtureNames('valid')).toHaveLength(3);
    expect(fixtureNames('invalid-schema')).toHaveLength(9);
    expect(fixtureNames('invalid-semantic')).toHaveLength(7);
  });

  fixtureNames('valid').forEach((name) => {
    it(`valid/${name}: the schema and the parser both accept`, () => {
      const document = readJson(`../fixtures/json/valid/${name}`);
      expect(schemaAccepts(document), schemaErrors()).toBe(true);
      expect(parserOutcome(document)).toBe('accepted');
    });
  });

  fixtureNames('invalid-schema').forEach((name) => {
    it(`invalid-schema/${name}: the schema refuses, and so does the parser`, () => {
      const document = readJson(`../fixtures/json/invalid-schema/${name}`);
      expect(schemaAccepts(document)).toBe(false);
      // Any layer, deliberately: unsupported-version is the parser's
      // semantic gate where the schema can only state a constant.
      expect(parserOutcome(document)).not.toBe('accepted');
    });
  });

  fixtureNames('invalid-semantic').forEach((name) => {
    it(`invalid-semantic/${name}: the schema accepts, the parser refuses semantically`, () => {
      const document = readJson(`../fixtures/json/invalid-semantic/${name}`);
      expect(schemaAccepts(document), schemaErrors()).toBe(true);
      expect(parserOutcome(document)).toBe('semantic');
    });
  });

  it('unsupported-version is the one invalid-schema fixture the parser refuses semantically', () => {
    const layers = fixtureNames('invalid-schema').map((name) => [
      name,
      parserOutcome(readJson(`../fixtures/json/invalid-schema/${name}`)),
    ]);
    expect(layers.filter(([, outcome]) => outcome === 'semantic')).toEqual([
      ['unsupported-version.json', 'semantic'],
    ]);
  });
});

describe('single-rule probes', () => {
  /**
   * One probe: a document breaking or meeting one rule, what the schema
   * says, and what the parser says, layer included.
   */
  type Probe = {
    readonly name: string;
    readonly document: Document;
    readonly schema: 'accepts' | 'refuses';
    readonly parser: ParserOutcome;
  };

  const probes: readonly Probe[] = [
    {
      name: 'an editor $schema hint is accepted and ignored',
      document: songWith({ $schema: 'https://example.invalid/kvadrat-song.schema.json' }),
      schema: 'accepts',
      parser: 'accepted',
    },
    {
      name: 'a $schema of exactly 512 code points',
      document: songWith({ $schema: ASTRAL.repeat(512) }),
      schema: 'accepts',
      parser: 'accepted',
    },
    {
      name: 'a $schema of 513 code points',
      document: songWith({ $schema: ASTRAL.repeat(513) }),
      schema: 'refuses',
      parser: 'structural',
    },
    {
      name: 'a $schema that is not a string',
      document: songWith({ $schema: 1 }),
      schema: 'refuses',
      parser: 'structural',
    },
    {
      name: 'a title of exactly 120 astral code points',
      document: songWith({ title: ASTRAL.repeat(120) }),
      schema: 'accepts',
      parser: 'accepted',
    },
    {
      name: 'a title of 121 astral code points',
      document: songWith({ title: ASTRAL.repeat(121) }),
      schema: 'refuses',
      parser: 'structural',
    },
    {
      name: 'a title of 119 letters and one astral character',
      document: songWith({ title: `${'a'.repeat(119)}${ASTRAL}` }),
      schema: 'accepts',
      parser: 'accepted',
    },
    {
      name: 'an empty title',
      document: songWith({ title: '' }),
      schema: 'refuses',
      parser: 'structural',
    },
    {
      name: 'a section name of exactly 60 astral code points',
      document: songWith({
        sections: [{ name: ASTRAL.repeat(60), bars: 4, clips: { lead: 'melody' } }],
      }),
      schema: 'accepts',
      parser: 'accepted',
    },
    {
      name: 'a section name of 61 astral code points',
      document: songWith({
        sections: [{ name: ASTRAL.repeat(61), bars: 4, clips: { lead: 'melody' } }],
      }),
      schema: 'refuses',
      parser: 'structural',
    },
    {
      name: 'a comment of exactly 2000 astral code points',
      document: songWith({ comment: ASTRAL.repeat(2000) }),
      schema: 'accepts',
      parser: 'accepted',
    },
    { name: 'tempo 40', document: songWith({ tempo: 40 }), schema: 'accepts', parser: 'accepted' },
    { name: 'tempo 240', document: songWith({ tempo: 240 }), schema: 'accepts', parser: 'accepted' },
    { name: 'tempo 39', document: songWith({ tempo: 39 }), schema: 'refuses', parser: 'structural' },
    { name: 'tempo 241', document: songWith({ tempo: 241 }), schema: 'refuses', parser: 'structural' },
    {
      name: 'a fractional tempo',
      document: songWith({ tempo: 120.5 }),
      schema: 'refuses',
      parser: 'structural',
    },
    {
      name: 'swing 100',
      document: songWith({ swing: 100 }),
      schema: 'accepts',
      parser: 'accepted',
    },
    {
      name: 'swing 101',
      document: songWith({ swing: 101 }),
      schema: 'refuses',
      parser: 'structural',
    },
    {
      name: 'a legal meter the clips were not written in',
      document: songWith({ timeSignature: '7/8' }),
      schema: 'accepts',
      parser: 'semantic',
    },
    {
      name: 'a denominator of 16',
      document: songWith({ timeSignature: '4/16' }),
      schema: 'refuses',
      parser: 'structural',
    },
    {
      name: 'a numerator of 33',
      document: songWith({ timeSignature: '33/4' }),
      schema: 'refuses',
      parser: 'structural',
    },
    {
      name: 'a numerator of 0',
      document: songWith({ timeSignature: '0/4' }),
      schema: 'refuses',
      parser: 'structural',
    },
    {
      name: 'an unknown root field',
      document: songWith({ surprise: true }),
      schema: 'refuses',
      parser: 'structural',
    },
    {
      name: 'an unknown track field',
      document: songWith({
        tracks: [{ id: 'lead', role: 'lead', preset: 'square-lead', surprise: true }],
      }),
      schema: 'refuses',
      parser: 'structural',
    },
    {
      name: 'an unknown clip field',
      document: songWith({ clips: { melody: { bars: 1, notes: 'C5 1n', surprise: true } } }),
      schema: 'refuses',
      parser: 'structural',
    },
    {
      name: 'a malformed version: the schema pattern, the parser semantic gate',
      document: songWith({ formatVersion: '2' }),
      schema: 'refuses',
      parser: 'semantic',
    },
    {
      name: '33 chord slots: past the schema pattern, a semantic count to the parser',
      document: songWith({
        sections: [
          {
            name: 'main',
            bars: 1,
            chords: [['C', ...Array.from({ length: 32 }, () => '.')].join(' ')],
            clips: { lead: 'melody' },
          },
        ],
      }),
      schema: 'refuses',
      parser: 'semantic',
    },
  ];

  probes.forEach((probe) => {
    it(probe.name, () => {
      expect(schemaAccepts(probe.document), schemaErrors()).toBe(probe.schema === 'accepts');
      expect(parserOutcome(probe.document)).toBe(probe.parser);
    });
  });

  it('ignoring $schema means the same project, not merely an accepted one', () => {
    expect(
      parseJsonSongValue(
        TEST_CATALOG,
        songWith({ $schema: 'https://example.invalid/kvadrat-song.schema.json' }),
      ),
    ).toEqual(parseJsonSongValue(TEST_CATALOG, songWith({})));
  });

  it('the domain counts a title in code points too, at the same boundary', () => {
    expect(E.isRight(createEmptyProject(ASTRAL.repeat(120)))).toBe(true);
    const tooLong = createEmptyProject(ASTRAL.repeat(121));
    expect(E.isLeft(tooLong) ? tooLong.left : undefined).toEqual({
      kind: 'too-long',
      field: 'title',
      length: 121,
      max: 120,
    });
  });
});

/**
 * A valid song with one stated field deleted.
 */
const without = (field: string): Document =>
  Object.fromEntries(Object.entries(songWith({})).filter(([name]) => name !== field));

/**
 * A song whose one section states one chord bar.
 */
const withChords = (chords: unknown): Document =>
  songWith({ sections: [{ name: 'main', bars: 1, chords, clips: { lead: 'melody' } }] });

/**
 * A song whose one clip is stated whole.
 */
const withClip = (clip: unknown): Document => songWith({ clips: { melody: clip } });

/**
 * One mutation of a valid song, drawn from stated pools that cross the
 * boundaries on purpose: ranges past their ends, lengths past their
 * limits in both ASCII and astral characters, notation the pattern
 * accepts and notation it does not, references that resolve and
 * references that do not, conditionals met and broken, fields deleted
 * and fields nobody defined. One mutation per document, so a
 * counterexample names one rule; what this cannot produce is stated in
 * docs/verification.md (J10).
 */
const mutatedSong: fc.Arbitrary<Document> = fc.oneof(
  fc.integer({ min: -10, max: 300 }).map((tempo) => songWith({ tempo })),
  fc
    .tuple(fc.integer({ min: 0, max: 130 }), fc.constantFrom('a', ASTRAL))
    .map(([length, character]) => songWith({ title: character.repeat(length) })),
  fc
    .oneof(
      fc.integer({ min: 0, max: 600 }).map((length) => 'x'.repeat(length)),
      fc.constantFrom(1, null, true, [], {}),
    )
    .map(($schema) => songWith({ $schema })),
  fc.constantFrom(0, 1, 2, 1.5, '1', null).map((version) => songWith({ version })),
  fc.constantFrom('kvadrat', 'Kvadrat', '', 1).map((format) => songWith({ format })),
  fc
    .constantFrom('4/4', '7/8', '3/4', '32/8', '1/8', '4/16', '33/4', '0/4', '4-4', '')
    .map((timeSignature) => songWith({ timeSignature })),
  fc.integer({ min: -10, max: 110 }).map((swing) => songWith({ swing })),
  fc
    .constantFrom('A minor', 'F# major', 'Bb minor', 'H minor', 'A', 'a minor')
    .map((key) => songWith({ key })),
  fc
    .constantFrom(
      'C5 4n E5 G5 E5',
      'C5 1n',
      'C5 4n E5',
      'H5 1n',
      'C5!128 1n',
      'C5!0 1n',
      'C5!127 1n',
      '',
      '|',
      '- 1n',
      '. 1n',
      'C5+C5 1n',
      'Cb0 1n',
      'C4+D4+E4+F4+G4+A4+B4+C5+D5 1n',
      'C5 4x',
      'C5 2n | C5 2n',
      '  C5   1n  ',
    )
    .map((notes) => withClip({ bars: 1, notes })),
  fc
    .constantFrom(
      ['C'],
      ['C . G .'],
      ['C . G'],
      ['.'],
      ['N.C.'],
      ['H7'],
      ['Cdim9'],
      ['C  .  G  .'],
      ['C\t.\tG\t.'],
      ['C '],
      [['C', ...Array.from({ length: 32 }, () => '.')].join(' ')],
      [],
      ['C', 'G'],
    )
    .map(withChords),
  fc
    .constantFrom<readonly unknown[]>([
      [{ id: 'lead', role: 'lead', preset: 'square-lead' }],
      [{ id: 'lead', role: 'drums', preset: 'square-lead' }],
      [{ id: 'lead', role: 'lead' }],
      [{ id: 'lead', role: 'vocals', preset: 'square-lead' }],
      [{ id: 'Lead', role: 'lead', preset: 'square-lead' }],
      [
        { id: 'lead', role: 'lead', preset: 'square-lead' },
        { id: 'lead', role: 'bass', preset: 'triangle-bass' },
      ],
      [
        { id: 'lead', role: 'lead', preset: 'square-lead' },
        { id: 'drums', role: 'drums' },
        { id: 'drums-b', role: 'drums' },
      ],
      [{ id: 'lead', role: 'lead', preset: 'nobody-defined-this' }],
      [{ id: 'lead', role: 'lead', preset: 'square-lead', mixer: { volume: 101 } }],
      [{ id: 'lead', role: 'lead', preset: 'square-lead', mixer: { pan: -100, state: 'solo' } }],
      [],
    ])
    .map((tracks) => songWith({ tracks })),
  fc
    .constantFrom<unknown>([
      { bars: 1, notes: 'C5 1n', steps: { kick: 'x...............' } },
      { bars: 1 },
      { bars: 0, notes: 'C5 1n' },
      { bars: 33, notes: 'C5 1n' },
      { bars: 1, steps: { kick: 'x...............' } },
      { bars: 1, steps: { kick: 'x..............' } },
      { bars: 1, steps: { kick: 'x...............?' } },
      { bars: 1, steps: { cowbell: 'x...............' } },
      { bars: 1, steps: {} },
      { bars: 2, steps: { kick: ['x...............'] } },
    ])
    .map(withClip),
  fc
    .constantFrom<unknown>([
      [{ name: 'main', bars: 4, clips: { lead: 'missing' } }],
      [{ name: 'main', bars: 4, clips: { nobody: 'melody' } }],
      [{ name: 'main', bars: 0 }],
      [{ name: 'main', bars: 65 }],
      [{ name: 'main', bars: 64 }, { name: 'more', bars: 64 }],
      [{ name: 'main', bars: 4, overrides: [{ bar: 5, track: 'lead', clip: 'melody' }] }],
      [{ name: 'main', bars: 4, overrides: [{ bar: 4, track: 'lead', clip: null }] }],
      [{ name: 'main', bars: 4, overrides: [{ bar: 0, track: 'lead', clip: null }] }],
      [],
    ])
    .map((sections) => songWith({ sections })),
  fc
    .constantFrom<unknown>([
      { mine: { waveform: 'pulse', duty: 25 } },
      { mine: { waveform: 'triangle', duty: 25 } },
      { mine: { waveform: 'pulse', duty: 30 } },
      { mine: { waveform: 'sawtooth' } },
      { mine: { waveform: 'pulse', volumeEnvelope: { values: [15, 0], loopStart: 1 } } },
      { mine: { waveform: 'pulse', volumeEnvelope: { values: [15, 0], loopStart: 2 } } },
      { mine: { waveform: 'pulse', volumeEnvelope: { values: [16] } } },
      { mine: { waveform: 'noise', arpeggio: { semitones: [0, 12] } } },
      { mine: { waveform: 'noise', arpeggio: { semitones: [0] } } },
      { 'square-lead': { waveform: 'pulse' } },
    ])
    .map((presets) => songWith({ presets })),
  fc
    .constantFrom<unknown>([
      { delay: { division: '8n.', feedback: 35 } },
      { delay: { division: '3n' } },
      { reverb: { size: 101 } },
      { chorus: {} },
    ])
    .map((effects) => songWith({ effects })),
  fc
    .constantFrom<unknown>([
      [{ name: 'main', clips: { lead: 'melody' } }],
      [{ name: 'main', clips: { lead: 'missing' } }],
      [{ name: '', clips: {} }],
      Array.from({ length: 33 }, () => ({ name: 'main', clips: {} })),
    ])
    .map((scenes) => songWith({ scenes })),
  fc
    .constantFrom('format', 'version', 'title', 'tempo', 'tracks', 'clips', 'sections')
    .map(without),
  fc.constantFrom('surprise', 'vocalTrack', 'placements').map((field) => songWith({ [field]: 1 })),
);

describe('mutated songs: the schema and the parser agree', () => {
  it('schema accepts implies no structural refusal; parser accepts implies schema accepts', async () => {
    const seen: string[] = [];
    await fc.assert(
      fc.property(mutatedSong, (document) => {
        const schemaOk = schemaAccepts(document);
        const outcome = parserOutcome(document);
        seen.push(`${schemaOk ? 'schema-accepts' : 'schema-refuses'}/${outcome}`);
        // (a) Everything the schema accepts, the parser either accepts
        // or refuses for a whole-song reason. A structural refusal here
        // is drift: a constraint the parser states and the schema does
        // not, or the same constraint stated differently.
        if (schemaOk) {
          expect(outcome, JSON.stringify(document)).not.toBe('structural');
        }
        // (b) Everything the parser accepts, the schema accepts. A
        // refusal here is drift the other way, including the two named
        // layer differences: an incompatible version and a 33-slot chord bar
        // are refused by both, so neither can appear accepted.
        if (outcome === 'accepted') {
          expect(schemaOk, `${JSON.stringify(document)} ${schemaErrors()}`).toBe(true);
        }
      }),
      { numRuns: 300, seed: 20261219 },
    );
    // The generator judged, not assumed: both judges said yes and no,
    // and the parser refused at both layers, so neither implication ran
    // on an empty or one-sided space. The floors sit well under what the
    // seed produces; they catch a generator gone degenerate.
    /** How many runs landed in a stated outcome. */
    const count = (prefix: string): number =>
      seen.filter((entry) => entry.includes(prefix)).length;
    expect(seen).toHaveLength(300);
    expect(count('schema-accepts')).toBeGreaterThanOrEqual(30);
    expect(count('schema-refuses')).toBeGreaterThanOrEqual(30);
    expect(count('/accepted')).toBeGreaterThanOrEqual(15);
    expect(count('/structural')).toBeGreaterThanOrEqual(15);
    expect(count('/semantic')).toBeGreaterThanOrEqual(10);
  }, 30_000);
});
