import { describe, expect, it } from 'vitest';

import type { FocusStanding, OverlayStanding } from '../src/state/keyboard-guard';
import { screenShortcutsApply, spaceTogglesTransport } from '../src/state/keyboard-guard';

/** Every focus a key can land on, for the exhaustive readings below. */
const FOCI: readonly FocusStanding[] = [
  'page',
  'text-entry',
  'select',
  'content-editable',
  'button',
  'menu-item',
  'tab',
  'link',
];

/** Every overlay standing a key can arrive under. */
const OVERLAYS: readonly OverlayStanding[] = ['none', 'menu-open', 'dialog-open'];

describe('spaceTogglesTransport', () => {
  it('toggles only from the page itself, with no overlay open', () => {
    expect(
      OVERLAYS.flatMap((overlay) =>
        FOCI.filter((focus) => spaceTogglesTransport(focus, overlay)).map(
          (focus) => `${overlay}/${focus}`,
        ),
      ),
    ).toEqual(['none/page']);
  });

  it('leaves Space to a focused button, where Space activates it', () => {
    expect(spaceTogglesTransport('button', 'none')).toBe(false);
  });

  it('leaves Space to an open menu or dialog, whatever holds focus', () => {
    expect(spaceTogglesTransport('page', 'menu-open')).toBe(false);
    expect(spaceTogglesTransport('page', 'dialog-open')).toBe(false);
    expect(spaceTogglesTransport('menu-item', 'menu-open')).toBe(false);
  });
});

describe('screenShortcutsApply', () => {
  it('never intercepts typing, a select, or editable content', () => {
    expect(screenShortcutsApply('text-entry', 'none')).toBe(false);
    expect(screenShortcutsApply('select', 'none')).toBe(false);
    expect(screenShortcutsApply('content-editable', 'none')).toBe(false);
  });

  it('stands down whole while a menu or dialog is open', () => {
    expect(
      FOCI.filter(
        (focus) =>
          screenShortcutsApply(focus, 'menu-open') || screenShortcutsApply(focus, 'dialog-open'),
      ),
    ).toEqual([]);
  });

  it('still applies from a button, so undo after a pointer press works', () => {
    // The browser smoke presses a mute button and then states
    // Control-Z; a guard that blocked buttons whole would break it.
    expect(screenShortcutsApply('button', 'none')).toBe(true);
    expect(screenShortcutsApply('page', 'none')).toBe(true);
    expect(screenShortcutsApply('tab', 'none')).toBe(true);
    expect(screenShortcutsApply('link', 'none')).toBe(true);
    expect(screenShortcutsApply('menu-item', 'none')).toBe(false);
  });
});
