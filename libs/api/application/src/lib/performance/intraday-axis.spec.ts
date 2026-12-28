import { closesByMoment, intradayLabels, localMoment } from './intraday-axis';

const at = (moment: string) => new Date(`${moment}:00`).toISOString();

describe('closesByMoment', () => {
  it('dates a price at the end of its interval, on a grid shared by every fund', () => {
    const now = new Date('2026-12-24T18:00:00');
    const closes = closesByMoment([
      { time: at('2026-12-24T09:00'), close: 50 },
      { time: at('2026-12-24T09:07'), close: 51 },
    ], 5, now);
    expect([...closes]).toEqual([['2026-12-24T09:05', 50], ['2026-12-24T09:10', 51]]);
  });

  it('never dates the interval in progress in the future', () => {
    const closes = closesByMoment([{ time: at('2026-12-24T10:00'), close: 50 }], 30, new Date('2026-12-24T10:12:00'));
    expect([...closes.keys()]).toEqual(['2026-12-24T10:12']);
  });
});

describe('intradayLabels', () => {
  const closes = (...moments: string[]) => new Map(moments.map(moment => [moment, 1]));
  const evening = new Date('2026-12-24T20:00:00');

  it('opens on the day before, merges the funds and ends now', () => {
    expect(intradayLabels('1D', '2026-12-23', [
      closes('2026-12-23T17:30', '2026-12-24T09:05', '2026-12-24T09:15'),
      closes('2026-12-24T09:10'),
    ], evening)).toEqual(['2026-12-23', '2026-12-24T09:05', '2026-12-24T09:10', '2026-12-24T09:15', localMoment(evening)]);
  });

  it('shows the last session on a day without one', () => {
    const sunday = new Date('2026-12-27T11:00:00');
    expect(intradayLabels('1D', '2026-12-26', [closes('2026-12-23T17:30', '2026-12-24T09:05')], sunday))
      .toEqual(['2026-12-23', '2026-12-24T09:05', '2026-12-27T11:00']);
  });

  it('keeps the opening day of the longer periods', () => {
    expect(intradayLabels('1W', '2026-12-17', [closes('2026-12-17T10:00', '2026-12-18T10:00')], evening)?.slice(0, 2))
      .toEqual(['2026-12-17', '2026-12-18T10:00']);
  });

  it('gives up without any price during the day', () => {
    expect(intradayLabels('1D', '2026-12-23', [], evening)).toBeNull();
    expect(intradayLabels('3D', '2026-12-21', [closes('2026-12-18T10:00')], evening)).toBeNull();
  });
});
