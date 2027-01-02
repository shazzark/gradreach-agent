import assert from 'node:assert/strict';
import test from 'node:test';
import { reportZone } from '../src/infrastructure/monitor-alerts.ts';
import { localDay, reportPresets, reportRange } from '../src/infrastructure/monitor-reports.ts';

test('Abuja and Lagos use the same local date, including midnight across UTC dates', () => {
  const zone = reportZone('africa/abuja');
  assert.equal(zone, 'Africa/Lagos');
  assert.equal(localDay(new Date('2027-01-01T23:05Z'), zone), '2027-01-02');
  const period = reportRange('2027-01-02', '2027-01-08', zone)!;
  assert.equal(period.start.toISOString(), '2027-01-01T23:00:00.000Z');
  assert.equal(period.end.toISOString(), '2027-01-08T23:00:00.000Z');
  assert.equal(period.previousFrom, '2026-12-26');
  assert.equal(period.previousTo, '2027-01-01');
});

test('report range respects daylight transitions, invalid dates and bounds', () => {
  const spring = reportRange('2026-03-08', '2026-03-08', 'America/New_York')!;
  const autumn = reportRange('2026-11-01', '2026-11-01', 'America/New_York')!;
  assert.equal(+spring.end - +spring.start, 23 * 3600_000);
  assert.equal(+autumn.end - +autumn.start, 25 * 3600_000);
  for (const from of ['2026-02-29', '2027-04-02', '2024-01-01', 'invalid']) {
    assert.equal(reportRange(from, '2027-04-01', 'UTC'), null);
  }
});

test('calendar presets include the last completed week and previous leap month', () => {
  const find = (name: string) => reportPresets('2024-03-03').find(r => r.label === name);
  assert.deepEqual(find('Last week'), { label: 'Last week', start: '2024-02-19', end: '2024-02-25' });
  assert.deepEqual(find('Last month'), { label: 'Last month', start: '2024-02-01', end: '2024-02-29' });
});
