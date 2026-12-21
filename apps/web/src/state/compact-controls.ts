/**
 * Which control shape stands where (ADR 0040), judged purely from
 * the two axes of ADR 0039. Size says how much chrome a window can
 * afford: a small window collapses a toolbar selection to the one
 * value standing and puts an inspector in a bottom sheet, because
 * rows of segments and a docked panel are height the music pays
 * for. The hand says which operation stands: a coarse primary
 * pinches a zoomable surface, so zoom buttons are chrome without a
 * job, while a fine primary keeps them at every size beside the
 * modified wheel and the View menu. Tempo reads both, stated
 * below. No user agent, no device list, and no width standing in
 * for a finger.
 */

/** The size axis as the shell reads it: the small window, or the rest. */
export type WindowSize = 'small' | 'wide';

/** The hand axis as the shell reads it: the primary pointer. */
export type PrimaryHand = 'coarse' | 'fine';

/** A toolbar selection's shape: every segment, or the one standing. */
export const selectionPresentation = (size: WindowSize): 'compact' | 'segmented' =>
  size === 'small' ? 'compact' : 'segmented';

/** An inspector's place: docked beside the work, or a sheet over its foot. */
export const inspectorPresentation = (size: WindowSize): 'bottom-sheet' | 'docked' =>
  size === 'small' ? 'bottom-sheet' : 'docked';

/**
 * How a surface that pinches is zoomed. Coarse means the pinch of
 * ADR 0039 stands on Song, a part, and the roll, so no buttons;
 * fine keeps the buttons, because a mouse in a narrow window has
 * no pinch to fall back on. A surface with no pinch never asks
 * this question.
 */
export const zoomControl = (hand: PrimaryHand): 'pinch' | 'buttons' =>
  hand === 'coarse' ? 'pinch' : 'buttons';

/**
 * The transport tempo's shape. The stepper with its tens is the
 * widest control in the bar and the fiddliest under a finger, so a
 * small window and a coarse hand each get the one readout opening
 * a slider dialog; only a wide window under a fine pointer, where
 * neither price is paid, keeps the stepper it always had.
 */
export const tempoControl = (size: WindowSize, hand: PrimaryHand): 'dialog' | 'stepper' =>
  size === 'wide' && hand === 'fine' ? 'stepper' : 'dialog';

/**
 * The selection one step from the one standing, wrapping at both
 * ends, so a tap cycles and an arrow walks back. A value the list
 * does not hold stands where it is: cycling from a state nobody
 * stated would be a guess dressed as a press.
 *
 * @param values - Every value, in the order the segments stood.
 * @param current - The value standing.
 * @param direction - Forward on a tap, back on the arrow beside it.
 * @returns The value now standing.
 */
export const selectionStep = <Value extends string>(
  values: readonly Value[],
  current: Value,
  direction: 'next' | 'previous',
): Value => {
  const at = values.indexOf(current);
  const stepped =
    at < 0 || values.length === 0
      ? undefined
      : values[(at + (direction === 'next' ? 1 : values.length - 1)) % values.length];
  return stepped ?? current;
};

/** The domain's tempo bounds, restated where a slider needs them. */
export const TEMPO_MINIMUM = 40;

/** The domain's tempo ceiling, in beats a minute. */
export const TEMPO_MAXIMUM = 240;

/**
 * A tempo draft held whole inside the domain's 40 to 240 beats a
 * minute, so a slider, a stepper, and a typed field all state a
 * tempo the domain will take. A reading that is no number at all
 * leaves the draft standing where it was.
 *
 * @param value - What the hand stated.
 * @param standing - The draft before it.
 * @returns The draft now.
 */
export const tempoDraftOf = (value: number, standing: number): number =>
  Number.isFinite(value)
    ? Math.min(TEMPO_MAXIMUM, Math.max(TEMPO_MINIMUM, Math.round(value)))
    : standing;
