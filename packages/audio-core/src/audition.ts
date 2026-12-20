import type { Preset } from '@kvadrat/domain/preset';
import type { Pitch, Velocity } from '@kvadrat/domain/primitives';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

import type { SampleRate } from './dsp-options.ts';
import { DEFAULT_DSP_CHARACTER, DEFAULT_SEED } from './dsp-options.ts';
import type { ChipVoice } from './kernel.ts';
import { mixChipVoicesInto, releaseChipVoice, startHeldChipVoice } from './kernel.ts';

/**
 * Audition by hand, in the pure core (ADR 0034): chip voices with
 * no written end, started and released by a key, a pointer, or
 * whatever a screen states, and added to the block an engine has
 * already rendered. ADR 0019's fixed buffer stands for a one-shot
 * click; this is the slice it named and did not build - a note
 * held as long as the hand holds it, several at once, through
 * exactly the kernel voice the song plays. The preset alone still:
 * no track mixer, sends, or song limiter, because a hand is not a
 * track and borrowing one would answer a question nobody asked.
 * What the bus gains is a limiter of its own, so a chord is ducked
 * rather than clipped and one note is untouched.
 *
 * A preset is a snapshot at the note's start, as a written voice's
 * is: editing a sound under a held key governs the next note, not
 * the one ringing. Envelopes are the domain's 1/60-second frames
 * and a long hold adds no new rule - a loop loops, arpeggio and
 * vibrato cycle, and a last frame holds, so an envelope ending at
 * zero is silence until the key is let go and pressed again.
 */

declare const heldNoteIdBrand: unique symbol;

/**
 * Which hand holds a note: a screen's own name for one standing
 * press - a pitch, a pointer, a physical key - so a release names
 * the press it ends and two presses of one pitch can stand apart
 * where a screen wants them to. At most 64 characters and never
 * empty; nothing musical is read out of it.
 */
export type HeldNoteId = string & { readonly [heldNoteIdBrand]: 'HeldNoteId' };

/**
 * Type predicate for a legal held-note identifier.
 */
const isHeldNoteId = (value: string): value is HeldNoteId =>
  value.length >= 1 && value.length <= 64;

/**
 * Parses a string into a {@link HeldNoteId}, refusing an empty or
 * overlong one as data.
 */
export const parseHeldNoteId = (
  value: string,
): Either<{ readonly kind: 'invalid-held-note-id'; readonly value: string }, HeldNoteId> =>
  isHeldNoteId(value)
    ? E.right(value)
    : E.left({ kind: 'invalid-held-note-id', value });

/**
 * The linear gain an audition sounds at, a held note and ADR 0019's
 * buffer alike, stated once here so the two never drift apart:
 * under one, so a full-scale voice never clips the destination,
 * and well over one voice's share of a mix, because a preview is
 * heard alone or over a song it must stay audible against.
 */
export const AUDITION_GAIN = 0.5;

/**
 * The most notes a hand holds at once. Sixteen is past two hands
 * on a keyboard and past what a chip chord can say; the bound is
 * there so commands between quanta cannot pile voices without
 * limit, releasing voices capped at the same count.
 */
export const MAX_HELD_AUDITION_VOICES = 16;

/**
 * How long a released note fades, in seconds: long enough that a
 * full square let go does not click or thump, short enough that a
 * key still feels like a chip key and not a piano damper. Longer
 * than the three milliseconds a written truncation states,
 * because a truncation is judged inside a mix and a release is
 * often the only sound standing.
 */
export const HELD_AUDITION_RELEASE_SECONDS = 0.012;

/**
 * The audition bus limiter's ceiling in linear amplitude: under
 * full scale, so a ducked chord still leaves the edge clamp
 * nothing to do where no engine sounds beside it, and over one
 * note at {@link AUDITION_GAIN}, so one note is never ducked.
 */
export const HELD_AUDITION_CEILING = 0.9;

/**
 * One note a hand states: which press, the preset whole as it
 * stands now, and the pitch and velocity the press means. Plain
 * cloneable data, because it travels the worklet protocol.
 */
export type HeldAuditionNote = {
  readonly id: HeldNoteId;
  readonly preset: Preset;
  readonly pitch: Pitch;
  readonly velocity: Velocity;
};

/**
 * One audition voice standing: held under its press's name, or
 * releasing, where the name is already free - a press again starts
 * a new voice beside the fade, and a release repeated names
 * nothing. `started` counts notes in the order they arrived,
 * which is the order the mix adds in and the age a steal judges.
 */
export type HeldAuditionVoice =
  | {
      readonly kind: 'held';
      readonly id: HeldNoteId;
      readonly started: number;
      readonly voice: ChipVoice;
    }
  | { readonly kind: 'releasing'; readonly started: number; readonly voice: ChipVoice };

/**
 * Every note by hand as explicit data a driver threads from block
 * to block: the voices in the order they started, how many notes
 * have started, and the bus limiter's envelope in linear
 * amplitude. Linear, as the kernel states: rendering and releasing
 * advance voices in place, so a state from before a block is not a
 * snapshot to render again. The observable contract is exact -
 * same commands, any block sizes, same samples.
 */
export type HeldAuditionState = {
  readonly voices: readonly HeldAuditionVoice[];
  readonly nextStart: number;
  readonly limiterEnvelope: number;
};

/** No hand standing: no voices, no envelope, nothing to add. */
export const initialHeldAudition = (): HeldAuditionState => ({
  voices: [],
  nextStart: 0,
  limiterEnvelope: 0,
});

/**
 * One voice released: its fade stated in the kernel from where it
 * stands, its name given back. A voice already releasing stands
 * exactly as it was.
 */
const released = (voice: HeldAuditionVoice): HeldAuditionVoice => {
  if (voice.kind === 'releasing') {
    return voice;
  }
  releaseChipVoice(
    voice.voice,
    Math.round(HELD_AUDITION_RELEASE_SECONDS * voice.voice.sampleRate),
  );
  return { kind: 'releasing', started: voice.started, voice: voice.voice };
};

/**
 * The voices with the releasing ones capped at the held cap, the
 * oldest fades dropped first: a flood of retriggers between
 * quanta leaves bounded work for the audio thread, and what is
 * dropped was already most of the way to silence.
 */
const bounded = (voices: readonly HeldAuditionVoice[]): readonly HeldAuditionVoice[] => {
  const fading = voices.filter((voice) => voice.kind === 'releasing');
  const excess = fading.length - MAX_HELD_AUDITION_VOICES;
  if (excess <= 0) {
    return voices;
  }
  const dropped = new Set(fading.slice(0, excess).map((voice) => voice.started));
  return voices.filter((voice) => voice.kind === 'held' || !dropped.has(voice.started));
};

/**
 * A note started at the rate stated - the rate of the plan
 * standing, the one rate an audio context has. A press already
 * held under this name is released first, so a retrigger fades
 * under its successor rather than cutting; where the cap stands
 * full the oldest held note is released the same way, never the
 * note just asked for and never a hard cut. The default character
 * and a seed stepped per note, so repeated noise notes are not
 * one LFSR sequence restarted, where a song states a per-event
 * seed of its own.
 */
export const heldNoteOn = (
  state: HeldAuditionState,
  note: HeldAuditionNote,
  sampleRate: SampleRate,
): HeldAuditionState => {
  const retriggered = state.voices.map((voice) =>
    voice.kind === 'held' && voice.id === note.id ? released(voice) : voice,
  );
  const held = retriggered.filter((voice) => voice.kind === 'held');
  const oldest = held.length >= MAX_HELD_AUDITION_VOICES ? held[0] : undefined;
  const room =
    oldest === undefined
      ? retriggered
      : retriggered.map((voice) => (voice.started === oldest.started ? released(voice) : voice));
  return {
    ...state,
    voices: bounded([
      ...room,
      {
        kind: 'held',
        id: note.id,
        started: state.nextStart,
        voice: startHeldChipVoice(
          note.preset,
          note.pitch,
          note.velocity,
          sampleRate,
          DEFAULT_DSP_CHARACTER,
          DEFAULT_SEED + state.nextStart,
        ),
      },
    ]),
    nextStart: state.nextStart + 1,
  };
};

/**
 * One press let go: the note held under its name fades over
 * {@link HELD_AUDITION_RELEASE_SECONDS}. A name nobody holds - a
 * release repeated, a note stolen at the cap - says nothing,
 * because a hand letting go of a key it no longer owns is an
 * ordinary race, not a refusal to state.
 */
export const heldNoteOff = (state: HeldAuditionState, id: HeldNoteId): HeldAuditionState => ({
  ...state,
  voices: bounded(
    state.voices.map((voice) =>
      voice.kind === 'held' && voice.id === id ? released(voice) : voice,
    ),
  ),
});

/**
 * Every press let go at once, each fading as a release does: what
 * a screen states when it closes, loses focus, or cannot account
 * for its presses, so no note drones on a lost release.
 */
export const heldAllNotesOff = (state: HeldAuditionState): HeldAuditionState => ({
  ...state,
  voices: bounded(state.voices.map(released)),
});

/**
 * The hand added to one block an engine has already rendered, at
 * {@link AUDITION_GAIN} through the bus limiter, finished fades
 * dropped. Where no voice stands the buffers are touched not at
 * all, so a song with no hand over it is sample for sample the
 * song it always was; where the last fade ends the limiter
 * envelope stands at zero, so a chord ducked an hour ago does not
 * duck the next note.
 */
export const renderHeldAudition = (
  state: HeldAuditionState,
  left: Float32Array,
  right: Float32Array,
): HeldAuditionState => {
  if (state.voices.length === 0) {
    return state;
  }
  const envelope = mixChipVoicesInto(
    state.voices.map((voice) => voice.voice),
    AUDITION_GAIN,
    HELD_AUDITION_CEILING,
    state.limiterEnvelope,
    left,
    right,
  );
  const standing = state.voices.filter((voice) => voice.voice.position < voice.voice.length);
  return {
    ...state,
    voices: standing,
    limiterEnvelope: standing.length === 0 ? 0 : envelope,
  };
};
