import { describe, expect, it } from 'vitest';
import { curveFrame, curveScale, curveTicks, pointDate } from './curve-time';

const session = (day: string, step = 30) => Array.from({ length: (17.5 - 9) * 60 / step }, (_, i) => {
  const minutes = 9 * 60 + (i + 1) * step;
  return `${day}T${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
});

describe('curve time', () => {
  it('names the hour during the day, and the close of the day before', () => {
    const labels = ['2026-12-23', ...session('2026-12-24', 5)];
    expect(pointDate(labels, 0)).toBe('mer. 23 déc., clôture');
    expect(pointDate(labels, 1)).toBe('jeu. 24 déc., 09:05');
  });

  it('names the day alone over a long period', () => {
    expect(pointDate(['2026-12-23', '2026-12-24'], 0)).toBe('23 déc. 2026');
    expect(curveTicks(['2026-12-23', '2026-12-24'])).toEqual([]);
    expect(pointDate([], 0)).toBe('');
  });

  it('marks the hours of one session, far enough apart to be read', () => {
    const ticks = curveTicks(['2026-12-23', ...session('2026-12-24', 5)]);
    expect(ticks[0].text).toBe('10 h');
    ticks.slice(1).forEach((tick, i) => expect(tick.left - ticks[i].left).toBeGreaterThanOrEqual(12));
  });

  it('marks each day once over several sessions, leaving out the moment added at the end', () => {
    const labels = ['2026-12-20', ...session('2026-12-21'), ...session('2026-12-22'), ...session('2026-12-23'), '2026-12-26T11:00'];
    expect(curveTicks(labels).map(tick => tick.text)).toEqual(['lun. 21', 'mar. 22', 'mer. 23']);
  });
});

describe('curve frame', () => {
  const session = ['2026-12-23', '2026-12-24T09:05', '2026-12-24T09:10', '2026-12-24T09:15', '2026-12-24T20:00'];

  it('opens on the session, so the jump since the day before does not flatten it', () => {
    expect(curveFrame(session, [0, 440, 590, 520, 505])).toEqual({ from: 1, low: 440, high: 590, zoomed: true });
    expect(curveFrame(session, [0, -440, -590, -520, -505])).toEqual({ from: 1, low: -590, high: -440, zoomed: true });
  });

  it('keeps zero in the frame when it is close', () => {
    expect(curveFrame(session, [0, 50, 200, 120, 90])).toEqual({ from: 1, low: 0, high: 200, zoomed: false });
    expect(curveFrame(session, [0, 0, 0, 0, 0])).toMatchObject({ low: 0, high: 0, zoomed: false });
  });

  it('starts from zero over several sessions and over long periods', () => {
    const days = ['2026-12-21', '2026-12-22T09:15', '2026-12-23T09:15', '2026-12-24T09:15', '2026-12-24T20:00'];
    expect(curveFrame(days, [0, 440, 590, 520, 505])).toEqual({ from: 0, low: 0, high: 590, zoomed: false });
    expect(curveFrame(['2026-12-23', '2026-12-24'], [0, 505], [0, 700])).toEqual({ from: 0, low: 0, high: 700, zoomed: false });
  });

  it('keeps an almost flat session flat', () => {
    const y = curveScale({ from: 1, low: 440, high: 440.5, zoomed: true }, 170, 26);
    expect(Math.abs(y(440) - y(440.5))).toBeLessThan(2);
    const wide = curveScale({ from: 0, low: 0, high: 100, zoomed: false }, 170, 12);
    expect([wide(100), wide(0)]).toEqual([12, 158]);
  });
});
