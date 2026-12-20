import { swingDelayTicks } from '@kvadrat/domain/music';
import type { DelayDivision } from '@kvadrat/domain/preset';
import type { Swing, Tempo } from '@kvadrat/domain/primitives';
import { PPQ } from '@kvadrat/domain/primitives';

import type { SampleRate } from './dsp-options.ts';

/**
 * The sample an absolute tick position lands on, computed from the
 * absolute position in one step and rounded once, so timing never
 * drifts over a long song at an awkward tempo: the error against the
 * exact rational position is at most half a sample, at bar 1 and at
 * bar 512 alike. The tick position may be fractional (swing states
 * one); tempo is quarter-note BPM whatever the meter.
 */
export const tickToSample = (ticks: number, tempo: Tempo, sampleRate: SampleRate): number =>
  Math.round((ticks * 60 * sampleRate) / (tempo * PPQ));

/**
 * A tick count as a duration in samples, rounded once. Durations are
 * converted on their own, not as the difference of two rounded
 * absolute positions, so a stated note length is the same length
 * wherever in the song it sits.
 */
export const tickDurationToSamples = (
  ticks: number,
  tempo: Tempo,
  sampleRate: SampleRate,
): number => Math.max(0, tickToSample(ticks, tempo, sampleRate));

/**
 * Where an event starting at a tick actually sounds, in possibly
 * fractional ticks, under the project's swing. Swing delays an event
 * that starts exactly on an odd sixteenth - the second sixteenth of
 * an eighth - by the domain's rule (`swing / 100 * 40` ticks), and
 * touches nothing else: an off-grid note, a triplet, and a
 * thirty-second between sixteenths are already where their author put
 * them, and a time warp that moved them too would rewrite music the
 * swing setting never claimed. A delayed note keeps its stated
 * duration. Playback, export, and any display of effective positions
 * share this one rule.
 */
export const swungStartTick = (start: number, swing: Swing): number =>
  start % (PPQ / 2) === PPQ / 4 ? start + swingDelayTicks(swing) : start;

/**
 * One send-delay division in seconds at the song tempo: a quarter
 * note is one beat, the dotted eighth the pop default, the eighth
 * triplet a third of a beat.
 */
export const delaySeconds = (division: DelayDivision, tempo: Tempo): number => {
  const beat = 60 / tempo;
  switch (division) {
    case '4n':
      return beat;
    case '8n':
      return beat / 2;
    case '8n.':
      return beat * 0.75;
    case '16n':
      return beat / 4;
    case '8t':
      return beat / 3;
  }
};

/**
 * The musical position a sample stands at, in possibly fractional
 * ticks: the exact inverse of {@link tickToSample} before its one
 * rounding, computed from the absolute sample in one step. This is
 * how a playhead is read and how a position survives a tempo change;
 * nothing accumulates tick increments, so nothing drifts.
 */
export const sampleToTicks = (samples: number, tempo: Tempo, sampleRate: SampleRate): number =>
  (samples * tempo * PPQ) / (60 * sampleRate);
