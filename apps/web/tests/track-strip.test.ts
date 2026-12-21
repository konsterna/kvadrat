import { describe, expect, it } from 'vitest';

import {
  headerPixelsFor,
  mixerBadge,
  TRACK_GUTTER_PIXELS,
  trackChipLabel,
  trackHeaderPresentation,
} from '../src/state/track-strip';

/**
 * The track strip (ADR 0041): size alone decides whether track
 * headers stand in a column beside the timeline or in two rows
 * above it, the gutter the timeline keeps is one number every
 * surface reads, and a chip states its track whole - name, sound,
 * and standing - because the truncated word on its face cannot.
 */
describe('the track strip', () => {
  it('stands headers above the timeline small, beside it wide, by size alone', () => {
    expect(trackHeaderPresentation('small')).toBe('strip');
    expect(trackHeaderPresentation('wide')).toBe('column');
  });

  it('gives the timeline a slim gutter small and each surface its own column wide', () => {
    expect(TRACK_GUTTER_PIXELS).toBe(28);
    expect(headerPixelsFor('small', 220)).toBe(28);
    expect(headerPixelsFor('small', 180)).toBe(28);
    expect(headerPixelsFor('wide', 220)).toBe(220);
    expect(headerPixelsFor('wide', 180)).toBe(180);
  });

  it('states mute and solo as a letter, never color alone, and nothing while on', () => {
    expect(mixerBadge('muted')).toBe('M');
    expect(mixerBadge('solo')).toBe('S');
    expect(mixerBadge('on')).toBeUndefined();
  });

  it('names a chip whole: number, name, detail, standing, and the press', () => {
    expect(
      trackChipLabel({
        number: 1,
        name: 'lead',
        detail: 'lead / singing-lead',
        state: 'on',
        press: 'Open its track controls',
      }),
    ).toBe('Track 1 lead, lead / singing-lead. Open its track controls');
    expect(
      trackChipLabel({
        number: 8,
        name: 'drums',
        detail: 'drums / acoustic',
        state: 'muted',
        press: 'Open its track controls',
      }),
    ).toBe('Track 8 drums, drums / acoustic, muted. Open its track controls');
    expect(
      trackChipLabel({
        number: 6,
        name: 'bass',
        detail: 'bass',
        state: 'solo',
        press: "Open this track's menu in the part",
      }),
    ).toBe("Track 6 bass, bass, solo. Open this track's menu in the part");
  });
});
