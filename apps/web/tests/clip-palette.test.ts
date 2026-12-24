import type { Command } from '@kvadrat/domain/commands';
import { applyCommand } from '@kvadrat/domain/commands';
import { parseBarCount } from '@kvadrat/domain/primitives';
import type { Clip, Project } from '@kvadrat/domain/project';
import { createEmptyProject } from '@kvadrat/domain/project';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { clipPaletteRows, sortedClipPaletteRows } from '../src/arrange/clip-palette';
import { durationOf, idOf, tickOf, trackOf, unwrap } from './arrange-fixtures';

/** An empty song: 4/4, one four-bar section, eight tracks. */
const empty = (): Project => unwrap(createEmptyProject('Untitled'));

/** Applies one command, failing loudly where the domain refuses it. */
const applied = (project: Project, command: Command): Project =>
  unwrap(applyCommand(project, command));

/** A note clip of stated bars, nothing in it yet. */
const noteClip = (name: string, bars: number): Clip => ({
  kind: 'note',
  id: idOf(name),
  bars: unwrap(parseBarCount(bars)),
  notes: [],
});

/** A drum pattern of stated bars, nothing in it yet. */
const drumClip = (name: string, bars: number): Clip => ({
  kind: 'drum',
  id: idOf(name),
  bars: unwrap(parseBarCount(bars)),
  hits: [],
});

/**
 * Three clips added out of name order: a lead placed late on one
 * track and early on another, a bass placed once, and a drum pattern
 * nothing uses yet. The drum track is the last of the eight.
 */
const song = (): Project => {
  const clips = [
    noteClip('lead-chorus', 4),
    drumClip('beat-a', 2),
    noteClip('bass-verse', 2),
  ].reduce<Project>((project, clip) => applied(project, { kind: 'add-clip', clip }), empty());
  const placed = [
    {
      id: idOf('block-1'),
      track: trackOf(2),
      clip: idOf('lead-chorus'),
      start: tickOf(3840),
      offset: tickOf(0),
      length: durationOf(1920),
    },
    {
      id: idOf('block-2'),
      track: trackOf(0),
      clip: idOf('lead-chorus'),
      start: tickOf(0),
      offset: tickOf(0),
      length: durationOf(1920),
    },
    {
      id: idOf('block-3'),
      track: trackOf(1),
      clip: idOf('bass-verse'),
      start: tickOf(0),
      offset: tickOf(0),
      length: durationOf(1920),
    },
  ].reduce<Project>(
    (project, placement) => applied(project, { kind: 'place-clip', placement }),
    clips,
  );
  return placed;
};

describe('clip palette rows', () => {
  it('lists every clip by name, whatever order they were added in', () => {
    expect(clipPaletteRows(song(), '').map((row) => row.clip.id)).toEqual([
      'bass-verse',
      'beat-a',
      'lead-chorus',
    ]);
  });

  it('counts the uses and names the track of the earliest placement', () => {
    const rows = clipPaletteRows(song(), '');
    const lead = rows.find((row) => row.clip.id === 'lead-chorus');
    expect(lead?.use).toEqual({ placements: 2, scenes: 0 });
    // Placed on tracks 3 and 1; the block that starts first is the
    // one whose color the row wears, so the row matches the timeline.
    expect(lead?.track).toEqual(O.some(trackOf(0)));
    const beat = rows.find((row) => row.clip.id === 'beat-a');
    expect(beat?.use).toEqual({ placements: 0, scenes: 0 });
    expect(beat?.track).toEqual(O.none);
  });

  it('filters by a piece of the name, case and stray spaces aside', () => {
    expect(clipPaletteRows(song(), ' LEAD ').map((row) => row.clip.id)).toEqual(['lead-chorus']);
    expect(clipPaletteRows(song(), '-').map((row) => row.clip.id)).toEqual([
      'bass-verse',
      'beat-a',
      'lead-chorus',
    ]);
    expect(clipPaletteRows(song(), 'pad')).toEqual([]);
  });

  it('filters by kind, so a pattern not named drums is still found', () => {
    expect(clipPaletteRows(song(), 'drum').map((row) => row.clip.id)).toEqual(['beat-a']);
    expect(clipPaletteRows(song(), 'note').map((row) => row.clip.id)).toEqual([
      'bass-verse',
      'lead-chorus',
    ]);
  });

  it('lists nothing for a song with no clips', () => {
    expect(clipPaletteRows(empty(), '')).toEqual([]);
  });
});

describe('sorted clip palette rows', () => {
  it('stands the rows in the project order under the project sort', () => {
    expect(sortedClipPaletteRows(song(), '', 'project').map((row) => row.clip.id)).toEqual([
      'lead-chorus',
      'beat-a',
      'bass-verse',
    ]);
  });

  it('stands the name order under the name sort, the dock order itself', () => {
    expect(sortedClipPaletteRows(song(), '', 'name').map((row) => row.clip.id)).toEqual(
      clipPaletteRows(song(), '').map((row) => row.clip.id),
    );
  });

  it('groups note clips before drum patterns under the category sort', () => {
    expect(sortedClipPaletteRows(song(), '', 'category').map((row) => row.clip.id)).toEqual([
      'lead-chorus',
      'bass-verse',
      'beat-a',
    ]);
  });

  it('keeps the project order inside a kind, never the name order', () => {
    // The filter leaves the two note clips; the category sort
    // states them as the project holds them - lead before bass -
    // where the name sort would state bass first.
    expect(sortedClipPaletteRows(song(), 'note', 'category').map((row) => row.clip.id)).toEqual([
      'lead-chorus',
      'bass-verse',
    ]);
  });

  it('filters first under every sort', () => {
    expect(sortedClipPaletteRows(song(), '-', 'project').map((row) => row.clip.id)).toEqual([
      'lead-chorus',
      'beat-a',
      'bass-verse',
    ]);
    expect(sortedClipPaletteRows(song(), 'drum', 'category').map((row) => row.clip.id)).toEqual([
      'beat-a',
    ]);
    expect(sortedClipPaletteRows(song(), 'pad', 'name')).toEqual([]);
  });

  it('reads the same uses and track under every sort', () => {
    const category = sortedClipPaletteRows(song(), '', 'category');
    const lead = category.find((row) => row.clip.id === 'lead-chorus');
    expect(lead?.use).toEqual({ placements: 2, scenes: 0 });
    expect(lead?.track).toEqual(O.some(trackOf(0)));
  });
});
