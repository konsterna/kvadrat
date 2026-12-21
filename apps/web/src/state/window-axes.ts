/**
 * The two window axes, stated once (ADR 0039): how wide the window
 * is, and what points at it, are separate facts, and no rule may
 * read one as the other. A tablet is a wide window under a finger,
 * a split desktop window is a narrow one under a mouse, and both
 * stand whole only while the axes stay apart.
 *
 * Size governs layout alone - stacking, columns, header widths,
 * wrapping, what gives ground first. Small is 48rem and under, the
 * stacked single column, with 30rem refinements inside it where a
 * surface needs them; medium runs to 72rem, the multi-pane panel
 * compressed; large is the rest. A surface whose own content breaks
 * at another width (the synth modules, a header word) may state
 * that width, still for layout alone.
 *
 * Input governs the hand alone. The primary pointer decides
 * density: a coarse primary gets the 44-pixel targets and the
 * 16-pixel fields at every size, a fine primary the compact panel
 * at every size. Which hand is primary is the browser's word, not
 * a device list's: a touch laptop under its trackpad ordinarily
 * states the trackpad, while a tablet browser may keep the screen
 * primary beside a trackpad, and then the finger's density stands
 * - the safe side either way. What a
 * finger may do safely is wider: any coarse pointer gets the
 * scroll-first touch actions, because touch-action governs touch
 * alone and a mouse drag never reads it. Hover dress stands only
 * where hover stands, and tooltips only there too.
 *
 * CSS cannot share a media query without tooling this project does
 * not carry, so the modules state these spellings themselves and a
 * test holds the two together: the queries here, the widths and
 * pointer queries there, and no touch rule inside a width block.
 */

/** The small window: the stacked layout, 48rem and under. */
export const SMALL_WINDOW_QUERY = '(max-width: 48rem)';

/** Inside small, where a surface needs it: 30rem and under. */
export const VERY_SMALL_WINDOW_QUERY = '(max-width: 30rem)';

/** The medium window's far edge: compressed multi-pane to 72rem. */
export const MEDIUM_WINDOW_QUERY = '(max-width: 72rem)';

/** A coarse primary pointer: the finger decides the density. */
export const COARSE_POINTER_QUERY = '(pointer: coarse)';

/** Any coarse pointer at all: a finger may land, whatever leads. */
export const ANY_COARSE_POINTER_QUERY = '(any-pointer: coarse)';

/** Hover the hand can actually do, the only ground hover dress gets. */
export const HOVER_QUERY = '(hover: hover)';

/** No hover: no tooltip standing over work a tap already pressed. */
export const NO_HOVER_QUERY = '(hover: none)';
