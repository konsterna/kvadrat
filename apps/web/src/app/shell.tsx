'use client';

import * as Dialog from '@radix-ui/react-dialog';
import * as Menubar from '@radix-ui/react-menubar';
import * as Tabs from '@radix-ui/react-tabs';
import * as Tooltip from '@radix-ui/react-tooltip';
import { Check, ChevronRight, Ellipsis, X } from 'lucide-react';
import type { ReactNode } from 'react';

import * as O from 'fp-ts/lib/Option.js';

import type { AppMode } from '../state/modes';
import { APP_MODES, appModeOf } from '../state/modes';
import styles from './shell.module.css';

/**
 * The application shell's furniture (ADR 0027): a menubar, icon
 * buttons with tooltips, mode tabs, modal dialogs, and the frame a
 * docked editor stands in. Radix supplies the behavior that is hard
 * to get right by hand - focus trapping, roving focus, Escape,
 * typeahead, the roles - and no appearance at all, so every surface
 * here is dressed from the same design tokens as the timeline.
 * Nothing in this file knows what a song is; handlers arrive as
 * props, and the one project stays the studio's.
 */

/** Whether a control can be used, said as a standing, not a flag. */
export type ControlStanding = 'enabled' | 'disabled';

/** A toggle's standing, or a control that toggles nothing. */
export type PressedStanding = 'pressed' | 'unpressed' | 'not-a-toggle';

/** What an icon button states: its name, its hint, and its standing. */
type IconButtonProps = {
  readonly label: string;
  readonly shortcut?: string;
  readonly action?: string;
  readonly dress?: 'key' | 'play';
  readonly standing?: ControlStanding;
  readonly pressed?: PressedStanding;
  readonly hiddenText?: string;
  readonly onPress: () => void;
  readonly children: ReactNode;
};

/**
 * One icon button: a real button with an accessible name, a tooltip
 * stating the same name and the shortcut where one exists, and
 * hidden text where a reader of the page's text needs the word the
 * icon replaced. An icon alone never carries the meaning.
 *
 * @returns The button, tooltip included.
 */
export const IconButton = (props: IconButtonProps) => (
  <Tooltip.Root>
    <Tooltip.Trigger asChild>
      <button
        type="button"
        className={props.dress === 'play' ? styles['playButton'] : styles['iconButton']}
        data-action={props.action}
        aria-label={props.label}
        aria-pressed={
          props.pressed === undefined || props.pressed === 'not-a-toggle'
            ? undefined
            : props.pressed === 'pressed'
        }
        disabled={props.standing === 'disabled'}
        onClick={props.onPress}
      >
        {props.children}
        {props.hiddenText === undefined ? null : (
          <span className={styles['visuallyHidden']}>{props.hiddenText}</span>
        )}
      </button>
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content className={styles['tooltip']} side="bottom" sideOffset={6}>
        {props.label}
        {props.shortcut === undefined ? null : (
          <span className={styles['shortcut']}>{props.shortcut}</span>
        )}
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
);

/** The tooltip standing the whole shell shares: one delay, stated once. */
export const ShellTooltips = (props: { readonly children: ReactNode }) => (
  <Tooltip.Provider delayDuration={400} skipDelayDuration={150}>
    {props.children}
  </Tooltip.Provider>
);

/** The menubar itself: one roving-focus row of menus. */
export const ShellMenubar = (props: { readonly children: ReactNode }) => (
  <Menubar.Root className={styles['menubar']} aria-label="Kvadrat">
    {props.children}
  </Menubar.Root>
);

/** One menu in the bar: its word, and the items under it. */
export const ShellMenu = (props: { readonly label: string; readonly children: ReactNode }) => (
  <Menubar.Menu>
    <Menubar.Trigger className={styles['menuTrigger']}>{props.label}</Menubar.Trigger>
    <Menubar.Portal>
      <Menubar.Content className={styles['menuContent']} align="start" sideOffset={2}>
        {props.children}
      </Menubar.Content>
    </Menubar.Portal>
  </Menubar.Menu>
);

/** A submenu: a family of items, demo songs being the one so far. */
export const ShellSubmenu = (props: { readonly label: string; readonly children: ReactNode }) => (
  <Menubar.Sub>
    <Menubar.SubTrigger className={styles['menuItem']}>
      <span className={styles['menuMark']} aria-hidden="true" />
      <span className={styles['menuLabel']}>{props.label}</span>
      <ChevronRight size={14} aria-hidden="true" />
    </Menubar.SubTrigger>
    <Menubar.Portal>
      <Menubar.SubContent className={styles['menuContent']} sideOffset={2}>
        {props.children}
      </Menubar.SubContent>
    </Menubar.Portal>
  </Menubar.Sub>
);

/** What a menu item states: its words, its shortcut, its standing. */
type MenuActionProps = {
  readonly label: string;
  readonly shortcut?: string;
  readonly standing?: ControlStanding;
  readonly onSelect: () => void;
};

/**
 * One menu action. A disabled item stays in the menu, dimmed, so the
 * menu's shape does not move under a hand that learned it; the
 * shortcut stands at the right where one exists, because a menu is
 * where shortcuts are learned.
 *
 * @returns The item.
 */
export const MenuAction = (props: MenuActionProps) => (
  <Menubar.Item
    className={styles['menuItem']}
    disabled={props.standing === 'disabled'}
    onSelect={props.onSelect}
  >
    <span className={styles['menuMark']} aria-hidden="true" />
    <span className={styles['menuLabel']}>{props.label}</span>
    {props.shortcut === undefined ? null : (
      <span className={styles['shortcut']}>{props.shortcut}</span>
    )}
  </Menubar.Item>
);

/** What a menu toggle states: its words and whether it stands on. */
type MenuToggleProps = {
  readonly label: string;
  readonly shortcut?: string;
  readonly checked: 'checked' | 'unchecked';
  readonly standing?: ControlStanding;
  readonly onSelect: () => void;
};

/**
 * One menu toggle, checked in the role as well as in the mark, so a
 * panel that stands open is stated, not only drawn.
 *
 * @returns The item.
 */
export const MenuToggle = (props: MenuToggleProps) => (
  <Menubar.CheckboxItem
    className={styles['menuItem']}
    checked={props.checked === 'checked'}
    disabled={props.standing === 'disabled'}
    onCheckedChange={() => {
      props.onSelect();
    }}
  >
    <span className={styles['menuMark']} aria-hidden="true">
      <Menubar.ItemIndicator>
        <Check size={13} aria-hidden="true" />
      </Menubar.ItemIndicator>
    </span>
    <span className={styles['menuLabel']}>{props.label}</span>
    {props.shortcut === undefined ? null : (
      <span className={styles['shortcut']}>{props.shortcut}</span>
    )}
  </Menubar.CheckboxItem>
);

/** What an overflow menu states: whose verbs it holds, and the items. */
type OverflowMenuProps = {
  readonly label: string;
  readonly mark?: string;
  readonly children: ReactNode;
};

/**
 * One row's verbs behind one ellipsis button: the menu a list row
 * carries instead of a row of text buttons beside every name. It is
 * the menubar primitive ADR 0027 already admits, standing alone with
 * one menu in it, rather than a dropdown primitive argued in for
 * this one control - the behavior that matters is the same family:
 * arrow keys, typeahead, Escape returning focus to the trigger, the
 * roles, and a menu near the bottom of the window opening upward
 * instead of off the screen. The cost, stated plainly: the roles say
 * menubar where a reader might expect a plain menu button, and a
 * second menu beside it would be the moment to argue the dropdown
 * primitive properly. Items are the same MenuAction the bar states.
 *
 * @returns The ellipsis button and its menu.
 */
export const OverflowMenu = (props: OverflowMenuProps) => (
  <Menubar.Root className={styles['overflow']} aria-label={props.label}>
    <Menubar.Menu>
      <Menubar.Trigger
        className={styles['overflowTrigger']}
        aria-label={props.label}
        title={props.label}
        data-overflow-menu={props.mark}
      >
        <Ellipsis size={16} aria-hidden="true" />
      </Menubar.Trigger>
      <Menubar.Portal>
        <Menubar.Content className={styles['menuContent']} align="end" sideOffset={2}>
          {props.children}
        </Menubar.Content>
      </Menubar.Portal>
    </Menubar.Menu>
  </Menubar.Root>
);

/** A rule between families of menu items. */
export const MenuRule = () => <Menubar.Separator className={styles['menuRule']} />;

/** What the mode tabs state: the mode standing, and the way to another. */
type ModeTabsProps = {
  readonly mode: AppMode;
  readonly onMode: (mode: AppMode) => void;
};

/**
 * Sounds, Clips, Sections, Song, and Loop as tabs, in the hierarchy
 * order the pure modes module states - small material first, the
 * performance last - so where a thing is edited is visible before
 * it is pressed. The value is controlled by the studio, so a switch
 * the player refuses leaves the tab where it stood rather than
 * claiming a mode that never arrived, and activation is manual:
 * arrowing across the tabs only moves focus, because entering the
 * loop machine stops playback and builds an audio graph, which a
 * passing arrow key must not do. The panels these tabs govern are
 * the whole work area below, editors included, so no tab panel
 * element wraps them; that gap in the tab pattern is stated here
 * rather than dressed over with an empty panel.
 *
 * @returns The tab list.
 */
export const ModeTabs = (props: ModeTabsProps) => (
  <Tabs.Root
    value={props.mode}
    activationMode="manual"
    onValueChange={(value) => {
      const mode = appModeOf(value);
      if (O.isSome(mode)) {
        props.onMode(mode.value);
      }
    }}
  >
    <Tabs.List className={styles['tabs']} aria-label="Mode">
      {APP_MODES.map((entry) => (
        <Tabs.Trigger
          key={entry.mode}
          className={styles['tab']}
          value={entry.mode}
          data-action={`mode-${entry.mode}`}
        >
          {entry.label}
        </Tabs.Trigger>
      ))}
    </Tabs.List>
  </Tabs.Root>
);

/** Whether a dialog stands open. */
export type DialogStanding = 'open' | 'closed';

/** What a modal dialog states: its title, its purpose, its content. */
type ShellDialogProps = {
  readonly title: string;
  readonly description: string;
  readonly standing: DialogStanding;
  readonly onStanding: (standing: DialogStanding) => void;
  readonly children: ReactNode;
};

/**
 * One modal dialog: reading (credits, shortcuts), or one short
 * question about one thing already pointed at (a section, a chord
 * bar, a clip, a block - ADR 0027, addendum). Anything worked in
 * while the song plays is a docked panel instead, never a modal,
 * because a modal that stops the transport being reached is a mixer
 * nobody can use. Radix traps focus, answers Escape, and returns
 * focus where it came from.
 *
 * @returns The dialog, where it stands open.
 */
export const ShellDialog = (props: ShellDialogProps) => (
  <Dialog.Root
    open={props.standing === 'open'}
    onOpenChange={(open) => {
      props.onStanding(open ? 'open' : 'closed');
    }}
  >
    <Dialog.Portal>
      <Dialog.Overlay className={styles['overlay']} />
      <Dialog.Content className={styles['dialog']}>
        <div className={styles['dialogHeader']}>
          <Dialog.Title className={styles['dialogTitle']}>{props.title}</Dialog.Title>
          <Dialog.Close className={styles['iconButton']} aria-label={`Close ${props.title}`}>
            <X size={16} aria-hidden="true" />
          </Dialog.Close>
        </div>
        <Dialog.Description className={styles['visuallyHidden']}>
          {props.description}
        </Dialog.Description>
        <div className={styles['dialogBody']}>{props.children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
);

/** What a docked frame states: what stands in it, and the way out. */
type DockedFrameProps = {
  readonly title: string;
  readonly detail?: string;
  readonly closeLabel: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
};

/**
 * The frame an editor stands in: a header naming it and a close
 * button, docked in the work area so the transport above it stays
 * reachable while it is edited. The editor's own toolbar keeps its
 * Arrange button; this header is the shell saying where the hand is.
 *
 * @returns The framed editor.
 */
export const DockedFrame = (props: DockedFrameProps) => (
  <section className={styles['docked']} aria-label={props.title}>
    <div className={styles['dockedHeader']}>
      <h2 className={styles['dockedTitle']}>{props.title}</h2>
      {props.detail === undefined ? null : (
        <span className={styles['dockedDetail']}>{props.detail}</span>
      )}
      <span className={styles['dockedClose']}>
        <IconButton label={props.closeLabel} onPress={props.onClose}>
          <X size={16} aria-hidden="true" />
        </IconButton>
      </span>
    </div>
    {props.children}
  </section>
);
