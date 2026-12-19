import type { DrumKit } from '@kvadrat/domain/music';
import type { MixerSettings, Preset } from '@kvadrat/domain/preset';
import type { Pitch, Velocity } from '@kvadrat/domain/primitives';
import type { Project, Track } from '@kvadrat/domain/project';
import type { TimelineEvent } from '@kvadrat/domain/timeline';
import { resolveTimeline, songTicks } from '@kvadrat/domain/timeline';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { DspCharacter, SampleRate, Seed } from './dsp-options.js';
import { DEFAULT_DSP_CHARACTER, DEFAULT_SEED, parseSeed } from './dsp-options.js';
import type { DrumKitDefinition } from './drums.js';
import { electronicKit, renderDrumHit } from './drums.js';
import type { MasterSpec, MixPart } from './kernel.js';
import { mixdown, synthesizeChipVoice } from './kernel.js';
import { delaySeconds, swungStartTick, tickDurationToSamples, tickToSample } from './timing.js';

/**
 * How much sound past the song end a render carries: effect tails and
 * a last cymbal ringing out, for a stated number of seconds, or none
 * when the caller wants the song exactly (a loop, a test). Stated,
 * never guessed from the effects, so an export's length is a decision
 * a user can see.
 */
export type RenderTail =
  | { readonly kind: 'seconds'; readonly seconds: number }
  | { readonly kind: 'none' };

/**
 * Everything a render needs besides the project: the rate, the seed,
 * the DSP character, the tail, and the drum kits by name. A kit is an
 * option because the sampled kit's decoded data is the shell's to
 * supply; a project that sounds a kit nobody supplied is refused by
 * name rather than played with a different kit quietly.
 */
export type RenderOptions = {
  readonly sampleRate: SampleRate;
  readonly seed: Seed;
  readonly character: DspCharacter;
  readonly tail: RenderTail;
  readonly kits: Readonly<Record<DrumKit, Option<DrumKitDefinition>>>;
};

/**
 * The default render: the middle DSP character, the fixed seed, a
 * two-second tail for delays, reverb, and the last cymbal, the
 * synthesized electronic kit, and no acoustic kit until a shell
 * supplies its decoded samples.
 */
export const defaultRenderOptions = (sampleRate: SampleRate): RenderOptions => ({
  sampleRate,
  seed: DEFAULT_SEED,
  character: DEFAULT_DSP_CHARACTER,
  tail: { kind: 'seconds', seconds: 2 },
  kits: { acoustic: O.none, electronic: O.some(electronicKit()) },
});

/**
 * A rendered song: stereo samples from -1 to 1 at the stated rate,
 * and where the song ends and the tail begins, in samples, so a
 * caller never re-derives the length it asked for.
 */
export type RenderedAudio = {
  readonly sampleRate: SampleRate;
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly songSamples: number;
  readonly tailSamples: number;
};

/**
 * Why a render was refused, as data: the project's kit sounds but
 * nobody supplied it, or the tail is not a length (0 to 30 seconds).
 */
export type RenderError =
  | { readonly kind: 'drum-kit-not-supplied'; readonly kit: DrumKit }
  | { readonly kind: 'invalid-tail'; readonly seconds: number };

/**
 * One chip note to render on its own - audition, a preset preview, a
 * test - through exactly the voice the song render uses.
 */
export type ChipNoteInput = {
  readonly preset: Preset;
  readonly pitch: Pitch;
  readonly velocity: Velocity;
  readonly durationSamples: number;
  readonly sampleRate: SampleRate;
  readonly character: DspCharacter;
  readonly seed: Seed;
};

/**
 * Renders one chip note to mono samples from -1 to 1. The same voice
 * code as the song render, so an audition is what the song will do.
 */
export const renderChipNote = (input: ChipNoteInput): Float32Array =>
  synthesizeChipVoice(
    input.preset,
    input.pitch,
    input.velocity,
    input.durationSamples,
    input.sampleRate,
    input.character,
    input.seed,
  );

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
 * The dry and send gains one track's mixer settings state, at a voice
 * level. Sends are fractions of the dry signal, so a quiet track
 * sends quietly.
 */
const gainsOf = (
  mixer: MixerSettings,
  level: number,
): Pick<MixPart, 'gainLeft' | 'gainRight' | 'delaySend' | 'reverbSend'> => {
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
const masterSpecOf = (project: Project, sampleRate: SampleRate): MasterSpec => ({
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
const presetOf = (project: Project, track: Track): Option<Preset> => {
  if (track.kind !== 'chip') {
    return O.none;
  }
  const slot = project.presets[track.preset];
  return slot?.kind === 'occupied' ? O.some(slot.preset) : O.none;
};

/**
 * One timeline event as a placed mix part, absent when it cannot
 * sound: an inaudible track, an empty preset slot, or an event whose
 * kind its track does not play (which a valid project never states).
 * Swing moves the start here, once, from the absolute tick; a note
 * keeps its stated duration, already truncated at its placement end
 * by the domain, and a drum hit rings its whole length.
 */
const partOf = (
  project: Project,
  options: RenderOptions,
  kit: Option<DrumKitDefinition>,
  event: TimelineEvent,
): Option<MixPart> => {
  const track = project.tracks.find((candidate) => candidate.index === event.track);
  if (track === undefined || !trackAudible(project, track)) {
    return O.none;
  }
  if (event.kind === 'note') {
    return pipe(
      presetOf(project, track),
      O.map(
        (preset): MixPart => ({
          startSample: tickToSample(
            swungStartTick(event.note.start, project.swing),
            project.tempo,
            options.sampleRate,
          ),
          channels: {
            kind: 'mono',
            samples: synthesizeChipVoice(
              preset,
              event.note.pitch,
              event.note.velocity,
              tickDurationToSamples(event.note.duration, project.tempo, options.sampleRate),
              options.sampleRate,
              options.character,
              eventSeed(options.seed, event.track, event.note.start, event.note.pitch),
            ),
          },
          ...gainsOf(track.mixer, CHIP_VOICE_LEVEL),
        }),
      ),
    );
  }
  return pipe(
    kit,
    O.map(
      (definition): MixPart => ({
        startSample: tickToSample(
          swungStartTick(event.hit.start, project.swing),
          project.tempo,
          options.sampleRate,
        ),
        channels: renderDrumHit({
          kit: definition,
          sound: event.hit.sound,
          velocity: event.hit.velocity,
          sampleRate: options.sampleRate,
          seed: seedOfEvent(
            eventSeed(options.seed, event.track, event.hit.start, event.hit.sound.length),
          ),
        }),
        ...gainsOf(track.mixer, 1),
      }),
    ),
  );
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
 * Renders a whole project offline to stereo samples: the domain
 * timeline (placement boundaries already decided there), swing from
 * absolute ticks, chip voices and drums, the mixer, send delay and
 * reverb, and the master limiter, plus the stated tail. This is the
 * one DSP: playback drives the same voices, mixer math, and master
 * section, so a WAV export is what playback sounds like. Deterministic
 * in project, rate, seed, and character; bounded from -1 to 1 with no
 * `NaN` for any valid project; silence in, silence out. Refused, as
 * data, only when a sounding drum kit was not supplied or the tail is
 * not a length.
 */
export const renderProject = (
  project: Project,
  options: RenderOptions,
): Either<RenderError, RenderedAudio> => {
  const tailSeconds = options.tail.kind === 'seconds' ? options.tail.seconds : 0;
  if (!(Number.isFinite(tailSeconds) && tailSeconds >= 0 && tailSeconds <= 30)) {
    return E.left({ kind: 'invalid-tail', seconds: tailSeconds });
  }
  const events = resolveTimeline(project);
  const kit = options.kits[project.drumKit];
  const drumsSound = events.some(
    (event) =>
      event.kind === 'drum-hit' &&
      project.tracks.some(
        (track) => track.index === event.track && trackAudible(project, track),
      ),
  );
  if (drumsSound && O.isNone(kit)) {
    return E.left({ kind: 'drum-kit-not-supplied', kit: project.drumKit });
  }
  const songSamples = tickToSample(songTicks(project), project.tempo, options.sampleRate);
  const tailSamples = Math.round(tailSeconds * options.sampleRate);
  const parts = events.flatMap((event) =>
    pipe(
      partOf(project, options, kit, event),
      O.match(
        (): readonly MixPart[] => [],
        (part) => [part],
      ),
    ),
  );
  const mixed = mixdown(
    songSamples + tailSamples,
    parts,
    masterSpecOf(project, options.sampleRate),
    options.sampleRate,
  );
  return E.right({
    sampleRate: options.sampleRate,
    left: mixed.left,
    right: mixed.right,
    songSamples,
    tailSamples,
  });
};
