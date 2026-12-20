import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { AutosaveRestore } from './autosave';
import type { EditorState } from './editor-state';

/**
 * The built-in demo songs, pure: the catalog the picker states, and
 * the decision whether loading one may replace what stands
 * (ADR 0025). The songs themselves are ordinary Kvadrat JSON in the
 * repository's `demos/` directory, copied beside the page by the
 * build and parsed through the public format like any song a
 * composer writes; nothing here knows a note of them.
 *
 * Autosave is why a decision exists at all. Every accepted edit is
 * autosaved, so there is no unsaved project to warn about - there
 * is a stored one a load would replace. An untouched demo is the
 * one standing project nobody can lose, so demos switch freely
 * until the first edit, and everything else asks first.
 */

/** A built-in demo, by the name the catalog and the picker share. */
export type DemoId = 'soda-pop-heart' | 'square-heart';

/**
 * One demo as the screen states it: its title, the file the build
 * places beside the page, and the one line that tells the two
 * apart before either sounds. The tests hold the title against the
 * parsed file, so the catalog cannot drift from the song.
 */
export type DemoSong = {
  readonly id: DemoId;
  readonly title: string;
  readonly fileName: string;
  readonly detail: string;
};

/**
 * The first run's demo: the poppier song, sampled drums and all.
 * The build refuses to ship without the acoustic samples, so a
 * built page always carries them beside this song, and a sample
 * that still does not arrive is refused by name at play, never
 * replaced quietly - the same honesty a missing demo file gets.
 */
export const FIRST_RUN_DEMO: DemoSong = {
  id: 'soda-pop-heart',
  title: 'Soda Pop Heart',
  fileName: 'soda-pop-heart.json',
  detail: 'acoustic drums, 148 BPM, C major',
};

/** Every built-in demo, the first run's first. */
export const DEMO_SONGS: readonly DemoSong[] = [
  FIRST_RUN_DEMO,
  {
    id: 'square-heart',
    title: 'Square Heart',
    fileName: 'square-heart.json',
    detail: 'electronic drums, 138 BPM, D major',
  },
];

/** The demo a picker's value names, where it names one. */
export const demoById = (id: string): Option<DemoSong> =>
  O.fromNullable(DEMO_SONGS.find((demo) => demo.id === id));

/**
 * What stands in the editor, for replacement: a demo nobody has
 * touched yet, or guarded work. Guarded covers a restored autosave
 * (a demo chosen last time included - the autosave states a
 * project, not where it came from, and guessing would risk work),
 * an opened or new project, a refused autosave still stored beside
 * the fallback, and a fallback that is no demo at all.
 */
export type ProjectStanding =
  | { readonly kind: 'pristine-demo'; readonly demo: DemoId }
  | { readonly kind: 'guarded' };

/**
 * What loading a demo may do: load, ask first in words naming both
 * songs and the autosave, or nowhere, because that demo already
 * stands untouched.
 */
export type DemoLoadDecision =
  | { readonly kind: 'load' }
  | { readonly kind: 'confirm-first'; readonly message: string }
  | { readonly kind: 'already-standing' };

/**
 * The standing an opening leaves. Only a first run that actually
 * opened a demo is pristine; a restore is somebody's stored work,
 * and a refusal leaves the stored text in place, so replacing
 * either without asking would destroy the one copy.
 */
export const openingStanding = (
  restore: AutosaveRestore['kind'],
  fallbackDemo: Option<DemoId>,
): ProjectStanding =>
  restore === 'first-run' && O.isSome(fallbackDemo)
    ? { kind: 'pristine-demo', demo: fallbackDemo.value }
    : { kind: 'guarded' };

/**
 * Whether nothing has been done to what stands: no snapshot either
 * way, so an undone edit counts as work, its redo branch being
 * exactly what a load would lose.
 */
const untouched = (editor: EditorState): boolean =>
  editor.past.length === 0 && editor.future.length === 0;

/**
 * The confirmation every guarded replacement asks, in one wording:
 * what is coming, the song standing, and the autosave it replaces.
 */
const confirmFirst = (
  editor: EditorState,
  opening: string,
): { readonly kind: 'confirm-first'; readonly message: string } => ({
  kind: 'confirm-first',
  message:
    `${opening} It replaces the current project ` +
    `("${editor.project.title}") and the autosave. Save .kvadrat first ` +
    'to keep the current project.',
});

/**
 * Whether a demo may replace what stands. An untouched demo
 * switches freely.
 * Everything else asks first, because a confirmed load replaces
 * the autosave at once, as New and Open already do: a reload then
 * shows the demo that was chosen, never the project it replaced.
 */
export const demoLoadDecision = (
  standing: ProjectStanding,
  editor: EditorState,
  wanted: DemoSong,
): DemoLoadDecision => {
  if (standing.kind === 'pristine-demo' && untouched(editor)) {
    return standing.demo === wanted.id ? { kind: 'already-standing' } : { kind: 'load' };
  }
  return confirmFirst(editor, `Load the demo "${wanted.title}"?`);
};

/**
 * Whether a picked file may replace what stands: the demo rule,
 * because the loss is the same one. An untouched demo opens freely;
 * edited, restored, or refused work asks first, naming the file, the
 * song standing, and the autosave a confirmed open replaces at once.
 * The screen parses the file before asking, so a file that does not
 * open never asks, and a cancel leaves the project and the autosave
 * exactly as they stood.
 */
export const fileLoadDecision = (
  standing: ProjectStanding,
  editor: EditorState,
  fileName: string,
): { readonly kind: 'load' } | { readonly kind: 'confirm-first'; readonly message: string } =>
  standing.kind === 'pristine-demo' && untouched(editor)
    ? { kind: 'load' }
    : confirmFirst(editor, `Open "${fileName}"?`);
