'use client';

import type { Command } from '@kvadrat/domain/commands';
import type { DraftMode, DraftPart, DraftStyle } from '@kvadrat/domain/draft';
import { DRAFT_PARTS } from '@kvadrat/domain/draft';
import type { Identifier } from '@kvadrat/domain/primitives';
import { Drum, Music4, Sparkles, Waves } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';

import type { CommandOutcome } from './arrange-dialogs';
import styles from './draft-dialog.module.css';
import { SegmentedControl, ShellDialog, ToggleButton } from './shell';

/**
 * The draft dialog (ADR 0043): one short question about the part
 * already open - which feel, which voices, and what happens where
 * material already stands - and one committing press that states the
 * domain's one `generate-draft` command. The style and the mode are
 * selections, one of a set, so they are segmented radios; the parts
 * are independent ons and offs, so they are LED toggles, never a
 * segmented row pretending a band is one choice (ADR 0030). A domain
 * refusal stands in the dialog, where the choice that caused it can
 * be changed, never only behind the overlay. Nothing musical is
 * decided here: chords, tracks, occupancy, and every note are the
 * domain's, and the CLI states the same command headlessly.
 */

/** One part's word and mark in the dialog. */
const PART_WORDS: Readonly<Record<DraftPart, { readonly label: string; readonly icon: ReactNode }>> = {
  bass: { label: 'Bass', icon: <Waves size={14} aria-hidden="true" /> },
  arpeggio: { label: 'Arpeggio', icon: <Sparkles size={14} aria-hidden="true" /> },
  pad: { label: 'Pad', icon: <Music4 size={14} aria-hidden="true" /> },
  drums: { label: 'Drums', icon: <Drum size={14} aria-hidden="true" /> },
};

/** What the dialog is handed: the open part, its standing, the route. */
export type DraftDialogProps = {
  readonly section: Identifier;
  readonly sectionName: string;
  readonly standing: 'open' | 'closed';
  readonly onStanding: (standing: 'open' | 'closed') => void;
  readonly onCommand: (command: Command) => CommandOutcome;
};

/**
 * The dialog itself. State is the question being answered - style,
 * parts, mode, and the last refusal - and never enters the project;
 * closing without drafting changes nothing.
 *
 * @param props - The open part and the command route.
 * @returns The draft dialog.
 */
export const DraftDialog = (props: DraftDialogProps) => {
  const [style, setStyle] = useState<DraftStyle>('technopop');
  const [parts, setParts] = useState<readonly DraftPart[]>(DRAFT_PARTS);
  const [mode, setMode] = useState<DraftMode>('fill-empty');
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  /** One part on or off, the rest standing as they were. */
  const toggle = (part: DraftPart): void => {
    setRefusal(undefined);
    setParts(
      parts.includes(part) ? parts.filter((candidate) => candidate !== part) : [...parts, part],
    );
  };
  /** The one committing press: the whole band, or the refusal in place. */
  const draft = (): void => {
    const outcome = props.onCommand({
      kind: 'generate-draft',
      draft: { section: props.section, style, parts, mode },
    });
    if (outcome.kind === 'accepted') {
      setRefusal(undefined);
      props.onStanding('closed');
    } else {
      setRefusal(outcome.message);
    }
  };
  return (
    <ShellDialog
      title={`Draft band - ${props.sectionName}`}
      description="Write bass, arpeggio, pad, and drums from this section's chord lane as ordinary editable clips."
      standing={props.standing}
      onStanding={props.onStanding}
    >
      <div className={styles['draft']} data-draft-dialog="true">
        <span className={styles['label']}>Style</span>
        <SegmentedControl
          label="Draft style"
          value={style}
          options={[
            { value: 'technopop', label: 'Technopop', mark: ['data-draft-style', 'technopop'] },
            { value: 'chiptune', label: 'Chiptune', mark: ['data-draft-style', 'chiptune'] },
            { value: 'lullaby', label: 'Lullaby', mark: ['data-draft-style', 'lullaby'] },
          ]}
          onValue={(next) => {
            setRefusal(undefined);
            setStyle(next);
          }}
        />
        <span className={styles['label']}>Parts</span>
        <span className={styles['parts']}>
          {DRAFT_PARTS.map((part) => (
            <ToggleButton
              key={part}
              label={`Draft ${PART_WORDS[part].label}`}
              action={`draft-part-${part}`}
              pressed={parts.includes(part) ? 'pressed' : 'unpressed'}
              onPress={() => {
                toggle(part);
              }}
            >
              {PART_WORDS[part].icon}
              {PART_WORDS[part].label}
            </ToggleButton>
          ))}
        </span>
        <span className={styles['label']}>Where material stands</span>
        <SegmentedControl
          label="Draft mode"
          value={mode}
          options={[
            { value: 'fill-empty', label: 'Fill empty only', mark: ['data-draft-mode', 'fill-empty'] },
            { value: 'replace', label: 'Replace', mark: ['data-draft-mode', 'replace'] },
          ]}
          onValue={(next) => {
            setRefusal(undefined);
            setMode(next);
          }}
        />
        {refusal === undefined ? null : (
          <p className={styles['refusal']} role="alert" data-draft-refusal="true">
            {refusal}
          </p>
        )}
        <span className={styles['actions']}>
          <button type="button" className={styles['primary']} data-action="draft-generate" onClick={draft}>
            <Sparkles size={14} aria-hidden="true" /> Draft
          </button>
        </span>
      </div>
    </ShellDialog>
  );
};
