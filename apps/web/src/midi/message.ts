import type { Velocity } from '@kvadrat/domain/primitives';
import { isVelocity } from '@kvadrat/domain/primitives';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

/**
 * One MIDI message, parsed purely from the bytes Web MIDI delivers
 * (ADR 0035). Web MIDI hands the shell complete messages - running
 * status is a wire encoding the platform has already undone - so a
 * data byte standing first is malformed here, not a state to keep.
 * Note numbers stay the wire's 0 to 127: the domain pitch range is
 * narrower, and which keys mean pitch at all is the layout's reading
 * in the split-step module, never the parser's.
 */

declare const midiChannelBrand: unique symbol;

/** A MIDI channel as a keyboard states it, 1 to 16, never the wire's 0 to 15. */
export type MidiChannel = number & { readonly [midiChannelBrand]: 'MidiChannel' };

/** Type predicate carrying the {@link MidiChannel} brand. */
const isMidiChannel = (value: number): value is MidiChannel =>
  Number.isSafeInteger(value) && value >= 1 && value <= 16;

/** Brands a channel a status nibble has already proven. A throw is a programmer bug. */
const channelOfProven = (value: number): MidiChannel => {
  if (!isMidiChannel(value)) {
    throw new Error(`Proven MIDI channel was not a channel: ${String(value)}`);
  }
  return value;
};

/**
 * A message Kvadrat reads, or one it states and passes by. A note on
 * at velocity zero is a note off, as most keyboards send it, so no
 * caller ever re-learns that. Program change, pitch bend, aftertouch,
 * clock, and the rest are `other` with their status: a chiptune step
 * input has no bend to write, and refusing a keyboard's clock would
 * be a refusal nobody can act on.
 */
export type MidiMessage =
  | {
      readonly kind: 'note-on';
      readonly channel: MidiChannel;
      readonly note: number;
      readonly velocity: Velocity;
    }
  | {
      readonly kind: 'note-off';
      readonly channel: MidiChannel;
      readonly note: number;
      readonly velocity: number;
    }
  | {
      readonly kind: 'control-change';
      readonly channel: MidiChannel;
      readonly controller: number;
      readonly value: number;
    }
  | { readonly kind: 'other'; readonly status: number };

/** Why bytes are not a message, as data. */
export type MidiParseError =
  | { readonly kind: 'empty' }
  | { readonly kind: 'no-status'; readonly byte: number }
  | { readonly kind: 'truncated'; readonly status: number; readonly bytes: number }
  | { readonly kind: 'bad-data'; readonly byte: number };

/** Whether a number is one wire byte. */
const isByte = (value: number): boolean =>
  Number.isSafeInteger(value) && value >= 0 && value <= 255;

/** Whether a number is one data byte, seven bits. */
const isData = (value: number): boolean =>
  Number.isSafeInteger(value) && value >= 0 && value <= 127;

/**
 * A three-byte channel message from its parts, the data bytes judged
 * before the kind is read, so a corrupt velocity is a refusal and
 * never a note at a velocity the domain does not hold.
 */
const channelMessage = (
  status: number,
  bytes: readonly number[],
): Either<MidiParseError, MidiMessage> => {
  const first = bytes[1];
  const second = bytes[2];
  if (first === undefined || second === undefined) {
    return E.left({ kind: 'truncated', status, bytes: bytes.length });
  }
  if (!isData(first)) {
    return E.left({ kind: 'bad-data', byte: first });
  }
  if (!isData(second)) {
    return E.left({ kind: 'bad-data', byte: second });
  }
  const channel = channelOfProven((status % 16) + 1);
  const kind = status - (status % 16);
  if (kind === 0x90 && isVelocity(second)) {
    return E.right({ kind: 'note-on', channel, note: first, velocity: second });
  }
  if (kind === 0x90 || kind === 0x80) {
    return E.right({ kind: 'note-off', channel, note: first, velocity: second });
  }
  return E.right({ kind: 'control-change', channel, controller: first, value: second });
};

/**
 * Parses the bytes of one Web MIDI message. Extra bytes past a
 * message's own are the platform's, not judged; what is judged is
 * that a status stands first and the data a used message needs is
 * whole and seven-bit.
 */
export const parseMidiMessage = (
  bytes: readonly number[],
): Either<MidiParseError, MidiMessage> => {
  const status = bytes[0];
  if (status === undefined) {
    return E.left({ kind: 'empty' });
  }
  if (!isByte(status)) {
    return E.left({ kind: 'bad-data', byte: status });
  }
  if (status < 0x80) {
    return E.left({ kind: 'no-status', byte: status });
  }
  const kind = status - (status % 16);
  return status < 0xf0 && (kind === 0x80 || kind === 0x90 || kind === 0xb0)
    ? channelMessage(status, bytes)
    : E.right({ kind: 'other', status });
};
