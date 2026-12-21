import { createEmptyProject, createProject } from '@kvadrat/domain/project';
import { decodeBinaryProject } from '@kvadrat/project-format/binary-decode';
import { encodeBinaryProject } from '@kvadrat/project-format/binary-encode';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { parseCliRequest, planFileRequest, SHIPPED_FACTORY_CATALOG } from '../src/cli.ts';

/** The value of a result a test states must succeed, or a loud failure. */
const rightOf = <Left, Right>(result: Either<Left, Right>): Right => {
  if (E.isLeft(result)) {
    throw new Error(`Expected success, got ${JSON.stringify(result.left)}`);
  }
  return result.right;
};

/** A binary project whose one section states Am, F, C, G and nothing else. */
const chorded = (): Uint8Array => {
  const base = rightOf(createEmptyProject('Draft Song'));
  /** One chord bar. */
  const bar = (root: 0 | 5 | 7 | 9, quality: 'major' | 'm') => [
    { kind: 'chord' as const, chord: { root, quality, bass: O.none } },
  ];
  return rightOf(
    encodeBinaryProject(
      rightOf(
        createProject({
          ...base,
          sectionDefinitions: base.sectionDefinitions.map((section) => ({
            ...section,
            chords: O.some([bar(9, 'm'), bar(5, 'major'), bar(0, 'major'), bar(7, 'major')]),
          })),
        }),
      ),
    ),
  );
};

/** One draft invocation planned whole, from raw arguments. */
const plan = (args: readonly string[], bytes: Uint8Array) => {
  const request = rightOf(parseCliRequest(args));
  if (request.kind !== 'draft') {
    throw new Error('not a draft request');
  }
  return planFileRequest(SHIPPED_FACTORY_CATALOG, request, bytes);
};

describe('kvadrat draft', () => {
  it('drafts the whole band into a validated binary project, deterministically', () => {
    const args = ['draft', '--section=section-1', '--style=chiptune', 'song.kvadrat', 'out.kvadrat'];
    const first = plan(args, chorded());
    const second = plan(args, chorded());
    expect(first).toEqual(second);
    if (first.kind !== 'write') {
      throw new Error(`expected a write, got ${JSON.stringify(first)}`);
    }
    const project = rightOf(decodeBinaryProject(first.bytes));
    expect(project.clips).toHaveLength(4);
    expect(project.sectionDefinitions[0]?.placements).toHaveLength(4);
  });

  it('states parts and refuses an occupied track without --replace, writing nothing', () => {
    const drafted = plan(
      ['draft', '--section=section-1', '--parts=bass,drums', 'a', 'b'],
      chorded(),
    );
    if (drafted.kind !== 'write') {
      throw new Error('expected a write');
    }
    expect(rightOf(decodeBinaryProject(drafted.bytes)).clips).toHaveLength(2);
    const again = plan(['draft', '--section=section-1', 'a', 'b'], drafted.bytes);
    expect(again.kind).toBe('finish');
    expect(again.kind === 'finish' ? again.code : 0).toBe(1);
    expect(again.kind === 'finish' ? again.stderr : '').toContain('--replace');
    const replaced = plan(['draft', '--section=section-1', '--replace', 'a', 'b'], drafted.bytes);
    expect(replaced.kind).toBe('write');
  });

  it('unknown styles, parts, options, and a missing section are usage errors', () => {
    expect(E.isLeft(parseCliRequest(['draft', '--section=section-1', '--style=metal', 'a', 'b']))).toBe(true);
    expect(E.isLeft(parseCliRequest(['draft', '--section=section-1', '--parts=lead', 'a', 'b']))).toBe(true);
    expect(E.isLeft(parseCliRequest(['draft', '--section=section-1', '--seed=1', 'a', 'b']))).toBe(true);
    expect(E.isLeft(parseCliRequest(['draft', 'a', 'b']))).toBe(true);
    expect(E.isLeft(parseCliRequest(['draft', '--section=a', '--section=b', 'a', 'b']))).toBe(true);
  });

  it('a section without chords is refused by name, exit 1', () => {
    const empty = rightOf(encodeBinaryProject(rightOf(createEmptyProject('Empty'))));
    const refused = plan(['draft', '--section=section-1', 'a', 'b'], empty);
    expect(refused.kind === 'finish' ? refused.stderr : '').toContain('no chords');
  });
});
