import * as E from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import { applyCommand } from '../src/commands.ts';
import type { DrumPatternId } from '../src/drum-patterns.ts';
import { DRUM_PATTERNS } from '../src/drum-patterns.ts';
import type { Clip, Project } from '../src/project.ts';
import { emptyData, id, placementOf, projectOf, unwrap } from './project-fixtures.ts';

/** One pattern added to a fresh project, failing loudly on refusal. */
const added = (pattern: DrumPatternId, clip = pattern, project: Project = projectOf(emptyData())): Project =>
  unwrap(applyCommand(project, { kind: 'add-drum-pattern', pattern: { pattern, clip: id(clip) } }));

/** The one clip a pattern added, failing loudly when absent. */
const clipOf = (project: Project, clip: string): Clip => {
  const found = project.clips.find((candidate) => candidate.id === clip);
  if (found === undefined) {
    throw new Error(`no clip ${clip}`);
  }
  return found;
};

/** The starts of one sound in a drum clip, in stated order. */
const startsOf = (clip: Clip, sound: string): readonly number[] =>
  clip.kind === 'drum' ? clip.hits.filter((hit) => hit.sound === sound).map((hit) => hit.start) : [];

describe('drum pattern library', () => {
  it('states seven named patterns, grooves of one bar and fills of one and two', () => {
    expect(DRUM_PATTERNS.map((pattern) => pattern.id)).toEqual([
      'four-on-the-floor',
      'eight-beat',
      'sixteen-beat',
      'half-time',
      'double-time',
      'fill-one-bar',
      'fill-two-bars',
    ]);
    expect(DRUM_PATTERNS.map((pattern) => pattern.bars)).toEqual([1, 1, 1, 1, 1, 1, 2]);
    expect(DRUM_PATTERNS.every((pattern) => pattern.name.length > 0)).toBe(true);
  });

  it('adds one ordinary drum clip in one command, and nothing else changes', () => {
    const before = projectOf(emptyData());
    const after = added('eight-beat');
    expect(after.clips).toHaveLength(1);
    expect(clipOf(after, 'eight-beat').kind).toBe('drum');
    expect(clipOf(after, 'eight-beat').bars).toBe(1);
    expect(after.sectionDefinitions).toEqual(before.sectionDefinitions);
    expect(after.sequence).toEqual(before.sequence);
    expect(after.tracks).toEqual(before.tracks);
    expect(before.clips).toHaveLength(0);
  });

  it('is deterministic: the same project and request add the same clip', () => {
    expect(added('sixteen-beat')).toEqual(added('sixteen-beat'));
  });

  it('four on the floor: kick on every beat, clap on the odd beats, hat off the beat', () => {
    const clip = clipOf(added('four-on-the-floor'), 'four-on-the-floor');
    expect(startsOf(clip, 'kick')).toEqual([0, 480, 960, 1440]);
    expect(startsOf(clip, 'clap')).toEqual([480, 1440]);
    expect(startsOf(clip, 'open-hat')).toEqual([240, 720, 1200, 1680]);
    expect(startsOf(clip, 'hat')).toEqual([120, 360, 600, 840, 1080, 1320, 1560, 1800]);
  });

  it('eight beat: snare on the odd beats, a kick push into the last beat', () => {
    const clip = clipOf(added('eight-beat'), 'eight-beat');
    expect(startsOf(clip, 'snare')).toEqual([480, 1440]);
    expect(startsOf(clip, 'kick')).toEqual([0, 960, 1680]);
    expect(startsOf(clip, 'hat')).toEqual([0, 240, 480, 720, 960, 1200, 1440, 1680]);
  });

  it('half time: one backbeat, on the middle beat', () => {
    const clip = clipOf(added('half-time'), 'half-time');
    expect(startsOf(clip, 'snare')).toEqual([960]);
    expect(startsOf(clip, 'kick')).toEqual([0, 1680]);
  });

  it('sixteen beat: hats on every sixteenth, ghost snares under the backbeat', () => {
    const clip = clipOf(added('sixteen-beat'), 'sixteen-beat');
    expect(startsOf(clip, 'hat')).toHaveLength(16);
    const ghosts =
      clip.kind === 'drum'
        ? clip.hits.filter((hit) => hit.sound === 'snare' && hit.velocity < 60)
        : [];
    expect(ghosts.map((hit) => hit.start)).toEqual([360, 1320]);
    expect(startsOf(clip, 'snare')).toEqual([360, 480, 1320, 1440]);
  });

  it('double time: kick on every eighth, snare on the odd beats, a crash at the head', () => {
    const clip = clipOf(added('double-time'), 'double-time');
    expect(startsOf(clip, 'kick')).toEqual([0, 240, 480, 720, 960, 1200, 1440, 1680]);
    expect(startsOf(clip, 'snare')).toEqual([480, 1440]);
    expect(startsOf(clip, 'crash')).toEqual([0]);
  });

  it('a one-bar fill builds on the snare, falls down the toms, and lands on the kick', () => {
    const clip = clipOf(added('fill-one-bar'), 'fill-one-bar');
    if (clip.kind !== 'drum') {
      throw new Error('not a drum clip');
    }
    expect(clip.hits[0]).toMatchObject({ sound: 'snare', start: 0 });
    expect(startsOf(clip, 'tom-high')).toEqual([960, 1080]);
    expect(startsOf(clip, 'tom-mid')).toEqual([1200, 1320]);
    expect(startsOf(clip, 'tom-low')).toEqual([1440, 1560, 1680]);
    expect(clip.hits[clip.hits.length - 1]).toMatchObject({ sound: 'kick', start: 1800 });
    const snareVelocities = clip.hits
      .filter((hit) => hit.sound === 'snare')
      .map((hit) => hit.velocity);
    expect(snareVelocities).toEqual([64, 64, 72, 72, 80, 80, 88, 88]);
  });

  it('a two-bar fill grooves its first bar and builds its second', () => {
    const clip = clipOf(added('fill-two-bars'), 'fill-two-bars');
    expect(clip.bars).toBe(2);
    expect(startsOf(clip, 'kick')).toEqual([0, 960, 3720]);
    expect(startsOf(clip, 'snare')).toEqual([
      480, 1440, 1920, 2040, 2160, 2280, 2400, 2520, 2640, 2760,
    ]);
    expect(startsOf(clip, 'tom-low')).toEqual([3360, 3480, 3600]);
  });

  it('every pattern is well formed in 4/4: sorted, inside its bars, no doubled hit', () => {
    DRUM_PATTERNS.forEach((pattern) => {
      const clip = clipOf(added(pattern.id), pattern.id);
      if (clip.kind !== 'drum') {
        throw new Error('not a drum clip');
      }
      const keys = clip.hits.map((hit) => `${hit.sound}@${String(hit.start)}`);
      expect(new Set(keys).size).toBe(keys.length);
      expect(clip.hits.every((hit) => hit.start < clip.bars * 1920)).toBe(true);
      expect(clip.hits.every((hit) => hit.velocity >= 1 && hit.velocity <= 127)).toBe(true);
      const starts = clip.hits.map((hit) => hit.start);
      expect(starts).toEqual([...starts].sort((a, b) => a - b));
    });
  });

  it('is kit-agnostic: the same pattern over the acoustic and electronic kits', () => {
    const acoustic = added('eight-beat');
    const electronic = added(
      'eight-beat',
      'eight-beat',
      projectOf({ ...emptyData(), drumKit: 'electronic' }),
    );
    expect(clipOf(electronic, 'eight-beat')).toEqual(clipOf(acoustic, 'eight-beat'));
  });

  it('reads the meter per beat: six beats of 6/8 carry six kicks, at 240 ticks', () => {
    const project = projectOf({
      ...emptyData(),
      timeSignature: { numerator: 6, denominator: 8 },
    });
    const clip = clipOf(added('four-on-the-floor', 'four-on-the-floor', project), 'four-on-the-floor');
    expect(startsOf(clip, 'kick')).toEqual([0, 240, 480, 720, 960, 1200]);
    expect(startsOf(clip, 'clap')).toEqual([240, 720, 1200]);
  });

  it('a fill is stated from its ending: 6/8 keeps the ending, 3/4 refuses by name', () => {
    const sixEight = projectOf({
      ...emptyData(),
      timeSignature: { numerator: 6, denominator: 8 },
    });
    const clip = clipOf(added('fill-one-bar', 'fill-one-bar', sixEight), 'fill-one-bar');
    if (clip.kind !== 'drum') {
      throw new Error('not a drum clip');
    }
    // 24 steps of 60 ticks; the last 16 steps are the fill, landing at 1380.
    expect(clip.hits[0]).toMatchObject({ sound: 'snare', start: 480 });
    expect(clip.hits[clip.hits.length - 1]).toMatchObject({ sound: 'kick', start: 1380 });
    const threeFour = projectOf({
      ...emptyData(),
      timeSignature: { numerator: 3, denominator: 4 },
    });
    expect(
      applyCommand(threeFour, {
        kind: 'add-drum-pattern',
        pattern: { pattern: 'fill-one-bar', clip: id('fill-one-bar') },
      }),
    ).toEqual(E.left({ kind: 'pattern-does-not-fit', pattern: 'fill-one-bar' }));
  });

  it('a clip name already taken refuses as a duplicate, and nothing is added', () => {
    const once = added('eight-beat');
    expect(
      applyCommand(once, {
        kind: 'add-drum-pattern',
        pattern: { pattern: 'half-time', clip: id('eight-beat') },
      }),
    ).toEqual(E.left({ kind: 'duplicate', field: 'clip.id', value: 'eight-beat' }));
    expect(once.clips).toHaveLength(1);
  });

  it('the added clip is ordinary: it places on the drum track and sounds', () => {
    const withClip = added('four-on-the-floor');
    const placed = unwrap(
      applyCommand(withClip, {
        kind: 'place-in-section',
        section: id('section-1'),
        placement: placementOf('p-1', 7, 'four-on-the-floor', 0, 1920),
      }),
    );
    expect(placed.placements).toHaveLength(1);
    expect(placed.placements[0]?.clip).toBe('four-on-the-floor');
  });
});
