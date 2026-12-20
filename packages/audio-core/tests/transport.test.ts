import { parseTempo, parseTick } from '@kvadrat/domain/primitives';
import * as E from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import type { TransportTiming } from '../src/transport.ts';
import {
  applyTransportCommand,
  initialTransport,
  loopRange,
  transportSample,
  transportTick,
} from '../src/transport.ts';
import { rateOf, unwrap } from './audio-fixtures.ts';

/** 120 BPM at 48000 hertz, two bars: one tick is exactly 50 samples. */
const timing: TransportTiming = {
  tempo: unwrap(parseTempo(120)),
  sampleRate: rateOf(48000),
  songTicks: unwrap(parseTick(3840)),
};

/** A tick fixture. */
const tick = (value: number) => unwrap(parseTick(value));

describe('transport', () => {
  it('starts stopped at zero with no loop', () => {
    expect(initialTransport()).toEqual({ kind: 'stopped', cue: 0, loop: { kind: 'off' } });
    expect(transportTick(initialTransport(), timing)).toBe(0);
  });

  it('plays from the cue, pauses in place, resumes, and stops back to the cue', () => {
    const sought = unwrap(
      applyTransportCommand(initialTransport(), { kind: 'seek', tick: tick(480) }, timing),
    );
    const playing = unwrap(applyTransportCommand(sought, { kind: 'play' }, timing));
    expect(playing).toEqual({ kind: 'playing', cue: 480, loop: { kind: 'off' }, sample: 24000 });
    const paused = unwrap(
      applyTransportCommand(
        { kind: 'playing', cue: tick(480), loop: { kind: 'off' }, sample: 30000 },
        { kind: 'pause' },
        timing,
      ),
    );
    expect(paused.kind).toBe('paused');
    expect(transportSample(paused, timing)).toBe(30000);
    expect(transportTick(paused, timing)).toBe(600);
    const resumed = unwrap(applyTransportCommand(paused, { kind: 'play' }, timing));
    expect(transportSample(resumed, timing)).toBe(30000);
    expect(unwrap(applyTransportCommand(resumed, { kind: 'stop' }, timing))).toEqual({
      kind: 'stopped',
      cue: 480,
      loop: { kind: 'off' },
    });
  });

  it('is idempotent where a screen can repeat a command', () => {
    const stopped = initialTransport();
    expect(unwrap(applyTransportCommand(stopped, { kind: 'pause' }, timing))).toEqual(stopped);
    expect(unwrap(applyTransportCommand(stopped, { kind: 'stop' }, timing))).toEqual(stopped);
    const playing = unwrap(applyTransportCommand(stopped, { kind: 'play' }, timing));
    expect(unwrap(applyTransportCommand(playing, { kind: 'play' }, timing))).toEqual(playing);
  });

  it('seeks while playing to the exact sample the absolute tick states, and moves the cue', () => {
    const playing = unwrap(applyTransportCommand(initialTransport(), { kind: 'play' }, timing));
    const sought = unwrap(
      applyTransportCommand(playing, { kind: 'seek', tick: tick(1920) }, timing),
    );
    expect(sought).toEqual({ kind: 'playing', cue: 1920, loop: { kind: 'off' }, sample: 96000 });
    // The song end itself is a legal cue; past it is refused as data.
    expect(E.isRight(applyTransportCommand(playing, { kind: 'seek', tick: tick(3840) }, timing))).toBe(true);
    expect(applyTransportCommand(playing, { kind: 'seek', tick: tick(3841) }, timing)).toEqual(
      E.left({ kind: 'seek-outside-song', tick: 3841, songTicks: 3840 }),
    );
  });

  it('states a loop only as a nonempty range inside the song', () => {
    expect(loopRange(tick(480), tick(1920), timing)).toEqual(
      E.right({ kind: 'range', start: 480, end: 1920 }),
    );
    (
      [
        [480, 480],
        [1920, 480],
        [0, 3841],
      ] as const
    ).forEach(([start, end]) => {
      expect(loopRange(tick(start), tick(end), timing)).toEqual(
        E.left({ kind: 'invalid-loop-range', start, end, songTicks: 3840 }),
      );
    });
    // A range legal in a longer song is refused again against this one,
    // so a stale loop can never ride into a shorter project.
    const stale = { kind: 'range', start: tick(0), end: tick(7680) } as const;
    expect(E.isLeft(applyTransportCommand(initialTransport(), { kind: 'set-loop', loop: stale }, timing))).toBe(true);
    const looped = unwrap(
      applyTransportCommand(
        initialTransport(),
        { kind: 'set-loop', loop: unwrap(loopRange(tick(0), tick(1920), timing)) },
        timing,
      ),
    );
    expect(looped.loop).toEqual({ kind: 'range', start: 0, end: 1920 });
    expect(
      unwrap(applyTransportCommand(looped, { kind: 'set-loop', loop: { kind: 'off' } }, timing)).loop,
    ).toEqual({ kind: 'off' });
  });

  it('derives a fractional playhead tick from the sample, never accumulating', () => {
    const playing = { kind: 'playing', cue: tick(0), loop: { kind: 'off' }, sample: 24025 } as const;
    expect(transportTick(playing, timing)).toBe(480.5);
  });
});
