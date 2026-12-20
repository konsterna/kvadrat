'use client';

import type { Command } from '@kvadrat/domain/commands';
import type { ChordQuality, ChordSlot, PitchClass } from '@kvadrat/domain/music';
import { barTicks } from '@kvadrat/domain/music';
import type { Identifier } from '@kvadrat/domain/primitives';
import type { Clip, Placement, Project, Track } from '@kvadrat/domain/project';
import { MAX_CLIP_BARS } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { useState } from 'react';

import { chordSymbolLabel } from '../arrange/geometry';
import { duplicatePlacementAfterCommand } from '../arrange/gestures';
import type { ChordSlotTarget } from '../arrange/pickers';
import {
  CHORD_QUALITIES,
  chordSlotAt,
  PITCH_CLASS_CHOICES,
  placementBarMoveCommand,
  placementLengthBarCommand,
  sectionEditCommand,
  setChordSlotCommand,
  stepped,
} from '../arrange/pickers';
import {
  addSectionCommand,
  chordBarText,
  clipUse,
  duplicateClipCommand,
  removeClipCommand,
  renameClipCommand,
} from '../settings/settings';
import { clearSectionChordsCommand } from '../sections/parts';
import { freshIdentifier } from '../state/editor-state';
import styles from './arrange-dialogs.module.css';
import { ShellDialog } from './shell';

/**
 * The arrange dialogs: a section, one chord bar, a clip, a new clip,
 * and a block, picked rather than typed (ADR 0027, addendum). A text
 * field for a chord asked a person to remember a notation and spell
 * it right before the domain would even judge it; a grid of the
 * twelve roots, the domain's qualities, and an optional bass cannot
 * state a chord the domain does not hold, and the same holds for a
 * stepper at the domain's own bounds. Text stays only where the
 * value is text: a name.
 *
 * Each dialog is one short, focused question with one committing
 * press, and it closes back onto the arrangement it was opened from.
 * Nothing here decides what is legal: the pure picker module reads a
 * press into the one domain command it means, and a refusal is shown
 * in the dialog, where the hand already is, never only in the status
 * line behind the overlay. An open dialog owns the keyboard whole
 * (the guard reads Radix's roles), so Space presses the focused
 * button here and never starts the transport under a modal.
 */

/** What one command came to: accepted, or refused in words to show. */
export type CommandOutcome =
  | { readonly kind: 'accepted' }
  | { readonly kind: 'refused'; readonly message: string };

/** The route a dialog states a command through, its refusal returned. */
export type DialogCommand = (command: Command) => CommandOutcome;

/** A reading judged whole: its own refusal, or the command's outcome. */
const outcomeOf = (onCommand: DialogCommand, reading: Either<string, Command>): CommandOutcome =>
  E.isLeft(reading) ? { kind: 'refused', message: reading.left } : onCommand(reading.right);

/**
 * A dialog's standing refusal: the last one stated, cleared by the
 * next accepted press, so an error never outlives the edit that
 * answered it.
 *
 * @returns The refusal standing, and the way to judge an outcome.
 */
const useRefusal = () => {
  const [error, setError] = useState<string | undefined>(undefined);
  /** One outcome, its refusal kept where the hand is. */
  const judge = (outcome: CommandOutcome): 'accepted' | 'refused' => {
    setError(outcome.kind === 'refused' ? outcome.message : undefined);
    return outcome.kind;
  };
  return { error, judge, clear: () => { setError(undefined); } };
};

/**
 * A refusal in the dialog that earned it, announced as an alert.
 *
 * @param props - The refusal standing, where one stands.
 * @returns The refusal, or nothing.
 */
const Refusal = (props: { readonly error: string | undefined }) =>
  props.error === undefined ? null : (
    <p className={styles['error']} role="alert" data-dialog-error="true">
      {props.error}
    </p>
  );

/** What a stepper states: its name, its value, and the bounds it stops at. */
type StepperProps = {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly coarse?: number;
  readonly unit?: string;
  readonly action?: string;
  readonly shape?: 'stacked' | 'inline';
  readonly onValue: (value: number) => void;
};

/**
 * One number, stepped rather than typed: minus and plus, a coarse
 * step beside them where the range is wide (a tempo), and the value
 * stated between. The bounds are the domain's own, so the control
 * cannot state a number out of range; whether the song accepts it -
 * a meter its clips do not fit - is still the domain's refusal.
 *
 * @param props - The label, value, bounds, and the one route out.
 * @returns The stepper.
 */
export const Stepper = (props: StepperProps) => {
  /** One press: the value moved, stated only where it actually moved. */
  const press = (delta: number): void => {
    const next = stepped(props.value, delta, props.min, props.max);
    if (next !== props.value) {
      props.onValue(next);
    }
  };
  return (
    <div
      className={props.shape === 'inline' ? styles['stepperInline'] : styles['stepper']}
      role="group"
      aria-label={props.label}
      data-stepper={props.action}
    >
      <span className={styles['groupLabel']}>{props.label}</span>
      <span className={styles['stepperKeys']}>
        {props.coarse === undefined ? null : (
          <button
            type="button"
            className={styles['stepKey']}
            aria-label={`${props.label} down ${String(props.coarse)}`}
            data-step={String(-props.coarse)}
            disabled={props.value <= props.min}
            onClick={() => {
              press(-(props.coarse ?? 1));
            }}
          >
            -{String(props.coarse)}
          </button>
        )}
        <button
          type="button"
          className={styles['stepKey']}
          aria-label={`${props.label} down`}
          data-step="-1"
          disabled={props.value <= props.min}
          onClick={() => {
            press(-1);
          }}
        >
          <Minus size={14} aria-hidden="true" />
        </button>
        <output className={styles['stepValue']} aria-label={`${props.label} value`}>
          {String(props.value)}
          {props.unit === undefined ? null : <span className={styles['stepUnit']}>{props.unit}</span>}
        </output>
        <button
          type="button"
          className={styles['stepKey']}
          aria-label={`${props.label} up`}
          data-step="1"
          disabled={props.value >= props.max}
          onClick={() => {
            press(1);
          }}
        >
          <Plus size={14} aria-hidden="true" />
        </button>
        {props.coarse === undefined ? null : (
          <button
            type="button"
            className={styles['stepKey']}
            aria-label={`${props.label} up ${String(props.coarse)}`}
            data-step={String(props.coarse)}
            disabled={props.value >= props.max}
            onClick={() => {
              press(props.coarse ?? 1);
            }}
          >
            +{String(props.coarse)}
          </button>
        )}
      </span>
    </div>
  );
};

/** The bar a section starts at, 1-based, derived from the tiling. */
const sectionStartBar = (project: Project, sectionIndex: number): number =>
  project.sections.slice(0, sectionIndex).reduce((total, section) => total + section.bars, 1);

/** A track's name as shown: the stated name, or its identifier. */
const trackLabel = (track: Track): string =>
  `${String(track.index + 1)} ${O.isSome(track.name) ? track.name.value : track.id}`;

/** The tracks a clip kind may stand on, in track order. */
const tracksFor = (project: Project, kind: 'note' | 'drum'): readonly Track[] =>
  [...project.tracks]
    .sort((first, second) => first.index - second.index)
    .filter((track) => (kind === 'drum' ? track.kind === 'drums' : track.kind === 'chip'));

/**
 * What the chord picker holds before its committing press: a chord
 * being assembled, or one of the two states that are not a chord.
 * No chord and continuation are choices beside the grids, never an
 * empty field.
 */
type ChordDraft =
  | {
      readonly kind: 'chord';
      readonly root: PitchClass;
      readonly quality: ChordQuality;
      readonly bass: Option<PitchClass>;
    }
  | { readonly kind: 'no-chord' }
  | { readonly kind: 'continuation' };

/** The plain C triad a picker opens on where a bar states nothing. */
const PLAIN_C: ChordDraft = {
  kind: 'chord',
  root: PITCH_CLASS_CHOICES[0]?.pitchClass ?? 0,
  quality: 'major',
  bass: O.none,
};

/** A draft read from the slot standing, a plain triad where none stands. */
const draftOf = (slot: Option<ChordSlot>): ChordDraft =>
  O.isNone(slot)
    ? PLAIN_C
    : slot.value.kind === 'chord'
      ? {
          kind: 'chord',
          root: slot.value.chord.root,
          quality: slot.value.chord.quality,
          bass: slot.value.chord.bass,
        }
      : slot.value;

/** The domain slot a draft states. */
const slotOf = (draft: ChordDraft): ChordSlot =>
  draft.kind === 'chord'
    ? { kind: 'chord', chord: { root: draft.root, quality: draft.quality, bass: draft.bass } }
    : draft;

/** A draft as the lane would label it: the symbol, N.C., or the dot. */
const draftLabel = (draft: ChordDraft): string => {
  switch (draft.kind) {
    case 'chord':
      return chordSymbolLabel({ root: draft.root, quality: draft.quality, bass: draft.bass });
    case 'no-chord':
      return 'N.C.';
    case 'continuation':
      return '.';
  }
};

/** A chord draft to press grids into: the one standing, or a plain triad. */
const chordDraftOf = (draft: ChordDraft): Extract<ChordDraft, { readonly kind: 'chord' }> =>
  draft.kind === 'chord' ? draft : { kind: 'chord', root: 0, quality: 'major', bass: O.none };

/** What the chord dialog is handed: the bar, the slot pressed, the routes. */
export type ChordDialogProps = {
  readonly project: Project;
  readonly sectionId: Identifier;
  readonly barIndex: number;
  readonly initialTarget: ChordSlotTarget;
  readonly onCommand: DialogCommand;
  readonly onClose: () => void;
  readonly onBar: (delta: number) => void;
};

/**
 * One chord bar, picked: the whole bar or one beat of it, a root of
 * twelve (the flat name read beside the sharp the lane spells),
 * every quality the domain holds, an optional slash bass, no chord,
 * and continuation. One committing press states the one command;
 * an unstated section is stated around the pick. The bars beside
 * this one are a press away, because a progression is written in a
 * run, not a dialog at a time.
 *
 * @param props - The project, the bar, and the routes out.
 * @returns The chord dialog.
 */
export const ChordDialog = (props: ChordDialogProps) => {
  const { project, sectionId, barIndex } = props;
  const section = project.sectionDefinitions.find((candidate) => candidate.id === sectionId);
  const [target, setTarget] = useState<ChordSlotTarget>(props.initialTarget);
  const [draft, setDraft] = useState<ChordDraft>(() =>
    draftOf(chordSlotAt(project, sectionId, barIndex, props.initialTarget)),
  );
  const [picked, setPicked] = useState<'standing' | 'picked'>('standing');
  const refusal = useRefusal();
  /** A press in a grid: the draft, and that it was picked here. */
  const pick = (next: ChordDraft): void => {
    setDraft(next);
    setPicked('picked');
  };
  if (section === undefined) {
    return null;
  }
  const bar = barIndex + 1;
  const beats = project.timeSignature.numerator;
  const chord = chordDraftOf(draft);
  /** Another slot of the bar: the picker restated from what stands there. */
  const chooseTarget = (next: ChordSlotTarget): void => {
    setTarget(next);
    setDraft(draftOf(chordSlotAt(project, sectionId, barIndex, next)));
    setPicked('standing');
    refusal.clear();
  };
  /** What stands at a target, for its segment: a label, or nothing stated. */
  const standingLabel = (wanted: ChordSlotTarget): string => {
    const slot = chordSlotAt(project, sectionId, barIndex, wanted);
    return O.isNone(slot) ? '-' : chordBarText([slot.value]);
  };
  /** The committing press: one command, and back to the arrangement. */
  const set = (): void => {
    const done = refusal.judge(
      outcomeOf(
        props.onCommand,
        setChordSlotCommand(project, sectionId, barIndex, target, slotOf(draft)),
      ),
    );
    if (done === 'accepted') {
      props.onClose();
    }
  };
  /**
   * The bar beside this one. A chord picked here is set on the way,
   * because a progression is written in a run; a bar only looked at
   * states nothing, and a refusal keeps the dialog on this bar.
   */
  const move = (delta: number): void => {
    if (picked === 'standing') {
      props.onBar(delta);
      return;
    }
    const done = refusal.judge(
      outcomeOf(
        props.onCommand,
        setChordSlotCommand(project, sectionId, barIndex, target, slotOf(draft)),
      ),
    );
    if (done === 'accepted') {
      props.onBar(delta);
    }
  };
  return (
    <ShellDialog
      title={`Chord - ${section.name} bar ${String(bar)}`}
      description={`Pick the chord for bar ${String(bar)} of the part ${section.name}, whole or a beat at a time. Every instance follows.`}
      standing="open"
      onStanding={(standing) => {
        if (standing === 'closed') {
          props.onClose();
        }
      }}
    >
      <div className={styles['body']} data-dialog="chord">
        <div className={styles['group']}>
          <span className={styles['groupLabel']}>
            {section.name} / bar {String(bar)}
          </span>
          <div className={styles['segments']} role="group" aria-label="Chord slot">
            <button
              type="button"
              className={styles['segment']}
              data-chord-target="whole-bar"
              aria-pressed={target.kind === 'whole-bar'}
              onClick={() => {
                chooseTarget({ kind: 'whole-bar' });
              }}
            >
              Whole bar
              <span className={styles['segmentValue']}>
                {O.isSome(section.chords)
                  ? chordBarText(section.chords.value[barIndex] ?? [])
                  : 'unstated'}
              </span>
            </button>
            {Array.from({ length: beats }, (_, beat) => (
              <button
                key={beat}
                type="button"
                className={styles['segment']}
                data-chord-target={String(beat)}
                aria-pressed={target.kind === 'beat' && target.beat === beat}
                onClick={() => {
                  chooseTarget({ kind: 'beat', beat });
                }}
              >
                Beat {String(beat + 1)}
                <span className={styles['segmentValue']}>
                  {standingLabel({ kind: 'beat', beat })}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className={styles['preview']}>
          <span className={styles['previewChord']} data-chord-preview="true">
            {draftLabel(draft)}
          </span>
          <span className={styles['previewDetail']}>
            {target.kind === 'whole-bar'
              ? `bar ${String(bar)} whole`
              : `bar ${String(bar)}, beat ${String(target.beat + 1)}`}
            {draft.kind === 'continuation' ? ' / continues what stands before' : ''}
            {draft.kind === 'no-chord' ? ' / no chord' : ''}
          </span>
          <span className={styles['barNav']}>
            <button
              type="button"
              className={styles['key']}
              aria-label="Previous bar"
              data-action="chord-bar-previous"
              onClick={() => {
                move(-1);
              }}
            >
              <ChevronLeft size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles['key']}
              aria-label="Next bar"
              data-action="chord-bar-next"
              onClick={() => {
                move(1);
              }}
            >
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </span>
        </div>

        <div className={styles['segments']} role="group" aria-label="Chord state">
          <button
            type="button"
            className={styles['key']}
            data-chord-state="chord"
            aria-pressed={draft.kind === 'chord'}
            onClick={() => {
              pick(chord);
            }}
          >
            Chord
          </button>
          <button
            type="button"
            className={styles['key']}
            data-chord-state="no-chord"
            aria-pressed={draft.kind === 'no-chord'}
            onClick={() => {
              pick({ kind: 'no-chord' });
            }}
          >
            N.C.
          </button>
          <button
            type="button"
            className={styles['key']}
            data-chord-state="continuation"
            aria-pressed={draft.kind === 'continuation'}
            onClick={() => {
              pick({ kind: 'continuation' });
            }}
          >
            Continue .
          </button>
        </div>

        <div className={styles['group']}>
          <span className={styles['groupLabel']}>Root</span>
          <div className={styles['grid']} role="group" aria-label="Chord root">
            {PITCH_CLASS_CHOICES.map((choice) => (
              <button
                key={choice.pitchClass}
                type="button"
                className={styles['choice']}
                data-chord-root={String(choice.pitchClass)}
                aria-label={
                  O.isSome(choice.alternate)
                    ? `Root ${choice.label}, also ${choice.alternate.value}`
                    : `Root ${choice.label}`
                }
                aria-pressed={draft.kind === 'chord' && draft.root === choice.pitchClass}
                onClick={() => {
                  pick({ ...chord, root: choice.pitchClass });
                }}
              >
                {choice.label}
                {O.isSome(choice.alternate) ? (
                  <span className={styles['alternate']}>{choice.alternate.value}</span>
                ) : null}
              </button>
            ))}
          </div>
        </div>

        <div className={styles['group']}>
          <span className={styles['groupLabel']}>Quality</span>
          <div className={styles['gridWide']} role="group" aria-label="Chord quality">
            {CHORD_QUALITIES.map((choice) => (
              <button
                key={choice.quality}
                type="button"
                className={styles['choice']}
                data-chord-quality={choice.quality}
                aria-pressed={draft.kind === 'chord' && draft.quality === choice.quality}
                onClick={() => {
                  pick({ ...chord, quality: choice.quality });
                }}
              >
                {choice.label}
              </button>
            ))}
          </div>
        </div>

        <div className={styles['group']}>
          <span className={styles['groupLabel']}>Slash bass</span>
          <div className={styles['gridWide']} role="group" aria-label="Slash bass">
            <button
              type="button"
              className={styles['choice']}
              data-chord-bass="none"
              aria-pressed={draft.kind === 'chord' && O.isNone(draft.bass)}
              onClick={() => {
                pick({ ...chord, bass: O.none });
              }}
            >
              None
            </button>
            {PITCH_CLASS_CHOICES.map((choice) => (
              <button
                key={choice.pitchClass}
                type="button"
                className={styles['choice']}
                data-chord-bass={String(choice.pitchClass)}
                aria-label={`Bass ${choice.label}`}
                aria-pressed={
                  draft.kind === 'chord' &&
                  O.isSome(draft.bass) &&
                  draft.bass.value === choice.pitchClass
                }
                onClick={() => {
                  pick({ ...chord, bass: O.some(choice.pitchClass) });
                }}
              >
                /{choice.label}
              </button>
            ))}
          </div>
        </div>

        <Refusal error={refusal.error} />
        <div className={styles['footer']}>
          {O.isNone(section.chords) ? (
            <span className={styles['note']}>
              Setting a chord states this section, the other bars N.C.
            </span>
          ) : (
            <button
              type="button"
              className={styles['danger']}
              data-action="chord-clear-section"
              onClick={() => {
                const command = clearSectionChordsCommand(project, sectionId);
                if (
                  command !== undefined &&
                  refusal.judge(props.onCommand(command)) === 'accepted'
                ) {
                  props.onClose();
                }
              }}
            >
              Clear section chords
            </button>
          )}
          <span className={styles['footerEnd']}>
            <button type="button" className={styles['key']} onClick={props.onClose}>
              Cancel
            </button>
            <button
              type="button"
              className={styles['primary']}
              data-action="chord-set"
              onClick={set}
            >
              Set {draftLabel(draft)}
            </button>
          </span>
        </div>
      </div>
    </ShellDialog>
  );
};

/** What the section dialog is handed: the section, and the routes onward. */
export type SectionDialogProps = {
  readonly project: Project;
  readonly sectionIndex: number;
  readonly onCommand: DialogCommand;
  readonly onClose: () => void;
  readonly onOpenSection: (sectionIndex: number) => void;
  readonly onOpenChord: (sectionIndex: number, barIndex: number) => void;
};

/**
 * One section marker: its name (the one text value), its bars
 * stepped, a section inserted before or after it, its deletion, and
 * its chord bars as presses into the picker. Save is one command and
 * one undo step. A section is a reusable part (ADR 0028), so the
 * dialog says plainly that an edit changes every appearance, and a
 * shrink past a placement is the domain's refusal, shown here.
 *
 * @param props - The project, the section, and the routes out.
 * @returns The section dialog.
 */
export const SectionDialog = (props: SectionDialogProps) => {
  const { project, sectionIndex } = props;
  const section = project.sections[sectionIndex];
  const [name, setName] = useState(section?.name ?? '');
  const [bars, setBars] = useState<number>(section?.bars ?? 4);
  const refusal = useRefusal();
  if (section === undefined) {
    return null;
  }
  const start = sectionStartBar(project, sectionIndex);
  /** Save: name and bars in one command, back to the arrangement. */
  const save = (): void => {
    const done = refusal.judge(
      outcomeOf(props.onCommand, sectionEditCommand(project, sectionIndex, name, bars)),
    );
    if (done === 'accepted') {
      props.onClose();
    }
  };
  /** A fresh section at a position, opened where it landed. */
  const insert = (at: number): void => {
    if (refusal.judge(props.onCommand(addSectionCommand(project, O.some(at)))) === 'accepted') {
      props.onOpenSection(at);
    }
  };
  return (
    <ShellDialog
      title={`Section - ${section.name}`}
      description={`Edit the section ${section.name}, bars ${String(start)} to ${String(start + section.bars - 1)}.`}
      standing="open"
      onStanding={(standing) => {
        if (standing === 'closed') {
          props.onClose();
        }
      }}
    >
      <div className={styles['body']} data-dialog="section">
        <p className={styles['facts']}>
          Bars {String(start)}-{String(start + section.bars - 1)} / {String(section.bars)} bars /{' '}
          {O.isSome(section.chords) ? 'chords stated' : 'no chords stated'}
        </p>
        <div className={styles['row']}>
          <label className={styles['field']}>
            Name
            <input
              className={styles['input']}
              data-field="section-name"
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  save();
                }
              }}
            />
          </label>
          <Stepper
            label="Bars"
            action="section-bars"
            value={bars}
            min={1}
            max={64}
            onValue={setBars}
          />
          <div className={styles['segments']} role="group" aria-label="Common section lengths">
            {[2, 4, 8, 16].map((common) => (
              <button
                key={common}
                type="button"
                className={styles['key']}
                data-section-bars={String(common)}
                aria-pressed={bars === common}
                onClick={() => {
                  setBars(common);
                }}
              >
                {String(common)}
              </button>
            ))}
          </div>
        </div>
        <p className={styles['note']}>
          A reusable part: editing it changes every appearance, and inserting or deleting
          shifts what follows. Shrinking it past a block is refused.
        </p>

        <div className={styles['group']}>
          <span className={styles['groupLabel']}>Chords</span>
          <div className={styles['barChips']}>
            {Array.from({ length: section.bars }, (_, barIndex) => (
              <button
                key={barIndex}
                type="button"
                className={styles['segment']}
                data-section-chord-bar={String(barIndex)}
                aria-label={`Chord for bar ${String(start + barIndex)}`}
                onClick={() => {
                  props.onOpenChord(sectionIndex, barIndex);
                }}
              >
                {String(start + barIndex)}
                <span className={styles['segmentValue']}>
                  {O.isSome(section.chords)
                    ? chordBarText(section.chords.value[barIndex] ?? [])
                    : '-'}
                </span>
              </button>
            ))}
          </div>
        </div>

        <Refusal error={refusal.error} />
        <div className={styles['footer']}>
          <button
            type="button"
            className={styles['key']}
            data-action="section-insert-before"
            onClick={() => {
              insert(sectionIndex);
            }}
          >
            Insert before
          </button>
          <button
            type="button"
            className={styles['key']}
            data-action="section-insert-after"
            onClick={() => {
              insert(sectionIndex + 1);
            }}
          >
            Insert after
          </button>
          <button
            type="button"
            className={styles['danger']}
            data-action="section-delete"
            onClick={() => {
              const done = refusal.judge(
                props.onCommand({ kind: 'remove-section', sectionIndex }),
              );
              if (done === 'accepted') {
                props.onClose();
              }
            }}
          >
            Delete section
          </button>
          <span className={styles['footerEnd']}>
            <button type="button" className={styles['key']} onClick={props.onClose}>
              Cancel
            </button>
            <button
              type="button"
              className={styles['primary']}
              data-action="section-save"
              onClick={save}
            >
              Save section
            </button>
          </span>
        </div>
      </div>
    </ShellDialog>
  );
};

/** What the clip dialog is handed: the clip, and where its presses lead. */
export type ClipDialogProps = {
  readonly project: Project;
  readonly clip: Clip;
  readonly onCommand: DialogCommand;
  readonly onClose: () => void;
  readonly onOpenClip: (clip: string) => void;
  readonly onEdit: () => void;
  readonly onPlace: () => void;
};

/**
 * One clip whole: what it is and what uses it, its name, a copy as
 * the variation to edit next, deletion refused by its uses, and the
 * way into its editor or onto the timeline. Its bars are edited in
 * the editor that shows the music a shrink would cut, not here.
 *
 * @param props - The project, the clip, and the routes out.
 * @returns The clip dialog.
 */
export const ClipDialog = (props: ClipDialogProps) => {
  const { project, clip } = props;
  const [name, setName] = useState<string>(clip.id);
  const refusal = useRefusal();
  const use = clipUse(project, clip.id);
  /** The rename, references following in the domain, or its refusal. */
  const rename = (): void => {
    if (name === clip.id) {
      props.onClose();
      return;
    }
    const done = refusal.judge(outcomeOf(props.onCommand, renameClipCommand(clip, name)));
    if (done === 'accepted') {
      props.onClose();
    }
  };
  return (
    <ShellDialog
      title={`Clip - ${clip.id}`}
      description={`Rename, duplicate, place, edit, or delete the clip ${clip.id}.`}
      standing="open"
      onStanding={(standing) => {
        if (standing === 'closed') {
          props.onClose();
        }
      }}
    >
      <div className={styles['body']} data-dialog="clip">
        <p className={styles['facts']}>
          {clip.kind === 'drum' ? 'Drum pattern' : 'Note clip'} / {String(clip.bars)} bar
          {clip.bars === 1 ? '' : 's'} / {String(use.placements)} placement
          {use.placements === 1 ? '' : 's'} / {String(use.scenes)} scene
          {use.scenes === 1 ? '' : 's'}
        </p>
        <div className={styles['row']}>
          <label className={styles['field']}>
            Name
            <input
              className={styles['input']}
              data-field="clip-name"
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  rename();
                }
              }}
            />
          </label>
          <button
            type="button"
            className={styles['key']}
            data-action="clip-rename"
            disabled={name === clip.id}
            onClick={rename}
          >
            Rename
          </button>
        </div>
        <p className={styles['note']}>
          A clip name is its identifier: lowercase letters, digits, and hyphens. Placements and
          scenes follow a rename.
        </p>
        <Refusal error={refusal.error} />
        <div className={styles['footer']}>
          <button
            type="button"
            className={styles['key']}
            data-action="clip-duplicate"
            onClick={() => {
              const command = duplicateClipCommand(project, clip);
              if (
                refusal.judge(props.onCommand(command)) === 'accepted' &&
                command.kind === 'add-clip'
              ) {
                props.onOpenClip(command.clip.id);
              }
            }}
          >
            Duplicate
          </button>
          <button
            type="button"
            className={styles['danger']}
            data-action="clip-delete"
            onClick={() => {
              const done = refusal.judge(
                outcomeOf(props.onCommand, removeClipCommand(project, clip)),
              );
              if (done === 'accepted') {
                props.onClose();
              }
            }}
          >
            Delete clip
          </button>
          <span className={styles['footerEnd']}>
            <button
              type="button"
              className={styles['key']}
              data-action="clip-place"
              onClick={props.onPlace}
            >
              Place in a section
            </button>
            <button
              type="button"
              className={styles['primary']}
              data-action="clip-edit"
              onClick={props.onEdit}
            >
              {clip.kind === 'drum' ? 'Edit pattern' : 'Edit notes'}
            </button>
          </span>
        </div>
      </div>
    </ShellDialog>
  );
};

/**
 * What a new-clip dialog asks the studio to make: the kind, a name or
 * none, the bars, the track its editor is heard through (a new clip
 * is never placed for you), and whether its editor opens on it.
 */
export type NewClipRequest = {
  readonly kind: 'note' | 'drum';
  readonly name: string;
  readonly bars: number;
  readonly track: Option<TrackIndex>;
  readonly opening: 'open-editor' | 'stay';
};

/** What the new-clip dialog is handed: the song, the kind, the routes. */
export type NewClipDialogProps = {
  readonly project: Project;
  readonly kind: 'note' | 'drum';
  readonly onClose: () => void;
  readonly onCreate: (request: NewClipRequest) => CommandOutcome;
};

/**
 * A new clip, described before it exists: name, bars stepped or
 * picked, the track it is heard through, and whether the editor opens.
 * It stands unplaced; a section is where clips are placed.
 * The old gesture guessed two bars, a generated name, and the first
 * track with room; every one of those is a choice here, with the old
 * guess as the standing answer.
 *
 * @param props - The project, the clip kind, and the routes out.
 * @returns The new-clip dialog.
 */
export const NewClipDialog = (props: NewClipDialogProps) => {
  const tracks = tracksFor(props.project, props.kind);
  const [name, setName] = useState('');
  const [bars, setBars] = useState(2);
  const [track, setTrack] = useState<string>(
    tracks[0] === undefined ? 'unplaced' : String(tracks[0].index),
  );
  const [opening, setOpening] = useState<'open-editor' | 'stay'>('open-editor');
  const refusal = useRefusal();
  const what = props.kind === 'drum' ? 'drum pattern' : 'note clip';
  /** Create: the studio states the commands and counts the undo steps. */
  const create = (): void => {
    const chosen = tracks.find((candidate) => String(candidate.index) === track);
    refusal.judge(
      props.onCreate({
        kind: props.kind,
        name,
        bars,
        track: chosen === undefined ? O.none : O.some(chosen.index),
        opening,
      }),
    );
  };
  return (
    <ShellDialog
      title={`New ${what}`}
      description={`Name a new ${what}, pick its bars and track, and create it.`}
      standing="open"
      onStanding={(standing) => {
        if (standing === 'closed') {
          props.onClose();
        }
      }}
    >
      <div className={styles['body']} data-dialog="new-clip">
        <div className={styles['row']}>
          <label className={styles['field']}>
            Name
            <input
              className={styles['input']}
              data-field="new-clip-name"
              type="text"
              value={name}
              placeholder={props.kind === 'drum' ? 'drums-1' : 'clip-1'}
              onChange={(event) => {
                setName(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  create();
                }
              }}
            />
          </label>
          <Stepper
            label="Bars"
            action="new-clip-bars"
            value={bars}
            min={1}
            max={MAX_CLIP_BARS}
            onValue={setBars}
          />
          <div className={styles['segments']} role="group" aria-label="Common clip lengths">
            {[1, 2, 4, 8, 16].map((common) => (
              <button
                key={common}
                type="button"
                className={styles['key']}
                data-new-clip-bars={String(common)}
                aria-pressed={bars === common}
                onClick={() => {
                  setBars(common);
                }}
              >
                {String(common)}
              </button>
            ))}
          </div>
        </div>
        <div className={styles['row']}>
          <label className={styles['field']}>
            Hear through
            <select
              className={styles['select']}
              data-field="new-clip-track"
              value={track}
              onChange={(event) => {
                setTrack(event.currentTarget.value);
              }}
            >
              {tracks.map((candidate) => (
                <option key={candidate.id} value={candidate.index}>
                  {trackLabel(candidate)}
                </option>
              ))}
              <option value="unplaced">First fitting track</option>
            </select>
          </label>
          <label className={styles['check']}>
            <input
              type="checkbox"
              data-field="new-clip-open"
              checked={opening === 'open-editor'}
              onChange={(event) => {
                setOpening(event.currentTarget.checked ? 'open-editor' : 'stay');
              }}
            />
            Open editor
          </label>
        </div>
        <p className={styles['note']}>
          No name takes the first fresh one. A new clip stands unplaced: clips hold no sound
          and no place until a section places one. The track above only states what its editor
          is heard through.
        </p>
        <Refusal error={refusal.error} />
        <div className={styles['footer']}>
          <span className={styles['footerEnd']}>
            <button type="button" className={styles['key']} onClick={props.onClose}>
              Cancel
            </button>
            <button
              type="button"
              className={styles['primary']}
              data-action="new-clip-create"
              onClick={create}
            >
              Create {what}
            </button>
          </span>
        </div>
      </div>
    </ShellDialog>
  );
};

/** What the block dialog is handed: the placement, and its editor route. */
export type BlockDialogProps = {
  readonly project: Project;
  readonly placement: Placement;
  readonly onCommand: DialogCommand;
  readonly onClose: () => void;
  readonly onEdit: () => void;
};

/**
 * One block on the timeline, without a drag: its track, its start
 * and its played length stepped by whole bars, a copy where it ends,
 * and its deletion. Dragging stays the fine gesture - a block may
 * start at any tick, and stepping bars keeps the place inside the
 * bar it already stands at rather than quantizing it. Each press is
 * its own command and the dialog stays, restated from the project,
 * so a refusal is read beside the block that earned it.
 *
 * @param props - The project, the placement, and the routes out.
 * @returns The block dialog.
 */
export const BlockDialog = (props: BlockDialogProps) => {
  const { project, placement } = props;
  const refusal = useRefusal();
  const clip = project.clips.find((candidate) => candidate.id === placement.clip);
  const bar = barTicks(project.timeSignature);
  const startBar = Math.floor(placement.start / bar) + 1;
  const lengthText =
    placement.length % bar === 0
      ? `${String(placement.length / bar)} bar${placement.length === bar ? '' : 's'}`
      : `${String(placement.length)} ticks`;
  return (
    <ShellDialog
      title={`Block - ${placement.clip}`}
      description={`Move, resize, duplicate, edit, or delete the ${placement.clip} block at bar ${String(startBar)}.`}
      standing="open"
      onStanding={(standing) => {
        if (standing === 'closed') {
          props.onClose();
        }
      }}
    >
      <div className={styles['body']} data-dialog="block">
        <p className={styles['facts']}>
          Bar {String(startBar)}
          {placement.start % bar === 0 ? '' : ` + ${String(placement.start % bar)} ticks`} /{' '}
          {lengthText}
          {placement.offset === 0 ? '' : ` / from tick ${String(placement.offset)} of the clip`}
          {clip === undefined ? '' : ` / clip ${String(clip.bars)} bars`}
        </p>
        <div className={styles['row']}>
          <label className={styles['field']}>
            Track
            <select
              className={styles['select']}
              data-field="block-track"
              value={placement.track}
              onChange={(event) => {
                const chosen = tracksFor(project, clip?.kind ?? 'note').find(
                  (candidate) => String(candidate.index) === event.currentTarget.value,
                );
                if (chosen !== undefined) {
                  refusal.judge(
                    props.onCommand({
                      kind: 'move-placement',
                      placement: placement.id,
                      track: chosen.index,
                      start: placement.start,
                    }),
                  );
                }
              }}
            >
              {tracksFor(project, clip?.kind ?? 'note').map((candidate) => (
                <option key={candidate.id} value={candidate.index}>
                  {trackLabel(candidate)}
                </option>
              ))}
            </select>
          </label>
          <div className={styles['group']}>
            <span className={styles['groupLabel']}>Start</span>
            <div className={styles['segments']} role="group" aria-label="Move the block by bars">
              <button
                type="button"
                className={styles['key']}
                data-action="block-earlier"
                onClick={() => {
                  refusal.judge(
                    outcomeOf(props.onCommand, placementBarMoveCommand(project, placement, -1)),
                  );
                }}
              >
                -1 bar
              </button>
              <button
                type="button"
                className={styles['key']}
                data-action="block-later"
                onClick={() => {
                  refusal.judge(
                    outcomeOf(props.onCommand, placementBarMoveCommand(project, placement, 1)),
                  );
                }}
              >
                +1 bar
              </button>
            </div>
          </div>
          <div className={styles['group']}>
            <span className={styles['groupLabel']}>Length</span>
            <div className={styles['segments']} role="group" aria-label="Resize the block by bars">
              <button
                type="button"
                className={styles['key']}
                data-action="block-shorter"
                onClick={() => {
                  refusal.judge(
                    outcomeOf(
                      props.onCommand,
                      placementLengthBarCommand(project, placement, -1),
                    ),
                  );
                }}
              >
                -1 bar
              </button>
              <button
                type="button"
                className={styles['key']}
                data-action="block-longer"
                onClick={() => {
                  refusal.judge(
                    outcomeOf(props.onCommand, placementLengthBarCommand(project, placement, 1)),
                  );
                }}
              >
                +1 bar
              </button>
            </div>
          </div>
        </div>
        <Refusal error={refusal.error} />
        <div className={styles['footer']}>
          <button
            type="button"
            className={styles['key']}
            data-action="block-duplicate"
            onClick={() => {
              refusal.judge(
                props.onCommand(
                  duplicatePlacementAfterCommand(
                    placement,
                    freshIdentifier(project, placement.clip),
                  ),
                ),
              );
            }}
          >
            Duplicate after
          </button>
          <button
            type="button"
            className={styles['danger']}
            data-action="block-delete"
            onClick={() => {
              const done = refusal.judge(
                props.onCommand({ kind: 'remove-placement', placement: placement.id }),
              );
              if (done === 'accepted') {
                props.onClose();
              }
            }}
          >
            Delete block
          </button>
          <span className={styles['footerEnd']}>
            <button type="button" className={styles['key']} onClick={props.onClose}>
              Done
            </button>
            <button
              type="button"
              className={styles['primary']}
              data-action="block-edit"
              onClick={props.onEdit}
            >
              {clip?.kind === 'drum' ? 'Edit pattern' : 'Edit notes'}
            </button>
          </span>
        </div>
      </div>
    </ShellDialog>
  );
};
