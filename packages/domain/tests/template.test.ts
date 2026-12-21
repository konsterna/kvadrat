import { applyCommand } from '../src/commands.ts';
import type { DomainError } from '../src/errors.ts';
import { chordPitchClasses, resolveChordLane } from '../src/harmony.ts';
import type { Project } from '../src/project.ts';
import { createEmptyProject, createProject } from '../src/project.ts';
import { STRUCTURE_TEMPLATES, templateProjectData } from '../src/template.ts';
import { barCount, durationOf, id, tickOf, trackIndex } from './project-fixtures.ts';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

/** The value of a result a test states must succeed, or a loud failure. */
const rightOf = <Left, Right>(result: Either<Left, Right>): Right => {
  if (E.isLeft(result)) {
    throw new Error(`Expected success, got ${JSON.stringify(result.left)}`);
  }
  return result.right;
};

/** The error of a result a test states must fail, or a loud failure. */
const leftOf = (result: Either<DomainError, Project>): DomainError => {
  if (E.isRight(result)) {
    throw new Error('Expected a refusal, got a project');
  }
  return result.left;
};

/** A fresh project, the state a template is first asked of. */
const fresh = (): Project => rightOf(createEmptyProject('Template Song'));

/** One section's stated chord bars, or none where it states none. */
const chordBarsOf = (project: Project, sectionId: string) => {
  const section = project.sectionDefinitions.find((candidate) => candidate.id === sectionId);
  return section !== undefined && O.isSome(section.chords) ? section.chords.value : [];
};

/** A fresh project holding one unplaced one-bar note clip. */
const withClip = (base: Project): Project =>
  rightOf(
    createProject({
      ...base,
      clips: [{ kind: 'note', id: id('lead-a'), bars: barCount(1), notes: [] }],
    }),
  );

describe('structure templates', () => {
  it('states three named templates in canonical order', () => {
    expect(STRUCTURE_TEMPLATES).toEqual(['pop-form', 'aaba', 'technopop-form']);
  });

  it('builds the pop form as reusable parts and a sequence, no copies', () => {
    const project = rightOf(
      applyCommand(fresh(), {
        kind: 'apply-structure-template',
        template: { template: 'pop-form', harmony: 'empty' },
      }),
    );
    expect(project.sectionDefinitions.map((section) => section.name)).toEqual([
      'Intro',
      'Verse',
      'Pre-chorus',
      'Chorus',
      'Bridge',
    ]);
    expect(project.sequence.map((instance) => instance.section)).toEqual([
      'intro',
      'verse',
      'pre-chorus',
      'chorus',
      'verse',
      'pre-chorus',
      'chorus',
      'bridge',
      'chorus',
      'chorus',
    ]);
    // One chorus definition, four appearances: reuse, never copies.
    expect(
      project.sectionDefinitions.filter((section) => section.id === 'chorus'),
    ).toHaveLength(1);
    expect(project.sections.reduce((total, section) => total + section.bars, 0)).toBe(68);
    // The dropped chorus is the chorus with the band's rhythm dropped,
    // expressed as silences on that one instance, not a new part.
    const dropped = project.sequence[8];
    expect(dropped?.section).toBe('chorus');
    expect(dropped?.name).toEqual(O.some('Dropped chorus'));
    expect(dropped?.silencedTracks).toEqual([2, 3, 7]);
    expect(project.sequence[9]?.name).toEqual(O.some('Final chorus'));
    // Nothing musical was invented: no clips, no placements, no chords.
    expect(project.clips).toHaveLength(0);
    expect(project.sectionDefinitions.every((section) => section.placements.length === 0)).toBe(true);
    expect(project.sectionDefinitions.every((section) => O.isNone(section.chords))).toBe(true);
  });

  it('suggests chords from the stated key, one whole-bar slot per bar', () => {
    const base = fresh();
    const keyed = rightOf(
      createProject({ ...base, key: O.some({ root: 7, mode: 'major' as const }) }),
    );
    const project = rightOf(
      applyCommand(keyed, {
        kind: 'apply-structure-template',
        template: { template: 'pop-form', harmony: 'suggested' },
      }),
    );
    // G major: I V vi IV per four bars, twice over the eight bars.
    expect(
      chordBarsOf(project, 'verse').map((bar) => (bar[0]?.kind === 'chord' ? bar[0].chord.root : -1)),
    ).toEqual([7, 2, 4, 0, 7, 2, 4, 0]);
    expect(
      chordBarsOf(project, 'verse').map((bar) => (bar[0]?.kind === 'chord' ? bar[0].chord.quality : '')),
    ).toEqual(['major', 'major', 'm', 'major', 'major', 'major', 'm', 'major']);
    // Every stated bar states exactly one slot, and the lane is sound.
    expect(
      project.sectionDefinitions.every((section) =>
        O.isNone(section.chords)
          ? false
          : section.chords.value.length === section.bars &&
            section.chords.value.every((bar) => bar.length === 1),
      ),
    ).toBe(true);
  });

  it('suggests minor chords in a minor key', () => {
    const base = fresh();
    const keyed = rightOf(
      createProject({ ...base, key: O.some({ root: 9, mode: 'minor' as const }) }),
    );
    const project = rightOf(
      applyCommand(keyed, {
        kind: 'apply-structure-template',
        template: { template: 'aaba', harmony: 'suggested' },
      }),
    );
    // A minor: i, V7, VI, iv over the first four bars of the A part -
    // the fifth degree stated as the dominant seventh minor leans on.
    expect(
      chordBarsOf(project, 'part-a')
        .slice(0, 4)
        .map((bar) => (bar[0]?.kind === 'chord' ? [bar[0].chord.root, bar[0].chord.quality] : [])),
    ).toEqual([
      [9, 'm'],
      [4, '7'],
      [5, 'major'],
      [2, 'm'],
    ]);
    expect(project.sequence.map((instance) => instance.section)).toEqual([
      'part-a',
      'part-a',
      'part-b',
      'part-a',
    ]);
  });

  it('builds the technopop form reusing its intro as the outro', () => {
    const project = rightOf(
      applyCommand(fresh(), {
        kind: 'apply-structure-template',
        template: { template: 'technopop-form', harmony: 'empty' },
      }),
    );
    expect(project.sequence.map((instance) => instance.section)).toEqual([
      'intro',
      'verse',
      'chorus',
      'verse',
      'chorus',
      'breakdown',
      'chorus',
      'intro',
    ]);
    expect(project.sequence[7]?.name).toEqual(O.some('Outro'));
  });

  it('is deterministic: the same project and request give the same song', () => {
    const ask = {
      kind: 'apply-structure-template',
      template: { template: 'pop-form', harmony: 'suggested' },
    } as const;
    expect(applyCommand(fresh(), ask)).toEqual(applyCommand(fresh(), ask));
  });

  it('refuses by name where a part already holds a placement, changing nothing', () => {
    const clipful = withClip(fresh());
    const placed = rightOf(
      createProject({
        ...clipful,
        sectionDefinitions: clipful.sectionDefinitions.map((section) => ({
          ...section,
          placements: [
            {
              id: id('block-1'),
              track: trackIndex(0),
              clip: id('lead-a'),
              start: tickOf(0),
              offset: tickOf(0),
              length: durationOf(1920),
            },
          ],
        })),
      }),
    );
    const refused = applyCommand(placed, {
      kind: 'apply-structure-template',
      template: { template: 'aaba', harmony: 'empty' },
    });
    expect(leftOf(refused)).toEqual({ kind: 'template-would-discard', section: 'section-1' });
    // And the pure reading agrees, before any command is applied.
    expect(
      E.isLeft(
        templateProjectData(placed, { template: 'aaba', harmony: 'empty' }),
      ),
    ).toBe(true);
  });

  it('keeps clips, scenes, and tracks untouched: only the arrangement is replaced', () => {
    const base = fresh();
    const project = rightOf(
      applyCommand(withClip(base), {
        kind: 'apply-structure-template',
        template: { template: 'aaba', harmony: 'empty' },
      }),
    );
    expect(project.clips.map((clip) => clip.id)).toEqual(['lead-a']);
    expect(project.tracks).toEqual(base.tracks);
  });
});

describe('the resolved chord lane', () => {
  it('resolves continuations and no-chord beats to one state per beat', () => {
    const lane = resolveChordLane({ numerator: 4, denominator: 4 }, [
      [{ kind: 'chord', chord: { root: 0, quality: 'major', bass: O.none } }],
      [
        { kind: 'chord', chord: { root: 5, quality: 'major', bass: O.none } },
        { kind: 'continuation' },
        { kind: 'no-chord' },
        { kind: 'continuation' },
      ],
    ]);
    expect(lane.map((state) => (O.isSome(state) ? state.value.root : -1))).toEqual([
      0, 0, 0, 0, 5, 5, -1, -1,
    ]);
  });

  it('states chord pitch classes from the root, slash bass included', () => {
    expect(chordPitchClasses({ root: 0, quality: 'major', bass: O.none })).toEqual([0, 4, 7]);
    expect(chordPitchClasses({ root: 9, quality: 'm7', bass: O.some(5) })).toEqual([
      9, 0, 4, 7, 5,
    ]);
  });
});
