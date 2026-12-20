/**
 * Who owns a key, decided purely (ADR 0027). A DAW wants Space for
 * the transport, and the platform wants Space for whatever holds
 * focus: a button it activates, a menu item it chooses, a field it
 * types into. Both cannot have it, so the reading is stated once
 * here, over two small unions a shell fills from the DOM, and every
 * screen's key handler asks the same two questions instead of each
 * restating its own list of element kinds.
 */

/**
 * What holds focus when a key arrives, as far as ownership cares.
 * `page` is the document body or anything that neither types nor
 * activates; the rest name the controls that answer keys themselves.
 */
export type FocusStanding =
  | 'page'
  | 'text-entry'
  | 'select'
  | 'content-editable'
  | 'button'
  | 'menu-item'
  | 'tab'
  | 'link';

/**
 * Whether a menu or a dialog stands open over the screen. A tooltip
 * is neither: it takes no focus and answers no key.
 */
export type OverlayStanding = 'none' | 'menu-open' | 'dialog-open';

/**
 * Whether Space is the transport's. Only from the page itself, with
 * nothing open: on a button, a tab, or a menu item Space activates
 * that control, in a field it types, and under a menu or a dialog
 * the overlay answers. The cost is stated plainly: after pressing a
 * button with the pointer, Space presses that button again rather
 * than playing, until focus returns to the page. That is what the
 * platform promises a keyboard user, and a transport that stole it
 * would break every control on the screen to save one key.
 */
export const spaceTogglesTransport = (focus: FocusStanding, overlay: OverlayStanding): boolean =>
  overlay === 'none' && focus === 'page';

/**
 * Whether a screen's other shortcuts may act at all. Typing, a
 * select, and editable content are never intercepted, and an open
 * menu or dialog owns the keyboard whole, Escape and the arrows
 * included. A button, a tab, and a link do not stand the screen
 * down: undo right after a pointer press on a mute button is the
 * ordinary case, and only Space, judged above, belongs to the
 * focused control. A menu item with no menu open is a menu in the
 * act of closing, so it stands the screen down too.
 */
export const screenShortcutsApply = (focus: FocusStanding, overlay: OverlayStanding): boolean => {
  if (overlay !== 'none') {
    return false;
  }
  switch (focus) {
    case 'page':
    case 'button':
    case 'tab':
    case 'link':
      return true;
    case 'text-entry':
    case 'select':
    case 'content-editable':
    case 'menu-item':
      return false;
  }
};

/**
 * Whether the application's own context menu may answer a right-click
 * (ADR 0032). Fields keep the native menu whole - spelling, paste,
 * and the platform's own verbs belong to text, and a DAW menu over a
 * name being typed would take them away - and a menu item is a menu
 * already standing. Everywhere else the surface under the pointer
 * states its own verbs.
 */
export const contextMenuApplies = (focus: FocusStanding): boolean => {
  switch (focus) {
    case 'page':
    case 'button':
    case 'tab':
    case 'link':
      return true;
    case 'text-entry':
    case 'select':
    case 'content-editable':
    case 'menu-item':
      return false;
  }
};
