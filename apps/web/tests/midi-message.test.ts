import * as fc from 'fast-check';
import * as E from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import { parseMidiMessage } from '../src/midi/message';

describe('MIDI message parsing', () => {
  it('reads note on and note off with their channel, one based', () => {
    expect(parseMidiMessage([0x90, 60, 100])).toEqual(
      E.right({ kind: 'note-on', channel: 1, note: 60, velocity: 100 }),
    );
    expect(parseMidiMessage([0x9f, 127, 1])).toEqual(
      E.right({ kind: 'note-on', channel: 16, note: 127, velocity: 1 }),
    );
    expect(parseMidiMessage([0x82, 60, 64])).toEqual(
      E.right({ kind: 'note-off', channel: 3, note: 60, velocity: 64 }),
    );
  });

  it('reads a note on at velocity zero as a note off, as keyboards send it', () => {
    expect(parseMidiMessage([0x90, 60, 0])).toEqual(
      E.right({ kind: 'note-off', channel: 1, note: 60, velocity: 0 }),
    );
  });

  it('reads control change, all notes off included', () => {
    expect(parseMidiMessage([0xb0, 123, 0])).toEqual(
      E.right({ kind: 'control-change', channel: 1, controller: 123, value: 0 }),
    );
    expect(parseMidiMessage([0xb4, 64, 127])).toEqual(
      E.right({ kind: 'control-change', channel: 5, controller: 64, value: 127 }),
    );
  });

  it('states messages it does not use rather than refusing them', () => {
    expect(parseMidiMessage([0xc0, 5])).toEqual(E.right({ kind: 'other', status: 0xc0 }));
    expect(parseMidiMessage([0xe0, 0, 64])).toEqual(E.right({ kind: 'other', status: 0xe0 }));
    expect(parseMidiMessage([0xf8])).toEqual(E.right({ kind: 'other', status: 0xf8 }));
    expect(parseMidiMessage([0xa0, 60, 10])).toEqual(E.right({ kind: 'other', status: 0xa0 }));
  });

  it('refuses malformed bytes by name', () => {
    expect(parseMidiMessage([])).toEqual(E.left({ kind: 'empty' }));
    // A data byte first is running status on a wire; Web MIDI delivers
    // complete messages, so here it is simply malformed.
    expect(parseMidiMessage([60, 100])).toEqual(E.left({ kind: 'no-status', byte: 60 }));
    expect(parseMidiMessage([0x90, 60])).toEqual(
      E.left({ kind: 'truncated', status: 0x90, bytes: 2 }),
    );
    expect(parseMidiMessage([0x90, 60, 200])).toEqual(E.left({ kind: 'bad-data', byte: 200 }));
    expect(parseMidiMessage([0x90, -1, 100])).toEqual(E.left({ kind: 'bad-data', byte: -1 }));
    expect(parseMidiMessage([0x90, 60.5, 100])).toEqual(E.left({ kind: 'bad-data', byte: 60.5 }));
    expect(parseMidiMessage([300, 60, 100])).toEqual(E.left({ kind: 'bad-data', byte: 300 }));
  });

  it(
    'never throws and never invents a velocity outside the domain',
    () => {
      void fc.assert(
        fc.property(fc.array(fc.integer({ min: -10, max: 300 }), { maxLength: 6 }), (bytes) => {
          const parsed = parseMidiMessage(bytes);
          return (
            E.isLeft(parsed) ||
            parsed.right.kind !== 'note-on' ||
            (parsed.right.velocity >= 1 &&
              parsed.right.velocity <= 127 &&
              parsed.right.note >= 0 &&
              parsed.right.note <= 127 &&
              parsed.right.channel >= 1 &&
              parsed.right.channel <= 16)
          );
        }),
        { seed: 20261221, numRuns: 500 },
      );
    },
    30_000,
  );
});
