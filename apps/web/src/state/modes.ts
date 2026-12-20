import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

/**
 * The five modes of the studio, purely: Sounds (the presets the
 * tracks own), Clips (notes and patterns, which hold no sound),
 * Sections (the reusable parts of ADR 0028), Song (the tracks and
 * the sequence of instances), and Loop (the performance grid). The
 * order is the hierarchy a song is built in, small material first,
 * and it is stated here once so tabs, menus, and breadcrumbs can
 * never disagree about it. Only two engines sound underneath: the
 * arrangement transport for the first four modes, the loop machine
 * for the last, so moving among Sounds, Clips, Sections, and Song
 * never rebuilds an audio graph or stops playback.
 */

/** One mode of the studio. View state only; never saved in a project. */
export type AppMode = 'sounds' | 'clips' | 'sections' | 'song' | 'loop';

/** Which engine sounds under a mode: the player's own two, by name. */
export type EngineMode = 'arrange' | 'loop';

/** One mode as a tab states it: the mode, and its one word. */
export type ModeEntry = { readonly mode: AppMode; readonly label: string };

/** The five modes in hierarchy order, labels included. */
export const APP_MODES: readonly ModeEntry[] = [
  { mode: 'sounds', label: 'Sounds' },
  { mode: 'clips', label: 'Clips' },
  { mode: 'sections', label: 'Sections' },
  { mode: 'song', label: 'Song' },
  { mode: 'loop', label: 'Loop' },
];

/** The engine a mode sounds through; only Loop leaves the transport. */
export const engineModeOf = (mode: AppMode): EngineMode =>
  mode === 'loop' ? 'loop' : 'arrange';

/**
 * A tab value read back as a mode, absent for anything the five do
 * not state. The tabs are the only writer, so absence is a stale
 * value to ignore, never a mode to guess.
 */
export const appModeOf = (value: string): Option<AppMode> =>
  O.map((entry: ModeEntry) => entry.mode)(
    O.fromNullable(APP_MODES.find((entry) => entry.mode === value)),
  );

/** The one word a mode shows, from the same list the tabs state. */
export const modeLabel = (mode: AppMode): string =>
  APP_MODES.find((entry) => entry.mode === mode)?.label ?? mode;

/**
 * Where the hand stands, as breadcrumb words: the mode, then the
 * subject open in it where one is (a clip, the song's title). The
 * screen joins them; what they are is decided here.
 */
export const breadcrumbOf = (mode: AppMode, subject: Option<string>): readonly string[] =>
  O.isSome(subject) ? [modeLabel(mode), subject.value] : [modeLabel(mode)];
