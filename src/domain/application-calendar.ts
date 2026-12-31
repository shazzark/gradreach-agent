import { createHash } from 'node:crypto';
import type { JourneyItem } from '../infrastructure/mongo-storage.ts';

function fold(line: string) {
  let row = '';
  let current = '';
  for (const char of line) {
    if (Buffer.byteLength(current + char) > (row ? 74 : 75)) {
      row += current + '\r\n ';
      current = '';
    }
    current += char;
  }
  return row + current;
}

export function calendar(items: JourneyItem[], names: Map<string, string>, now = new Date()) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GradReach//Application targets//EN'];
  for (const { id, started, plan } of items) {
    const name = names.get(id);
    if (!started || !name || !plan?.target || !/^\d{4}-\d{2}-\d{2}$/.test(plan.target) ||
        ['withdrawn', 'unsuccessful'].includes(plan.stage)) continue;
    const title = name.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/[\\;,]/g, '\\$&');
    lines.push('BEGIN:VEVENT', 'UID:' + createHash('sha256').update(id).digest('hex') + '@gradreach',
      'DTSTAMP:' + now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z'),
      'DTSTART;VALUE=DATE:' + plan.target.replaceAll('-', ''), 'SUMMARY:Personal target - ' + title, 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
