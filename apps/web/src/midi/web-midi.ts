import * as E from 'fp-ts/lib/Either.js';

import type { MidiDeviceChoice, SettingSwitch } from '../settings/app-settings';
import type { MidiMessage } from './message';
import { parseMidiMessage } from './message';

/**
 * The Web MIDI shell (ADR 0035): the one marked file where a device
 * handle is mutable by platform design, beside the player. It asks
 * for access without SysEx - a keyboard's notes need no firmware
 * route, and the narrower request is the one browsers grant without
 * a warning - listens to every input or the one chosen, follows
 * hot-plug through `statechange`, and hands screens parsed messages
 * only. Bytes, ports, and permission never reach a component.
 *
 * Absence is stated, never silent: a browser without Web MIDI
 * (Safari, as this stands), a refused request, and access with no
 * device plugged in are three different standings, because they ask
 * for three different things from the hand.
 */

/** One input as a screen names it. */
export type MidiDevice = { readonly id: string; readonly name: string };

/** Where MIDI stands, whole. */
export type MidiStatus =
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'not-requested' }
  | { readonly kind: 'requesting' }
  | { readonly kind: 'refused'; readonly message: string }
  | { readonly kind: 'ready'; readonly devices: readonly MidiDevice[] };

/** The input a studio holds: ask, choose, switch, and listen. */
export type MidiInput = {
  readonly request: () => void;
  readonly setDevice: (choice: MidiDeviceChoice) => void;
  readonly setEnabled: (enabled: SettingSwitch) => void;
  readonly subscribe: (listener: (message: MidiMessage) => void) => () => void;
};

/** A device in words a person recognizes, its id where it states no name. */
const deviceOf = (input: MIDIInput): MidiDevice => ({
  id: input.id,
  name:
    input.name !== null && input.name !== ''
      ? input.name
      : input.manufacturer !== null && input.manufacturer !== ''
        ? input.manufacturer
        : input.id,
});

/**
 * Makes the input, reporting every standing change. Construct it in
 * the browser only; nothing is requested until {@link MidiInput.request}
 * is called, so a first paint never waits on a permission.
 */
export const createMidiInput = (onStatus: (status: MidiStatus) => void): MidiInput => {
  let status: MidiStatus = { kind: 'not-requested' };
  let access: MIDIAccess | undefined;
  let choice: MidiDeviceChoice = { kind: 'any' };
  let enabled: SettingSwitch = 'on';
  const listeners = new Set<(message: MidiMessage) => void>();

  /** One standing, kept and reported. */
  const state = (next: MidiStatus): void => {
    status = next;
    onStatus(next);
  };

  /** One port's bytes, filtered by switch and choice, parsed, handed on. */
  const deliver = (input: MIDIInput, event: MIDIMessageEvent): void => {
    if (enabled === 'off' || (choice.kind === 'device' && choice.id !== input.id)) {
      return;
    }
    const parsed = parseMidiMessage([...(event.data ?? [])]);
    if (E.isRight(parsed)) {
      listeners.forEach((listener) => {
        listener(parsed.right);
      });
    }
  };

  /** Every input listened to and stated, again after any hot-plug. */
  const attach = (): void => {
    if (access === undefined) {
      return;
    }
    const inputs = [...access.inputs.values()];
    inputs.forEach((input) => {
      input.onmidimessage = (event) => {
        deliver(input, event);
      };
    });
    state({ kind: 'ready', devices: inputs.map(deviceOf) });
  };

  return {
    request: () => {
      if (status.kind === 'requesting' || status.kind === 'ready') {
        return;
      }
      if (!('requestMIDIAccess' in navigator)) {
        state({ kind: 'unsupported' });
        return;
      }
      state({ kind: 'requesting' });
      void navigator
        .requestMIDIAccess({ sysex: false })
        .then((granted) => {
          access = granted;
          granted.onstatechange = () => {
            attach();
          };
          attach();
          return undefined;
        })
        .catch((error: unknown) => {
          state({
            kind: 'refused',
            message: error instanceof Error ? error.message : String(error),
          });
          return undefined;
        });
    },
    setDevice: (next) => {
      choice = next;
    },
    setEnabled: (next) => {
      enabled = next;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

/** Where MIDI stands in words a settings screen shows as they stand. */
export const renderMidiStatus = (status: MidiStatus): string => {
  switch (status.kind) {
    case 'unsupported':
      return 'This browser has no Web MIDI. Safari does not carry it; Chrome and Edge do. The computer keyboard and the mouse still write everything here.';
    case 'not-requested':
      return 'MIDI has not been asked for yet.';
    case 'requesting':
      return 'Asking the browser for MIDI access...';
    case 'refused':
      return `The browser refused MIDI access: ${status.message}`;
    case 'ready':
      return status.devices.length === 0
        ? 'MIDI is ready and no device is plugged in. Plug a keyboard in and it stands here without a reload.'
        : `MIDI is ready: ${String(status.devices.length)} input${status.devices.length === 1 ? '' : 's'}.`;
  }
};

/**
 * One value a MIDI handler may read and restate synchronously.
 * Messages arrive faster than a screen re-renders - a chord's
 * presses and releases can all land before the next render - so a
 * handler reading rendered state loses notes. The cell lives in
 * this marked shell; the value inside stays immutable data.
 */
export type MidiCell<T> = {
  readonly read: () => T;
  readonly write: (next: T) => void;
};

/** A cell standing at its first value. */
export const midiCell = <T>(first: T): MidiCell<T> => {
  let standing = first;
  return {
    read: () => standing,
    write: (next) => {
      standing = next;
    },
  };
};
