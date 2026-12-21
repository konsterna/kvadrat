import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { AppSettings } from '../src/settings/app-settings';
import {
  DEFAULT_APP_SETTINGS,
  parseAppSettings,
  serializeAppSettings,
  settingsFromStored,
  splitsOf,
  withSplits,
} from '../src/settings/app-settings';

describe('application settings', () => {
  it('defaults to a regular keyboard, everything on, any device', () => {
    expect(DEFAULT_APP_SETTINGS).toEqual({
      version: 1,
      layout: 'regular',
      splitPoints: { low: 48, high: 60 },
      compressedPoints: { low: 57, high: 60 },
      device: { kind: 'any' },
      midiInput: 'on',
      audition: 'on',
      computerKeyboard: 'on',
      autosave: 'on',
      playheadFollow: 'on',
    });
  });

  it('round-trips through its stored text whole', () => {
    const settings: AppSettings = {
      version: 1,
      layout: 'compressed',
      splitPoints: { low: 44, high: 55 },
      compressedPoints: { low: 57, high: 60 },
      device: { kind: 'device', id: 'keys-1', name: 'Small Keys' },
      midiInput: 'on',
      audition: 'off',
      computerKeyboard: 'off',
      autosave: 'off',
      playheadFollow: 'off',
    };
    expect(settingsFromStored(O.some(serializeAppSettings(settings)))).toEqual(settings);
  });

  it('refuses a wrong shape by name, and stored corruption falls to defaults', () => {
    expect(E.isLeft(parseAppSettings('nope'))).toBe(true);
    expect(E.isLeft(parseAppSettings({ version: 2 }))).toBe(true);
    expect(
      E.isLeft(parseAppSettings({ ...DEFAULT_APP_SETTINGS, layout: 'sideways' })),
    ).toBe(true);
    expect(
      E.isLeft(parseAppSettings({ ...DEFAULT_APP_SETTINGS, audition: true })),
    ).toBe(true);
    expect(settingsFromStored(O.none)).toEqual(DEFAULT_APP_SETTINGS);
    expect(settingsFromStored(O.some('{not json'))).toEqual(DEFAULT_APP_SETTINGS);
    expect(settingsFromStored(O.some('{"version":99}'))).toEqual(DEFAULT_APP_SETTINGS);
    expect(settingsFromStored(O.some('null'))).toEqual(DEFAULT_APP_SETTINGS);
  });

  it('reads settings stored before playhead follow stood there as following', () => {
    // Version 1 as an older build wrote it, whole and without the field:
    // every standing kept, the new switch on, nothing reset to defaults.
    const storedBefore = {
      version: 1,
      layout: 'split',
      splitPoints: { low: 44, high: 55 },
      compressedPoints: { low: 57, high: 60 },
      device: { kind: 'device', id: 'keys-1', name: 'Small Keys' },
      midiInput: 'on',
      audition: 'off',
      computerKeyboard: 'on',
      autosave: 'off',
    };
    expect(parseAppSettings(storedBefore)).toEqual(
      E.right({ ...storedBefore, playheadFollow: 'on' }),
    );
    expect(settingsFromStored(O.some(JSON.stringify(storedBefore)))).toEqual({
      ...storedBefore,
      playheadFollow: 'on',
    });
    expect(parseAppSettings({ ...storedBefore, playheadFollow: 'on' })).toEqual(
      E.right({ ...storedBefore, playheadFollow: 'on' }),
    );
    expect(parseAppSettings({ ...storedBefore, playheadFollow: 'off' })).toEqual(
      E.right({ ...storedBefore, playheadFollow: 'off' }),
    );
    // Absent is the one leniency; a present value that is no switch is
    // corruption like any other switch, refused by the same name.
    expect(parseAppSettings({ ...storedBefore, playheadFollow: true })).toEqual(
      E.left({ kind: 'not-settings', field: 'switches' }),
    );
    expect(parseAppSettings({ ...storedBefore, playheadFollow: 'sometimes' })).toEqual(
      E.left({ kind: 'not-settings', field: 'switches' }),
    );
    expect(parseAppSettings({ ...storedBefore, playheadFollow: null })).toEqual(
      E.left({ kind: 'not-settings', field: 'switches' }),
    );
  });

  it('normalizes split points a hand or an old file left impossible', () => {
    const parsed = parseAppSettings({
      ...DEFAULT_APP_SETTINGS,
      splitPoints: { low: 200, high: 3 },
    });
    expect(E.isRight(parsed) && parsed.right.splitPoints).toEqual({ low: 84, high: 88 });
  });

  it('keeps each layout its own split points', () => {
    const moved = withSplits({ ...DEFAULT_APP_SETTINGS, layout: 'compressed' }, {
      low: 50,
      high: 55,
    });
    expect(splitsOf(moved)).toEqual({ low: 50, high: 55 });
    expect(moved.splitPoints).toEqual({ low: 48, high: 60 });
    expect(splitsOf({ ...moved, layout: 'split' })).toEqual({ low: 48, high: 60 });
    expect(splitsOf(DEFAULT_APP_SETTINGS)).toEqual({ low: 48, high: 60 });
  });
});
