import { parseHeldNoteId } from '@kvadrat/audio-core/audition';
import { parseSampleRate } from '@kvadrat/audio-core/dsp-options';
import { compilePlan, defaultPlanOptions } from '@kvadrat/audio-core/plan';
import type { RenderPlan } from '@kvadrat/audio-core/plan';
import { parsePlanRevision } from '@kvadrat/audio-core/protocol';
import type { PlanRevision, WorkletCommand } from '@kvadrat/audio-core/protocol';
import type { Preset, PresetSlotState } from '@kvadrat/domain/preset';
import {
  parseBarCount,
  parseDurationTicks,
  parseIdentifier,
  parsePitch,
  parsePresetSlot,
  parseTick,
  parseVelocity,
} from '@kvadrat/domain/primitives';
import type { ProjectData } from '@kvadrat/domain/project';
import { arrangementFromAbsolute, createEmptyProject, createProject } from '@kvadrat/domain/project';
import { parseTrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { WorkletCoreState } from '../src/audio/worklet-core';
import {
  handleWorkletCommand,
  initialWorkletCore,
  renderWorkletBlock,
} from '../src/audio/worklet-core';

/**
 * Held-note audition through the worklet core (verification A21): a
 * note by hand beside the engine, stopped or playing, at the rate
 * the plan standing states. The voice, the cap, and the release are
 * the core's and tested there; this is the shell's meaning - which
 * commands stand, and that the mix is the engine plus the hand.
 */

/** The right side of a fixture construction, or the test stops naming why. */
const unwrap = <L, R>(value: Either<L, R>): R => {
  if (E.isLeft(value)) {
    throw new Error(`fixture refused: ${JSON.stringify(value.left)}`);
  }
  return value.right;
};

/** A plain square, the song's preset and the hand's alike. */
const square = (): Preset => ({
  name: unwrap(parseIdentifier('test-square')),
  voice: { kind: 'pulse', duty: 50, dutyEnvelope: O.none },
  volumeEnvelope: O.none,
  pitchEnvelope: O.none,
  arpeggio: O.none,
  vibrato: O.none,
});

/**
 * One bar sounding one written note, compiled at 8000 hertz so
 * blocks stay small.
 */
const plan = (): RenderPlan => {
  const empty: ProjectData = unwrap(createEmptyProject('Held shell'));
  const slots: readonly PresetSlotState[] = empty.presets.map((slot, index) =>
    index === 0 ? { kind: 'occupied', preset: square() } : slot,
  );
  const project = unwrap(
    createProject({
      ...empty,
      presets: slots,
      tracks: empty.tracks.map((track) =>
        track.kind === 'chip' ? { ...track, preset: unwrap(parsePresetSlot(0)) } : track,
      ),
      clips: [
        {
          kind: 'note',
          id: unwrap(parseIdentifier('notes')),
          bars: unwrap(parseBarCount(1)),
          notes: [
            {
              pitch: unwrap(parsePitch(48)),
              start: unwrap(parseTick(0)),
              duration: unwrap(parseDurationTicks(1920)),
              velocity: unwrap(parseVelocity(90)),
            },
          ],
        },
      ],
      ...arrangementFromAbsolute(
        empty.timeSignature,
        [{ name: 'Only', bars: unwrap(parseBarCount(1)), chords: O.none }],
        [
          {
            id: unwrap(parseIdentifier('p-notes')),
            track: unwrap(parseTrackIndex(0)),
            clip: unwrap(parseIdentifier('notes')),
            start: unwrap(parseTick(0)),
            offset: unwrap(parseTick(0)),
            length: unwrap(parseDurationTicks(1920)),
          },
        ],
      ),
    }),
  );
  return unwrap(compilePlan(project, defaultPlanOptions(unwrap(parseSampleRate(8000)))));
};

/** A stated plan revision. */
const revision = (value: number): PlanRevision => unwrap(parsePlanRevision(value));

/** A core holding the fixture song at revision 0, stopped. */
const loaded = (): WorkletCoreState =>
  handleWorkletCommand(initialWorkletCore(), {
    kind: 'set-plan',
    revision: revision(0),
    plan: plan(),
  }).state;

/** One note by hand, as the protocol states it. */
const noteOn = (id: string, pitch = 72): WorkletCommand => ({
  kind: 'held-note-on',
  id: unwrap(parseHeldNoteId(id)),
  preset: square(),
  pitch: unwrap(parsePitch(pitch)),
  velocity: unwrap(parseVelocity(90)),
});

/** One block rendered, with its buffers and the state it left. */
const block = (
  state: WorkletCoreState,
  frames: number,
): {
  readonly state: WorkletCoreState;
  readonly left: Float32Array;
  readonly right: Float32Array;
} => {
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  return { state: renderWorkletBlock(state, left, right, 0).state, left, right };
};

/** The largest absolute sample in a buffer. */
const peak = (samples: Float32Array): number =>
  samples.reduce((largest, sample) => Math.max(largest, Math.abs(sample)), 0);

describe('held-note audition in the worklet core', () => {
  it('says nothing before a plan stands, as every command for sound does', () => {
    const asked = handleWorkletCommand(initialWorkletCore(), noteOn('a'));
    expect(asked.events).toEqual([]);
    expect(peak(block(asked.state, 512).left)).toBe(0);
  });

  it('sounds while the transport stands stopped, and releases to silence', () => {
    const held = handleWorkletCommand(loaded(), noteOn('a'));
    expect(held.events).toEqual([]);
    const sounding = block(held.state, 2000);
    expect(peak(sounding.left)).toBeGreaterThan(0.1);
    expect([...sounding.right]).toEqual([...sounding.left]);
    const off = handleWorkletCommand(sounding.state, {
      kind: 'held-note-off',
      id: unwrap(parseHeldNoteId('a')),
    });
    const done = block(off.state, 2000);
    expect(peak(done.left.subarray(1000))).toBe(0);
  });

  it('mixes beside a playing engine: neither the song alone nor the hand alone', () => {
    /** The fixture song playing from its start. */
    const playing = (): WorkletCoreState =>
      handleWorkletCommand(loaded(), { kind: 'transport', command: { kind: 'play' } }).state;
    const song = block(playing(), 4000).left;
    const hand = block(handleWorkletCommand(loaded(), noteOn('a')).state, 4000).left;
    const mixed = block(handleWorkletCommand(playing(), noteOn('a')).state, 4000);
    expect(peak(song)).toBeGreaterThan(0.02);
    expect(peak(hand)).toBeGreaterThan(0.1);
    expect([...mixed.left]).not.toEqual([...song]);
    expect([...mixed.left]).not.toEqual([...hand]);
    // Under full scale, the mix is the sum sample for sample: the
    // audition bus limiter judges the hand alone and this hand is
    // one note, so nothing here is ducked or clamped.
    expect(peak(mixed.left)).toBeLessThan(1);
    expect([...mixed.left]).toEqual(
      [...song].map((sample, index) => Math.fround(sample + (hand[index] ?? 0))),
    );
  });

  it('keeps a held note over a plan edit and a transport stop, until all notes off', () => {
    const held = handleWorkletCommand(loaded(), noteOn('a')).state;
    const edited = handleWorkletCommand(held, {
      kind: 'set-plan',
      revision: revision(1),
      plan: plan(),
    }).state;
    const stopped = handleWorkletCommand(edited, {
      kind: 'transport',
      command: { kind: 'stop' },
    }).state;
    const sounding = block(stopped, 2000);
    expect(peak(sounding.left)).toBeGreaterThan(0.1);
    const off = handleWorkletCommand(sounding.state, { kind: 'held-all-notes-off' });
    expect(peak(block(off.state, 2000).left.subarray(1000))).toBe(0);
  });

  it('leaves the engine sample for sample itself where no hand stands', () => {
    /** The fixture song playing from its start. */
    const playing = (): WorkletCoreState =>
      handleWorkletCommand(loaded(), { kind: 'transport', command: { kind: 'play' } }).state;
    const plain = block(playing(), 4000).left;
    // A note started and fully released before the song is judged
    // leaves no limiter state and no voice behind it.
    const used = block(
      handleWorkletCommand(handleWorkletCommand(loaded(), noteOn('a')).state, {
        kind: 'held-all-notes-off',
      }).state,
      2000,
    ).state;
    const after = block(
      handleWorkletCommand(used, { kind: 'transport', command: { kind: 'play' } }).state,
      4000,
    ).left;
    expect([...after]).toEqual([...plain]);
  });
});
