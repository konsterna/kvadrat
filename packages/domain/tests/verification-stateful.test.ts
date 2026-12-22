import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { Command } from '../src/commands.ts';
import { applyCommand } from '../src/commands.ts';
import type { ChordSlot } from '../src/music.ts';
import { barTicks, parsePitchClass, parseTimeSignature } from '../src/music.ts';
import type { Effects, MixerSettings, PresetSlotState } from '../src/preset.ts';
import {
  parseBarNumber,
  parsePan,
  parsePercent,
  parsePresetSlot,
  parseSwing,
  parseTempo,
} from '../src/primitives.ts';
import type { Clip, Placement, Project, Scene, Section } from '../src/project.ts';
import { createProject } from '../src/project.ts';
import { songBars } from '../src/timeline.ts';
import {
  drumClip,
  durationOf,
  emptyData,
  id,
  noteClip,
  noteOf,
  parts,
  placementOf,
  projectOf,
  sectionOf,
  tickOf,
  trackIndex,
  unwrap,
} from './project-fixtures.ts';
import { acceptedProjectViolations, propertyRuns } from './verification-support.ts';

/**
 * Stateful command verification, `docs/verification.md` propositions
 * S1 to S3: random sequences of edits, interpreted against the
 * project they actually meet, never break an invariant.
 *
 * A generated command stated in the abstract would mostly name clips
 * and placements that do not exist, and a sequence of rejections
 * verifies little. So a generated specification is an action and
 * three numbers, and the interpreter below resolves it against the
 * current project: an existing clip or placement chosen by position,
 * a fresh identifier from the step, a start on the current meter's
 * bar grid with a jitter, a window inside its clip. Most commands are
 * therefore the kind of edit a screen makes, and a stated minority
 * are wrong on purpose (an unknown identifier, an empty title, a
 * continuation with nothing before it, a meter that shrinks the song
 * under its placements, a block dropped where another may already
 * be). Overlap, shrinkage, and removal of material in use arise from
 * the sequence itself rather than being scripted.
 *
 * This is model-based testing in substance without a second model:
 * the propositions are the oracle. Every accepted state revalidates
 * through `createProject` and satisfies the placement, timeline, and
 * section propositions stated independently in
 * `verification-support.ts`; every command, accepted or refused,
 * leaves the project it was given byte for byte as it was; and a
 * refused command changes nothing, so the sequence continues from
 * the same project.
 */

/**
 * Every command kind, with completeness left to the compiler: a new
 * command variant makes `MissingAction` a real type and the
 * assignment below an error, so this generator cannot silently fall
 * behind the command ADT.
 */
const ACTIONS = [
  'set-title',
  'set-author',
  'set-comment',
  'set-tempo',
  'set-swing',
  'set-key',
  'set-drum-kit',
  'set-time-signature',
  'set-effects',
  'add-clip',
  'replace-clip',
  'remove-clip',
  'rename-clip',
  'add-section',
  'update-section',
  'remove-section',
  'place-clip',
  'move-placement',
  'set-placement-span',
  'duplicate-placement',
  'remove-placement',
  'add-section-definition',
  'update-section-definition',
  'remove-section-definition',
  'place-in-section',
  'update-section-placement',
  'remove-section-placement',
  'insert-instance',
  'remove-instance',
  'move-instance',
  'set-instance-override',
  'clear-instance-override',
  'set-instance-silence',
  'set-instance-label',
  'clear-instance-exceptions',
  'add-scene',
  'update-scene',
  'remove-scene',
  'clear-scenes',
  'set-track-preset',
  'set-track-mixer',
  'set-track-role',
  'set-track-name',
  'set-preset-slot',
  'generate-draft',
  'apply-structure-template',
  'add-drum-pattern',
] as const satisfies readonly Command['kind'][];

/** Command kinds this generator does not make. There are none. */
type MissingAction = Exclude<Command['kind'], (typeof ACTIONS)[number]>;

const actionsComplete: MissingAction extends never ? true : never = true;

/** One generated edit before it meets a project: an action, three numbers. */
type CommandSpec = {
  readonly action: (typeof ACTIONS)[number];
  readonly first: number;
  readonly second: number;
  readonly third: number;
};

/**
 * Edits, weighted toward the arrangement: a sequence that is mostly
 * tempo and title changes would pass while saying nothing about
 * placements.
 */
const commandSpec: fc.Arbitrary<CommandSpec> = fc.record({
  action: fc.oneof(
    {
      weight: 5,
      arbitrary: fc.constantFrom(
        'place-clip' as const,
        'move-placement' as const,
        'set-placement-span' as const,
        'duplicate-placement' as const,
        'remove-placement' as const,
        'add-clip' as const,
        'replace-clip' as const,
      ),
    },
    {
      weight: 2,
      arbitrary: fc.constantFrom(
        'add-section' as const,
        'update-section' as const,
        'remove-section' as const,
        'remove-clip' as const,
        'add-scene' as const,
        'update-scene' as const,
        'remove-scene' as const,
        'clear-scenes' as const,
        'set-time-signature' as const,
      ),
    },
    { weight: 2, arbitrary: fc.constantFrom(...ACTIONS) },
  ),
  first: fc.integer({ min: 0, max: 1000 }),
  second: fc.integer({ min: 0, max: 1000 }),
  third: fc.integer({ min: 0, max: 1000 }),
});

/** A permille of an inclusive bound, whole ticks throughout. */
const within = (value: number, bound: number): number =>
  bound <= 0 ? 0 : Math.floor((value / 1000) * bound);

/** A percent from a generated number. */
const percent = (value: number) => unwrap(parsePercent(value % 101));

/**
 * The song a sequence starts from: two sections, one stating chords
 * and one not, three clips with content, blocks on chip and drum
 * tracks, and a scene, so the first command already has material to
 * break.
 */
const startingProject = (): Project =>
  projectOf({
    ...emptyData(),
    clips: [
      noteClip('note-a', 2, [noteOf(0, 960, 60), noteOf(960, 480, 64), noteOf(1920, 1920, 67)]),
      noteClip('note-b', 1, [noteOf(0, 240, 72), noteOf(480, 240, 74)]),
      drumClip('drums-a', 2, [
        ['kick', 0],
        ['snare', 960],
        ['hat', 480],
        ['kick', 1920],
        ['crash', 2880],
      ]),
    ],
    ...parts(
      [
        {
        ...sectionOf('Verse', 8),
        chords: O.some(
          Array.from({ length: 8 }, (_, index): readonly ChordSlot[] => [
            index === 0
              ? { kind: 'chord', chord: { root: 9, quality: 'm', bass: O.none } }
              : { kind: 'continuation' },
          ]),
        ),
      },
        sectionOf('Chorus', 4),
      ],
      [
      placementOf('lead-1', 0, 'note-a', 0, 3840),
      placementOf('lead-2', 0, 'note-b', 7680, 1920),
      placementOf('bass-1', 3, 'note-a', 1920, 1920, 1920),
        placementOf('drums-1', 7, 'drums-a', 0, 3840),
      ],
    ),
    scenes: [
      {
        name: 'Verse',
        clips: [
          { track: trackIndex(0), clip: id('note-a') },
          { track: trackIndex(7), clip: id('drums-a') },
        ],
      },
    ],
  });

/** A clip the project has, chosen by position, if it has any of a kind. */
const clipAt = (project: Project, at: number, kind?: Clip['kind']): Clip | undefined => {
  const clips = kind === undefined ? project.clips : project.clips.filter((clip) => clip.kind === kind);
  return clips.length === 0 ? undefined : clips[at % clips.length];
};

/** A placement the project has, chosen by position, if it has any. */
const placementAt = (project: Project, at: number): Placement | undefined =>
  project.placements.length === 0
    ? undefined
    : project.placements[at % project.placements.length];

/**
 * A start tick on the current bar grid with a jitter, sometimes one
 * bar past the song so shrinkage and the song end are met in sequence.
 */
const startTick = (project: Project, spec: CommandSpec): number => {
  const bar = barTicks(project.timeSignature);
  return (spec.first % (songBars(project) + 1)) * bar + within(spec.second, Math.floor(bar / 2));
};

/** A clip with content inside it under the current meter. */
const freshClip = (
  project: Project,
  name: string,
  kind: Clip['kind'],
  bars: number,
  spec: CommandSpec,
): Clip => {
  const ticks = bars * barTicks(project.timeSignature);
  const start = within(spec.second, ticks - 1);
  return kind === 'drum'
    ? drumClip(name, bars, [
        ['kick', 0],
        ['snare', start],
      ])
    : noteClip(name, bars, [
        noteOf(0, Math.min(480, ticks), 60 + (spec.third % 12)),
        noteOf(start, 1 + within(spec.third, ticks - start - 1), 67),
      ]);
};

/**
 * A section as an edit states one: no chords, one slot per bar, and
 * sometimes an opening continuation, which is sound only where the
 * chain carries into it.
 */
const statedSection = (name: string, spec: CommandSpec): Section => {
  const bars = 1 + (spec.second % 6);
  const opening: ChordSlot =
    spec.third % 5 === 0
      ? { kind: 'continuation' }
      : spec.third % 5 === 1
        ? { kind: 'no-chord' }
        : {
            kind: 'chord',
            chord: { root: unwrap(parsePitchClass(spec.third % 12)), quality: 'm7', bass: O.none },
          };
  return {
    ...sectionOf(name, bars),
    chords:
      spec.first % 3 === 0
        ? O.none
        : O.some(
            Array.from({ length: bars }, (_, index): readonly ChordSlot[] => [
              index === 0 ? opening : { kind: 'continuation' },
            ]),
          ),
  };
};

/** A scene over clips the project has, or an empty one. */
const statedScene = (project: Project, name: string, spec: CommandSpec): Scene => {
  const note = clipAt(project, spec.first, 'note');
  const drums = clipAt(project, spec.second, 'drum');
  return {
    name,
    clips:
      spec.third % 3 === 0
        ? []
        : [
            ...(note === undefined ? [] : [{ track: trackIndex(spec.first % 7), clip: note.id }]),
            ...(drums === undefined ? [] : [{ track: trackIndex(7), clip: drums.id }]),
          ],
  };
};

/** Effects and mixer settings inside their bounds. */
const statedEffects = (spec: CommandSpec): Effects => ({
  delay: {
    division: (['4n', '8n', '8n.', '16n', '8t'] as const)[spec.first % 5] ?? '8n.',
    feedback: percent(spec.second),
    level: percent(spec.third),
  },
  reverb: { size: percent(spec.first), level: percent(spec.second) },
});

/** One track in the mixer, inside its bounds. */
const statedMixer = (spec: CommandSpec): MixerSettings => ({
  volume: percent(spec.first),
  pan: unwrap(parsePan((spec.second % 201) - 100)),
  state: (['on', 'muted', 'solo'] as const)[spec.third % 3] ?? 'on',
  delaySend: percent(spec.second),
  reverbSend: percent(spec.third),
});

/** A preset slot state: empty, or a preset the parsers accept. */
const statedPreset = (step: number, spec: CommandSpec): PresetSlotState =>
  spec.third % 4 === 0
    ? { kind: 'empty' }
    : {
        kind: 'occupied',
        preset: {
          name: id(`preset-${String(step)}`),
          voice: { kind: 'pulse', duty: 25, dutyEnvelope: O.none },
          volumeEnvelope: O.some({ values: [15, 12, spec.first % 16], loopStart: O.some(2) }),
          pitchEnvelope: O.none,
          arpeggio: spec.second % 2 === 0 ? O.some({ semitones: [0, 12], framesPerStep: 2 }) : O.none,
          vibrato: O.none,
        },
      };

/**
 * One generated specification resolved against the project it meets.
 * Exhaustive over the command ADT, so a new variant is a compile
 * error here as well as in the action list.
 */
const commandOf = (project: Project, step: number, spec: CommandSpec): Command => {
  const bar = barTicks(project.timeSignature);
  const placement = placementAt(project, spec.first);
  const namedPlacement =
    placement === undefined || spec.third % 11 === 0 ? id('missing') : placement.id;
  switch (spec.action) {
    case 'set-title':
      return { kind: 'set-title', title: spec.third % 13 === 0 ? '' : `Song ${String(step)}` };
    case 'set-author':
      return {
        kind: 'set-author',
        author: spec.first % 2 === 0 ? O.none : O.some(spec.third % 13 === 0 ? '' : 'An agent'),
      };
    case 'set-comment':
      return { kind: 'set-comment', comment: spec.first % 2 === 0 ? O.none : O.some('A draft') };
    case 'set-tempo':
      return { kind: 'set-tempo', tempo: unwrap(parseTempo(40 + (spec.first % 201))) };
    case 'set-swing':
      return { kind: 'set-swing', swing: unwrap(parseSwing(spec.first % 101)) };
    case 'set-key':
      return {
        kind: 'set-key',
        key:
          spec.first % 3 === 0
            ? O.none
            : O.some({
                root: unwrap(parsePitchClass(spec.second % 12)),
                mode: spec.third % 2 === 0 ? 'major' : 'minor',
              }),
      };
    case 'set-drum-kit':
      return { kind: 'set-drum-kit', drumKit: spec.first % 2 === 0 ? 'acoustic' : 'electronic' };
    case 'set-time-signature': {
      // Bars as long as 4/4, longer, and shorter: a shorter bar can
      // shrink clips and the song under their placements, and the
      // one-slot chord bars stay legal in all of them.
      const meters = [
        [4, 4],
        [8, 8],
        [2, 2],
        [6, 4],
        [5, 4],
        [3, 4],
        [6, 8],
        [7, 8],
      ] as const;
      const [numerator, denominator] = meters[spec.first % meters.length] ?? [4, 4];
      return {
        kind: 'set-time-signature',
        timeSignature: unwrap(parseTimeSignature(numerator, denominator)),
      };
    }
    case 'set-effects':
      return { kind: 'set-effects', effects: statedEffects(spec) };
    case 'add-clip':
      return {
        kind: 'add-clip',
        clip: freshClip(
          project,
          `clip-${String(step)}`,
          spec.first % 4 === 0 ? 'drum' : 'note',
          1 + (spec.second % 2),
          spec,
        ),
      };
    case 'replace-clip': {
      const clip = clipAt(project, spec.first);
      return {
        kind: 'replace-clip',
        clip:
          clip === undefined
            ? freshClip(project, 'missing', 'note', 1, spec)
            : freshClip(
                project,
                clip.id,
                clip.kind,
                // Usually the length it had, so its placements still
                // fit; sometimes shorter, which they may not survive.
                spec.third % 4 === 0 ? 1 : clip.bars,
                spec,
              ),
      };
    }
    case 'remove-clip':
      return { kind: 'remove-clip', clip: clipAt(project, spec.first)?.id ?? id('missing') };
    case 'rename-clip':
      return {
        kind: 'rename-clip',
        clip: clipAt(project, spec.first)?.id ?? id('missing'),
        // Usually a fresh name the references must follow; sometimes
        // another clip's name, which validation must refuse.
        id:
          spec.third % 4 === 0
            ? (clipAt(project, spec.second)?.id ?? id('missing'))
            : id(`renamed-${String(step)}`),
      };
    case 'add-section':
      return {
        kind: 'add-section',
        section: statedSection(`Section ${String(step)}`, spec),
        at:
          spec.third % 3 === 0
            ? O.none
            : O.some(spec.first % (project.sections.length + 1)),
      };
    case 'update-section':
      return {
        kind: 'update-section',
        sectionIndex: spec.first % (project.sections.length + 1),
        section: statedSection(`Section ${String(step)}`, spec),
      };
    case 'remove-section':
      return {
        kind: 'remove-section',
        sectionIndex: spec.first % (project.sections.length + 1),
      };
    case 'place-clip': {
      const track = spec.second % 8;
      const clip = clipAt(project, spec.first, track === 7 ? 'drum' : 'note');
      const clipTicks = (clip?.bars ?? 1) * bar;
      const length = 1 + within(spec.third, Math.min(bar, clipTicks) - 1);
      return {
        kind: 'place-clip',
        placement: placementOf(
          `p-${String(step)}`,
          track,
          clip?.id ?? 'missing',
          startTick(project, spec),
          length,
          within(spec.second, clipTicks - length),
        ),
      };
    }
    case 'move-placement':
      return {
        kind: 'move-placement',
        placement: namedPlacement,
        track: trackIndex(spec.second % 8),
        start: tickOf(startTick(project, spec)),
      };
    case 'set-placement-span': {
      const clip = project.clips.find((candidate) => candidate.id === placement?.clip);
      const clipTicks = (clip?.bars ?? 1) * bar;
      const length = 1 + within(spec.third, Math.min(2 * bar, clipTicks) - 1);
      return {
        kind: 'set-placement-span',
        placement: namedPlacement,
        start: tickOf(spec.second % 2 === 0 ? (placement?.start ?? 0) : startTick(project, spec)),
        offset: tickOf(within(spec.second, clipTicks - length)),
        length: durationOf(length),
      };
    }
    case 'duplicate-placement':
      return {
        kind: 'duplicate-placement',
        source: namedPlacement,
        id: id(`p-${String(step)}`),
        track: trackIndex(spec.third % 3 === 0 ? spec.second % 8 : (placement?.track ?? 0)),
        start: tickOf(startTick(project, spec)),
      };
    case 'remove-placement':
      return { kind: 'remove-placement', placement: namedPlacement };
    case 'add-section-definition':
      return {
        kind: 'add-section-definition',
        section: {
          id: id(`part-${String(step)}`),
          ...statedSection(`Part ${String(step)}`, spec),
          placements: [],
        },
      };
    case 'update-section-definition': {
      const section = project.sectionDefinitions[spec.first % project.sectionDefinitions.length];
      return {
        kind: 'update-section-definition',
        section:
          section === undefined
            ? { id: id('missing'), ...statedSection('Missing', spec), placements: [] }
            : { ...section, name: `Part ${String(step)}` },
      };
    }
    case 'remove-section-definition':
      return {
        kind: 'remove-section-definition',
        section:
          project.sectionDefinitions[spec.first % project.sectionDefinitions.length]?.id ??
          id('missing'),
      };
    case 'place-in-section': {
      const section = project.sectionDefinitions[spec.first % project.sectionDefinitions.length];
      const track = spec.second % 8;
      const clip = clipAt(project, spec.first, track === 7 ? 'drum' : 'note');
      return {
        kind: 'place-in-section',
        section: section?.id ?? id('missing'),
        placement: placementOf(
          `p-${String(step)}`,
          track,
          clip?.id ?? 'missing',
          (spec.second % (section?.bars ?? 1)) * bar,
          Math.min(bar, (clip?.bars ?? 1) * bar),
        ),
      };
    }
    case 'update-section-placement': {
      const section = project.sectionDefinitions.find((candidate) => candidate.placements.length > 0);
      const current = section?.placements[0];
      return {
        kind: 'update-section-placement',
        section: section?.id ?? id('missing'),
        placement: current ?? placementOf('missing', 0, 'missing', 0, bar),
      };
    }
    case 'remove-section-placement': {
      const section = project.sectionDefinitions.find((candidate) => candidate.placements.length > 0);
      return {
        kind: 'remove-section-placement',
        section: section?.id ?? id('missing'),
        placement: section?.placements[0]?.id ?? id('missing'),
      };
    }
    case 'insert-instance':
      return {
        kind: 'insert-instance',
        instance: {
          id: id(`inst-${String(step)}`),
          section:
            project.sectionDefinitions[spec.first % project.sectionDefinitions.length]?.id ??
            id('missing'),
          name: spec.third % 3 === 0 ? O.some(`Again ${String(step)}`) : O.none,
          overrides: [],
          silencedTracks: [],
        },
        at: spec.third % 3 === 0 ? O.none : O.some(spec.first % (project.sequence.length + 1)),
      };
    case 'remove-instance':
      return {
        kind: 'remove-instance',
        instance: project.sequence[spec.first % project.sequence.length]?.id ?? id('missing'),
      };
    case 'move-instance':
      return {
        kind: 'move-instance',
        instance: project.sequence[spec.first % project.sequence.length]?.id ?? id('missing'),
        to: spec.second % project.sequence.length,
      };
    case 'set-instance-override': {
      const track = spec.second % 8;
      const clip = clipAt(project, spec.first, track === 7 ? 'drum' : 'note');
      return {
        kind: 'set-instance-override',
        instance: project.sequence[spec.first % project.sequence.length]?.id ?? id('missing'),
        override: {
          track: trackIndex(track),
          bar: unwrap(parseBarNumber(1 + (spec.second % 4))),
          clip: spec.third % 3 === 0 || clip === undefined ? O.none : O.some(clip.id),
        },
      };
    }
    case 'clear-instance-override':
      return {
        kind: 'clear-instance-override',
        instance: project.sequence[spec.first % project.sequence.length]?.id ?? id('missing'),
        track: trackIndex(spec.second % 8),
        bar: unwrap(parseBarNumber(1 + (spec.second % 4))),
      };
    case 'set-instance-silence':
      return {
        kind: 'set-instance-silence',
        instance: project.sequence[spec.first % project.sequence.length]?.id ?? id('missing'),
        track: trackIndex(spec.second % 8),
        state: spec.third % 2 === 0 ? 'silenced' : 'sounding',
      };
    case 'set-instance-label':
      return {
        kind: 'set-instance-label',
        instance: project.sequence[spec.first % project.sequence.length]?.id ?? id('missing'),
        name: spec.second % 3 === 0 ? O.none : O.some(spec.third % 13 === 0 ? '' : `Part ${String(step)}`),
      };
    case 'clear-instance-exceptions':
      return {
        kind: 'clear-instance-exceptions',
        instance: project.sequence[spec.first % project.sequence.length]?.id ?? id('missing'),
      };
    case 'add-scene':
      return { kind: 'add-scene', scene: statedScene(project, `Scene ${String(step)}`, spec) };
    case 'update-scene':
      return {
        kind: 'update-scene',
        sceneIndex: spec.first % (project.scenes.length + 1),
        scene: statedScene(project, `Scene ${String(step)}`, spec),
      };
    case 'remove-scene':
      return { kind: 'remove-scene', sceneIndex: spec.first % (project.scenes.length + 1) };
    case 'clear-scenes':
      return { kind: 'clear-scenes' };
    case 'set-track-preset':
      return {
        kind: 'set-track-preset',
        track: trackIndex(spec.first % 8),
        preset: unwrap(parsePresetSlot(spec.second % 256)),
      };
    case 'set-track-mixer':
      return {
        kind: 'set-track-mixer',
        track: trackIndex(spec.first % 8),
        mixer: statedMixer(spec),
      };
    case 'set-track-role':
      return {
        kind: 'set-track-role',
        track: trackIndex(spec.first % 8),
        role:
          (['lead', 'harmony', 'arp', 'bass', 'pad', 'noise', 'other'] as const)[
            spec.second % 7
          ] ?? 'other',
      };
    case 'set-track-name':
      return {
        kind: 'set-track-name',
        track: trackIndex(spec.first % 8),
        name: spec.second % 2 === 0 ? O.none : O.some(`Track ${String(step)}`),
      };
    case 'set-preset-slot':
      return {
        kind: 'set-preset-slot',
        slot: unwrap(parsePresetSlot(spec.first % 256)),
        state: statedPreset(step, spec),
      };
    case 'apply-structure-template':
      return {
        kind: 'apply-structure-template',
        template: {
          template: (['pop-form', 'aaba', 'technopop-form'] as const)[spec.first % 3] ?? 'pop-form',
          harmony: spec.second % 2 === 0 ? 'empty' : 'suggested',
        },
      };
    case 'add-drum-pattern':
      return {
        kind: 'add-drum-pattern',
        pattern: {
          pattern: ([
            'four-on-the-floor',
            'eight-beat',
            'sixteen-beat',
            'half-time',
            'double-time',
            'fill-one-bar',
            'fill-two-bars',
          ] as const)[spec.first % 7] ?? 'eight-beat',
          clip: id(`lib-${String(step % 4)}`),
        },
      };
    case 'generate-draft':
      return {
        kind: 'generate-draft',
        draft: {
          section:
            project.sectionDefinitions[spec.first % project.sectionDefinitions.length]?.id ??
            id('missing'),
          style: (['technopop', 'chiptune', 'lullaby'] as const)[spec.second % 3] ?? 'technopop',
          parts:
            spec.third % 5 === 0
              ? []
              : spec.third % 2 === 0
                ? ['bass', 'arpeggio', 'pad', 'drums']
                : ['bass', 'drums'],
          mode: spec.second % 2 === 0 ? 'fill-empty' : 'replace',
        },
      };
  }
};

/** What one sequence did, so the generator itself can be judged. */
type SequenceOutcome = {
  readonly attempted: readonly string[];
  readonly accepted: readonly string[];
  readonly refused: number;
};

describe('S1 to S3: random command sequences', () => {
  it('never break an invariant, never mutate, and refuse without changing anything', async () => {
    expect(actionsComplete).toBe(true);
    const outcomes: SequenceOutcome[] = [];
    await fc.assert(
      fc.property(
        fc.array(commandSpec, { minLength: 8, maxLength: 32 }),
        (specs) => {
          const end = specs.reduce<{ readonly project: Project; readonly outcome: SequenceOutcome }>(
            (state, spec, step) => {
              const before = JSON.stringify(state.project);
              const result = applyCommand(state.project, commandOf(state.project, step, spec));
              // S2: accepted or refused, the project given is as it was.
              expect(JSON.stringify(state.project)).toBe(before);
              const outcome: SequenceOutcome = {
                attempted: [...state.outcome.attempted, spec.action],
                accepted: E.isRight(result)
                  ? [...state.outcome.accepted, spec.action]
                  : state.outcome.accepted,
                refused: state.outcome.refused + (E.isLeft(result) ? 1 : 0),
              };
              if (E.isLeft(result)) {
                // S3: a refusal is data, and the sequence continues
                // from the same project object, not a repaired one.
                return { project: state.project, outcome };
              }
              // S1: every accepted state revalidates whole and
              // satisfies the propositions stated independently.
              expect(E.isRight(createProject(result.right))).toBe(true);
              expect(acceptedProjectViolations(result.right)).toEqual([]);
              return { project: result.right, outcome };
            },
            {
              project: startingProject(),
              outcome: { attempted: [], accepted: [], refused: 0 },
            },
          );
          outcomes.push(end.outcome);
        },
      ),
      propertyRuns(20261231, 80),
    );
    const attempted = outcomes.flatMap((outcome) => outcome.attempted);
    const accepted = outcomes.flatMap((outcome) => outcome.accepted);
    const refused = outcomes.reduce((total, outcome) => total + outcome.refused, 0);
    // The generator is part of the statement, so it is judged too: at
    // this seed every command kind is attempted, both answers occur
    // in number, and acceptance is the common case rather than a
    // sequence of rejections verifying little. The floors are well
    // under what the seed produces; they exist to catch a generator
    // that has gone degenerate, not to pin an exact count.
    expect(new Set(attempted)).toEqual(new Set(ACTIONS));
    expect(refused).toBeGreaterThan(attempted.length / 10);
    expect(accepted.length).toBeGreaterThan(attempted.length / 2);
    expect(new Set(accepted).size).toBeGreaterThanOrEqual(24);
    // A second alone, a few under a parallel suite on a small runner:
    // the timeout is headroom for the runner, not for more runs.
  }, 30_000);
});
