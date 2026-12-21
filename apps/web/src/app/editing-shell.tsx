'use client';

import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { createContext, useContext, useEffect, useState } from 'react';

import type { Clipboard } from '../editing/clipboard';
import { EMPTY_CLIPBOARD } from '../editing/clipboard';
import { contextMenuApplies } from '../state/keyboard-guard';
import { focusStandingOf } from './keyboard-standing';
import { MenuAction, MenuRule, MenuToggle, PointMenu } from './shell';
import { installLongPressMenu } from './use-window-axes';

/**
 * The editing shell every mode shares (ADR 0032): the one typed
 * clipboard, and the one context menu standing at a time. A surface
 * states its verbs where the pointer is - actions, toggles, rules -
 * and this file stands the menu there; what the verbs mean stays the
 * surface's and the pure clipboard module's. React context, not a
 * state library and not props threaded through every mode: the
 * clipboard is screen state beside the selection, never project data,
 * so it is not autosaved, not in a file, and gone on reload, as a
 * selection is.
 *
 * Fields keep the native menu. The pure guard decides from what the
 * pointer stands on, so a name being typed keeps spelling and paste,
 * and no surface has to remember to ask.
 */

/** One context menu item: an action, a toggle standing on or off, or a rule. */
export type ContextItem =
  | {
      readonly kind: 'action';
      readonly label: string;
      readonly shortcut?: string;
      readonly standing?: 'enabled' | 'disabled';
      readonly onSelect: () => void;
    }
  | {
      readonly kind: 'toggle';
      readonly label: string;
      readonly checked: 'checked' | 'unchecked';
      readonly onSelect: () => void;
    }
  | { readonly kind: 'rule' };

/** The menu standing: whose verbs, where, and the items as stated. */
type StandingMenu = {
  readonly label: string;
  readonly xPixels: number;
  readonly yPixels: number;
  readonly items: readonly ContextItem[];
};

/** What a surface is handed: the clipboard, and the way to a menu. */
export type Editing = {
  readonly clipboard: Clipboard;
  readonly onClipboard: (clipboard: Clipboard) => void;
  readonly openMenu: (
    event: ReactMouseEvent,
    label: string,
    items: readonly ContextItem[],
  ) => void;
  readonly openMenuAt: (
    xPixels: number,
    yPixels: number,
    label: string,
    items: readonly ContextItem[],
  ) => void;
};

/** The context itself; absent only where no provider stands, a bug. */
const EditingContext = createContext<Editing | undefined>(undefined);

/**
 * The editing shell in hand. Every screen stands under the provider,
 * so absence is a programmer bug stated loudly, not a menu that
 * quietly never opens.
 */
export const useEditing = (): Editing => {
  const editing = useContext(EditingContext);
  if (editing === undefined) {
    throw new Error('A screen stood outside the editing shell');
  }
  return editing;
};

/**
 * The provider: one clipboard, one menu, focus returned where it
 * stood when the menu closes, because the menu's trigger is a pixel
 * and a keyboard hand must land back on its work.
 *
 * @param props - The screens under it.
 * @returns The screens, and the menu where one stands.
 */
export const EditingShell = (props: { readonly children: ReactNode }) => {
  const [clipboard, setClipboard] = useState<Clipboard>(EMPTY_CLIPBOARD);
  const [menu, setMenu] = useState<StandingMenu | undefined>(undefined);
  const [returnTo, setReturnTo] = useState<HTMLElement | undefined>(undefined);
  // The finger's route to the same menus (ADR 0039): a long press on
  // a surface stating one, installed once for the whole application.
  useEffect(() => installLongPressMenu(), []);

  /** The menu closed, focus back on the work it stood over. */
  const close = (): void => {
    setMenu(undefined);
    returnTo?.focus();
  };

  /**
   * A right-click answered where the guard allows it. The ContextMenu
   * key and Shift+F10 arrive as the same event, sometimes at no point
   * at all; then the menu stands at the element itself, where a
   * keyboard hand already is.
   */
  const openMenu = (
    event: ReactMouseEvent,
    label: string,
    items: readonly ContextItem[],
  ): void => {
    if (!contextMenuApplies(focusStandingOf(event.target)) || items.length === 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined;
    setReturnTo(
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : target,
    );
    const rect = target?.getBoundingClientRect();
    const pointed = event.clientX !== 0 || event.clientY !== 0;
    setMenu({
      label,
      xPixels: pointed ? event.clientX : (rect?.left ?? 0),
      yPixels: pointed ? event.clientY : (rect?.bottom ?? 0),
      items,
    });
  };

  /**
   * A menu at a stated point, for a gesture that decided on release
   * what it was: a right press on a drum step is a menu where it never
   * became the erase drag it also could have been (ADR 0032).
   */
  const openMenuAt = (
    xPixels: number,
    yPixels: number,
    label: string,
    items: readonly ContextItem[],
  ): void => {
    if (items.length === 0) {
      return;
    }
    setReturnTo(
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : returnTo,
    );
    setMenu({ label, xPixels, yPixels, items });
  };

  return (
    <EditingContext.Provider
      value={{ clipboard, onClipboard: setClipboard, openMenu, openMenuAt }}
    >
      {props.children}
      {menu === undefined ? null : (
        <PointMenu label={menu.label} xPixels={menu.xPixels} yPixels={menu.yPixels} onClose={close}>
          {menu.items.map((item, index) =>
            item.kind === 'rule' ? (
              <MenuRule key={`rule-${String(index)}`} />
            ) : item.kind === 'toggle' ? (
              <MenuToggle
                key={item.label}
                label={item.label}
                checked={item.checked}
                onSelect={item.onSelect}
              />
            ) : (
              <MenuAction
                key={item.label}
                label={item.label}
                shortcut={item.shortcut}
                standing={item.standing}
                mark={item.label}
                onSelect={item.onSelect}
              />
            ),
          )}
        </PointMenu>
      )}
    </EditingContext.Provider>
  );
};
