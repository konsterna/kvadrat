import type { DrumKit, DrumSound } from '@kvadrat/domain/music';
import { barTicks } from '@kvadrat/domain/music';
import type { MixerSettings, Preset } from '@kvadrat/domain/preset';
import type { Pitch, Tempo, Tick, Velocity } from '@kvadrat/domain/primitives';
import type { Project, Track } from '@kvadrat/domain/project';
import type { TimelineEvent } from '@kvadrat/domain/timeline';
import { resolveTimeline, songTicks } from '@kvadrat/domain/timeline';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { DspCharacter, SampleRate, Seed } from './dsp-options.ts';
import { DEFAULT_DSP_CHARACTER, DEFAULT_SEED, parseSeed } from './dsp-options.ts';
import type { MasterSpec } from './kernel.ts';
import { delaySeconds, swungStartTick, tickDurationToSamples, tickToSample } from './timing.ts';

/**
 * How much sound past the song end a render carries: effect tails and
 * a last cymbal ringing out, for a stated number of seconds, or none
 * when the caller wants the song exactly (a loop, a test). Stated,
 * never guessed from the effects, so an export's length is a decision
 * a user can see. Playback ends at the same place an export does: the
 * song plus this tail, so the last cymbal is heard in both.
 */
export type RenderTail =
  | { readonly kind: 'seconds'; readonly seconds: number }
  | { readonly kind: 'none' };

/**
 * Why a render was refused, as data: the project's kit sounds but
 * nobody supplied it, or the tail is not a length (0 to 30 seconds).
 */
export type RenderError =
  | { readonly kind: 'drum-kit-not-supplied'; readonly kit: DrumKit }
  | { readonly kind: 'invalid-tail'; readonly seconds: number };

/**
 * Everything compiling a plan needs besides the project: the rate,
 * the seed, the DSP character, and the tail. Drum kits are not here,
 * deliberately: a plan is what crosses to an audio thread on every
 * edit, and the sampled kit's buffers must not ride along each time.
 * Kits are assets a driver supplies once, beside the plan.
 */
export type PlanOptions = {
  readonly sampleRate: SampleRate;
  readonly seed: Seed;
  readonly character: DspCharacter;
  readonly tail: RenderTail;
};

/**
 * The default plan: the middle DSP character, the fixed seed, and a
 * two-second tail for delays, reverb, and the last cymbal.
 */
export const defaultPlanOptions = (sampleRate: SampleRate): PlanOptions => ({
  sampleRate,
  seed: DEFAULT_SEED,
  character: DEFAULT_DSP_CHARACTER,
  tail: { kind: 'seconds', seconds: 2 },
});

/**
 * What every plan event states whatever sounds: its place in plan
 * order (the domain timeline's order, which the mix adds voices in at
 * every sample, because float32 addition is not associative and a
 * swung event can overtake its neighbor), its track, where it starts
 * in absolute samples with swing already applied, the tick it was
 * written at, and the mixer gains and sends its track stated.
 */
type PlanEventCommon = {
  readonly order: number;
  readonly track: TrackIndex;
  readonly startSample: number;
  readonly startTick: Tick;
  readonly gainLeft: number;
  readonly gainRight: number;
  readonly delaySend: number;
  readonly reverbSend: number;
};

/**
 * One event of a compiled song, ready for a scheduler to start and
 * nothing more: a chip note with its preset (shared by reference, so
 * a thousand notes on one track carry one preset), pitch, velocity,
 * length in samples, and per-event seed; or a drum hit naming its
 * sound, velocity, and seed, the kit itself being the driver's asset.
 * No functions, no buffers, no class instances: a plan survives
 * structured clone exactly, which is how it reaches a worklet, and a
 * test pins that.
 */
export type PlanEvent =
  | (PlanEventCommon & {
      readonly kind: 'chip';
      readonly preset: Preset;
      readonly pitch: Pitch;
      readonly velocity: Velocity;
      readonly durationSamples: number;
      readonly seed: Seed;
    })
  | (PlanEventCommon & {
      readonly kind: 'drum';
      readonly sound: DrumSound;
      readonly velocity: Velocity;
      readonly seed: Seed;
    });

/**
 * A project compiled for playback and export alike: every musical
 * decision already taken - placement boundaries by the domain, swing
 * from absolute ticks, mute and solo, mixer gains, the master section
 * as numbers - so no driver, worklet included, ever re-decides music.
 * Events stand in start-sample order for a scheduler's cursor, each
 * carrying its plan order for the mix. The song's length in ticks and
 * samples, the stated tail in samples, the tempo, and the bar length
 * in ticks ride along, so transport, looping, and a later bar
 * quantization need nothing the plan does not state. Immutable, and
 * replaced whole on an edit: there is no partial plan to get out of
 * step with a project.
 */
export type RenderPlan = {
  readonly sampleRate: SampleRate;
  readonly tempo: Tempo;
  readonly character: DspCharacter;
  readonly drumKit: DrumKit;
  readonly songTicks: Tick;
  readonly songSamples: number;
  readonly tailSamples: number;
  readonly barTicks: number;
  readonly master: MasterSpec;
  readonly events: readonly PlanEvent[];
};

/**
 * Whether a track sounds under the project's mixer states: if any
 * track is solo, only solo tracks sound; otherwise everything not
 * muted does. The project rule over all eight states, in one place.
 */
export const trackAudible = (project: Project, track: Track): boolean =>
  project.tracks.some((candidate) => candidate.mixer.state === 'solo')
    ? track.mixer.state === 'solo'
    : track.mixer.state !== 'muted';

/**
 * Constant-power pan gains for a pan from -100 to 100: center is
 * equal power on both sides, an extreme is one side only, and moving
 * a track never changes how loud the song is.
 */
export const panGains = (
  pan: number,
): { readonly left: number; readonly right: number } => {
  const angle = ((pan / 100 + 1) * Math.PI) / 4;
  return { left: Math.cos(angle), right: Math.sin(angle) };
};

/**
 * The level one chip voice enters the mix at, before track volume:
 * low enough that chords on several tracks and the drums share the
 * headroom, with the limiter as the guard, not the mixer.
 */
export const CHIP_VOICE_LEVEL = 0.22;

/**
 * A deterministic per-event seed from the render seed and where and
 * what the event is, so repeated noise notes and snares are not the
 * same noise twice and the song still renders identically forever.
 */
const eventSeed = (seed: Seed, track: number, start: number, what: number): number => {
  const mixed =
    (seed ^ Math.imul(track + 1, 0x9e3779b1) ^ Math.imul(start + 1, 0x85ebca6b) ^
      Math.imul(what + 1, 0xc2b2ae35)) >>>
    0;
  return mixed === 0 ? 1 : mixed;
};

/**
 * Brands a derived event seed through the parser, never an assertion:
 * a 32-bit number by construction, so reaching the throw is a
 * programmer bug.
 */
const seedOfEvent = (value: number): Seed =>
  pipe(
    parseSeed(value >>> 0),
    E.match(
      () => {
        throw new Error(`Derived seed was refused: ${String(value)}`);
      },
      (seed) => seed,
    ),
  );

/**
 * The seed one event sounds under, from the render seed, its track,
 * where it starts, and what it is. The loop engine states an absolute
 * tick of its own performance here, so a clip's second cycle is not
 * its first cycle's noise again, and the same performance is still
 * the same samples forever.
 */
export const derivedEventSeed = (seed: Seed, track: number, start: number, what: number): Seed =>
  seedOfEvent(eventSeed(seed, track, start, what));

/**
 * The dry and send gains one track's mixer settings state, at a voice
 * level. Sends are fractions of the dry signal, so a quiet track
 * sends quietly.
 */
export const gainsOf = (
  mixer: MixerSettings,
  level: number,
): Pick<PlanEventCommon, 'gainLeft' | 'gainRight' | 'delaySend' | 'reverbSend'> => {
  const pan = panGains(mixer.pan);
  const volume = (mixer.volume / 100) * level;
  return {
    gainLeft: volume * pan.left,
    gainRight: volume * pan.right,
    delaySend: mixer.delaySend / 100,
    reverbSend: mixer.reverbSend / 100,
  };
};

/**
 * The master section the project's effects state. Delay feedback maps
 * 0 to 100 percent onto 0 to 0.92, so the top of the knob is a long
 * musical tail rather than an unstable loop; effect levels map onto
 * a range where 100 is plainly wet and 50, the default, sits behind
 * the dry signal. The limiter is always on, ceiling 0.98, and has no
 * project setting to get wrong.
 */
export const masterSpecOf = (project: Project, sampleRate: SampleRate): MasterSpec => ({
  delaySamples: Math.round(
    delaySeconds(project.effects.delay.division, project.tempo) * sampleRate,
  ),
  delayFeedback: (project.effects.delay.feedback / 100) * 0.92,
  delayLevel: (project.effects.delay.level / 100) * 0.9,
  reverbSize: project.effects.reverb.size / 100,
  reverbLevel: (project.effects.reverb.level / 100) * 0.7,
  limiterCeiling: 0.98,
});

/**
 * The preset a chip track sounds, absent when its slot is empty. An
 * empty slot is a state, not an error: the track is silent until a
 * preset is chosen, in the render as on the screen.
 */
export const presetOf = (project: Project, track: Track): Option<Preset> => {
  if (track.kind !== 'chip') {
    return O.none;
  }
  const slot = project.presets[track.preset];
  return slot?.kind === 'occupied' ? O.some(slot.preset) : O.none;
};

/**
 * One timeline event as a plan event, absent when it cannot sound: an
 * inaudible track, an empty preset slot, or an event whose kind its
 * track does not play (which a valid project never states). Swing
 * moves the start here, once, from the absolute tick; a note keeps
 * its stated duration, already truncated at its placement end by the
 * domain, and a drum hit rings its whole length.
 */
const eventOf = (
  project: Project,
  options: PlanOptions,
  order: number,
  event: TimelineEvent,
): Option<PlanEvent> => {
  const track = project.tracks.find((candidate) => candidate.index === event.track);
  if (track === undefined || !trackAudible(project, track)) {
    return O.none;
  }
  if (event.kind === 'note') {
    return pipe(
      presetOf(project, track),
      O.map(
        (preset): PlanEvent => ({
          kind: 'chip',
          order,
          track: event.track,
          startSample: tickToSample(
            swungStartTick(event.note.start, project.swing),
            project.tempo,
            options.sampleRate,
          ),
          startTick: event.note.start,
          preset,
          pitch: event.note.pitch,
          velocity: event.note.velocity,
          durationSamples: tickDurationToSamples(
            event.note.duration,
            project.tempo,
            options.sampleRate,
          ),
          seed: seedOfEvent(
            eventSeed(options.seed, event.track, event.note.start, event.note.pitch),
          ),
          ...gainsOf(track.mixer, CHIP_VOICE_LEVEL),
        }),
      ),
    );
  }
  return track.kind === 'drums'
    ? O.some({
        kind: 'drum',
        order,
        track: event.track,
        startSample: tickToSample(
          swungStartTick(event.hit.start, project.swing),
          project.tempo,
          options.sampleRate,
        ),
        startTick: event.hit.start,
        sound: event.hit.sound,
        velocity: event.hit.velocity,
        seed: seedOfEvent(
          eventSeed(options.seed, event.track, event.hit.start, event.hit.sound.length),
        ),
        ...gainsOf(track.mixer, 1),
      })
    : O.none;
};

/**
 * Compiles a whole project into the plan every driver renders: the
 * domain timeline (placement boundaries already decided there), swing
 * from absolute ticks, mute and solo, mixer gains, and the master
 * section, at a stated rate, seed, character, and tail. This is the
 * one place music becomes samples-to-be, and it runs wherever a
 * project is edited - never on an audio thread, which receives the
 * finished plan. Refused, as data, only when the tail is not a
 * length; a sounding kit nobody supplied is the driver's refusal,
 * because kits are the driver's assets.
 */
export const compilePlan = (
  project: Project,
  options: PlanOptions,
): Either<RenderError, RenderPlan> => {
  const tailSeconds = options.tail.kind === 'seconds' ? options.tail.seconds : 0;
  if (!(Number.isFinite(tailSeconds) && tailSeconds >= 0 && tailSeconds <= 30)) {
    return E.left({ kind: 'invalid-tail', seconds: tailSeconds });
  }
  const events = resolveTimeline(project)
    .flatMap((event, order) =>
      pipe(
        eventOf(project, options, order, event),
        O.match(
          (): readonly PlanEvent[] => [],
          (planned) => [planned],
        ),
      ),
    )
    .toSorted((a, b) =>
      a.startSample === b.startSample ? a.order - b.order : a.startSample - b.startSample,
    );
  const ticks = songTicks(project);
  return E.right({
    sampleRate: options.sampleRate,
    tempo: project.tempo,
    character: options.character,
    drumKit: project.drumKit,
    songTicks: ticks,
    songSamples: tickToSample(ticks, project.tempo, options.sampleRate),
    tailSamples: Math.round(tailSeconds * options.sampleRate),
    barTicks: barTicks(project.timeSignature),
    master: masterSpecOf(project, options.sampleRate),
    events,
  });
};

/**
 * Whether two master specifications state the same section, field by
 * field: what decides whether effect lines can keep ringing across a
 * project replacement or must be rebuilt for a different delay.
 */
export const sameMaster = (a: MasterSpec, b: MasterSpec): boolean =>
  a.delaySamples === b.delaySamples &&
  a.delayFeedback === b.delayFeedback &&
  a.delayLevel === b.delayLevel &&
  a.reverbSize === b.reverbSize &&
  a.reverbLevel === b.reverbLevel &&
  a.limiterCeiling === b.limiterCeiling;
