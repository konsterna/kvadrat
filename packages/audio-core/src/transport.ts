import type { Tempo, Tick } from '@kvadrat/domain/primitives';
import { ZERO_TICK } from '@kvadrat/domain/primitives';
import { pipe } from 'fp-ts/lib/function.js';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

import type { SampleRate } from './dsp-options.ts';
import { sampleToTicks, tickToSample } from './timing.ts';

/**
 * The timing a transport is read against: the song tempo, the render
 * rate, and the song length in ticks. A render plan states all three
 * under these names, so a plan is its own timing and no caller keeps a
 * second copy to get out of step.
 */
export type TransportTiming = {
  readonly tempo: Tempo;
  readonly sampleRate: SampleRate;
  readonly songTicks: Tick;
};

/**
 * Whether playback loops, and over what: no loop, or one nonempty
 * half-open range of ticks inside the song. A range is stated through
 * {@link loopRange} and checked again whenever it meets a song, so a
 * loop legal in a longer project can never ride into a shorter one.
 */
export type LoopSetting =
  | { readonly kind: 'off' }
  | { readonly kind: 'range'; readonly start: Tick; readonly end: Tick };

/**
 * Where playback stands. Stopped stands at a cue tick with nothing
 * sounding; playing and paused carry the cue they started from and an
 * absolute sample position, because samples are what an audio thread
 * actually advances and ticks are derived from them in one step,
 * never accumulated. Paused is playing frozen - voices, effect lines,
 * and the limiter exactly where they stood - and stopped is silence
 * and a cue, which is why they are different states and not a flag.
 */
export type Transport =
  | { readonly kind: 'stopped'; readonly cue: Tick; readonly loop: LoopSetting }
  | {
      readonly kind: 'playing';
      readonly cue: Tick;
      readonly loop: LoopSetting;
      readonly sample: number;
    }
  | {
      readonly kind: 'paused';
      readonly cue: Tick;
      readonly loop: LoopSetting;
      readonly sample: number;
    };

/**
 * Everything a screen can ask of a transport, as data: the same
 * values cross to an audio thread, so a command means one thing
 * wherever it is applied.
 */
export type TransportCommand =
  | { readonly kind: 'play' }
  | { readonly kind: 'pause' }
  | { readonly kind: 'stop' }
  | { readonly kind: 'seek'; readonly tick: Tick }
  | { readonly kind: 'set-loop'; readonly loop: LoopSetting };

/**
 * Why a transport command was refused, as data, with the song length
 * it was judged against: a seek past the song end, or a loop that is
 * empty, backwards, or outside the song.
 */
export type TransportError =
  | { readonly kind: 'seek-outside-song'; readonly tick: Tick; readonly songTicks: Tick }
  | {
      readonly kind: 'invalid-loop-range';
      readonly start: Tick;
      readonly end: Tick;
      readonly songTicks: Tick;
    };

/**
 * A fresh transport: stopped at the song start, no loop.
 */
export const initialTransport = (): Transport => ({
  kind: 'stopped',
  cue: ZERO_TICK,
  loop: { kind: 'off' },
});

/**
 * States a loop range against a song: nonempty, forwards, and inside
 * it, or the refusal naming all three numbers.
 */
export const loopRange = (
  start: Tick,
  end: Tick,
  timing: TransportTiming,
): Either<TransportError, LoopSetting> =>
  start < end && end <= timing.songTicks
    ? E.right({ kind: 'range', start, end })
    : E.left({ kind: 'invalid-loop-range', start, end, songTicks: timing.songTicks });

/**
 * The absolute sample a transport stands at: its own while playing or
 * paused, the cue's sample while stopped, computed from the absolute
 * tick in one step.
 */
export const transportSample = (transport: Transport, timing: TransportTiming): number =>
  transport.kind === 'stopped'
    ? tickToSample(transport.cue, timing.tempo, timing.sampleRate)
    : transport.sample;

/**
 * The musical position a transport stands at, in possibly fractional
 * ticks, for a playhead: derived from the absolute sample, so it is
 * as exact at bar 512 as at bar 1.
 */
export const transportTick = (transport: Transport, timing: TransportTiming): number =>
  transport.kind === 'stopped'
    ? transport.cue
    : sampleToTicks(transport.sample, timing.tempo, timing.sampleRate);

/**
 * Applies one command to a transport, purely. Play starts from the
 * cue or resumes the frozen sample; pause freezes only what is
 * playing; stop returns to the cue; a seek moves the cue and, while
 * playing or paused, the position to the exact sample the tick
 * states; a loop is checked against this song. Commands a screen can
 * repeat are idempotent rather than errors - pausing silence is
 * silence - and only a position the song does not contain is refused.
 * What a command does to sounding voices is the engine's stated rule,
 * not this module's: a transport is where, never what sounds.
 */
export const applyTransportCommand = (
  transport: Transport,
  command: TransportCommand,
  timing: TransportTiming,
): Either<TransportError, Transport> => {
  switch (command.kind) {
    case 'play':
      return E.right(
        transport.kind === 'playing'
          ? transport
          : transport.kind === 'paused'
            ? { ...transport, kind: 'playing' }
            : {
                kind: 'playing',
                cue: transport.cue,
                loop: transport.loop,
                sample: tickToSample(transport.cue, timing.tempo, timing.sampleRate),
              },
      );
    case 'pause':
      return E.right(transport.kind === 'playing' ? { ...transport, kind: 'paused' } : transport);
    case 'stop':
      return E.right({ kind: 'stopped', cue: transport.cue, loop: transport.loop });
    case 'seek':
      return command.tick > timing.songTicks
        ? E.left({ kind: 'seek-outside-song', tick: command.tick, songTicks: timing.songTicks })
        : E.right(
            transport.kind === 'stopped'
              ? { ...transport, cue: command.tick }
              : {
                  ...transport,
                  cue: command.tick,
                  sample: tickToSample(command.tick, timing.tempo, timing.sampleRate),
                },
          );
    case 'set-loop':
      return command.loop.kind === 'off'
        ? E.right({ ...transport, loop: command.loop })
        : pipe(
            loopRange(command.loop.start, command.loop.end, timing),
            E.map((loop): Transport => ({ ...transport, loop })),
          );
  }
};
