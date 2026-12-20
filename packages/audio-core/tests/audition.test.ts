import type { Preset } from '@kvadrat/domain/preset';
import { parsePitch, parseVelocity } from '@kvadrat/domain/primitives';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { HeldAuditionState, HeldNoteId } from '../src/audition.ts';
import {
  AUDITION_GAIN,
  HELD_AUDITION_RELEASE_SECONDS,
  heldAllNotesOff,
  heldNoteOff,
  heldNoteOn,
  initialHeldAudition,
  MAX_HELD_AUDITION_VOICES,
  parseHeldNoteId,
  renderHeldAudition,
} from '../src/audition.ts';
import { DEFAULT_DSP_CHARACTER, DEFAULT_SEED } from '../src/dsp-options.ts';
import { renderChipNote } from '../src/render.ts';
import { peak, rateOf, squarePreset, unwrap } from './audio-fixtures.ts';

/**
 * Held-note audition (verification A21): chip voices with no written
 * end, started and released by hand, added to buffers an engine has
 * already rendered. The voice is the kernel's own, so a held note
 * before its release is the whole-buffer render sample for sample at
 * the audition gain; what is new here is only the life around it -
 * polyphony, a cap, a release that does not click, and a limiter over
 * the audition bus alone.
 */

/** The fixture rate: low, so seconds stay small buffers. */
const RATE = rateOf(8000);

/** One stated held-note identifier. */
const idOf = (value: string): HeldNoteId => unwrap(parseHeldNoteId(value));

/** A note started on a state, a square at middle C unless stated. */
const start = (
  state: HeldAuditionState,
  id: string,
  pitch = 60,
  preset: Preset = squarePreset(),
  velocity = 110,
): HeldAuditionState =>
  heldNoteOn(
    state,
    {
      id: idOf(id),
      preset,
      pitch: unwrap(parsePitch(pitch)),
      velocity: unwrap(parseVelocity(velocity)),
    },
    RATE,
  );

/** One block rendered into silence, with the state it left. */
const block = (
  state: HeldAuditionState,
  frames: number,
): {
  readonly state: HeldAuditionState;
  readonly left: Float32Array;
  readonly right: Float32Array;
} => {
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  return { state: renderHeldAudition(state, left, right), left, right };
};

/** A square whose volume envelope is the frames stated. */
const enveloped = (values: readonly number[], loopStart: O.Option<number>): Preset => ({
  ...squarePreset(),
  volumeEnvelope: O.some({ values, loopStart }),
});

describe('held-note audition', () => {
  it('refuses an identifier that names nothing, as data', () => {
    expect(parseHeldNoteId('')).toEqual(
      E.left({ kind: 'invalid-held-note-id', value: '' }),
    );
    expect(E.isLeft(parseHeldNoteId('x'.repeat(65)))).toBe(true);
    expect(parseHeldNoteId('pointer-3')).toEqual(E.right('pointer-3'));
  });

  it('sounds the kernel voice itself, at the audition gain, in both channels', () => {
    const done = block(start(initialHeldAudition(), 'a'), 4000);
    const whole = renderChipNote({
      preset: squarePreset(),
      pitch: unwrap(parsePitch(60)),
      velocity: unwrap(parseVelocity(110)),
      // Longer than the span judged, so the written note's own end
      // fade is nowhere in it: a held note has no written end.
      durationSamples: 8000,
      sampleRate: RATE,
      character: DEFAULT_DSP_CHARACTER,
      seed: DEFAULT_SEED,
    });
    expect([...done.left]).toEqual(
      [...whole.subarray(0, 4000)].map((sample) => Math.fround(sample * AUDITION_GAIN)),
    );
    expect([...done.right]).toEqual([...done.left]);
    expect(peak(done.left)).toBeGreaterThan(0.1);
  });

  it('renders the same samples at any block size, limiter included', () => {
    /** Five full squares, enough to stand the bus limiter up. */
    const chord = (): HeldAuditionState =>
      [48, 55, 60, 64, 67].reduce(
        (state, pitch) => start(state, `p${String(pitch)}`, pitch, squarePreset(), 127),
        initialHeldAudition(),
      );
    const whole = block(chord(), 4000).left;
    const split = [128, 872, 1, 2999].reduce<{
      readonly state: HeldAuditionState;
      readonly samples: readonly number[];
    }>(
      (done, frames) => {
        const next = block(done.state, frames);
        return { state: next.state, samples: [...done.samples, ...next.left] };
      },
      { state: chord(), samples: [] },
    );
    expect(split.samples).toEqual([...whole]);
  });

  it('adds to what an engine rendered, and touches nothing where no voice stands', () => {
    const left = new Float32Array(512).fill(0.1);
    const right = new Float32Array(512).fill(-0.1);
    renderHeldAudition(initialHeldAudition(), left, right);
    expect([...left].every((sample) => sample === Math.fround(0.1))).toBe(true);
    const alone = block(start(initialHeldAudition(), 'a'), 512).left;
    renderHeldAudition(start(initialHeldAudition(), 'a'), left, right);
    expect([...left]).toEqual(
      [...alone].map((sample) => Math.fround(Math.fround(0.1) + sample)),
    );
  });

  it('holds past any fixed buffer: the last frame stands, a loop loops, silence stays', () => {
    // Two seconds at the fixture rate, well past the 0.7-second
    // one-shot buffer and past every envelope stated here.
    const held = block(start(initialHeldAudition(), 'a', 60, enveloped([15, 8], O.none)), 16000);
    expect(peak(held.left.subarray(15000))).toBeGreaterThan(0.05);
    const looped = block(
      start(initialHeldAudition(), 'a', 60, enveloped([15, 15, 4, 12], O.some(2))),
      16000,
    );
    expect(peak(looped.left.subarray(15000))).toBeGreaterThan(0.05);
    // An envelope that ends at zero and does not loop is silence for
    // as long as the key stands: the voice is held, not retriggered.
    const spent = block(
      start(initialHeldAudition(), 'a', 60, enveloped([15, 8, 0], O.none)),
      16000,
    );
    expect(peak(spent.left.subarray(0, 200))).toBeGreaterThan(0.05);
    expect(peak(spent.left.subarray(4000))).toBeLessThan(0.001);
    expect(spent.state.voices).toHaveLength(1);
  });

  it('releases over the stated fade rather than cutting, then stands silent', () => {
    const sounding = block(start(initialHeldAudition(), 'a'), 2000);
    const releaseFrames = Math.round(HELD_AUDITION_RELEASE_SECONDS * RATE);
    const released = block(heldNoteOff(sounding.state, idOf('a')), releaseFrames + 512);
    // The fade is heard: sound at its start, a small last step at its
    // end, and exact silence once it is over.
    expect(peak(released.left.subarray(0, releaseFrames / 2))).toBeGreaterThan(0.1);
    expect(peak(released.left.subarray(releaseFrames - 8, releaseFrames))).toBeLessThan(0.05);
    expect([...released.left.subarray(releaseFrames)].every((sample) => sample === 0)).toBe(
      true,
    );
    expect(released.state.voices).toEqual([]);
    // A release nobody is holding says nothing.
    expect(heldNoteOff(released.state, idOf('a')).voices).toEqual([]);
    expect(heldNoteOff(sounding.state, idOf('nobody')).voices).toEqual(sounding.state.voices);
  });

  it('sounds several notes at once and limits the audition bus, not one note', () => {
    const one = block(start(initialHeldAudition(), 'a'), 2000).left;
    const two = block(start(start(initialHeldAudition(), 'a'), 'b', 67), 2000).left;
    expect([...two]).not.toEqual([...one]);
    // Sixteen full squares in phase are far past full scale before
    // the bus limiter; after it nothing passes its ceiling, and no
    // sample is the hard clamp at one.
    const many = Array.from({ length: MAX_HELD_AUDITION_VOICES }, (_, index) => index).reduce(
      (state, index) => start(state, `n${String(index)}`, 60, squarePreset(), 127),
      initialHeldAudition(),
    );
    const done = block(many, 4000);
    expect(peak(done.left)).toBeGreaterThan(0.5);
    expect(peak(done.left)).toBeLessThanOrEqual(0.9);
    expect([...done.left, ...done.right].every((sample) => Number.isFinite(sample))).toBe(true);
  });

  it('caps the held voices, releasing the oldest rather than cutting it', () => {
    const full = Array.from({ length: MAX_HELD_AUDITION_VOICES + 1 }, (_, index) => index).reduce(
      (state, index) => start(state, `n${String(index)}`, 48 + index),
      initialHeldAudition(),
    );
    const held = full.voices.filter((voice) => voice.kind === 'held');
    expect(held).toHaveLength(MAX_HELD_AUDITION_VOICES);
    expect(held.map((voice) => voice.id)).not.toContain('n0');
    expect(held.map((voice) => voice.id)).toContain(`n${String(MAX_HELD_AUDITION_VOICES)}`);
    expect(full.voices.filter((voice) => voice.kind === 'releasing')).toHaveLength(1);
  });

  it('retriggering an identifier releases its old voice and starts one new', () => {
    const sounding = block(start(initialHeldAudition(), 'a'), 1000).state;
    const again = start(sounding, 'a', 72);
    expect(again.voices.filter((voice) => voice.kind === 'held')).toHaveLength(1);
    expect(again.voices.filter((voice) => voice.kind === 'releasing')).toHaveLength(1);
    // The release that follows names the new voice, and all of it
    // stands silent once both fades are over.
    const done = block(heldNoteOff(again, idOf('a')), 2000);
    expect(done.state.voices).toEqual([]);
    expect(peak(done.left.subarray(1000))).toBe(0);
  });

  it('all notes off releases every held voice, and a flood stays bounded', () => {
    const chord = [48, 55, 60, 64].reduce(
      (state, pitch) => start(state, `p${String(pitch)}`, pitch),
      initialHeldAudition(),
    );
    const done = block(heldAllNotesOff(block(chord, 1000).state), 2000);
    expect(done.state.voices).toEqual([]);
    expect(peak(done.left.subarray(1000))).toBe(0);
    // Commands between quanta cannot pile voices without bound:
    // retriggers and steals leave at most the cap held and the cap
    // releasing, however many arrive before a block renders.
    const flood = Array.from({ length: 200 }, (_, index) => index).reduce(
      (state, index) =>
        index % 3 === 2
          ? heldAllNotesOff(state)
          : start(state, `n${String(index % 40)}`, 40 + (index % 40)),
      initialHeldAudition(),
    );
    expect(flood.voices.filter((voice) => voice.kind === 'held').length).toBeLessThanOrEqual(
      MAX_HELD_AUDITION_VOICES,
    );
    expect(
      flood.voices.filter((voice) => voice.kind === 'releasing').length,
    ).toBeLessThanOrEqual(MAX_HELD_AUDITION_VOICES);
  });

  it('a limiter ducked by a chord does not duck the next note after silence', () => {
    const many = Array.from({ length: MAX_HELD_AUDITION_VOICES }, (_, index) => index).reduce(
      (state, index) => start(state, `n${String(index)}`, 60, squarePreset(), 127),
      initialHeldAudition(),
    );
    const silent = block(heldAllNotesOff(block(many, 2000).state), 2000).state;
    const next = block(start(silent, 'fresh', 60, squarePreset(), 127), 2000).left;
    const alone = block(start(initialHeldAudition(), 'fresh', 60, squarePreset(), 127), 2000).left;
    expect([...next]).toEqual([...alone]);
  });
});
