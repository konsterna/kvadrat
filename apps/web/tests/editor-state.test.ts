import type { Command } from '@kvadrat/domain/commands';
import { parseSwing, parseTempo } from '@kvadrat/domain/primitives';
import { createEmptyProject } from '@kvadrat/domain/project';
import * as fc from 'fast-check';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import type { EditorState } from '../src/state/editor-state';
import {
  canRedo,
  canUndo,
  dispatchCommand,
  editorStateOf,
  freshIdentifier,
  HISTORY_LIMIT,
  redo,
  renderDomainError,
  undo,
} from '../src/state/editor-state';

/** Unwraps a fixture that must succeed, failing the test by name. */
const unwrap = <L, R>(either: Either<L, R>): R => {
  if (E.isLeft(either)) {
    throw new Error(JSON.stringify(either.left));
  }
  return either.right;
};

/** A fresh editor over an empty song. */
const fresh = (): EditorState => editorStateOf(unwrap(createEmptyProject('Test')));

/** A tempo command from a legal tempo. */
const tempo = (value: number): Command => ({ kind: 'set-tempo', tempo: unwrap(parseTempo(value)) });

describe('editor state', () => {
  it('dispatches, undoes, redoes, and discards redo on a new command', () => {
    const start = fresh();
    const edited = unwrap(dispatchCommand(start, tempo(140)));
    expect(edited.project.tempo).toBe(140);
    expect(canUndo(edited)).toBe(true);
    const undone = undo(edited);
    expect(undone.project).toBe(start.project);
    expect(canRedo(undone)).toBe(true);
    expect(redo(undone).project).toBe(edited.project);
    const branched = unwrap(dispatchCommand(undone, tempo(90)));
    expect(canRedo(branched)).toBe(false);
    expect(undo(start)).toBe(start);
    expect(redo(start)).toBe(start);
  });

  it('refuses a command as data with a readable message, state untouched', () => {
    const start = fresh();
    const refused = dispatchCommand(start, { kind: 'set-title', title: '' });
    expect(E.isLeft(refused)).toBe(true);
    if (E.isLeft(refused)) {
      expect(refused.left.error.kind).toBe('empty');
      expect(refused.left.message).toContain('title');
    }
    expect(start.project.title).toBe('Test');
    expect(renderDomainError({ kind: 'placements-overlap', track: 0, first: 'a', second: 'b' }))
      .toContain('overlap');
  });

  it('bounds history and loading a project resets it', () => {
    const many = Array.from({ length: HISTORY_LIMIT + 20 }, (_, index) => index).reduce(
      (state, index) => unwrap(dispatchCommand(state, tempo(60 + (index % 100)))),
      fresh(),
    );
    expect(many.past.length).toBe(HISTORY_LIMIT);
    const loaded = editorStateOf(many.project);
    expect(canUndo(loaded)).toBe(false);
    expect(canRedo(loaded)).toBe(false);
  });

  it('mints identifiers no clip, placement, or track already uses', () => {
    const project = fresh().project;
    expect(freshIdentifier(project, 'lead')).not.toBe('lead');
    expect(freshIdentifier(project, 'placement')).toBe('placement-1');
  });

  it(
    'undo and redo walk accepted command sequences exactly (stateful)',
    () => {
      void fc.assert(
        fc.property(
          fc.array(
            fc.oneof(
              fc.integer({ min: 40, max: 240 }).map((value) => tempo(value)),
              fc.integer({ min: 0, max: 100 }).map(
                (value): Command => ({ kind: 'set-swing', swing: unwrap(parseSwing(value)) }),
              ),
              fc.constant<Command>({ kind: 'set-title', title: '' }),
            ),
            { minLength: 1, maxLength: 30 },
          ),
          (commands) => {
            const walked = commands.reduce(
              (acc, command) => {
                const next = dispatchCommand(acc.state, command);
                return E.isLeft(next)
                  ? acc
                  : { state: next.right, snapshots: [...acc.snapshots, next.right.project] };
              },
              { state: fresh(), snapshots: [fresh().project] },
            );
            const undoneAll = walked.snapshots.reduce((state) => undo(state), walked.state);
            expect(undoneAll.project.title).toBe('Test');
            expect(canUndo(undoneAll)).toBe(false);
            const redoneAll = walked.snapshots.reduce((state) => redo(state), undoneAll);
            expect(redoneAll.project).toBe(walked.state.project);
          },
        ),
        { seed: 20261220, numRuns: 60 },
      );
    },
    30000,
  );
});
