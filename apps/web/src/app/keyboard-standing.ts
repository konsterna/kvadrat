import type { FocusStanding, OverlayStanding } from '../state/keyboard-guard';

/**
 * The DOM read into the pure guard's two unions (`keyboard-guard`).
 * This file knows element kinds, roles, and the attributes Radix
 * states; who then owns the key is decided purely, in one place,
 * for every screen.
 */

/**
 * What a key event's target is, as far as ownership cares. The
 * target may be an icon inside a button, so the reading walks to
 * the nearest control rather than judging the leaf. Roles stand
 * beside element kinds because a Radix menu item and tab are not
 * the elements their names suggest, and a slider or a checkbox is
 * an input, which the field case already covers.
 */
export const focusStandingOf = (target: EventTarget | null): FocusStanding => {
  if (!(target instanceof Element)) {
    return 'page';
  }
  if (target.closest('input, textarea') !== null) {
    return 'text-entry';
  }
  if (target.closest('select') !== null) {
    return 'select';
  }
  if (target.closest('[contenteditable=""], [contenteditable="true"]') !== null) {
    return 'content-editable';
  }
  if (target.closest('[aria-haspopup="menu"]') !== null) {
    // A menu trigger carries a menu item's role in a menubar, but it
    // behaves as a button: Space opens it, and undo still applies
    // while it merely holds focus with nothing open.
    return 'button';
  }
  if (
    target.closest(
      '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="menu"]',
    ) !== null
  ) {
    return 'menu-item';
  }
  if (target.closest('[role="tab"]') !== null) {
    return 'tab';
  }
  if (target.closest('button, [role="button"]') !== null) {
    return 'button';
  }
  if (target.closest('a[href]') !== null) {
    return 'link';
  }
  return 'page';
};

/**
 * Whether a menu or a dialog stands open, read from the roles and
 * the open state Radix states on the elements themselves, so no
 * component has to publish its standing for the keyboard's sake and
 * a submenu counts as the menu it is. A dialog is judged first: a
 * menu cannot open over one here, and if one ever could, the modal
 * layer is the one that owns the key.
 */
export const overlayStandingNow = (): OverlayStanding =>
  document.querySelector('[role="dialog"][data-state="open"]') !== null
    ? 'dialog-open'
    : document.querySelector('[role="menu"][data-state="open"]') !== null
      ? 'menu-open'
      : 'none';
