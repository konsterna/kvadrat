'use client';

import styles from './shortcuts.module.css';

/**
 * The keyboard shortcuts, as the dialog states them. The user guide
 * carries the same table in prose; a key changed in a handler is
 * changed in both, in the same change, or one of them lies.
 */

/** One shortcut: the keys, and what they do. */
type Shortcut = {
  readonly keys: string;
  readonly does: string;
};

/** One screen's shortcuts, under its name. */
type ShortcutGroup = {
  readonly screen: string;
  readonly shortcuts: readonly Shortcut[];
};

/** Every shortcut the screens answer, grouped where it answers. */
const GROUPS: readonly ShortcutGroup[] = [
  {
    screen: 'Everywhere',
    shortcuts: [
      { keys: 'Space', does: 'Sound the subject standing: the song in Song, the preset in Sounds, the open clip or part; nothing in a list' },
      { keys: 'Ctrl/Cmd+Z', does: 'Undo' },
      { keys: 'Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y', does: 'Redo' },
      { keys: 'Escape', does: 'Discard a drag or selection; close a clip editor, menu, or dialog' },
      { keys: 'Right-click', does: 'The verbs of the thing pointed at; fields keep the native menu' },
      { keys: 'Ctrl/Cmd+X, C, V', does: 'Cut, copy, paste the material in hand, one undo step' },
    ],
  },
  {
    screen: 'Song',
    shortcuts: [
      { keys: 'Ctrl/Cmd+D', does: 'Duplicate the selected instance, exceptions and all' },
      { keys: 'Delete, Backspace', does: 'Remove the selected instance' },
      { keys: 'Left, Right', does: 'Select the instance beside this one' },
      { keys: 'Home', does: 'Cue the start' },
      { keys: 'Drag the playhead', does: 'Scrub in the ruler, playing or stopped; the ruler beside it drags the loop' },
      { keys: 'Drag a chip', does: 'Reorder the sequence' },
      { keys: 'Double-click', does: 'Open the part itself in Sections' },
    ],
  },
  {
    screen: 'Sections',
    shortcuts: [
      { keys: 'Ctrl/Cmd+D', does: 'Duplicate the focused block where it ends' },
      { keys: 'Delete, Backspace', does: 'Delete the focused block' },
      { keys: 'Alt/Option+drag', does: 'Copy a block instead of moving it' },
      { keys: 'Drag a clip', does: 'Drop it on a track of the part' },
      { keys: 'Drag the ruler', does: 'Cue the part, sounding or stopped' },
      { keys: 'Double-click', does: 'Open the clip a block plays' },
    ],
  },
  {
    screen: 'Piano roll',
    shortcuts: [
      { keys: 'Z-M row, Q-P row', does: 'Hold a note; write in step input' },
      { keys: 'MIDI keyboard', does: 'Play; in step input, write plain, split, or 25 keys - a chord commits on the last release (Edit, Settings)' },
      { keys: '[ and ]', does: 'Octave down, octave up' },
      { keys: 'Ctrl/Cmd+A', does: 'Select all notes' },
      { keys: 'Ctrl/Cmd+D', does: 'Duplicate the selection' },
      { keys: 'Delete', does: 'Delete the selection' },
      { keys: 'Backspace', does: 'Delete; in step input, step back and delete that step' },
      { keys: 'Arrows', does: 'Nudge the selection; walk the step cursor in step input' },
      { keys: 'Shift+arrows', does: 'Nudge by a bar, or by an octave' },
      { keys: 'Alt/Option+drag', does: 'Copy the notes instead of moving them' },
      { keys: 'Drag the ruler', does: 'Cue or scrub the clip' },
    ],
  },
  {
    screen: 'Sounds',
    shortcuts: [
      { keys: 'Z-M row, Q-P row', does: 'Hold the preset alone, as the keyboard under the panel does' },
      { keys: 'MIDI keyboard', does: 'Play the standing preset, every key its pitch' },
      { keys: '[ and ]', does: 'Octave down, octave up' },
      { keys: 'Space', does: 'The last note again' },
      { keys: 'Arrows on a slider', does: 'One step, committed when the key is let go' },
      { keys: 'Double-click a slot', does: 'Audition it' },
    ],
  },
  {
    screen: 'Drum step sequencer',
    shortcuts: [
      { keys: 'Arrows', does: 'Walk the grid, from a focused step' },
      { keys: 'Home, End', does: 'First, last step of the page' },
      { keys: 'Enter', does: 'Toggle the step with the brush' },
      { keys: 'X, A, G', does: 'Strike normal, accent, ghost' },
      { keys: 'Delete, Backspace', does: 'Erase the step' },
      { keys: 'Right-drag', does: 'Erase; a right-click states the bar' },
      { keys: 'Ctrl/Cmd+D', does: 'Duplicate the focused bar to the next' },
    ],
  },
];

/**
 * The shortcuts table. Ctrl/Cmd is Control on Windows and Linux,
 * Command on macOS; typing in a field is never intercepted, and a
 * focused button, tab, or menu item keeps Space for itself.
 *
 * @returns The table, grouped by screen.
 */
export const ShortcutsTable = () => (
  <div className={styles['groups']}>
    <p className={styles['note']}>
      Ctrl/Cmd is Control on Windows and Linux, Command on macOS. Typing in a field is never
      intercepted; a focused button, tab, or menu item keeps Space, so Space plays from the page
      itself.
    </p>
    {GROUPS.map((group) => (
      <section key={group.screen} aria-label={group.screen}>
        <h3 className={styles['screen']}>{group.screen}</h3>
        <table className={styles['table']}>
          <tbody>
            {group.shortcuts.map((shortcut) => (
              <tr key={shortcut.keys}>
                <th scope="row" className={styles['keys']}>
                  {shortcut.keys}
                </th>
                <td className={styles['does']}>{shortcut.does}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    ))}
  </div>
);
