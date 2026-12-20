import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

/**
 * The four modes of the studio, purely: Sounds (the presets the
 * tracks own), Clips (notes and patterns, which hold no sound),
 * Sections (the reusable parts of ADR 0028), and Song (the tracks
 * and the sequence of instances). The order is the hierarchy a song
 * is built in, small material first, and it is stated here once so
 * tabs, menus, and breadcrumbs can never disagree about it. The
 * loop machine is not a v1 mode: its domain, audio, and format
 * stand reserved and unused, its screen code removed, and no value here names
 * it, so a stale tab value cannot reach it. The song transport
 * belongs to Song alone - play, stop, position, tempo, the loop
 * range, and the timeline snap and zoom are that screen's, while
 * the other modes keep their own audition - and so do the Song
 * settings and Mixer panels, the song's own description and balance
 * - and what a mode change does to playback and to an open panel,
 * and what Space means in a mode, are decided
 * here rather than restated in every handler.
 */

/** One mode of the studio. View state only; never saved in a project. */
export type AppMode = 'sounds' | 'clips' | 'sections' | 'song';

/** One mode as a tab states it: the mode, and its one word. */
export type ModeEntry = { readonly mode: AppMode; readonly label: string };

/** The four modes in hierarchy order, labels included. */
export const APP_MODES: readonly ModeEntry[] = [
  { mode: 'sounds', label: 'Sounds' },
  { mode: 'clips', label: 'Clips' },
  { mode: 'sections', label: 'Sections' },
  { mode: 'song', label: 'Song' },
];

/**
 * A tab value read back as a mode, absent for anything the four do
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

/** Whether the song transport stands on a mode's screen. */
export type SongTransportStanding = 'shown' | 'hidden';

/**
 * The song transport stands in Song alone. Elsewhere the material
 * in hand has its own audition - a preset, a clip, a part - and a
 * second play button for a timeline nobody can see would say the
 * song is the subject when it is not.
 */
export const songTransportStanding = (mode: AppMode): SongTransportStanding =>
  mode === 'song' ? 'shown' : 'hidden';

/** The docked song panel standing, or none. View state only. */
export type DockedSongPanel = 'none' | 'song' | 'mixer';

/**
 * The Song settings and Mixer panels are rendered by the Song
 * screen alone, behind its own Settings button - they describe and
 * balance the song whole, and no other level needs them open to
 * sound, an audition reading the project's tempo and mixer as they
 * stand. An open panel after a mode change: closed wherever the hand
 * lands outside Song, kept only in Song itself. The same rule the
 * other levels already keep - leaving Clips closes its editor,
 * leaving Song stops its playback - so no screen inherits a panel
 * about a subject it cannot show, and returning to Song starts
 * from the song, not from a panel remembered behind other work.
 */
export const songPanelAfterModeChange = (panel: DockedSongPanel, to: AppMode): DockedSongPanel =>
  to === 'song' ? panel : 'none';

/** What a mode change does to song playback. */
export type ModeChangePlayback = 'stop-song' | 'keep';

/**
 * Leaving Song stops song playback: the transport that could pause
 * it, the counter, and the playhead all leave with the mode, and
 * playback nobody can see or stop from the screen standing is a
 * trap, not a convenience. Every other change keeps what stands,
 * because the song can only have been started in Song, and a clip
 * or part audition is its own screen's to end.
 */
export const modeChangePlayback = (from: AppMode, to: AppMode): ModeChangePlayback =>
  from === 'song' && to !== 'song' ? 'stop-song' : 'keep';

/** Whether a mode's subject stands open: a clip editor, a part. */
export type SubjectStanding = 'open' | 'none';

/** What Space sounds in a mode, or nothing where nothing stands. */
export type SpaceAction =
  | 'song-transport'
  | 'preset-audition'
  | 'clip-audition'
  | 'part-audition'
  | 'none';

/**
 * Space sounds the subject on the screen, never an invisible song:
 * the transport in Song, the standing preset in Sounds, the open
 * clip in Clips, the open part in Sections, and nothing in a list
 * where no subject stands open to sound.
 */
export const spaceActionOf = (mode: AppMode, subject: SubjectStanding): SpaceAction => {
  switch (mode) {
    case 'song':
      return 'song-transport';
    case 'sounds':
      return 'preset-audition';
    case 'clips':
      return subject === 'open' ? 'clip-audition' : 'none';
    case 'sections':
      return subject === 'open' ? 'part-audition' : 'none';
  }
};

/**
 * Where the hand stands, as breadcrumb words: the mode, then the
 * subject open in it where one is (a clip, the song's title). The
 * screen joins them; what they are is decided here.
 */
export const breadcrumbOf = (mode: AppMode, subject: Option<string>): readonly string[] =>
  O.isSome(subject) ? [modeLabel(mode), subject.value] : [modeLabel(mode)];
