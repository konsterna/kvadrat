import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { MidiLayout, SplitPoints } from '../midi/split-step';
import {
  DEFAULT_COMPRESSED_SPLITS,
  DEFAULT_SPLIT_POINTS,
  normalizedSplitPoints,
} from '../midi/split-step';

/**
 * The application's own settings (ADR 0035), never the song's: how a
 * MIDI keyboard stands, which device is listened to, and the switches
 * a hand may want off. They live in the browser beside the
 * autosave and in no project file, because a song sent to somebody
 * else must not rearrange their keyboard.
 *
 * The stored text is untrusted like any boundary: parsed once into
 * these types, versioned, and corruption of any kind - torn JSON, a
 * version from the future, a shape a hand edited - falls to the
 * defaults whole rather than half a settings screen. Split points
 * are the one leniency: numbers out of a playable range are held to
 * it, as a drag holds them, instead of losing every other setting
 * to one impossible split.
 */

/** A switch, said as a standing. */
export type SettingSwitch = 'on' | 'off';

/** Which MIDI input is listened to: every one, or one named device. */
export type MidiDeviceChoice =
  | { readonly kind: 'any' }
  | { readonly kind: 'device'; readonly id: string; readonly name: string };

/**
 * The settings whole, version 1. Each split layout keeps its own points.
 *
 * Playhead follow joined version 1 without a new version, because the
 * addition is safe in both directions: text an older build stored has
 * no field, and absent reads as the default a first run would stand
 * at; text this build stores carries a field an older build never
 * reads, since the parser asks for the fields it knows and refuses
 * nothing for standing beside them. A version 2 would instead make
 * each build refuse the other's settings whole and fall to defaults,
 * losing a keyboard arrangement to a switch. A field whose absence
 * could not say one standing, or a meaning changed under a name,
 * would earn the new version; an additive switch does not.
 */
export type AppSettings = {
  readonly version: 1;
  readonly layout: MidiLayout;
  readonly splitPoints: SplitPoints;
  readonly compressedPoints: SplitPoints;
  readonly device: MidiDeviceChoice;
  readonly midiInput: SettingSwitch;
  readonly audition: SettingSwitch;
  readonly computerKeyboard: SettingSwitch;
  readonly autosave: SettingSwitch;
  readonly playheadFollow: SettingSwitch;
};

/** As a first run stands: a plain keyboard, everything on. */
export const DEFAULT_APP_SETTINGS: AppSettings = {
  version: 1,
  layout: 'regular',
  splitPoints: DEFAULT_SPLIT_POINTS,
  compressedPoints: DEFAULT_COMPRESSED_SPLITS,
  device: { kind: 'any' },
  midiInput: 'on',
  audition: 'on',
  computerKeyboard: 'on',
  autosave: 'on',
  playheadFollow: 'on',
};

/** Why stored settings are not settings, as data. */
export type AppSettingsError = { readonly kind: 'not-settings'; readonly field: string };

/** The split points the standing layout plays by. */
export const splitsOf = (settings: AppSettings): SplitPoints =>
  settings.layout === 'compressed' ? settings.compressedPoints : settings.splitPoints;

/** The settings with the standing layout's split points restated, held playable. */
export const withSplits = (settings: AppSettings, splits: SplitPoints): AppSettings => {
  const held = normalizedSplitPoints(settings.layout, splits.low, splits.high);
  return settings.layout === 'compressed'
    ? { ...settings, compressedPoints: held }
    : { ...settings, splitPoints: held };
};

/** One field of an unknown record, absent where the record is not one. */
const fieldOf = (value: unknown, field: string): unknown =>
  typeof value === 'object' && value !== null && field in value
    ? Reflect.get(value, field)
    : undefined;

/** A switch read strictly: a boolean in the file is corruption, not a switch. */
const switchOf = (value: unknown): Option<SettingSwitch> =>
  value === 'on' || value === 'off' ? O.some(value) : O.none;

/**
 * Playhead follow: absent where an older build stored the settings,
 * which reads as on, the first run's standing; present, it is a
 * switch strictly, so a hand-edited value is refused like any other.
 * Stored JSON cannot state undefined, so absent says exactly that.
 */
const followSwitchOf = (value: unknown): Option<SettingSwitch> =>
  value === undefined ? O.some('on') : switchOf(value);

/** Split points from two numbers, held to a playable keyboard. */
const pointsOf = (layout: MidiLayout, value: unknown): Option<SplitPoints> => {
  const low = fieldOf(value, 'low');
  const high = fieldOf(value, 'high');
  return typeof low === 'number' && typeof high === 'number'
    ? O.some(normalizedSplitPoints(layout, low, high))
    : O.none;
};

/** The device choice, a named device carrying the name it was chosen by. */
const deviceOf = (value: unknown): Option<MidiDeviceChoice> => {
  if (fieldOf(value, 'kind') === 'any') {
    return O.some({ kind: 'any' });
  }
  const id = fieldOf(value, 'id');
  const name = fieldOf(value, 'name');
  return fieldOf(value, 'kind') === 'device' && typeof id === 'string' && typeof name === 'string'
    ? O.some({ kind: 'device', id, name })
    : O.none;
};

/** Parses unknown stored data into settings, refusing the first bad field by name. */
export const parseAppSettings = (value: unknown): Either<AppSettingsError, AppSettings> => {
  /** The first bad field, by name. */
  const bad = (field: string): Either<AppSettingsError, AppSettings> =>
    E.left({ kind: 'not-settings', field });
  const layout = fieldOf(value, 'layout');
  const splitPoints = pointsOf('split', fieldOf(value, 'splitPoints'));
  const compressedPoints = pointsOf('compressed', fieldOf(value, 'compressedPoints'));
  const device = deviceOf(fieldOf(value, 'device'));
  const midiInput = switchOf(fieldOf(value, 'midiInput'));
  const audition = switchOf(fieldOf(value, 'audition'));
  const computerKeyboard = switchOf(fieldOf(value, 'computerKeyboard'));
  const autosave = switchOf(fieldOf(value, 'autosave'));
  const playheadFollow = followSwitchOf(fieldOf(value, 'playheadFollow'));
  if (fieldOf(value, 'version') !== 1) {
    return bad('version');
  }
  if (layout !== 'regular' && layout !== 'split' && layout !== 'compressed') {
    return bad('layout');
  }
  if (O.isNone(splitPoints) || O.isNone(compressedPoints)) {
    return bad('splitPoints');
  }
  if (O.isNone(device)) {
    return bad('device');
  }
  if (
    O.isNone(midiInput) ||
    O.isNone(audition) ||
    O.isNone(computerKeyboard) ||
    O.isNone(autosave) ||
    O.isNone(playheadFollow)
  ) {
    return bad('switches');
  }
  return E.right({
    version: 1,
    layout,
    splitPoints: splitPoints.value,
    compressedPoints: compressedPoints.value,
    device: device.value,
    midiInput: midiInput.value,
    audition: audition.value,
    computerKeyboard: computerKeyboard.value,
    autosave: autosave.value,
    playheadFollow: playheadFollow.value,
  });
};

/** The settings as stored text, the version inside it. */
export const serializeAppSettings = (settings: AppSettings): string => JSON.stringify(settings);

/**
 * Settings from what storage held: nothing, torn text, or a shape
 * refused above are all the defaults, because a settings screen that
 * will not open is worse than a keyboard standing plain again.
 */
export const settingsFromStored = (stored: Option<string>): AppSettings => {
  if (O.isNone(stored)) {
    return DEFAULT_APP_SETTINGS;
  }
  try {
    const parsed: unknown = JSON.parse(stored.value);
    const settings = parseAppSettings(parsed);
    return E.isRight(settings) ? settings.right : DEFAULT_APP_SETTINGS;
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
};
