import type { DrumKit, DrumSound } from '@kvadrat/domain/music';
import { barTicks } from '@kvadrat/domain/music';
import type { MixerState, Preset } from '@kvadrat/domain/preset';
import type { BarCount, Identifier, Pitch, Tempo, Tick, Velocity } from '@kvadrat/domain/primitives';
import type { Clip, Project, Track } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import { TRACK_COUNT } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { DspCharacter, SampleRate, Seed } from './dsp-options.ts';
import { DEFAULT_DSP_CHARACTER, DEFAULT_SEED } from './dsp-options.ts';
import type { MasterSpec } from './kernel.ts';
import type { LoopCatalog } from './loop-performance.ts';
import type { RenderError } from './plan.ts';
import { CHIP_VOICE_LEVEL, gainsOf, masterSpecOf, presetOf } from './plan.ts';
import { swungStartTick, tickDurationToSamples } from './timing.ts';

/**
 * A project compiled for the loop machine (ADR 0022), beside the
 * arrangement plan and never instead of it: the same clips, presets,
 * mixer gains, swing, and master section, stated as what a performance
 * needs rather than as one timeline. Where an arrangement plan is
 * every event at its absolute sample, a loop plan is every launchable
 * clip at its own bars, because when a clip sounds is the performer's
 * decision and no plan can state it ahead.
 *
 * Two project facts are deliberately not baked in. Mute and solo are
 * the performance's own gain stage, seeded from the project and never
 * written back, so a muted track's clips are compiled whole and an
 * unmute mid-bar hears the clip where it stands. And a clip in no scene
 * is not here: the grid is scenes by tracks, a clip becomes launchable
 * by being put in a scene, and compiling every clip onto every track
 * it could fit would send a worklet a library to play a grid.
 */

/**
 * Everything compiling a loop plan needs besides the project: the
 * rate, the seed, and the DSP character. No tail, because a
 * performance has no end to state one past, and no kits, for the
 * arrangement plan's reason: assets are supplied once, beside plans.
 */
export type LoopPlanOptions = {
  readonly sampleRate: SampleRate;
  readonly seed: Seed;
  readonly character: DspCharacter;
};

/**
 * The default loop plan: the middle DSP character and the fixed seed,
 * as playback and export state them.
 */
export const defaultLoopPlanOptions = (sampleRate: SampleRate): LoopPlanOptions => ({
  sampleRate,
  seed: DEFAULT_SEED,
  character: DEFAULT_DSP_CHARACTER,
});

/**
 * What every loop plan event states whatever sounds: its place in its
 * clip (the mix order inside a bar, because float32 addition is not
 * associative), its track, where it starts inside its bar in ticks
 * with swing already applied - possibly fractional, as swing states
 * it, and still inside the bar it was written in, because swing moves
 * an odd sixteenth by at most forty ticks and the last one stands a
 * hundred and twenty from the barline - the tick it was written at in
 * its clip, what its seed is derived from beside where it lands, and
 * the mixer gains and sends its track stated.
 */
type LoopPlanEventCommon = {
  readonly index: number;
  readonly track: TrackIndex;
  readonly tickInBar: number;
  readonly writtenTick: Tick;
  readonly seedKey: number;
  readonly gainLeft: number;
  readonly gainRight: number;
  readonly delaySend: number;
  readonly reverbSend: number;
};

/**
 * One event of a compiled clip: a chip note with its preset, pitch,
 * velocity, and length in samples, or a drum hit naming its sound and
 * velocity. No absolute sample and no seed of its own, because both
 * depend on the bar the clip was launched on; the engine states them
 * when it starts the voice, from the absolute position, in one step.
 * Plain cloneable data throughout, as a plan that crosses to a worklet
 * must be, and a test pins it.
 */
export type LoopPlanEvent =
  | (LoopPlanEventCommon & {
      readonly kind: 'chip';
      readonly preset: Preset;
      readonly pitch: Pitch;
      readonly velocity: Velocity;
      readonly durationSamples: number;
    })
  | (LoopPlanEventCommon & {
      readonly kind: 'drum';
      readonly sound: DrumSound;
      readonly velocity: Velocity;
    });

/**
 * One launchable clip: its name, its length in whole bars, and its
 * events by bar of the clip, so a block looks only at the bar standing
 * however long the clip is. A clip whose track states an empty preset
 * slot stands here with no events: launchable and silent, as an empty
 * slot is everywhere else, rather than missing from the grid.
 */
export type LoopPlanClip = {
  readonly clip: Identifier;
  readonly bars: BarCount;
  readonly barEvents: readonly (readonly LoopPlanEvent[])[];
};

/**
 * One track of a loop plan: the clips its scenes assign it, each once,
 * in the order the scenes first name them.
 */
export type LoopPlanTrack = {
  readonly track: TrackIndex;
  readonly clips: readonly LoopPlanClip[];
};

/**
 * A project compiled for performance: the eight tracks in track order,
 * the scenes as one slot a track, the tempo and bar length a boundary
 * is computed from, the master section as numbers, the seed voices
 * derive from, and the project mixer states a fresh performance is
 * seeded with. Immutable, and replaced whole on an edit, to land on a
 * bar boundary by the engine's rule.
 */
export type LoopPlan = {
  readonly sampleRate: SampleRate;
  readonly tempo: Tempo;
  readonly character: DspCharacter;
  readonly drumKit: DrumKit;
  readonly barTicks: number;
  readonly master: MasterSpec;
  readonly seed: Seed;
  readonly tracks: readonly LoopPlanTrack[];
  readonly scenes: readonly (readonly Option<Identifier>[])[];
  readonly initialMixer: readonly MixerState[];
};

/**
 * The catalog the scheduler judges commands against, read off a plan:
 * clips as a name and a length, scenes as their slots.
 */
export const catalogOfLoopPlan = (plan: LoopPlan): LoopCatalog => ({
  tracks: plan.tracks.map((track) =>
    track.clips.map((clip) => ({ clip: clip.clip, bars: clip.bars })),
  ),
  scenes: plan.scenes,
});

/**
 * The tracks of a project in track order. A valid project states eight
 * unique indexes, so this is all of them, in the order a grid draws.
 */
const tracksInOrder = (project: Project): readonly Track[] =>
  project.tracks.toSorted((a, b) => a.index - b.index);

/**
 * The clips a track's scenes assign it, each once, in the order the
 * scenes first name them, resolved against the project. A valid
 * project resolves every assignment; one that somehow does not is
 * absent rather than a clip invented here.
 */
const assignedClips = (project: Project, track: Track): readonly Clip[] => {
  const names = project.scenes.flatMap((scene) =>
    scene.clips.flatMap((assignment) => (assignment.track === track.index ? [assignment.clip] : [])),
  );
  return names
    .filter((name, index) => names.indexOf(name) === index)
    .flatMap((name) => {
      const clip = project.clips.find((candidate) => candidate.id === name);
      return clip === undefined ? [] : [clip];
    });
};

/**
 * The events of one clip on one track, in the order the clip states
 * them. Swing moves a start here, once: a clip always starts on a bar
 * and every legal bar is a whole number of eighths, so a start swung
 * from its clip tick is the start swing would state from any absolute
 * tick the clip can land on. A note keeps its stated duration, the
 * domain having already kept it inside its clip; a drum hit rings its
 * whole length.
 */
const eventsOf = (
  project: Project,
  options: LoopPlanOptions,
  track: Track,
  clip: Clip,
): readonly LoopPlanEvent[] => {
  const bar = barTicks(project.timeSignature);
  if (clip.kind === 'note') {
    return pipe(
      presetOf(project, track),
      O.match(
        (): readonly LoopPlanEvent[] => [],
        (preset) =>
          clip.notes.map(
            (note, index): LoopPlanEvent => ({
              kind: 'chip',
              index,
              track: track.index,
              tickInBar: swungStartTick(note.start, project.swing) % bar,
              writtenTick: note.start,
              seedKey: note.pitch,
              preset,
              pitch: note.pitch,
              velocity: note.velocity,
              durationSamples: tickDurationToSamples(note.duration, project.tempo, options.sampleRate),
              ...gainsOf(track.mixer, CHIP_VOICE_LEVEL),
            }),
          ),
      ),
    );
  }
  return track.kind === 'drums'
    ? clip.hits.map(
        (hit, index): LoopPlanEvent => ({
          kind: 'drum',
          index,
          track: track.index,
          tickInBar: swungStartTick(hit.start, project.swing) % bar,
          writtenTick: hit.start,
          seedKey: hit.sound.length,
          sound: hit.sound,
          velocity: hit.velocity,
          ...gainsOf(track.mixer, 1),
        }),
      )
    : [];
};

/**
 * One clip compiled: its events grouped by the bar they were written
 * in, every bar of the clip stated whether it holds an event or not.
 */
const clipOf = (
  project: Project,
  options: LoopPlanOptions,
  track: Track,
  clip: Clip,
): LoopPlanClip => {
  const bar = barTicks(project.timeSignature);
  const events = eventsOf(project, options, track, clip);
  return {
    clip: clip.id,
    bars: clip.bars,
    barEvents: Array.from({ length: clip.bars }, (_, at) =>
      events.filter((event) => Math.trunc(event.writtenTick / bar) === at),
    ),
  };
};

/**
 * Compiles a whole project for the loop machine, on whatever thread
 * edits it, never on an audio thread. Refused nothing of its own - a
 * valid project always has a grid, empty scenes included - and stated
 * as an `Either` beside the arrangement plan so a shell compiles both
 * the same way and a later refusal has somewhere to stand; a sounding
 * kit nobody supplied is the driver's refusal, because kits are the
 * driver's assets.
 */
export const compileLoopPlan = (
  project: Project,
  options: LoopPlanOptions,
): Either<RenderError, LoopPlan> => {
  const tracks = tracksInOrder(project);
  return E.right({
    sampleRate: options.sampleRate,
    tempo: project.tempo,
    character: options.character,
    drumKit: project.drumKit,
    barTicks: barTicks(project.timeSignature),
    master: masterSpecOf(project, options.sampleRate),
    seed: options.seed,
    tracks: tracks.map((track) => ({
      track: track.index,
      clips: assignedClips(project, track).map((clip) => clipOf(project, options, track, clip)),
    })),
    scenes: project.scenes.map((scene) =>
      Array.from({ length: TRACK_COUNT }, (_, index) =>
        O.fromNullable(scene.clips.find((assignment) => assignment.track === index)?.clip),
      ),
    ),
    initialMixer: tracks.map((track) => track.mixer.state),
  });
};
