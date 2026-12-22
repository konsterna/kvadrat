'use client';

import type { Command } from '@kvadrat/domain/commands';
import type { DrumPatternId } from '@kvadrat/domain/drum-patterns';
import { DRUM_PATTERNS } from '@kvadrat/domain/drum-patterns';
import type { Identifier } from '@kvadrat/domain/primitives';
import { parseIdentifier } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import { Drum } from 'lucide-react';
import { useState } from 'react';

import type { CommandOutcome } from './arrange-dialogs';
import styles from './pattern-library-dialog.module.css';
import { ShellDialog } from './shell';

/**
 * The pattern library dialog (ADR 0046): one short question in
 * Clips - which named pattern, under what clip name - and one
 * committing press that states the domain's one `add-drum-pattern`
 * command. The pattern is a selection, one of a set, so the list is
 * a radio group; the name is the one text field, because a clip's
 * name is text (ADR 0027's rule: arrange input is picked, text only
 * for a name). The name offered is the first free one of the
 * pattern's own shape in the project as it stands, and a name
 * already taken refuses in the dialog, where it can be changed.
 * Nothing musical is decided here: the hits, the meter reading, and
 * the fit are the domain's, and the CLI states the same command
 * headlessly. The clip lands unplaced, as library material is;
 * placing it is the next gesture, in Sections.
 */

/**
 * The first free clip name of a pattern's own shape: the pattern's
 * name itself, then `-2`, `-3`, and on, in the project as it stands.
 */
const firstFreeName = (project: Project, pattern: DrumPatternId): string => {
  const taken = new Set<string>(project.clips.map((clip) => clip.id));
  /** The pattern's name at one numbering: itself first, then suffixed. */
  const numbered = (n: number): string => (n === 1 ? pattern : `${pattern}-${String(n)}`);
  /** The first numbering whose name no clip in the project holds. */
  const search = (n: number): string => (taken.has(numbered(n)) ? search(n + 1) : numbered(n));
  return search(1);
};

/** What the dialog is handed: the song, its standing, the routes. */
export type PatternLibraryDialogProps = {
  readonly project: Project;
  readonly standing: 'open' | 'closed';
  readonly onStanding: (standing: 'open' | 'closed') => void;
  readonly onCommand: (command: Command) => CommandOutcome;
  readonly onAdded: (clip: Identifier) => void;
};

/**
 * The dialog itself. State is the question being answered - the
 * pattern, the clip name, and the last refusal - and never enters
 * the project; closing without adding changes nothing.
 *
 * @param props - The song, the standing, and the routes.
 * @returns The pattern library dialog.
 */
export const PatternLibraryDialog = (props: PatternLibraryDialogProps) => {
  const [pattern, setPattern] = useState<DrumPatternId>('four-on-the-floor');
  const [name, setName] = useState<string>(() => firstFreeName(props.project, 'four-on-the-floor'));
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  /** One pattern chosen: the offered name follows it to its first free shape. */
  const choose = (next: DrumPatternId): void => {
    setRefusal(undefined);
    setPattern(next);
    setName(firstFreeName(props.project, next));
  };
  /** The one committing press: the clip in the library, or the refusal in place. */
  const add = (): void => {
    const parsed = parseIdentifier(name);
    if (E.isLeft(parsed)) {
      setRefusal(`"${name}" is not a legal identifier.`);
      return;
    }
    const outcome = props.onCommand({
      kind: 'add-drum-pattern',
      pattern: { pattern, clip: parsed.right },
    });
    if (outcome.kind === 'accepted') {
      setRefusal(undefined);
      props.onAdded(parsed.right);
      props.onStanding('closed');
    } else {
      setRefusal(outcome.message);
    }
  };
  return (
    <ShellDialog
      title="Pattern library"
      description="Add one named drum pattern to the library as an ordinary drum clip. It lands unplaced, and sounds in either kit: the kits share one layout."
      standing={props.standing}
      onStanding={props.onStanding}
    >
      <div className={styles['library']} data-pattern-dialog="true">
        <span className={styles['label']}>Pattern</span>
        <div className={styles['patterns']} role="radiogroup" aria-label="Drum pattern">
          {DRUM_PATTERNS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="radio"
              aria-checked={entry.id === pattern}
              className={entry.id === pattern ? styles['patternSelected'] : styles['pattern']}
              data-pattern={entry.id}
              onClick={() => {
                choose(entry.id);
              }}
            >
              <span className={styles['patternName']}>{entry.name}</span>
              <span className={styles['patternBars']}>
                {String(entry.bars)} bar{entry.bars === 1 ? '' : 's'}
              </span>
            </button>
          ))}
        </div>
        <label className={styles['label']} htmlFor="pattern-clip-name">
          Clip name
        </label>
        <input
          id="pattern-clip-name"
          className={styles['name']}
          data-field="pattern-clip-name"
          type="text"
          value={name}
          onChange={(event) => {
            setRefusal(undefined);
            setName(event.currentTarget.value);
          }}
        />
        {refusal === undefined ? null : (
          <p className={styles['refusal']} role="alert" data-pattern-refusal="true">
            {refusal}
          </p>
        )}
        <span className={styles['actions']}>
          <button type="button" className={styles['primary']} data-action="pattern-add" onClick={add}>
            <Drum size={14} aria-hidden="true" /> Add pattern
          </button>
        </span>
      </div>
    </ShellDialog>
  );
};
