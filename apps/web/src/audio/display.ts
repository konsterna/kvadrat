/**
 * A musical position as a hardware counter states it: bar from one,
 * three digits, a dot, and the beat from one. The effect tail past
 * the song end stands at the last beat rather than inventing bars
 * the song does not contain, and a position before the start, which
 * interpolation can state for a frame, stands at the first.
 */
export const formatPosition = (
  tick: number,
  barTicks: number,
  beatTicks: number,
  bars: number,
): string => {
  const clamped = Math.min(Math.max(tick, 0), bars * barTicks - 1);
  const bar = Math.floor(clamped / barTicks) + 1;
  const beat = Math.floor((clamped % barTicks) / beatTicks) + 1;
  return `${String(bar).padStart(3, '0')}.${String(beat)}`;
};
