'use client';

import type { Command } from '@kvadrat/domain/commands';
import type { StructureTemplate, TemplateHarmony } from '@kvadrat/domain/template';
import { LayoutTemplate } from 'lucide-react';
import { useState } from 'react';

import type { CommandOutcome } from './arrange-dialogs';
import { SegmentedControl, ShellDialog } from './shell';
import styles from './template-dialog.module.css';

/**
 * The structure template dialog (ADR 0044): one short question about
 * the whole song - which named shape, and whether it states its
 * suggested chords - and one committing press that states the
 * domain's one `apply-structure-template` command. Both answers are
 * selections, one of a set, so both are segmented radios (ADR 0030).
 * A domain refusal stands in the dialog, where the choice that caused
 * it can be changed: a part already holding placed clips refuses the
 * whole template, and nothing is applied in part. Nothing musical is
 * decided here; the shapes, the degrees, and the dropped chorus are
 * the domain's, and the CLI states the same command headlessly.
 */

/** What the dialog is handed: its standing and the command route. */
export type TemplateDialogProps = {
  readonly standing: 'open' | 'closed';
  readonly onStanding: (standing: 'open' | 'closed') => void;
  readonly onCommand: (command: Command) => CommandOutcome;
};

/**
 * The dialog itself. State is the question being answered - shape,
 * harmony, and the last refusal - and never enters the project;
 * closing without applying changes nothing.
 *
 * @param props - The standing and the command route.
 * @returns The structure template dialog.
 */
export const TemplateDialog = (props: TemplateDialogProps) => {
  const [template, setTemplate] = useState<StructureTemplate>('pop-form');
  const [harmony, setHarmony] = useState<TemplateHarmony>('suggested');
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  /** The one committing press: the whole skeleton, or the refusal in place. */
  const apply = (): void => {
    const outcome = props.onCommand({
      kind: 'apply-structure-template',
      template: { template, harmony },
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
      title="Structure template"
      description="Replace the song's parts and sequence with one named shape. Parts are reused, never copied, and no clips are written."
      standing={props.standing}
      onStanding={props.onStanding}
    >
      <div className={styles['template']} data-template-dialog="true">
        <span className={styles['label']}>Shape</span>
        <SegmentedControl
          label="Structure template"
          value={template}
          options={[
            { value: 'pop-form', label: 'Pop form', mark: ['data-template-shape', 'pop-form'] },
            { value: 'aaba', label: 'AABA', mark: ['data-template-shape', 'aaba'] },
            {
              value: 'technopop-form',
              label: 'Technopop',
              mark: ['data-template-shape', 'technopop-form'],
            },
          ]}
          onValue={(next) => {
            setRefusal(undefined);
            setTemplate(next);
          }}
        />
        <span className={styles['label']}>Chords</span>
        <SegmentedControl
          label="Template harmony"
          value={harmony}
          options={[
            { value: 'suggested', label: 'Suggested', mark: ['data-template-harmony', 'suggested'] },
            { value: 'empty', label: 'None', mark: ['data-template-harmony', 'empty'] },
          ]}
          onValue={(next) => {
            setRefusal(undefined);
            setHarmony(next);
          }}
        />
        {refusal === undefined ? null : (
          <p className={styles['refusal']} role="alert" data-template-refusal="true">
            {refusal}
          </p>
        )}
        <span className={styles['actions']}>
          <button type="button" className={styles['primary']} data-action="template-apply" onClick={apply}>
            <LayoutTemplate size={14} aria-hidden="true" /> Apply template
          </button>
        </span>
      </div>
    </ShellDialog>
  );
};
