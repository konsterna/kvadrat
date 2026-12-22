'use client';

import { ClipboardPaste } from 'lucide-react';
import { useState } from 'react';

import styles from './paste-json-dialog.module.css';
import { ShellDialog } from './shell';

/**
 * The paste JSON dialog (ADR 0047): the AI composition entrance.
 * An agent - the person's own - writes one JSON document; this
 * dialog is where the text lands, is judged, and, where it is
 * refused, is corrected, because the refusal stands here in the
 * author's own names rather than in a note at the foot of the
 * window the text has already left. The judging is the file
 * import's, stated by the shell beside this component; the opening
 * that follows a valid paste is Open's own - parsed before
 * anything is asked, the demo rule deciding, a confirmed paste
 * replacing the autosave at once. This is a document entrance, like
 * Open, not an editing field: nothing here writes notes, and
 * closing without opening changes nothing. The text is the
 * dialog's own state and is never autosaved or kept.
 */

/**
 * How one paste ended, as the shell states it: the song opened,
 * the replacement was asked and declined (the dialog simply
 * closes, as a cancelled Open does), or the document was refused
 * and the refusal stands in the dialog to be corrected from.
 */
export type PasteJsonOutcome =
  | { readonly kind: 'opened' }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'refused'; readonly message: string };

/** What the dialog is handed: its standing, and the one route out. */
export type PasteJsonDialogProps = {
  readonly standing: 'open' | 'closed';
  readonly onStanding: (standing: 'open' | 'closed') => void;
  readonly onOpen: (text: string) => PasteJsonOutcome;
};

/**
 * The dialog itself. State is the text being offered and the last
 * refusal; editing the text clears the refusal, because the words
 * it answered are no longer the words standing.
 *
 * @param props - The standing, and the route that judges a paste.
 * @returns The paste JSON dialog.
 */
export const PasteJsonDialog = (props: PasteJsonDialogProps) => {
  const [text, setText] = useState<string>('');
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  /** The one committing press: the song opened, or the refusal in place. */
  const open = (): void => {
    const outcome = props.onOpen(text);
    if (outcome.kind === 'refused') {
      setRefusal(outcome.message);
      return;
    }
    setRefusal(undefined);
    setText('');
    props.onStanding('closed');
  };
  return (
    <ShellDialog
      title="Paste JSON"
      description="Paste one Kvadrat JSON song document and open it. A refusal is stated here, in the document's own names. Opening replaces the current project and the autosave, after the same confirmation Open asks."
      standing={props.standing}
      onStanding={props.onStanding}
    >
      <div className={styles['paste']} data-paste-dialog="true">
        <label className={styles['label']} htmlFor="paste-json-text">
          Song JSON
        </label>
        <textarea
          id="paste-json-text"
          className={styles['text']}
          data-field="paste-json-text"
          rows={14}
          spellCheck={false}
          value={text}
          onChange={(event) => {
            setRefusal(undefined);
            setText(event.currentTarget.value);
          }}
        />
        {refusal === undefined ? null : (
          <p className={styles['refusal']} role="alert" data-paste-refusal="true">
            {refusal}
          </p>
        )}
        <span className={styles['actions']}>
          <button type="button" className={styles['primary']} data-action="paste-open" onClick={open}>
            <ClipboardPaste size={14} aria-hidden="true" /> Open song
          </button>
        </span>
      </div>
    </ShellDialog>
  );
};
