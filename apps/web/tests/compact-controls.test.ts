import { describe, expect, it } from 'vitest';

import {
  inspectorPresentation,
  selectionPresentation,
  selectionStep,
  tempoControl,
  tempoDraftOf,
  zoomControl,
} from '../src/state/compact-controls';

/**
 * Compact controls (ADR 0040): size decides how much chrome a
 * window can afford, the hand decides which operations stand, and
 * neither reading may stand in for the other.
 */
describe('compact controls', () => {
  it('compacts toolbar selections by size alone', () => {
    expect(selectionPresentation('small')).toBe('compact');
    expect(selectionPresentation('wide')).toBe('segmented');
    expect(inspectorPresentation('small')).toBe('bottom-sheet');
    expect(inspectorPresentation('wide')).toBe('docked');
  });

  it('gives zoom buttons to a fine hand and pinch to a coarse one, at every size', () => {
    expect(zoomControl('coarse')).toBe('pinch');
    expect(zoomControl('fine')).toBe('buttons');
  });

  it('states tempo as a dialog where space or a finger asks, a stepper on a wide pointer window', () => {
    expect(tempoControl('small', 'coarse')).toBe('dialog');
    expect(tempoControl('small', 'fine')).toBe('dialog');
    expect(tempoControl('wide', 'coarse')).toBe('dialog');
    expect(tempoControl('wide', 'fine')).toBe('stepper');
  });

  it('cycles a selection both ways and wraps', () => {
    const snap = ['bar', 'beat', 'off'] as const;
    expect(selectionStep(snap, 'bar', 'next')).toBe('beat');
    expect(selectionStep(snap, 'off', 'next')).toBe('bar');
    expect(selectionStep(snap, 'bar', 'previous')).toBe('off');
    expect(selectionStep(snap, 'beat', 'previous')).toBe('bar');
  });

  it('keeps a lone or unknown selection standing rather than guessing', () => {
    expect(selectionStep(['bar'], 'bar', 'next')).toBe('bar');
    expect(selectionStep(['bar', 'beat'], 'off', 'next')).toBe('off');
    expect(selectionStep([], 'bar', 'next')).toBe('bar');
  });

  it('holds a tempo draft inside the domain bounds, whole', () => {
    expect(tempoDraftOf(148.4, 120)).toBe(148);
    expect(tempoDraftOf(3, 120)).toBe(40);
    expect(tempoDraftOf(999, 120)).toBe(240);
    expect(tempoDraftOf(Number.NaN, 120)).toBe(120);
  });
});
