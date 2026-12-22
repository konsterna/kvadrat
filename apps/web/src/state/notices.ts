/**
 * Notices and where they stand (ADR 0045). A notice is a fact the
 * shell owes the person - an outcome, a refusal, a failure - and its
 * kind alone states its weight, which states its surface:
 *
 * - `info` is an outcome to note and nothing to do: a snackbar at
 *   the foot of the window, gone by itself in a few seconds.
 * - `warning` is a refusal or a caveat at the surface that earned
 *   it: the edit did not happen, or happened with something dropped,
 *   and the person's next press is the answer. A snackbar too, kept
 *   standing longer, because it carries words to act on.
 * - `error` is a failure the person must act on - a store that
 *   refused, a song that could not open, an engine that cannot
 *   sound: a modal dialog that waits for a press, never a timer.
 *
 * The classification is stated by the caller, who knows whether the
 * words are an outcome or a failure; this module owns only what a
 * kind means once stated, and the small queue the snackbars stand
 * in. It knows no DOM and no project.
 */

/** One notice: its weight, and its words in the domain's or the shell's. */
export type AppNotice =
  | { readonly kind: 'info'; readonly message: string }
  | { readonly kind: 'warning'; readonly message: string }
  | { readonly kind: 'error'; readonly message: string };

/** A notice standing in the snackbar queue, under the id its shell gave it. */
export type QueuedNotice = {
  readonly id: number;
  readonly notice: AppNotice;
};

/** Where a notice stands: over the foot of the window, or in the way. */
export type NoticeSurface = 'snackbar' | 'dialog';

/** How many snackbars stand at once; a fourth puts the oldest down. */
const QUEUE_LIMIT = 3;

/** How long information stands before it dismisses itself, in milliseconds. */
const INFO_DISMISS_MILLIS = 4_000;

/** How long a warning stands: words to act on are read slower. */
const WARNING_DISMISS_MILLIS = 8_000;

/**
 * The surface a notice's weight puts it on: information and
 * warnings are snackbars, an error is a dialog.
 *
 * @param notice - The notice to place.
 * @returns The surface it stands on.
 */
export const noticeSurfaceOf = (notice: AppNotice): NoticeSurface =>
  notice.kind === 'error' ? 'dialog' : 'snackbar';

/**
 * How long a snackbar stands before it dismisses itself, in
 * milliseconds - or nothing, because a dialog notice is never
 * dismissed by a timer: it waits for the person's press.
 *
 * @param notice - The notice to time.
 * @returns The standing time, or undefined where no timer runs.
 */
export const noticeDismissMillisOf = (notice: AppNotice): number | undefined => {
  switch (notice.kind) {
    case 'info':
      return INFO_DISMISS_MILLIS;
    case 'warning':
      return WARNING_DISMISS_MILLIS;
    case 'error':
      return undefined;
  }
};

/** Whether two notices state the same fact: the same weight, the same words. */
const sameNotice = (first: AppNotice, second: AppNotice): boolean =>
  first.kind === second.kind && first.message === second.message;

/**
 * One more snackbar standing: appended at the foot under the next
 * id after every id standing - ids are the queue's own count, so no
 * clock and no counter outside it is consulted - the oldest put
 * down where a fourth would stand, and a repeat of a notice already
 * standing stated once: a refusal pressed three times is one fact,
 * not a stack. A dialog notice never enters the queue; the surface
 * reading refuses it, and the queue stays what it is.
 *
 * @param queue - The snackbars standing.
 * @param notice - The notice arriving.
 * @returns The queue as it stands now.
 */
export const queueNotice = (
  queue: readonly QueuedNotice[],
  notice: AppNotice,
): readonly QueuedNotice[] => {
  if (noticeSurfaceOf(notice) === 'dialog') {
    return queue;
  }
  if (queue.some((standing) => sameNotice(standing.notice, notice))) {
    return queue;
  }
  const nextId = queue.reduce((highest, standing) => Math.max(highest, standing.id), 0) + 1;
  const appended = [...queue, { id: nextId, notice }];
  return appended.length > QUEUE_LIMIT ? appended.slice(appended.length - QUEUE_LIMIT) : appended;
};

/**
 * One snackbar put down, by its own timer or its close press: the
 * rest keep their order, and an id that names nothing standing
 * changes nothing.
 *
 * @param queue - The snackbars standing.
 * @param id - The id of the one put down.
 * @returns The queue as it stands now.
 */
export const unqueueNotice = (
  queue: readonly QueuedNotice[],
  id: number,
): readonly QueuedNotice[] => queue.filter((standing) => standing.id !== id);
