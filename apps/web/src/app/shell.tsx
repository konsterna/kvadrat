'use client';

import * as Dialog from '@radix-ui/react-dialog';
import * as Menubar from '@radix-ui/react-menubar';
import * as Tabs from '@radix-ui/react-tabs';
import * as Tooltip from '@radix-ui/react-tooltip';
import { AudioWaveform, Blocks, Check, ChevronRight, Ellipsis, ListMusic, Scissors, X } from 'lucide-react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';

import * as O from 'fp-ts/lib/Option.js';

import type { AppMode } from '../state/modes';
import { APP_MODES, appModeOf } from '../state/modes';
import styles from './shell.module.css';

/**
 * The application shell's furniture (ADR 0027): a menubar, icon
 * buttons with tooltips, mode tabs, and modal dialogs. Radix supplies the behavior that is hard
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
  /**
   * How a toggle's standing is carried: the lamp beside the icon,
   * the house rule, or the icon's own color - the transport's two
   * toggles alone (ADR 0055), whose boxes stay the fixed square
   * with nothing standing beside the pictogram.
   */
  readonly pressedTone?: 'lamp' | 'icon';
  readonly hiddenText?: string;
  readonly onPress: () => void;
  readonly children: ReactNode;
};

/**
 * One icon button: a real button with an accessible name, a tooltip
 * stating the same name and the shortcut where one exists, and
 * hidden text where a reader of the page's text needs the word the
 * icon replaced. An icon alone never carries the meaning. A toggle
 * states its standing by its lamp, or - where the caller states
 * the icon tone - by the icon's own color, dim while off and lit
 * while on, the fixed square unchanged either way and
 * `aria-pressed` saying the same to a reader.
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
        data-pressed-tone={
          props.pressed === undefined ||
          props.pressed === 'not-a-toggle' ||
          props.pressedTone !== 'icon'
            ? undefined
            : 'icon'
        }
        aria-label={props.label}
        aria-pressed={
          props.pressed === undefined || props.pressed === 'not-a-toggle'
            ? undefined
            : props.pressed === 'pressed'
        }
        disabled={props.standing === 'disabled'}
        onClick={props.onPress}
      >
        {props.pressed === undefined ||
        props.pressed === 'not-a-toggle' ||
        props.pressedTone === 'icon' ? null : (
          <span className={styles['led']} data-led={props.pressed} aria-hidden="true" />
        )}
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

/**
 * The control language, app-wide, in two shapes and no third. A
 * selection - one of many, modes, snap, a kit, a waveform - is a
 * connected segmented control in an inset track, the standing
 * segment filled, radio semantics stating that exactly one stands.
 * A toggle - an independent on or off, mute, a panel, the loop
 * range, a silenced track - is a standalone button with an LED,
 * lit with an accent border while on, unlit while off, aria-pressed
 * saying the same. The transport's loop and follow are the one
 * stated exception (ADR 0055): no lamp stands beside their
 * pictograms, and the icon's own color carries the standing in
 * the same fixed square. A plain action is neither: no LED, no
 * track, so the shape alone says whether a press picks, switches,
 * or does.
 * Content is not a control family here: clip rows, preset slots,
 * instances, blocks, and drum steps keep their own dress, because
 * they are the material, not a setting; and a long named list (a
 * clip, a preset slot, a key) stays a native select, which no track
 * of segments could hold.
 */

/** One segment: the value it states, its word, its marks. */
export type Segment<Value extends string> = {
  readonly value: Value;
  readonly label: ReactNode;
  readonly action?: string;
  readonly title?: string;
  readonly mark?: readonly [string, string];
};

/** What a segmented selection states: its name, its segments, the one standing. */
type SegmentedProps<Value extends string> = {
  readonly label: string;
  readonly value: Value;
  readonly options: readonly Segment<Value>[];
  readonly field?: string;
  readonly standing?: ControlStanding;
  readonly onValue: (value: Value) => void;
};

/**
 * One of many, connected: segments in an inset track, the standing
 * one filled and checked in the role. Arrows walk and state the
 * segment beside, the way a radio group is promised to work; every
 * segment stays a real button, so a pointer and Tab reach them all.
 *
 * @returns The segmented control.
 */
export const SegmentedControl = <Value extends string>(props: SegmentedProps<Value>) => {
  /** An arrow press: the segment beside, stated and focused. */
  const walk = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number): void => {
    const step =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0;
    const next = step === 0 ? undefined : props.options[index + step];
    if (next !== undefined) {
      event.preventDefault();
      props.onValue(next.value);
      const buttons = event.currentTarget.parentElement?.querySelectorAll('button');
      buttons?.[index + step]?.focus();
    }
  };
  return (
    <span
      className={styles['segmented']}
      role="radiogroup"
      aria-label={props.label}
      data-field={props.field}
    >
      {props.options.map((option, index) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          className={styles['segment']}
          aria-checked={option.value === props.value}
          data-action={option.action}
          data-value={option.value}
          title={option.title}
          disabled={props.standing === 'disabled'}
          {...(option.mark === undefined ? {} : { [option.mark[0]]: option.mark[1] })}
          onClick={() => {
            props.onValue(option.value);
          }}
          onKeyDown={(event) => {
            walk(event, index);
          }}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
};

/** What an LED toggle states: its standing, its name, its marks. */
type ToggleButtonProps = {
  readonly pressed: 'pressed' | 'unpressed';
  readonly label?: string;
  readonly action?: string;
  readonly title?: string | undefined;
  readonly standing?: ControlStanding;
  readonly mark?: readonly [string, string];
  readonly onPress: () => void;
  readonly children: ReactNode;
};

/**
 * An independent on or off: a standalone button, never connected to
 * its neighbors, an LED lit while on and unlit while off, the accent
 * border agreeing, aria-pressed stating it for a reader the LED
 * cannot reach.
 *
 * @returns The toggle.
 */
export const ToggleButton = (props: ToggleButtonProps) => (
  <button
    type="button"
    className={styles['toggle']}
    aria-pressed={props.pressed === 'pressed'}
    aria-label={props.label}
    data-action={props.action}
    title={props.title}
    disabled={props.standing === 'disabled'}
    {...(props.mark === undefined ? {} : { [props.mark[0]]: props.mark[1] })}
    onClick={props.onPress}
  >
    <span className={styles['led']} data-led={props.pressed} aria-hidden="true" />
    {props.children}
  </button>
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
  readonly shortcut?: string | undefined;
  readonly standing?: ControlStanding | undefined;
  readonly mark?: string | undefined;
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
    data-menu-item={props.mark}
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

/** One icon a mode, at every size: the modes are pictograms, their words kept for a reader alone (ADR 0051). */
const MODE_ICONS: Readonly<Record<AppMode, ReactNode>> = {
  sounds: <AudioWaveform size={18} aria-hidden="true" />,
  clips: <Scissors size={18} aria-hidden="true" />,
  sections: <Blocks size={18} aria-hidden="true" />,
  song: <ListMusic size={18} aria-hidden="true" />,
};

/** What the mode tabs state: the mode standing, and the way to another. */
type ModeTabsProps = {
  readonly mode: AppMode;
  readonly onMode: (mode: AppMode) => void;
};

/**
 * Sounds, Clips, Sections, and Song as tabs, in the hierarchy
 * order the pure modes module states - small material first, the
 * song last - so where a thing is edited is visible before
 * it is pressed. Each tab is its icon alone at a fixed width
 * (ADR 0051): the word stands in the accessible name and the
 * title, never in the layout or the page's text. A selection like every other one of many, so the
 * same inset track and filled standing segment, with tab roles
 * where a setting would carry radios. The value is controlled by
 * the studio, and activation stays manual: arrowing across the
 * tabs only moves focus, because leaving Song stops playback and
 * leaving Clips closes an editor, which a passing arrow key must
 * not do. The panels these tabs govern are
 * the whole work area below, editors included, so no tab panel
 * element wraps them; that gap in the tab pattern is stated here
 * rather than dressed over with an empty panel.
 *
 * @returns The tab list.
 */
export const ModeTabs = (props: ModeTabsProps) => (
  <Tabs.Root
    className={styles['modeTabs']}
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
          aria-label={entry.label}
          title={entry.label}
        >
          <span className={styles['tabIcon']} aria-hidden="true">
            {MODE_ICONS[entry.mode]}
          </span>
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

/** What a menu at a point states: whose verbs, where, and the way out. */
type PointMenuProps = {
  readonly label: string;
  readonly xPixels: number;
  readonly yPixels: number;
  readonly onClose: () => void;
  readonly children: ReactNode;
};

/**
 * One menu standing at a point: the context menu a right-click asks
 * for (ADR 0032). It is the menubar primitive ADR 0027 already admits,
 * standing alone and controlled open over a one-pixel trigger at the
 * pointer, rather than a context-menu primitive argued in for the
 * same behavior family - arrow keys, typeahead, Escape, an outside
 * press closing it, the roles, and a menu near a window edge opening
 * back inside it. The trigger is a place, not a control a hand can
 * reach: it stands only while the menu does, takes no tab stop, and
 * focus returns where the caller states rather than to a pixel. The
 * cost, stated plainly: the roles say menubar where a reader might
 * expect a plain menu, the same price the overflow menu already pays,
 * and a menu that must nest submenus over a canvas would be the moment
 * to argue the dedicated primitive properly.
 *
 * @returns The open menu at the point.
 */
export const PointMenu = (props: PointMenuProps) => (
  <Menubar.Root
    className={styles['pointMenu']}
    aria-label={props.label}
    value="context"
    onValueChange={(value) => {
      if (value === '') {
        props.onClose();
      }
    }}
  >
    <Menubar.Menu value="context">
      <Menubar.Trigger
        className={styles['pointTrigger']}
        aria-label={props.label}
        tabIndex={-1}
        style={{ left: `${String(props.xPixels)}px`, top: `${String(props.yPixels)}px` }}
      />
      <Menubar.Portal>
        <Menubar.Content
          className={styles['menuContent']}
          align="start"
          side="bottom"
          sideOffset={0}
          collisionPadding={8}
          data-context-menu={props.label}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
          }}
        >
          {props.children}
        </Menubar.Content>
      </Menubar.Portal>
    </Menubar.Menu>
  </Menubar.Root>
);
