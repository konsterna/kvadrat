import type { Command } from '@kvadrat/domain/commands';
import type { DrumSound, TimeSignature } from '@kvadrat/domain/music';
import { barTicks } from '@kvadrat/domain/music';
import type {
  DurationTicks,
  Identifier,
  Pitch,
  Tick,
  Velocity,
} from '@kvadrat/domain/primitives';
import { parseIdentifier } from '@kvadrat/domain/primitives';
import type {
  Clip,
  Placement,
  Project,
  SectionDefinition,
  SectionInstance,
} from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import { parseTrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { clipLengthTicks, tickOfProven } from '../arrange/geometry';
import type { DrumClip, DrumEdit } from '../drums/steps';
import type { NoteEdit } from '../piano-roll/editing';
import type { NoteClip, NoteSelection } from '../piano-roll/geometry';
import { noteIndexOfProven, selectionOf } from '../piano-roll/geometry';
import { definitionOf } from '../sections/parts';
import { freshIdentifier } from '../state/editor-state';

/**
 * The internal clipboard, purely (ADR 0032): one typed fragment at a
 * time - notes, drum hits, a clip, blocks, an instance, a part - and
 * the one command pasting it somewhere means, or the exact refusal.
 *
 * Typed, never text: the system clipboard would need a serialized
 * shape, a parser, and a permission to move material inside one song,
 * and a fragment from another song names clips and sections this one
 * may not hold. What stands held is a discriminated union, so a screen
 * asks for the kind it can paste and a wrong kind is a refusal naming
 * what is held, never a silent nothing.
 *
 * The rules every paste keeps:
 *
 * - One gesture, one command, one undo. Notes and hits replace their
 *   clip whole, blocks update their part whole, an instance or a part
 *   is inserted whole - the commands the domain already had, so no
 *   domain or format change stands under any of this.
 * - Whole or refused. A fragment past a clip end, a part end, or the
 *   eight tracks is refused by name; nothing pastes the part that fit
 *   and drops the rest, because music silently shortened is a surprise
 *   discovered by ear. Overlap and clip kind against track stay the
 *   domain's judgment on the one command.
 * - Relative inside, stated outside. Notes and hits carry offsets from
 *   the fragment's first tick, blocks from their earliest start, so a
 *   paste is the fragment at a place a hand pointed at, its internal
 *   distances standing. Pitches stand as copied: pasting at a row does
 *   not transpose, because the row a menu opened on is where the hand
 *   was, not a transposition it asked for.
 * - Drum hits replace their own cell. The domain allows stacked hits,
 *   but a pasted bar over a standing kick means that kick, at the
 *   copied velocity, not two kicks at one tick; hits nobody copied
 *   over stand.
 * - Copies are fresh where identity is global: a pasted clip, block,
 *   instance, and part take identifiers nothing holds, past each other
 *   inside one fragment too. A copied clip pasted into a part places
 *   the clip itself where the project still holds it - clips are
 *   shared material (ADR 0028) - and is refused by name where it was
 *   deleted since, never resurrected from the snapshot behind a hand.
 */

/** One copied note: its offset from the fragment's first tick, in ticks. */
export type CopiedNote = {
  readonly offsetTicks: number;
  readonly pitch: Pitch;
  readonly duration: DurationTicks;
  readonly velocity: Velocity;
};

/** One copied drum hit: its offset from the fragment's anchor, in ticks. */
export type CopiedHit = {
  readonly offsetTicks: number;
  readonly sound: DrumSound;
  readonly velocity: Velocity;
};

/**
 * One copied block: the clip, the track it stood on, its offset from
 * the fragment's earliest start, and the window of the clip it plays.
 * No identifier: identity is minted where it lands.
 */
export type CopiedPlacement = {
  readonly clip: Identifier;
  readonly track: TrackIndex;
  readonly offsetTicks: number;
  readonly offset: Tick;
  readonly length: DurationTicks;
};

/**
 * What the clipboard holds: nothing, or one fragment of one level.
 * Drum hits state their anchor - a bar fragment pastes at a bar, a
 * row or a whole pattern at the clip start, because a row shifted to
 * the bar a hand happened to stand in is not the row that was copied.
 */
export type Clipboard =
  | { readonly kind: 'empty' }
  | { readonly kind: 'notes'; readonly notes: readonly CopiedNote[] }
  | {
      readonly kind: 'drum-hits';
      readonly anchor: 'bar' | 'clip';
      readonly hits: readonly CopiedHit[];
    }
  | { readonly kind: 'clip'; readonly clip: Clip }
  | { readonly kind: 'placements'; readonly placements: readonly CopiedPlacement[] }
  | { readonly kind: 'instance'; readonly instance: SectionInstance }
  | { readonly kind: 'section'; readonly definition: SectionDefinition };

/** The clipboard before anything is copied. */
export const EMPTY_CLIPBOARD: Clipboard = { kind: 'empty' };

/**
 * Why a copy or a paste was refused, as data: nothing to copy, the
 * wrong kind held for the place pointed at, a fragment past its clip,
 * part, or the eight tracks, or material deleted since it was copied.
 */
export type ClipboardError =
  | { readonly kind: 'empty-fragment' }
  | { readonly kind: 'wrong-kind'; readonly held: string; readonly wanted: string }
  | { readonly kind: 'notes-outside-clip'; readonly clipLength: DurationTicks }
  | { readonly kind: 'hits-outside-clip'; readonly clipLength: DurationTicks }
  | { readonly kind: 'placements-outside-part'; readonly partLength: number }
  | { readonly kind: 'track-outside-song'; readonly track: number }
  | { readonly kind: 'clip-missing'; readonly clip: Identifier }
  | { readonly kind: 'section-missing'; readonly section: Identifier }
  | { readonly kind: 'part-missing'; readonly section: Identifier };

/** A count with its noun, plural where it is not one. */
const counted = (count: number, noun: string): string =>
  `${String(count)} ${noun}${count === 1 ? '' : 's'}`;

/** What stands held, in words a menu or a status line can state. */
export const clipboardWords = (clipboard: Clipboard): string => {
  switch (clipboard.kind) {
    case 'empty':
      return 'nothing';
    case 'notes':
      return counted(clipboard.notes.length, 'note');
    case 'drum-hits':
      return counted(clipboard.hits.length, 'drum hit');
    case 'clip':
      return `clip "${clipboard.clip.id}"`;
    case 'placements':
      return counted(clipboard.placements.length, 'block');
    case 'instance':
      return 'an instance';
    case 'section':
      return `section "${clipboard.definition.name}"`;
  }
};

/** A clipboard refusal in words a screen can show as they stand. */
export const renderClipboardError = (error: ClipboardError): string => {
  switch (error.kind) {
    case 'empty-fragment':
      return 'Nothing stands there to copy.';
    case 'wrong-kind':
      return `The clipboard holds ${error.held}; ${error.wanted} paste here.`;
    case 'notes-outside-clip':
      return `The notes would not fit this clip of ${String(error.clipLength)} ticks there. Nothing was pasted.`;
    case 'hits-outside-clip':
      return `The hits would not fit this clip of ${String(error.clipLength)} ticks there. Nothing was pasted.`;
    case 'placements-outside-part':
      return `The blocks would not fit this part of ${String(error.partLength)} ticks there. Nothing was pasted.`;
    case 'track-outside-song':
      return `A block would land on track ${String(error.track + 1)}, and the song holds eight. Nothing was pasted.`;
    case 'clip-missing':
      return `Clip "${error.clip}" is no longer in the song. Nothing was pasted.`;
    case 'section-missing':
      return `Section "${error.section}" is no longer in the song. Nothing was pasted.`;
    case 'part-missing':
      return `There is no section "${error.section}" to paste into.`;
  }
};

/** The wrong kind held, for a place that pastes something else. */
const wrongKind = (clipboard: Clipboard, wanted: string): ClipboardError => ({
  kind: 'wrong-kind',
  held: clipboardWords(clipboard),
  wanted,
});

/**
 * The selected notes as a fragment, offsets from the earliest start,
 * in selection order. A selection of nothing, or of notes the clip no
 * longer holds, copies nothing and says so.
 */
export const copyNotes = (
  clip: NoteClip,
  selection: NoteSelection,
): Either<ClipboardError, Clipboard> => {
  const notes = selection.indices.flatMap((index) => {
    const note = clip.notes[index];
    return note === undefined ? [] : [note];
  });
  if (notes.length === 0) {
    return E.left({ kind: 'empty-fragment' });
  }
  const first = Math.min(...notes.map((note) => note.start));
  return E.right({
    kind: 'notes',
    notes: notes.map((note) => ({
      offsetTicks: note.start - first,
      pitch: note.pitch,
      duration: note.duration,
      velocity: note.velocity,
    })),
  });
};

/**
 * The held notes pasted at a tick: appended, selected, pitches
 * standing, one `replace-clip`. Past the clip end is refused whole.
 * Overlap is not judged, as the piano roll never judges it: the domain
 * allows overlapping notes and every written note sounds.
 */
export const pasteNotes = (
  signature: TimeSignature,
  clip: NoteClip,
  clipboard: Clipboard,
  at: Tick,
): Either<ClipboardError, NoteEdit> => {
  if (clipboard.kind !== 'notes') {
    return E.left(wrongKind(clipboard, 'only notes'));
  }
  const length = clipLengthTicks(signature, clip);
  if (clipboard.notes.some((note) => at + note.offsetTicks + note.duration > length)) {
    return E.left({ kind: 'notes-outside-clip', clipLength: length });
  }
  const copies = clipboard.notes.map((note) => ({
    pitch: note.pitch,
    start: tickOfProven(at + note.offsetTicks),
    duration: note.duration,
    velocity: note.velocity,
  }));
  const grown: NoteClip = { ...clip, notes: [...clip.notes, ...copies] };
  return E.right({
    clip: grown,
    selection: selectionOf(copies.map((_, offset) => noteIndexOfProven(clip.notes.length + offset))),
    command: { kind: 'replace-clip', clip: grown },
  });
};

/** Hits as a fragment from an anchor tick, refused where none stand. */
const hitsFragment = (
  anchor: 'bar' | 'clip',
  from: number,
  hits: DrumClip['hits'],
): Either<ClipboardError, Clipboard> =>
  hits.length === 0
    ? E.left({ kind: 'empty-fragment' })
    : E.right({
        kind: 'drum-hits',
        anchor,
        hits: hits.map((hit) => ({
          offsetTicks: hit.start - from,
          sound: hit.sound,
          velocity: hit.velocity,
        })),
      });

/** The hits of one 0-based bar, every sound, offsets from the bar start. */
export const copyDrumBar = (
  signature: TimeSignature,
  clip: DrumClip,
  barIndex: number,
): Either<ClipboardError, Clipboard> => {
  const bar = barTicks(signature);
  const from = Math.max(0, Math.trunc(barIndex)) * bar;
  return hitsFragment(
    'bar',
    from,
    clip.hits.filter((hit) => hit.start >= from && hit.start < from + bar),
  );
};

/** One sound's row whole, offsets from the clip start. */
export const copyDrumRow = (clip: DrumClip, sound: DrumSound): Either<ClipboardError, Clipboard> =>
  hitsFragment('clip', 0, clip.hits.filter((hit) => hit.sound === sound));

/** Every hit of a pattern, offsets from the clip start. */
export const copyDrumAll = (clip: DrumClip): Either<ClipboardError, Clipboard> =>
  hitsFragment('clip', 0, clip.hits);

/** A drum edit stated whole, its command built from its clip. */
const drumEditOf = (clip: DrumClip): DrumEdit => ({
  clip,
  command: { kind: 'replace-clip', clip },
});

/**
 * The held hits pasted at a tick, one `replace-clip`: a hit landing
 * on the same sound at the same tick replaces it at the copied
 * velocity, hits nobody copied over stand, and a fragment past the
 * clip end is refused whole.
 */
export const pasteDrumHits = (
  signature: TimeSignature,
  clip: DrumClip,
  clipboard: Clipboard,
  at: Tick,
): Either<ClipboardError, DrumEdit> => {
  if (clipboard.kind !== 'drum-hits') {
    return E.left(wrongKind(clipboard, 'only drum hits'));
  }
  const length = clipLengthTicks(signature, clip);
  if (clipboard.hits.some((hit) => at + hit.offsetTicks >= length)) {
    return E.left({ kind: 'hits-outside-clip', clipLength: length });
  }
  const copies = clipboard.hits.map((hit) => ({
    sound: hit.sound,
    start: tickOfProven(at + hit.offsetTicks),
    velocity: hit.velocity,
  }));
  const kept = clip.hits.filter(
    (hit) => !copies.some((copy) => copy.sound === hit.sound && copy.start === hit.start),
  );
  return E.right(drumEditOf({ ...clip, hits: [...kept, ...copies] }));
};

/** A pattern with some hits gone, absent where nothing stood to clear. */
const cleared = (clip: DrumClip, gone: (hit: DrumClip['hits'][number]) => boolean): Option<DrumEdit> => {
  const hits = clip.hits.filter((hit) => !gone(hit));
  return hits.length === clip.hits.length ? O.none : O.some(drumEditOf({ ...clip, hits }));
};

/** One 0-based bar cleared, every sound, absent where it stood empty. */
export const clearDrumBar = (
  signature: TimeSignature,
  clip: DrumClip,
  barIndex: number,
): Option<DrumEdit> => {
  const bar = barTicks(signature);
  const from = Math.max(0, Math.trunc(barIndex)) * bar;
  return cleared(clip, (hit) => hit.start >= from && hit.start < from + bar);
};

/** One sound's row cleared, absent where it stood empty. */
export const clearDrumRow = (clip: DrumClip, sound: DrumSound): Option<DrumEdit> =>
  cleared(clip, (hit) => hit.sound === sound);

/** Every hit cleared, absent where the pattern stood empty. */
export const clearDrumClip = (clip: DrumClip): Option<DrumEdit> => cleared(clip, () => true);

/**
 * One bar again in the bar after it, the clipboard untouched: the
 * fill written once and repeated. The last bar has no next bar inside
 * the clip, and that is the paste refusal, not a wrap to the start.
 */
export const duplicateDrumBar = (
  signature: TimeSignature,
  clip: DrumClip,
  barIndex: number,
): Either<ClipboardError, DrumEdit> =>
  pipe(
    copyDrumBar(signature, clip, barIndex),
    E.chain((held) =>
      pasteDrumHits(
        signature,
        clip,
        held,
        tickOfProven((Math.max(0, Math.trunc(barIndex)) + 1) * barTicks(signature)),
      ),
    ),
  );

/** A clip whole, as it stands when copied. */
export const copyClip = (clip: Clip): Clipboard => ({ kind: 'clip', clip });

/** A pasted clip and the one command that adds it, stated together. */
export type PastedClip = { readonly clip: Clip; readonly command: Command };

/**
 * The held clip pasted into the library: the snapshot whole under a
 * fresh identifier, unplaced material like any new clip. Editing the
 * original since the copy does not reach it, which is what a copy is.
 */
export const pasteClip = (
  project: Project,
  clipboard: Clipboard,
): Either<ClipboardError, PastedClip> => {
  if (clipboard.kind !== 'clip') {
    return E.left(wrongKind(clipboard, 'only a clip'));
  }
  const clip: Clip = {
    ...clipboard.clip,
    id: freshIdentifier(project, `${clipboard.clip.id}-copy`),
  };
  return E.right({ clip, command: { kind: 'add-clip', clip } });
};

/** Blocks as a fragment, offsets from the earliest start, tracks standing. */
export const copyPlacements = (
  placements: readonly Placement[],
): Either<ClipboardError, Clipboard> => {
  if (placements.length === 0) {
    return E.left({ kind: 'empty-fragment' });
  }
  const first = Math.min(...placements.map((placement) => placement.start));
  return E.right({
    kind: 'placements',
    placements: placements.map((placement) => ({
      clip: placement.clip,
      track: placement.track,
      offsetTicks: placement.start - first,
      offset: placement.offset,
      length: placement.length,
    })),
  });
};

/** Where blocks paste: a relative tick, and a track where a hand pointed at one. */
export type PastePlace = { readonly start: Tick; readonly track: Option<TrackIndex> };

/** The blocks a paste made and the one command stating them. */
export type PastedPlacements = {
  readonly placements: readonly Placement[];
  readonly command: Command;
};

/** Every identifier the project holds, for minting past all of them. */
const takenIdentifiers = (project: Project): ReadonlySet<string> =>
  new Set<string>([
    ...project.tracks.map((track) => track.id),
    ...project.clips.map((clip) => clip.id),
    ...project.placements.map((placement) => placement.id),
    ...project.sectionDefinitions.map((section) => section.id),
    ...project.sectionDefinitions.flatMap((section) =>
      section.placements.map((placement) => placement.id),
    ),
    ...project.sequence.map((instance) => instance.id),
  ]);

/** One fresh identifier of a shape, past a stated set of taken names. */
const freshPast = (taken: ReadonlySet<string>, prefix: string): Identifier => {
  const base = E.isRight(parseIdentifier(`${prefix}-1`)) ? prefix : 'id';
  /** The first numbered candidate that is legal and free. */
  const seek = (attempt: number): Identifier => {
    const candidate = parseIdentifier(`${base}-${String(attempt)}`);
    return E.isRight(candidate) && !taken.has(candidate.right)
      ? candidate.right
      : seek(attempt + 1);
  };
  return seek(1);
};

/**
 * Blocks minted whole: identifiers fresh past the project and past
 * each other, in fragment order, so one paste is never two blocks
 * answering to one name.
 */
const mintedPlacements = (
  project: Project,
  wanted: readonly Omit<Placement, 'id'>[],
): readonly Placement[] =>
  wanted.reduce<readonly Placement[]>((made, placement) => {
    const taken = new Set<string>([...takenIdentifiers(project), ...made.map((copy) => copy.id)]);
    return [...made, { ...placement, id: freshPast(taken, placement.clip) }];
  }, []);

/**
 * The held blocks, or the held clip whole, pasted into one part as one
 * `update-section-definition`. A stated track shifts the fragment as
 * one shape - its topmost block lands there, so a single block lands
 * exactly where it was pointed - and no stated track keeps the tracks
 * copied. Past the part end, off the eight tracks, or naming a clip
 * deleted since is refused whole; overlap and clip kind against
 * track are the domain's judgment on the command.
 */
export const pasteIntoSection = (
  project: Project,
  sectionId: Identifier,
  clipboard: Clipboard,
  place: PastePlace,
): Either<ClipboardError, PastedPlacements> => {
  const definition = definitionOf(project, sectionId);
  if (definition === undefined) {
    return E.left({ kind: 'part-missing', section: sectionId });
  }
  const fragment: Either<ClipboardError, readonly CopiedPlacement[]> =
    clipboard.kind === 'placements'
      ? E.right(clipboard.placements)
      : clipboard.kind === 'clip'
        ? pipe(
            O.fromNullable(project.clips.find((clip) => clip.id === clipboard.clip.id)),
            E.fromOption((): ClipboardError => ({ kind: 'clip-missing', clip: clipboard.clip.id })),
            E.map((clip) => [
              {
                clip: clip.id,
                track: O.isSome(place.track) ? place.track.value : clipboardTrack(project, clip),
                offsetTicks: 0,
                offset: tickOfProven(0),
                length: clipLengthTicks(project.timeSignature, clip),
              },
            ]),
          )
        : E.left(wrongKind(clipboard, 'only blocks or a clip'));
  if (E.isLeft(fragment)) {
    return fragment;
  }
  const blocks = fragment.right;
  const missing = blocks.find((block) => !project.clips.some((clip) => clip.id === block.clip));
  if (missing !== undefined) {
    return E.left({ kind: 'clip-missing', clip: missing.clip });
  }
  const partLength = definition.bars * barTicks(project.timeSignature);
  if (blocks.some((block) => place.start + block.offsetTicks + block.length > partLength)) {
    return E.left({ kind: 'placements-outside-part', partLength });
  }
  const shift =
    O.isSome(place.track) && blocks.length > 0
      ? place.track.value - Math.min(...blocks.map((block) => block.track))
      : 0;
  const landed = blocks.map((block) => ({ block, track: parseTrackIndex(block.track + shift) }));
  const outside = landed.find((entry) => E.isLeft(entry.track));
  if (outside !== undefined) {
    return E.left({ kind: 'track-outside-song', track: outside.block.track + shift });
  }
  const placements = mintedPlacements(
    project,
    landed.flatMap((entry) =>
      E.isRight(entry.track)
        ? [
            {
              clip: entry.block.clip,
              track: entry.track.right,
              start: tickOfProven(place.start + entry.block.offsetTicks),
              offset: entry.block.offset,
              length: entry.block.length,
            },
          ]
        : [],
    ),
  );
  return E.right({
    placements,
    command: {
      kind: 'update-section-definition',
      section: { ...definition, placements: [...definition.placements, ...placements] },
    },
  });
};

/**
 * The track a copied clip pastes on where no hand pointed at one: the
 * first track of its kind, because a keyboard paste states a tick and
 * the clip's kind states the rest. A valid project always holds one.
 */
const clipboardTrack = (project: Project, clip: Clip): TrackIndex => {
  const track = project.tracks.find((candidate) =>
    clip.kind === 'drum' ? candidate.kind === 'drums' : candidate.kind !== 'drums',
  );
  if (track === undefined) {
    throw new Error('A valid project held no track for a clip kind');
  }
  return track.index;
};

/** One appearance whole, exceptions and all, as it stands when copied. */
export const copyInstance = (instance: SectionInstance): Clipboard => ({
  kind: 'instance',
  instance,
});

/** A pasted instance and the one command that sequences it. */
export type PastedInstance = { readonly instance: SectionInstance; readonly command: Command };

/**
 * The held instance sequenced again at a position or the end,
 * exceptions standing, a stated label gaining `copy` as duplication
 * reads it. A part deleted since the copy is refused by name; an
 * override the part has since outgrown is the domain's refusal.
 */
export const pasteInstance = (
  project: Project,
  clipboard: Clipboard,
  at: Option<number>,
): Either<ClipboardError, PastedInstance> => {
  if (clipboard.kind !== 'instance') {
    return E.left(wrongKind(clipboard, 'only an instance'));
  }
  if (definitionOf(project, clipboard.instance.section) === undefined) {
    return E.left({ kind: 'section-missing', section: clipboard.instance.section });
  }
  const instance: SectionInstance = {
    ...clipboard.instance,
    id: freshIdentifier(project, 'instance'),
    name: pipe(
      clipboard.instance.name,
      O.map((name) => `${name} copy`),
    ),
  };
  return E.right({ instance, command: { kind: 'insert-instance', instance, at } });
};

/** One part whole, as it stands when copied. */
export const copySection = (definition: SectionDefinition): Clipboard => ({
  kind: 'section',
  definition,
});

/** A pasted part and the one command that adds it. */
export type PastedSection = { readonly definition: SectionDefinition; readonly command: Command };

/**
 * The held part pasted as a new part: chords and blocks whole under
 * fresh identifiers, the first `copy` name nobody holds, unused until
 * the sequence names it. A clip deleted since the copy refuses the
 * whole part by that clip's name.
 */
export const pasteSection = (
  project: Project,
  clipboard: Clipboard,
): Either<ClipboardError, PastedSection> => {
  if (clipboard.kind !== 'section') {
    return E.left(wrongKind(clipboard, 'only a section'));
  }
  const source = clipboard.definition;
  const missing = source.placements.find(
    (placement) => !project.clips.some((clip) => clip.id === placement.clip),
  );
  if (missing !== undefined) {
    return E.left({ kind: 'clip-missing', clip: missing.clip });
  }
  const names = new Set(project.sectionDefinitions.map((section) => section.name));
  /** The first copy name nobody holds. */
  const seekName = (attempt: number): string => {
    const name = attempt === 1 ? `${source.name} copy` : `${source.name} copy ${String(attempt)}`;
    return names.has(name) ? seekName(attempt + 1) : name;
  };
  const definition: SectionDefinition = {
    ...source,
    id: freshIdentifier(project, 'section'),
    name: seekName(1),
    placements: mintedPlacements(
      project,
      source.placements.map((placement) => ({
        clip: placement.clip,
        track: placement.track,
        start: placement.start,
        offset: placement.offset,
        length: placement.length,
      })),
    ),
  };
  return E.right({ definition, command: { kind: 'add-section-definition', section: definition } });
};

/** What a clipboard key means, or none where the key is another verb's. */
export type ClipboardKey = 'cut' | 'copy' | 'paste' | 'duplicate' | 'select-all' | 'none';

/**
 * The clipboard verbs a key states, under the command modifier alone:
 * Ctrl or Cmd with X, C, V, D, and A, the spellings every editor
 * taught. Without the modifier the letters are music - X strikes a
 * drum, C is a pitch - so no screen reads them here first.
 */
export const clipboardKeyOf = (key: string, modifier: 'command' | 'none'): ClipboardKey => {
  if (modifier === 'none') {
    return 'none';
  }
  switch (key.toLowerCase()) {
    case 'x':
      return 'cut';
    case 'c':
      return 'copy';
    case 'v':
      return 'paste';
    case 'd':
      return 'duplicate';
    case 'a':
      return 'select-all';
    default:
      return 'none';
  }
};
