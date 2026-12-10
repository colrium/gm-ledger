import { ratingForecast, MIN_FORECAST_POINTS } from './forecast';

const now = new Date('2026-12-10T12:00:00Z');
const points = (ratings: number[]) =>
  ratings.map((rating, index) => ({
    date: new Date(Date.UTC(2026, 10, 1 + index)).toISOString(),
    rating,
  }));

describe('ratingForecast', () => {
  it('projects a date from a steady rise', () => {
    const report = ratingForecast(points([1200, 1210, 1220, 1230]), 1400, now);
    expect(report.slopePerWeek).toBeGreaterThan(60);
    expect(report.daysToTarget).not.toBeNull();
    expect(report.projectedDate).not.toBeNull();
    expect(report.reason).toBeNull();
    expect(report.fit).toBe(1);
  });

  it('refuses a date when the rating is flat', () => {
    const report = ratingForecast(points([1250, 1250, 1250, 1250]), 1400, now);
    expect(report.daysToTarget).toBeNull();
    expect(report.reason).toContain('not trending up');
  });

  it('needs a minimum number of readings', () => {
    const report = ratingForecast(points([1200, 1210]), 1400, now);
    expect(report.reason).toContain(String(MIN_FORECAST_POINTS));
  });

  it('says nothing to project when the target is already reached', () => {
    const report = ratingForecast(points([1410, 1420, 1430]), 1400, now);
    expect(report.current).toBe(1430);
    expect(report.daysToTarget).toBeNull();
  });

  it('collapses several readings on one day', () => {
    const sameDay = [
      { date: '2026-12-01T08:00:00Z', rating: 1200 },
      { date: '2026-12-01T20:00:00Z', rating: 1210 },
      { date: '2026-12-02T10:00:00Z', rating: 1220 },
      { date: '2026-12-03T10:00:00Z', rating: 1230 },
    ];
    const report = ratingForecast(sameDay, 1400, now);
    expect(report.points).toHaveLength(3);
    expect(report.points[0].rating).toBe(1210);
    expect(report.daysToTarget).not.toBeNull();
  });
});
