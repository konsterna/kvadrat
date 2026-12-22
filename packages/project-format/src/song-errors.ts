import type { DomainError } from '@kvadrat/domain/errors';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { JsonFormatVersionError } from './json-format-version.ts';
import { JSON_FORMAT_VERSION_TEXT } from './json-format-version.ts';
import type {
  ErrorLayer,
  ErrorPath,
  LocatedError,
  NotationErrorDetail,
} from './json-errors.ts';
import { renderLocatedError, renderNotationErrorDetail } from './json-errors.ts';

/**
 * The kinds of value JSON has, named for error messages. A wrong type is
 * reported in these terms, never as a TypeScript type, because the author
 * is looking at a JSON file.
 */
export type JsonTypeName = 'null' | 'a boolean' | 'a number' | 'a string' | 'an array' | 'an object';

/**
 * The JSON kind of an unknown value. Values that are not JSON at all — a
 * function or a symbol handed to the value entry point by a shell — read
 * as the object-shaped thing they are closest to, and every structural
 * check that matters rejects them on their own terms.
 */
export const jsonTypeName = (value: unknown): JsonTypeName => {
  if (value === null || value === undefined) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'an array';
  }
  if (typeof value === 'boolean') {
    return 'a boolean';
  }
  if (typeof value === 'number' || typeof value === 'bigint') {
    return 'a number';
  }
  return typeof value === 'string' ? 'a string' : 'an object';
};

/**
 * Layer 1 of `docs/json-format.md` section 8: the file is not one UTF-8
 * JSON object of at most 4 MiB. Offsets count UTF-16 code units from the
 * start of the decoded text, from zero, as an editor's character offset
 * does. Duplicate keys are their own variant because JSON's usual
 * last-one-wins would silently drop music the author wrote.
 */
export type SyntaxErrorDetail =
  | { readonly kind: 'input-too-large'; readonly bytes: number; readonly maxBytes: number }
  | { readonly kind: 'invalid-utf8' }
  | {
      readonly kind: 'invalid-json';
      readonly offset: number;
      readonly expected: string;
      readonly found: Option<string>;
    }
  | { readonly kind: 'duplicate-key'; readonly key: string; readonly offset: number }
  | { readonly kind: 'trailing-content'; readonly offset: number }
  | { readonly kind: 'nesting-too-deep'; readonly offset: number; readonly maxDepth: number }
  | { readonly kind: 'document-not-object'; readonly found: JsonTypeName };

/**
 * Layer 2 of `docs/json-format.md` section 8, everything the public JSON
 * Schema states that is not notation token syntax (that half is
 * {@link NotationErrorDetail}'s structural variants): types, required and
 * unknown fields, enums, numeric ranges, identifier patterns, string
 * lengths, and count limits. The parser is hand-written to mirror the
 * schema (ADR 0012), so each variant here answers to a schema constraint,
 * and the shared fixtures test the two against each other.
 *
 * `known` and `allowed` keep the whole vocabulary in the error, so the
 * message can teach the field instead of only refusing it. Counts keep
 * their unit (`tracks`, `clips`, `overrides`) for the same reason.
 */
export type StructuralErrorDetail =
  | { readonly kind: 'missing-field'; readonly field: string }
  | { readonly kind: 'unknown-field'; readonly field: string; readonly known: readonly string[] }
  | { readonly kind: 'wrong-type'; readonly expected: string; readonly found: JsonTypeName }
  | { readonly kind: 'invalid-identifier'; readonly value: string }
  | {
      readonly kind: 'string-length';
      readonly length: number;
      readonly min: number;
      readonly max: number;
    }
  | { readonly kind: 'not-an-integer'; readonly value: number }
  | {
      readonly kind: 'number-out-of-range';
      readonly value: number;
      readonly min: number;
      readonly max: number;
    }
  | { readonly kind: 'invalid-value'; readonly value: string; readonly allowed: readonly string[] }
  | { readonly kind: 'invalid-duty'; readonly value: number }
  | {
      readonly kind: 'count-out-of-range';
      readonly unit: string;
      readonly count: number;
      readonly min: number;
      readonly max: number;
    }
  | { readonly kind: 'invalid-format'; readonly value: string }
  | { readonly kind: 'clip-both-kinds' }
  | { readonly kind: 'clip-no-kind' }
  | { readonly kind: 'preset-on-drum-track' }
  | { readonly kind: 'chip-track-missing-preset' }
  | { readonly kind: 'duty-on-non-pulse'; readonly field: string; readonly waveform: string }
  | { readonly kind: 'unknown-drum-sound'; readonly sound: string };

/**
 * Layer 3, the whole-song rules of `docs/json-format.md` section 9 that
 * are not notation: the version, track and drum-track uniqueness, preset
 * references and envelope loops, the chords array length, references and
 * clip kinds, override fit and overlap, and the 512-bar song. Unknown
 * names carry the closest known names, because a mistyped clip is the
 * ordinary agent mistake and the message is the whole correction loop.
 *
 * `domain-rejected` is the final gate: a song that passed every rule here
 * and still failed `createProject`. It is unreachable by design — the
 * rules above are the domain's invariants stated in the author's terms —
 * and it is data rather than a throw, so a parser bug reports itself as
 * one instead of crashing a shell on an author's file.
 */
export type SemanticErrorDetail =
  | JsonFormatVersionError
  | { readonly kind: 'duplicate-track-id'; readonly id: string }
  | { readonly kind: 'multiple-drum-tracks'; readonly tracks: readonly string[] }
  | { readonly kind: 'unknown-preset'; readonly name: string; readonly suggestions: readonly string[] }
  | { readonly kind: 'preset-shadows-factory'; readonly name: string }
  | {
      readonly kind: 'envelope-loop-out-of-range';
      readonly loopStart: number;
      readonly frames: number;
    }
  | { readonly kind: 'chords-length-mismatch'; readonly bars: number; readonly chordBars: number }
  | { readonly kind: 'unknown-track'; readonly name: string; readonly suggestions: readonly string[] }
  | { readonly kind: 'unknown-clip'; readonly name: string; readonly suggestions: readonly string[] }
  | {
      readonly kind: 'wrong-clip-kind';
      readonly clip: string;
      readonly clipKind: 'note' | 'drum';
      readonly track: string;
    }
  | { readonly kind: 'override-outside-section'; readonly bar: number; readonly sectionBars: number }
  | {
      readonly kind: 'override-past-section-end';
      readonly bar: number;
      readonly clip: string;
      readonly clipBars: number;
      readonly sectionBars: number;
    }
  | {
      readonly kind: 'overrides-overlap';
      readonly track: string;
      readonly firstBar: number;
      readonly secondBar: number;
    }
  | { readonly kind: 'duplicate-section-name'; readonly name: string }
  | { readonly kind: 'unknown-section'; readonly name: string; readonly suggestions: readonly string[] }
  | { readonly kind: 'override-on-silenced-track'; readonly track: string }
  | { readonly kind: 'duplicate-silenced-track'; readonly track: string }
  | { readonly kind: 'song-too-long'; readonly bars: number; readonly max: number }
  | { readonly kind: 'domain-rejected'; readonly error: DomainError };

/**
 * Every way a JSON song can be wrong, across the three layers: syntax,
 * structural shape, notation, and whole-song semantics, under the one
 * located shape the notation slice established.
 */
export type SongErrorDetail =
  | SyntaxErrorDetail
  | StructuralErrorDetail
  | NotationErrorDetail
  | SemanticErrorDetail;

/**
 * One song error, located and layered.
 */
export type SongError = LocatedError<SongErrorDetail>;

/**
 * An error of a stated layer at a path. The empty path is the document
 * itself, spelled out here so no message ever starts with a bare bracket.
 */
const located =
  (layer: ErrorLayer) =>
  (path: ErrorPath, detail: SongErrorDetail): SongError => ({
    layer,
    path: path === '' ? 'document' : path,
    detail,
  });

/**
 * A syntax error. Syntax errors are about the file, so callers pass the
 * document path.
 */
export const syntaxError = located('syntax');

/**
 * A structural error at a path.
 */
export const structuralError = located('structural');

/**
 * A semantic error at a path.
 */
export const semanticError = located('semantic');

/**
 * Names as a quoted list: `"lead", "bass"`.
 */
const quoted = (names: readonly string[]): string =>
  names.map((name) => `"${name}"`).join(', ');

/**
 * A bar count as music: `1 bar`, `8 bars`.
 */
const bars = (count: number): string => (count === 1 ? '1 bar' : `${String(count)} bars`);

/**
 * One syntax detail as the sentence an author corrects from.
 */
export const renderSyntaxErrorDetail = (detail: SyntaxErrorDetail): string => {
  switch (detail.kind) {
    case 'input-too-large':
      return `the file is ${String(detail.bytes)} bytes; a Kvadrat song is at most 4 MiB (${String(detail.maxBytes)} bytes).`;
    case 'invalid-utf8':
      return 'the file is not valid UTF-8; a Kvadrat song is UTF-8 JSON.';
    case 'invalid-json':
      return `expected ${detail.expected} at offset ${String(detail.offset)}, found ${O.isSome(detail.found) ? `"${detail.found.value}"` : 'the end of the input'}.`;
    case 'duplicate-key':
      return `duplicate key "${detail.key}" at offset ${String(detail.offset)}; each object states a field once.`;
    case 'trailing-content':
      return `content after the JSON object at offset ${String(detail.offset)}; the file is one JSON object.`;
    case 'nesting-too-deep':
      return `nesting deeper than ${String(detail.maxDepth)} levels at offset ${String(detail.offset)}; a Kvadrat song nests only a few levels.`;
    case 'document-not-object':
      return `the document is ${detail.found}; a Kvadrat song is one JSON object.`;
  }
};

/**
 * One structural detail as the sentence an author corrects from: what was
 * found, what the schema allows, and the vocabulary where there is one.
 */
export const renderStructuralErrorDetail = (detail: StructuralErrorDetail): string => {
  switch (detail.kind) {
    case 'missing-field':
      return `required field "${detail.field}" is missing.`;
    case 'unknown-field':
      return `unknown field "${detail.field}"; known fields are ${quoted(detail.known)}. Unknown fields are errors, never ignored.`;
    case 'wrong-type':
      return `expected ${detail.expected}, found ${detail.found}.`;
    case 'invalid-identifier':
      return `"${detail.value}" is not an identifier; identifiers start with a lowercase letter and continue with lowercase letters, digits, or hyphens, at most 32 characters, as in "lead-chorus".`;
    case 'string-length':
      return `${String(detail.length)} characters; expected ${detail.min === 0 ? `at most ${String(detail.max)}` : `${String(detail.min)} to ${String(detail.max)}`} characters.`;
    case 'not-an-integer':
      return `${String(detail.value)} is not a whole number.`;
    case 'number-out-of-range':
      return `${String(detail.value)} is outside ${String(detail.min)} to ${String(detail.max)}.`;
    case 'invalid-value':
      return `"${detail.value}" is not one of ${quoted(detail.allowed)}.`;
    case 'invalid-duty':
      return `${String(detail.value)} is not a duty cycle; duty is 12.5, 25, 50, or 75.`;
    case 'count-out-of-range':
      return `${String(detail.count)} ${detail.unit}; expected ${detail.min === 0 ? `at most ${String(detail.max)}` : `${String(detail.min)} to ${String(detail.max)}`} ${detail.unit}.`;
    case 'invalid-format':
      return `"${detail.value}" is not a Kvadrat song; "format" is "kvadrat".`;
    case 'clip-both-kinds':
      return 'the clip has both "notes" and "steps"; a clip is a note clip or a drum clip, never both.';
    case 'clip-no-kind':
      return 'the clip has neither "notes" nor "steps"; state the music as note notation or drum steps.';
    case 'preset-on-drum-track':
      return 'the drum track takes no "preset"; drums play through the song drum kit.';
    case 'chip-track-missing-preset':
      return 'a chip track states a "preset" name, factory or defined in "presets".';
    case 'duty-on-non-pulse':
      return `"${detail.field}" is pulse only; this preset is "${detail.waveform}".`;
    case 'unknown-drum-sound':
      return `"${detail.sound}" is not a drum sound; the twelve sounds are "kick", "snare", "clap", "rim", "hat", "open-hat", "tom-high", "tom-mid", "tom-low", "crash", "ride", and "shaker".`;
  }
};

/**
 * The suggestion tail of an unknown-name message, absent when nothing is
 * close enough to be worth naming.
 */
const closest = (noun: string, suggestions: readonly string[]): string =>
  suggestions.length === 0
    ? ''
    : suggestions.length === 1
      ? ` Closest known ${noun}: ${quoted(suggestions)}.`
      : ` Closest known ${noun}s: ${quoted(suggestions)}.`;

/**
 * One semantic detail as the sentence an author corrects from, in musical
 * units first, to the standard of `docs/json-format.md` section 10.
 */
export const renderSemanticErrorDetail = (detail: SemanticErrorDetail): string => {
  switch (detail.kind) {
    case 'json-format-version-invalid':
      return `"formatVersion" ${JSON.stringify(detail.value)} is not a format version; state it as "x.y", like "${JSON_FORMAT_VERSION_TEXT}".`;
    case 'json-format-version-incompatible':
      return `format version ${detail.found} is not compatible with this build, which reads ${detail.supported}: a different major version is a different format. Update Kvadrat, or export the song again from a build that writes ${detail.supported}.`;
    case 'json-format-version-not-guaranteed':
      return `format version ${detail.found} carries no compatibility guarantee with this build, which reads ${detail.supported}: before 1.0, compatibility between minors is not guaranteed, so this build does not promise it can read ${detail.found}. Export the song again from a build that writes ${detail.supported}.`;
    case 'json-format-version-legacy':
      return `this document states the integer "version" ${String(detail.found)} from before the JSON format versioned itself; that was format 0.1, and this build reads 0.2. See the migration note in the JSON format documentation.`;
    case 'duplicate-track-id':
      return `track id "${detail.id}" is stated twice; track ids are unique.`;
    case 'multiple-drum-tracks':
      return `${quoted(detail.tracks)} are all drum tracks; a song has at most one drum track, and drums occupy one of the eight.`;
    case 'unknown-preset':
      return `unknown preset "${detail.name}"; it is neither a factory preset nor defined in "presets".${closest('preset', detail.suggestions)}`;
    case 'preset-shadows-factory':
      return `custom preset "${detail.name}" shadows the factory preset of that name; choose another name.`;
    case 'envelope-loop-out-of-range':
      return `"loopStart" ${String(detail.loopStart)} is at or past the end of ${String(detail.frames)} envelope frames; it is an index into "values", from 0.`;
    case 'chords-length-mismatch':
      return `${String(detail.chordBars)} chord bars for a ${String(detail.bars)}-bar section; "chords" has exactly one string per bar (${bars(detail.bars)}).`;
    case 'unknown-track':
      return `unknown track "${detail.name}"; no track of that id is listed.${closest('track', detail.suggestions)}`;
    case 'unknown-clip':
      return `unknown clip "${detail.name}".${closest('clip', detail.suggestions)}`;
    case 'wrong-clip-kind':
      return detail.clipKind === 'note'
        ? `"${detail.clip}" is a note clip; track "${detail.track}" is the drum track and takes drum clips (clips with "steps").`
        : `"${detail.clip}" is a drum clip; track "${detail.track}" is a chip track and takes note clips (clips with "notes").`;
    case 'override-outside-section':
      return `bar ${String(detail.bar)} is outside the ${String(detail.sectionBars)}-bar section; "bar" is 1-based within the section.`;
    case 'override-past-section-end':
      return `bar ${String(detail.bar)} plus the ${bars(detail.clipBars)} of "${detail.clip}" runs past the end of the ${String(detail.sectionBars)}-bar section; an override fits entirely inside its section.`;
    case 'overrides-overlap':
      return `the overrides on track "${detail.track}" starting at bars ${String(detail.firstBar)} and ${String(detail.secondBar)} overlap; overrides on one track in one section never overlap.`;
    case 'duplicate-section-name':
      return `section name "${detail.name}" is stated twice; sections are defined once and the sequence names them, so names are unique.`;
    case 'unknown-section':
      return `unknown section "${detail.name}"; no section of that name is defined.${closest('section', detail.suggestions)}`;
    case 'override-on-silenced-track':
      return `track "${detail.track}" is silenced for this instance, so an override on it would never sound; remove one of the two.`;
    case 'duplicate-silenced-track':
      return `track "${detail.track}" is silenced twice for this instance.`;
    case 'song-too-long':
      return `the song is ${bars(detail.bars)}; a song is at most ${bars(detail.max)} across all of its sections.`;
    case 'domain-rejected':
      return `the song passed JSON validation but the domain rejected it (${JSON.stringify(detail.error)}); this is a Kvadrat bug, please report it with the file.`;
  }
};

/**
 * One song detail of any layer, dispatched to the renderer that owns its
 * variants. The switch is exhaustive, so a new variant is a compile error
 * here until its message exists.
 */
export const renderSongErrorDetail = (detail: SongErrorDetail): string => {
  switch (detail.kind) {
    case 'input-too-large':
    case 'invalid-utf8':
    case 'invalid-json':
    case 'duplicate-key':
    case 'trailing-content':
    case 'nesting-too-deep':
    case 'document-not-object':
      return renderSyntaxErrorDetail(detail);
    case 'missing-field':
    case 'unknown-field':
    case 'wrong-type':
    case 'invalid-identifier':
    case 'string-length':
    case 'not-an-integer':
    case 'number-out-of-range':
    case 'invalid-value':
    case 'invalid-duty':
    case 'count-out-of-range':
    case 'invalid-format':
    case 'clip-both-kinds':
    case 'clip-no-kind':
    case 'preset-on-drum-track':
    case 'chip-track-missing-preset':
    case 'duty-on-non-pulse':
    case 'unknown-drum-sound':
      return renderStructuralErrorDetail(detail);
    case 'empty-notation':
    case 'invalid-token':
    case 'unexpected-duration':
    case 'invalid-velocity':
    case 'too-many-pitches':
    case 'pitch-out-of-range':
    case 'duplicate-pitch':
    case 'tie-without-previous':
    case 'tie-after-rest':
    case 'misplaced-bar-line':
    case 'clip-length-mismatch':
    case 'invalid-time-signature':
    case 'invalid-pitch-name':
    case 'invalid-key-name':
    case 'invalid-chord-symbol':
    case 'invalid-chord-slot':
    case 'invalid-step-character':
    case 'step-count-mismatch':
    case 'lane-bar-count-mismatch':
    case 'chord-slot-count-mismatch':
    case 'chord-continuation-without-previous':
      return renderNotationErrorDetail(detail);
    case 'json-format-version-invalid':
    case 'json-format-version-incompatible':
    case 'json-format-version-not-guaranteed':
    case 'json-format-version-legacy':
    case 'duplicate-track-id':
    case 'multiple-drum-tracks':
    case 'unknown-preset':
    case 'preset-shadows-factory':
    case 'envelope-loop-out-of-range':
    case 'chords-length-mismatch':
    case 'unknown-track':
    case 'unknown-clip':
    case 'wrong-clip-kind':
    case 'override-outside-section':
    case 'override-past-section-end':
    case 'overrides-overlap':
    case 'duplicate-section-name':
    case 'unknown-section':
    case 'override-on-silenced-track':
    case 'duplicate-silenced-track':
    case 'song-too-long':
    case 'domain-rejected':
      return renderSemanticErrorDetail(detail);
  }
};

/**
 * One song error as one line: the path in the author's names, the layer
 * that failed, and the sentence to correct from.
 */
export const renderSongError = renderLocatedError(renderSongErrorDetail);

/**
 * Collected song errors, one per line, in the order they were found.
 */
export const renderSongErrors = (errors: readonly SongError[]): string =>
  errors.map(renderSongError).join('\n');
