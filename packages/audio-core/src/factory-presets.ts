import type { DomainError } from '@kvadrat/domain/errors';
import type {
  Arpeggio,
  DutyCycle,
  DutyEnvelope,
  PitchEnvelope,
  Preset,
  PresetVoice,
  Vibrato,
  VolumeEnvelope,
} from '@kvadrat/domain/preset';
import {
  parseArpeggio,
  parseDutyEnvelope,
  parsePitchEnvelope,
  parseVibrato,
  parseVolumeEnvelope,
} from '@kvadrat/domain/preset';
import { parseIdentifier } from '@kvadrat/domain/primitives';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

/**
 * The 64 factory presets: the starting point in a new project, in slot
 * order, and the names a JSON song may write without defining a preset of
 * its own. `docs/factory-presets.md` is the list a person reads, with what
 * each preset is for; this module is the same set as data.
 *
 * The set is aimed at technopop chiptune pop: an inorganic backing of
 * arpeggios, short basses, and chip percussion under a melody meant to be
 * sung along to, so the leads carry delayed vibrato rather than novelty,
 * and the chip character stays in the middle — stepped 4-bit volume and
 * frame envelopes, without every preset blipping an octave. It is a draft
 * for audition, designed before the DSP could be listened to: the levels,
 * decay lengths, and vibrato depths are reasoned from the model, not yet
 * measured against a render, and they are expected to move when heard.
 *
 * What the numbers assume, from the domain model: one envelope frame is
 * 1/60 second whatever the tempo, so a decay written here is a duration,
 * not a note value, and a short preset stays short in a slow song. Without
 * a loop start the last envelope value holds while the note is held, and
 * the model has no release, so a sustained preset ends where the note ends
 * and a percussive one decays to zero on its own. Volume is 4-bit, 0 to
 * 15; leads and basses peak near the top and settle below it, pads and
 * arpeggios sit lower, so a song that states no mixer levels still has a
 * melody in front. Noise pitch behavior is the DSP's decision, so the
 * pitch envelopes on noise presets say which way the noise should move,
 * not how far it will.
 */

/**
 * What a factory preset is for, in slot order. The category is catalog
 * metadata for a browser and a reader; it is not stored in a project,
 * where a preset is only a preset and a slot may be edited into anything.
 */
export type FactoryPresetCategory =
  | 'lead'
  | 'arp'
  | 'bass'
  | 'pad'
  | 'pluck'
  | 'fx'
  | 'percussion';

/**
 * The categories in slot order: melody first, then the backing, with
 * effects and chip percussion last.
 */
export const FACTORY_PRESET_CATEGORIES: readonly FactoryPresetCategory[] = [
  'lead',
  'arp',
  'bass',
  'pad',
  'pluck',
  'fx',
  'percussion',
];

/**
 * One factory preset with the category it is filed under.
 */
export type FactoryPresetEntry = {
  readonly category: FactoryPresetCategory;
  readonly preset: Preset;
};

/**
 * The expression a preset may carry beside its voice. Each part is
 * independently absent or present, which the domain already says with
 * `Option`; this is only the record the builders below fill in.
 */
type Expression = Pick<
  Preset,
  'volumeEnvelope' | 'pitchEnvelope' | 'arpeggio' | 'vibrato'
>;

/**
 * The value of a domain parse of data this module states. Reaching the
 * throw is a programmer bug in the table below, not bad input: a factory
 * preset the domain refuses must stop the program at load, loudly, rather
 * than reach a project.
 */
const proven = <Value>(what: string, result: Either<DomainError, Value>): Value => {
  if (E.isLeft(result)) {
    throw new Error(`Factory preset ${what} is not valid: ${JSON.stringify(result.left)}`);
  }
  return result.right;
};

/**
 * Values each held for a stated number of frames, so a slow attack or a
 * duty cycle movement is written as the values it passes through rather
 * than as a long run of repeats.
 */
const stretched = <Value>(
  framesPerValue: number,
  values: readonly Value[],
): readonly Value[] =>
  values.flatMap((value) => Array.from({ length: framesPerValue }, () => value));

/**
 * An even integer ramp from one value to another over a stated number of
 * frames, both ends included. For the sweeps whose exact steps nobody
 * tunes by hand; a decay with a shape is written out instead.
 */
const ramp = (from: number, to: number, frames: number): readonly number[] =>
  Array.from({ length: frames }, (_unused, frame) =>
    Math.round(from + ((to - from) * frame) / (frames - 1)),
  );

/**
 * A volume envelope, 4-bit values one per frame, present.
 */
const volume = (
  values: readonly number[],
  loopStart: Option<number> = O.none,
): Option<VolumeEnvelope> =>
  O.some(proven('volume envelope', parseVolumeEnvelope(values, loopStart)));

/**
 * A pitch envelope, cent offsets one per frame, present.
 */
const pitch = (
  values: readonly number[],
  loopStart: Option<number> = O.none,
): Option<PitchEnvelope> =>
  O.some(proven('pitch envelope', parsePitchEnvelope(values, loopStart)));

/**
 * A duty envelope, one duty cycle per frame, present.
 */
const duties = (
  values: readonly DutyCycle[],
  loopStart: Option<number> = O.none,
): Option<DutyEnvelope> =>
  O.some(proven('duty envelope', parseDutyEnvelope(values, loopStart)));

/**
 * An arpeggio of semitone offsets, one step every stated number of frames,
 * present. Two frames a step is the classic blur, three and four let the
 * notes be counted, and none of them follows the tempo.
 */
const arpeggioOf = (semitones: readonly number[], framesPerStep: number): Option<Arpeggio> =>
  O.some(proven('arpeggio', parseArpeggio(semitones, framesPerStep)));

/**
 * Vibrato after a delay in frames, at a rate in hertz and a depth in cents,
 * present. The delay is the point on a lead: the note starts straight, as
 * a sung note does, and moves only once it is held.
 */
const vibratoOf = (delayFrames: number, rateHz: number, depthCents: number): Option<Vibrato> =>
  O.some(proven('vibrato', parseVibrato(delayFrames, rateHz, depthCents)));

/**
 * A pulse voice at one duty cycle, with a duty envelope where the duty
 * moves over the note.
 */
const pulse = (duty: DutyCycle, dutyEnvelope: Option<DutyEnvelope> = O.none): PresetVoice => ({
  kind: 'pulse',
  duty,
  dutyEnvelope,
});

/**
 * The stepped triangle voice.
 */
const TRIANGLE: PresetVoice = { kind: 'triangle' };

/**
 * The noise voice.
 */
const NOISE: PresetVoice = { kind: 'noise' };

/**
 * One factory preset from its name, voice, and the expression it carries.
 * Expression not stated is absent, never a neutral envelope pretending to
 * be one the author wrote, exactly as in the domain.
 */
const presetOf = (
  name: string,
  voice: PresetVoice,
  expression: Partial<Expression> = {},
): Preset => ({
  name: proven(`name "${name}"`, parseIdentifier(name)),
  voice,
  volumeEnvelope: O.none,
  pitchEnvelope: O.none,
  arpeggio: O.none,
  vibrato: O.none,
  ...expression,
});

/**
 * Leads, slots 0 to 11. A singable melody first: square and narrow pulse
 * lines that settle below their attack and take vibrato only on a held
 * note, then the shorter and plainer lines a riff or a delay send wants.
 */
const leadPresets: readonly Preset[] = [
  presetOf('square-lead', pulse(50), {
    volumeEnvelope: volume([15, 14, 14, 13, 13, 12, 12, 12, 11]),
    vibrato: vibratoOf(18, 5.5, 35),
  }),
  presetOf('singing-lead', pulse(25), {
    volumeEnvelope: volume([8, 11, 13, 14, 14, 13, 13, 12, 12]),
    pitchEnvelope: pitch([-60, -40, -20, 0]),
    vibrato: vibratoOf(24, 5.5, 50),
  }),
  presetOf('bright-lead', pulse(12.5), {
    volumeEnvelope: volume([15, 15, 13, 12, 11, 10, 10]),
    vibrato: vibratoOf(15, 6, 30),
  }),
  presetOf('soft-square', pulse(50), {
    volumeEnvelope: volume([4, 5, 7, 8, 9, 10, 10, 10, 9]),
    vibrato: vibratoOf(20, 5, 30),
  }),
  presetOf('reed-lead', pulse(25, duties([12.5, 12.5, 25])), {
    volumeEnvelope: volume([13, 14, 13, 12, 12, 11]),
    vibrato: vibratoOf(16, 5.5, 40),
  }),
  presetOf('flute-lead', TRIANGLE, {
    volumeEnvelope: volume([6, 9, 12, 14, 15, 14, 14, 13]),
    vibrato: vibratoOf(20, 5, 45),
  }),
  presetOf('octave-blip-lead', pulse(50), {
    volumeEnvelope: volume([15, 13, 12, 12, 11, 11]),
    pitchEnvelope: pitch([1200, 1200, 0]),
    vibrato: vibratoOf(18, 5.5, 35),
  }),
  presetOf('echo-lead', pulse(25), {
    volumeEnvelope: volume([14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]),
  }),
  presetOf('staccato-lead', pulse(50), {
    volumeEnvelope: volume([15, 14, 12, 9, 6, 3, 0]),
  }),
  presetOf('glide-lead', pulse(25), {
    volumeEnvelope: volume([10, 12, 13, 13, 12, 12, 11]),
    pitchEnvelope: pitch([-200, -170, -140, -110, -80, -55, -35, -18, -8, 0]),
    vibrato: vibratoOf(30, 5.5, 40),
  }),
  presetOf('trembling-lead', pulse(50), {
    volumeEnvelope: volume([13, 12, 12, 11]),
    vibrato: vibratoOf(6, 7, 80),
  }),
  presetOf('raw-square', pulse(50)),
];

/**
 * Arpeggios, slots 12 to 21. An arpeggio preset decides the chord quality
 * for every note written through it, so the set states major, minor, the
 * sevenths, and the neutral shapes — octave, fifth, suspended — that can
 * run under a whole progression. A written-out sixteenth pattern belongs
 * to the plucks instead, where the tempo is the song's.
 */
const arpPresets: readonly Preset[] = [
  presetOf('pulse-arp', pulse(25), {
    volumeEnvelope: volume([12, 11, 11, 10]),
    arpeggio: arpeggioOf([0, 4, 7, 12], 2),
  }),
  presetOf('minor-arp', pulse(25), {
    volumeEnvelope: volume([12, 11, 11, 10]),
    arpeggio: arpeggioOf([0, 3, 7, 12], 2),
  }),
  presetOf('octave-arp', pulse(50), {
    volumeEnvelope: volume([12, 11, 10, 10]),
    arpeggio: arpeggioOf([0, 12], 2),
  }),
  presetOf('fifth-arp', pulse(25), {
    volumeEnvelope: volume([12, 11, 10, 10]),
    arpeggio: arpeggioOf([0, 7, 12, 19], 2),
  }),
  presetOf('sus-arp', pulse(25), {
    volumeEnvelope: volume([12, 11, 11, 10]),
    arpeggio: arpeggioOf([0, 5, 7, 12], 2),
  }),
  presetOf('major7-arp', pulse(12.5), {
    volumeEnvelope: volume([11, 10, 10, 9]),
    arpeggio: arpeggioOf([0, 4, 7, 11], 3),
  }),
  presetOf('minor7-arp', pulse(12.5), {
    volumeEnvelope: volume([11, 10, 10, 9]),
    arpeggio: arpeggioOf([0, 3, 7, 10], 3),
  }),
  presetOf('slow-arp', pulse(25), {
    volumeEnvelope: volume([12, 11, 11, 10]),
    arpeggio: arpeggioOf([0, 4, 7, 12], 6),
  }),
  presetOf('sparkle-arp', pulse(12.5), {
    volumeEnvelope: volume([10, 9, 9, 8]),
    arpeggio: arpeggioOf([0, 12, 16, 19, 24], 2),
  }),
  presetOf('triangle-arp', TRIANGLE, {
    volumeEnvelope: volume([13, 12, 12, 11]),
    arpeggio: arpeggioOf([0, 3, 7, 12], 3),
  }),
];

/**
 * Basses, slots 22 to 31. Triangle carries the weight and pulse the edge;
 * the short ones fall most of the way within a few frames, so a driving
 * sixteenth pattern stays separate notes rather than a held line with
 * accents. No vibrato anywhere here.
 */
const bassPresets: readonly Preset[] = [
  presetOf('triangle-bass', TRIANGLE, {
    volumeEnvelope: volume([15, 15, 14, 14, 13]),
  }),
  presetOf('round-bass', TRIANGLE, {
    volumeEnvelope: volume([15, 14, 13, 12, 11, 11, 10]),
  }),
  presetOf('pulse-bass', pulse(50), {
    volumeEnvelope: volume([13, 12, 12, 11, 10]),
  }),
  presetOf('driving-bass', pulse(25), {
    volumeEnvelope: volume([14, 13, 11, 9, 7, 6, 5, 4, 3]),
  }),
  presetOf('octave-bass', pulse(25), {
    volumeEnvelope: volume([13, 12, 11, 10]),
    arpeggio: arpeggioOf([0, 12], 3),
  }),
  presetOf('pluck-bass', pulse(50), {
    volumeEnvelope: volume([15, 13, 11, 9, 7, 5, 4, 3, 2, 1, 0]),
    pitchEnvelope: pitch([40, 20, 0]),
  }),
  presetOf('sub-bass', TRIANGLE, {
    volumeEnvelope: volume([15]),
  }),
  presetOf('hollow-bass', pulse(12.5), {
    volumeEnvelope: volume([13, 12, 11, 11, 10]),
  }),
  presetOf('rubber-bass', pulse(25, duties([12.5, 25, 50, 25])), {
    volumeEnvelope: volume([14, 13, 12, 11, 10, 10]),
    pitchEnvelope: pitch([80, 50, 25, 10, 0]),
  }),
  presetOf('short-bass', TRIANGLE, {
    volumeEnvelope: volume([15, 14, 12, 10, 8, 6, 4, 2, 0]),
  }),
];

/**
 * Pads, slots 32 to 39. One chip voice is not a pad by itself; these are
 * the slow attacks, low levels, and moving duties that become one under
 * held chords and a reverb send. `detuned-pad` is `soft-pad` eight cents
 * sharp, to be doubled against it on a second track.
 */
const padPresets: readonly Preset[] = [
  presetOf('soft-pad', pulse(50), {
    volumeEnvelope: volume(stretched(3, [2, 4, 5, 7, 8, 8, 7])),
    vibrato: vibratoOf(36, 4.5, 15),
  }),
  presetOf('string-pad', pulse(25, duties(stretched(6, [12.5, 25, 50, 25]), O.some(0))), {
    volumeEnvelope: volume(stretched(4, [2, 4, 6, 7, 8, 8])),
    vibrato: vibratoOf(30, 5, 20),
  }),
  presetOf('triangle-pad', TRIANGLE, {
    volumeEnvelope: volume(stretched(4, [3, 6, 8, 10, 11, 11, 10])),
    vibrato: vibratoOf(36, 4, 12),
  }),
  presetOf('airy-pad', pulse(12.5), {
    volumeEnvelope: volume(stretched(6, [1, 2, 3, 4, 5, 6, 6])),
  }),
  presetOf('detuned-pad', pulse(50), {
    volumeEnvelope: volume(stretched(3, [2, 4, 5, 7, 8, 8, 7])),
    pitchEnvelope: pitch([8]),
    vibrato: vibratoOf(36, 4.5, 15),
  }),
  presetOf('vowel-pad', pulse(25, duties(stretched(8, [12.5, 25, 50, 75, 50, 25]), O.some(0))), {
    volumeEnvelope: volume(stretched(4, [2, 4, 6, 7, 7])),
  }),
  presetOf('dark-pad', pulse(50), {
    volumeEnvelope: volume(stretched(5, [2, 3, 5, 6, 7, 6])),
  }),
  presetOf('shimmer-pad', pulse(12.5), {
    volumeEnvelope: volume(stretched(5, [1, 2, 3, 4, 5, 5])),
    arpeggio: arpeggioOf([0, 12], 1),
  }),
];

/**
 * Plucks, keys, and bells, slots 40 to 47. The written-pattern presets:
 * sixteenth sequences, counter-melodies, and ornaments, where the decay
 * does the articulation and the tempo stays the song's.
 */
const pluckPresets: readonly Preset[] = [
  presetOf('chip-pluck', pulse(25), {
    volumeEnvelope: volume([14, 13, 11, 10, 8, 7, 6, 5, 4, 3, 2, 2, 1, 1, 0]),
  }),
  presetOf('square-pluck', pulse(50), {
    volumeEnvelope: volume([14, 12, 11, 9, 8, 6, 5, 4, 3, 2, 1, 0]),
  }),
  presetOf('triangle-pluck', TRIANGLE, {
    volumeEnvelope: volume([15, 13, 12, 10, 9, 7, 6, 5, 4, 3, 2, 1, 0]),
  }),
  presetOf('chip-bell', pulse(12.5), {
    volumeEnvelope: volume(stretched(3, [13, 11, 10, 8, 7, 6, 5, 4, 3, 2, 2, 1, 1, 0])),
    pitchEnvelope: pitch([1200, 0]),
  }),
  presetOf('music-box', TRIANGLE, {
    volumeEnvelope: volume(stretched(2, [14, 12, 10, 8, 7, 5, 4, 3, 2, 1, 1, 0])),
    pitchEnvelope: pitch([1200, 1200, 0]),
  }),
  presetOf('harp-pluck', pulse(25), {
    volumeEnvelope: volume([12, 11, 10, 9, 8, 8, 7, 6, 6, 5, 4, 4, 3, 3, 2, 2, 1, 1, 0]),
  }),
  presetOf('muted-pluck', pulse(50), {
    volumeEnvelope: volume([13, 10, 7, 4, 2, 0]),
  }),
  presetOf('electric-keys', pulse(25), {
    volumeEnvelope: volume([13, 11, 10, 9, 8, 7, 7, 6, 6, 5]),
    pitchEnvelope: pitch([1200, 0]),
  }),
];

/**
 * Effects, slots 48 to 55. Transitions and ornaments a song states once:
 * the riser into a chorus, the fall out of one, and the blips between.
 * Durations are frames, so a riser is a little over two seconds at any
 * tempo and is placed by its end, not by a bar count.
 */
const fxPresets: readonly Preset[] = [
  presetOf('riser', pulse(25), {
    volumeEnvelope: volume(ramp(4, 13, 128)),
    pitchEnvelope: pitch(ramp(-1200, 1200, 128)),
  }),
  presetOf('pitch-fall', pulse(50), {
    volumeEnvelope: volume(ramp(13, 0, 60)),
    pitchEnvelope: pitch(ramp(1200, -1200, 60)),
  }),
  presetOf('siren', pulse(50), {
    volumeEnvelope: volume([11, 10]),
    pitchEnvelope: pitch([...ramp(-700, 700, 24), ...ramp(700, -700, 24)], O.some(0)),
  }),
  presetOf('laser', pulse(25), {
    volumeEnvelope: volume(ramp(14, 0, 18)),
    pitchEnvelope: pitch(ramp(2400, -1200, 18)),
  }),
  presetOf('chime-blip', pulse(50), {
    volumeEnvelope: volume([13, 13, 12, 12, 11, 10, 9, 8, 6, 5, 4, 3, 2, 1, 0]),
    pitchEnvelope: pitch(stretched(4, [0, 500])),
  }),
  presetOf('noise-sweep', NOISE, {
    volumeEnvelope: volume(stretched(4, [2, 4, 6, 8, 10, 12, 13, 10, 7, 4, 2, 0])),
    pitchEnvelope: pitch(ramp(-1200, 1200, 48)),
  }),
  presetOf('glitch-arp', pulse(12.5), {
    volumeEnvelope: volume([11, 10, 9]),
    arpeggio: arpeggioOf([0, 13, 6, 19, 1, 18], 1),
  }),
  presetOf('duty-wobble', pulse(25, duties([12.5, 25, 50, 75, 50, 25], O.some(0))), {
    volumeEnvelope: volume([12, 11, 11, 10]),
  }),
];

/**
 * Chip percussion, slots 56 to 63. Not the drum kits, which are the drum
 * track's; these are the noise and pitch-drop hits a chip track plays when
 * a song wants the machine to show, doubled under a kit or instead of one.
 * Every one decays to silence on its own, and the written note still
 * matters: a kick is written low, a hat wherever the noise sounds right.
 */
const percussionPresets: readonly Preset[] = [
  presetOf('chip-kick', TRIANGLE, {
    volumeEnvelope: volume([15, 15, 14, 13, 11, 9, 7, 5, 3, 2, 1, 0]),
    pitchEnvelope: pitch([1200, 700, 300, 100, 0]),
  }),
  presetOf('chip-snare', NOISE, {
    volumeEnvelope: volume([15, 14, 12, 10, 8, 7, 5, 4, 3, 2, 1, 0]),
    pitchEnvelope: pitch([600, 200, 0]),
  }),
  presetOf('noise-hat', NOISE, {
    volumeEnvelope: volume([12, 9, 6, 3, 0]),
  }),
  presetOf('open-hat', NOISE, {
    volumeEnvelope: volume(stretched(2, [12, 10, 9, 7, 6, 5, 4, 3, 2, 1, 0])),
  }),
  presetOf('chip-tom', TRIANGLE, {
    volumeEnvelope: volume([15, 14, 13, 11, 10, 8, 7, 5, 4, 3, 2, 1, 0]),
    pitchEnvelope: pitch([700, 400, 150, 0]),
  }),
  presetOf('chip-clap', NOISE, {
    volumeEnvelope: volume([14, 4, 14, 4, 14, 11, 9, 7, 5, 4, 3, 2, 1, 0]),
  }),
  presetOf('shaker', NOISE, {
    volumeEnvelope: volume([6, 9, 7, 4, 2, 0]),
  }),
  presetOf('crash-noise', NOISE, {
    volumeEnvelope: volume(stretched(6, [15, 13, 11, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0])),
  }),
];

/**
 * The presets of each category. A record over the category union, so a
 * category added without its presets is a compile error.
 */
const PRESETS_BY_CATEGORY: Readonly<Record<FactoryPresetCategory, readonly Preset[]>> = {
  lead: leadPresets,
  arp: arpPresets,
  bass: bassPresets,
  pad: padPresets,
  pluck: pluckPresets,
  fx: fxPresets,
  percussion: percussionPresets,
};

/**
 * The 64 factory presets with their categories, in slot order: the first
 * entry is slot 0 and the last is slot 63, the factory slots of a
 * project's 256.
 */
export const FACTORY_PRESET_ENTRIES: readonly FactoryPresetEntry[] =
  FACTORY_PRESET_CATEGORIES.flatMap((category) =>
    PRESETS_BY_CATEGORY[category].map((preset) => ({ category, preset })),
  );

/**
 * The 64 factory presets in slot order, as a shell injects them: into a
 * new project's first 64 slots, and into the JSON import's factory catalog
 * (`createFactoryPresetCatalog` in project-format, which this package does
 * not depend on). Exactly 64, no name twice, `square-lead` in slot 0.
 */
export const FACTORY_PRESETS: readonly Preset[] = FACTORY_PRESET_ENTRIES.map(
  (entry) => entry.preset,
);
