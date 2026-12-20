import type { DrumSound } from '@kvadrat/domain/music';

import type { ErrorPath } from './json-errors.ts';
import { describeDurationTicks } from './json-errors.ts';

/**
 * Every way a project can hold something JSON version 1 cannot say, one
 * variant per rule of `docs/json-format.md` section 11. Each keeps what
 * was found, so a shell can match on the kind and the message needs
 * nothing re-derived. Ticks are kept as plain numbers because several of
 * them are exactly the values no notation brands: a length of 100 ticks
 * is a duration in the domain and no note value in JSON.
 */
export type JsonExportErrorDetail =
  | { readonly kind: 'no-clips' }
  | { readonly kind: 'document-too-large'; readonly bytes: number; readonly maxBytes: number }
  | {
      readonly kind: 'note-notation-too-long';
      readonly characters: number;
      readonly max: number;
    }
  | {
      readonly kind: 'notes-overlap';
      readonly firstStart: number;
      readonly firstEnd: number;
      readonly secondStart: number;
    }
  | { readonly kind: 'chord-notes-differ'; readonly start: number }
  | { readonly kind: 'duplicate-pitch'; readonly start: number; readonly pitch: number }
  | {
      readonly kind: 'chord-too-many-pitches';
      readonly start: number;
      readonly count: number;
      readonly max: number;
    }
  | {
      readonly kind: 'unspellable-span';
      readonly span: 'note' | 'gap';
      readonly start: number;
      readonly ticks: number;
    }
  | { readonly kind: 'drum-hit-off-grid'; readonly sound: DrumSound; readonly start: number }
  | {
      readonly kind: 'drum-hit-velocity';
      readonly sound: DrumSound;
      readonly start: number;
      readonly velocity: number;
    }
  | { readonly kind: 'duplicate-drum-hit'; readonly sound: DrumSound; readonly start: number }
  | {
      readonly kind: 'placement-crosses-section';
      readonly placement: string;
      readonly section: string;
    }
  | {
      readonly kind: 'placement-not-bar-aligned';
      readonly placement: string;
      readonly start: number;
      readonly offset: number;
      readonly length: number;
      readonly barTicks: number;
    }
  | { readonly kind: 'arrangement-unfoldable'; readonly placements: readonly string[] }
  | { readonly kind: 'too-many-overrides'; readonly count: number; readonly max: number }
  | { readonly kind: 'track-preset-empty'; readonly track: string; readonly slot: number }
  | { readonly kind: 'preset-shadows-factory'; readonly name: string }
  | { readonly kind: 'too-many-custom-presets'; readonly count: number; readonly max: number };

/**
 * One unrepresentable item at a path in the author's own names:
 * `clips.bass-a`, `sections[1] ("verse").tracks.lead`. Default export
 * lists every one of these rather than stopping at the first, because
 * the list is what the binary holds that JSON does not.
 */
export type JsonExportError = {
  readonly path: ErrorPath;
  readonly detail: JsonExportErrorDetail;
};

/** Why a lossy export dropped a note. */
export type NoteDropReason = 'overlap' | 'duplicate' | 'chord-too-many' | 'notation-too-long';

/** Why a lossy export dropped a placement. */
export type PlacementDropReason = 'overlap' | 'unfoldable' | 'too-many-overrides';

/** One placement window in absolute ticks, for a change report. */
export type PlacementWindow = {
  readonly start: number;
  readonly offset: number;
  readonly length: number;
};

/**
 * Every change an explicit lossy export can make, one variant per kind
 * of loss. The report is part of the result, not a log line: a caller
 * that asked for loss still receives each quantized note, dropped
 * placement, and replaced preset by name.
 */
export type JsonExportChangeDetail =
  | {
      readonly kind: 'note-quantized';
      readonly pitch: number;
      readonly fromStart: number;
      readonly toStart: number;
      readonly fromDuration: number;
      readonly toDuration: number;
      readonly fromVelocity: number;
      readonly toVelocity: number;
    }
  | {
      readonly kind: 'note-dropped';
      readonly pitch: number;
      readonly start: number;
      readonly reason: NoteDropReason;
    }
  | {
      readonly kind: 'drum-hit-quantized';
      readonly sound: DrumSound;
      readonly fromStart: number;
      readonly toStart: number;
      readonly fromVelocity: number;
      readonly toVelocity: number;
    }
  | { readonly kind: 'drum-hit-dropped'; readonly sound: DrumSound; readonly start: number }
  | {
      readonly kind: 'placement-quantized';
      readonly placement: string;
      readonly from: PlacementWindow;
      readonly to: PlacementWindow;
    }
  | {
      readonly kind: 'placement-dropped';
      readonly placement: string;
      readonly reason: PlacementDropReason;
    }
  | { readonly kind: 'preset-replaced'; readonly track: string; readonly preset: string }
  | {
      readonly kind: 'preset-definition-dropped';
      readonly name: string;
      readonly reason: 'shadows-factory' | 'too-many-custom-presets';
    };

/** One change a lossy export made, at a path in the author's own names. */
export type JsonExportChange = {
  readonly path: ErrorPath;
  readonly detail: JsonExportChangeDetail;
};

/** A tick position as music first, ticks second. */
const at = (ticks: number): string =>
  ticks === 0
    ? 'at the clip start (0 ticks)'
    : `${describeDurationTicks(ticks)} in (${String(ticks)} ticks)`;

/** The lossy way out, named in refusals so the choice is the user's. */
const LOSSY =
  'Keep the project in the binary format, edit it onto the JSON grid, or ask for an explicit lossy export.';

/** One refusal detail as a sentence an author or agent can correct from. */
export const renderJsonExportErrorDetail = (detail: JsonExportErrorDetail): string => {
  switch (detail.kind) {
    case 'no-clips':
      return `the project has no clips, and a JSON song states 1 to 256. Write a clip first; an empty project lives in the binary format.`;
    case 'document-too-large':
      return `the exported song is ${String(detail.bytes)} bytes, past the ${String(detail.maxBytes)}-byte JSON file limit. Shorten or remove clips; the binary project has no such limit.`;
    case 'note-notation-too-long':
      return `the note notation is ${String(detail.characters)} characters, past the ${String(detail.max)}-character limit for one clip. Split the clip, or ask for an explicit lossy export.`;
    case 'notes-overlap':
      return `notes overlap: an event ${at(detail.firstStart)} sounds until ${String(detail.firstEnd)} ticks, and the next starts ${at(detail.secondStart)}. JSON notation is one event at a time, chords included. ${LOSSY}`;
    case 'chord-notes-differ':
      return `notes starting together ${at(detail.start)} differ in length or velocity. A JSON chord shares one duration and one velocity. ${LOSSY}`;
    case 'duplicate-pitch':
      return `pitch ${String(detail.pitch)} is stated twice ${at(detail.start)}. A JSON chord holds each pitch once. ${LOSSY}`;
    case 'chord-too-many-pitches':
      return `${String(detail.count)} pitches start together ${at(detail.start)}; a JSON chord holds at most ${String(detail.max)}. ${LOSSY}`;
    case 'unspellable-span':
      return `a ${detail.span === 'note' ? 'note' : 'gap'} ${at(detail.start)} is ${String(detail.ticks)} ticks, which no sum of legal durations (whole to thirty-second, dotted, and triplets, ties included) spells. ${LOSSY}`;
    case 'drum-hit-off-grid':
      return `a ${detail.sound} hit ${at(detail.start)} is off the thirty-second grid (60 ticks) step strings state. ${LOSSY}`;
    case 'drum-hit-velocity':
      return `a ${detail.sound} hit ${at(detail.start)} has velocity ${String(detail.velocity)}; step strings state ghost 55, normal 100, and accent 127 only. ${LOSSY}`;
    case 'duplicate-drum-hit':
      return `${detail.sound} is hit twice ${at(detail.start)}; a step string states one hit per step. ${LOSSY}`;
    case 'placement-crosses-section':
      return `placement "${detail.placement}" crosses the end of section "${detail.section}". JSON states clips inside one section. ${LOSSY}`;
    case 'placement-not-bar-aligned':
      return `placement "${detail.placement}" starts at ${String(detail.start)} ticks with offset ${String(detail.offset)} and length ${String(detail.length)}, not in whole bars of ${String(detail.barTicks)} ticks. JSON states bars, never raw ticks. ${LOSSY}`;
    case 'arrangement-unfoldable':
      return `placements ${detail.placements.map((id) => `"${id}"`).join(', ')} together are no base clip plus per-bar overrides: no section 6 spelling expands to exactly these blocks, trims included. ${LOSSY}`;
    case 'too-many-overrides':
      return `the fewest overrides that fold this section is ${String(detail.count)}, past the ${String(detail.max)} one JSON section states. Split the section. ${LOSSY}`;
    case 'track-preset-empty':
      return `track "${detail.track}" points at empty preset slot ${String(detail.slot)}, and a JSON chip track names a factory or custom preset. Choose a preset first.`;
    case 'preset-shadows-factory':
      return `preset "${detail.name}" has a factory name and a different definition, and JSON cannot say which one a track means. Rename the custom preset.`;
    case 'too-many-custom-presets':
      return `${String(detail.count)} custom presets, past the ${String(detail.max)} JSON states beyond the factory set. Remove unused presets. ${LOSSY}`;
  }
};

/** One refusal, path first, in the message standard of the format. */
export const renderJsonExportError = (error: JsonExportError): string =>
  `${error.path}: ${renderJsonExportErrorDetail(error.detail)}`;

/** Every refusal, one per line. */
export const renderJsonExportErrors = (errors: readonly JsonExportError[]): string =>
  errors.map(renderJsonExportError).join('\n');

/** One lossy change detail as a sentence naming what was lost. */
export const renderJsonExportChangeDetail = (detail: JsonExportChangeDetail): string => {
  switch (detail.kind) {
    case 'note-quantized':
      return `note ${String(detail.pitch)} quantized from ${String(detail.fromStart)} ticks, length ${String(detail.fromDuration)}, velocity ${String(detail.fromVelocity)} to ${String(detail.toStart)} ticks, length ${String(detail.toDuration)}, velocity ${String(detail.toVelocity)} (the thirty-second grid).`;
    case 'note-dropped':
      return `note ${String(detail.pitch)} at ${String(detail.start)} ticks dropped (${detail.reason}).`;
    case 'drum-hit-quantized':
      return `${detail.sound} hit quantized from ${String(detail.fromStart)} ticks, velocity ${String(detail.fromVelocity)} to ${String(detail.toStart)} ticks, velocity ${String(detail.toVelocity)}.`;
    case 'drum-hit-dropped':
      return `duplicate ${detail.sound} hit at ${String(detail.start)} ticks dropped.`;
    case 'placement-quantized':
      return `placement "${detail.placement}" quantized from start ${String(detail.from.start)}, offset ${String(detail.from.offset)}, length ${String(detail.from.length)} to start ${String(detail.to.start)}, offset ${String(detail.to.offset)}, length ${String(detail.to.length)} ticks (whole bars, inside its section).`;
    case 'placement-dropped':
      return `placement "${detail.placement}" dropped (${detail.reason}).`;
    case 'preset-replaced':
      return `track "${detail.track}" had no namable preset and now names "${detail.preset}".`;
    case 'preset-definition-dropped':
      return `preset definition "${detail.name}" dropped (${detail.reason}).`;
  }
};

/** One lossy change, path first. */
export const renderJsonExportChange = (change: JsonExportChange): string =>
  `${change.path}: ${renderJsonExportChangeDetail(change.detail)}`;

/** Every lossy change, one per line; empty when nothing was lost. */
export const renderJsonExportChanges = (changes: readonly JsonExportChange[]): string =>
  changes.map(renderJsonExportChange).join('\n');
