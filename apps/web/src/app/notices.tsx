'use client';

import { TriangleAlert, X } from 'lucide-react';
import { useEffect } from 'react';

import type { AppNotice, QueuedNotice } from '../state/notices';
import { noticeDismissMillisOf } from '../state/notices';
import { ShellDialog } from './shell';
import styles from './notices.module.css';

/**
 * Where notices stand (ADR 0045): the pure routing in
 * `state/notices` states the surface, and this file is only its
 * dress. Information and warnings are snackbars over the foot of
 * the window - a stack of at most three, each dismissing itself on
 * its kind's timer and each carrying its own close press, because a
 * timer is never the only way a fact leaves. An error is the modal
 * dialog: it traps focus, waits for a press, and is never timed.
 * Neither surface holds project state; the words arrive whole and
 * leave by id.
 */

/** What one snackbar is handed: the notice, its id, and the way down. */
type SnackbarProps = {
  readonly entry: QueuedNotice;
  readonly onDismiss: (id: number) => void;
};

/**
 * One snackbar: the words, their weight stated to a reader by the
 * role - a warning is an alert, information a status - and a close
 * press beside them. Its timer is set on the notice it stands for
 * and cleared with it, so a notice replaced early never dismisses
 * the one that followed it.
 *
 * @param props - The notice standing and its dismissal route.
 * @returns The snackbar.
 */
const Snackbar = (props: SnackbarProps) => {
  const { entry } = props;
  const dismissMillis = noticeDismissMillisOf(entry.notice);
  useEffect(() => {
    if (dismissMillis === undefined) {
      return undefined;
    }
    const timer = setTimeout(() => {
      props.onDismiss(entry.id);
    }, dismissMillis);
    return () => {
      clearTimeout(timer);
    };
  }, [dismissMillis, entry.id, props]);
  return (
    <div
      className={entry.notice.kind === 'warning' ? styles['snackbarWarning'] : styles['snackbar']}
      role={entry.notice.kind === 'warning' ? 'alert' : 'status'}
      data-snackbar="true"
      data-notice-kind={entry.notice.kind}
    >
      <span className={styles['snackbarText']}>{entry.notice.message}</span>
      <button
        type="button"
        className={styles['snackbarClose']}
        aria-label="Dismiss"
        data-action="snackbar-dismiss"
        onClick={() => {
          props.onDismiss(entry.id);
        }}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
};

/** What the snackbar stack is handed: what stands, and the way down. */
export type SnackbarStackProps = {
  readonly notices: readonly QueuedNotice[];
  readonly onDismiss: (id: number) => void;
};

/**
 * The snackbars standing, oldest first, over the foot of the
 * window: fixed, centered, above the work and below any dialog, so
 * a fact stated in Song is still stated over Sections. An empty
 * stack renders nothing and takes no room.
 *
 * @param props - The notices standing and their dismissal route.
 * @returns The stack, or nothing.
 */
export const SnackbarStack = (props: SnackbarStackProps) =>
  props.notices.length === 0 ? null : (
    <div className={styles['stack']}>
      {props.notices.map((entry) => (
        <Snackbar key={entry.id} entry={entry} onDismiss={props.onDismiss} />
      ))}
    </div>
  );

/** What the blocking dialog is handed: the error standing, and its answer. */
export type BlockingNoticeDialogProps = {
  readonly notice: AppNotice | undefined;
  readonly onDismiss: () => void;
};

/** The dialog's title by the notice's weight: an error, or a warning that blocks. */
const blockingTitleOf = (notice: AppNotice): string =>
  notice.kind === 'warning' ? 'Warning' : 'Something needs attention';

/**
 * The one notice that blocks: a modal dialog over the work, focus
 * trapped, answered by its one press or its close - never by a
 * timer, because the person must act on it (a store that refused,
 * a song that could not open) and a fact that important does not
 * leave on its own. Where no blocking notice stands, nothing
 * renders.
 *
 * @param props - The blocking notice, where one stands, and its dismissal.
 * @returns The dialog, or nothing.
 */
export const BlockingNoticeDialog = (props: BlockingNoticeDialogProps) => {
  const { notice } = props;
  if (notice === undefined) {
    return null;
  }
  return (
    <ShellDialog
      title={blockingTitleOf(notice)}
      description="A failure that needs your attention before the work continues."
      standing="open"
      onStanding={(standing) => {
        if (standing === 'closed') {
          props.onDismiss();
        }
      }}
    >
      <div className={styles['blocking']} data-blocking-notice="true" data-notice-kind={notice.kind}>
        <p className={styles['blockingText']} role="alert">
          <TriangleAlert size={16} aria-hidden="true" /> {notice.message}
        </p>
        <span className={styles['blockingActions']}>
          <button
            type="button"
            className={styles['blockingDismiss']}
            data-action="notice-dismiss"
            onClick={props.onDismiss}
          >
            Got it
          </button>
        </span>
      </div>
    </ShellDialog>
  );
};
