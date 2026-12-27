import { m } from '../paraglide/messages.js';
import type { Scenario } from './scenario';

export function example(kind: 'cinema' | 'workshop'): Scenario {
  const cinema = kind === 'cinema';
  const activities: Scenario['activities'] = [];
  function add(
    title: string,
    version: string,
    room: string,
    price: number,
    cost: number,
    min: number,
    capacity: number,
  ) {
    activities.push({
      id: crypto.randomUUID(),
      title,
      version,
      room,
      price: price * 100,
      cost: cost * 100,
      min,
      capacity,
      authorized: true,
      ready: true,
    });
  }
  if (cinema) {
    add(m.opening_lab_space(), 'IMAX 15/70', m.opening_lab_screen({ n: '1' }), 120, 5100, 35, 80);
    add(m.opening_lab_love(), m.opening_lab_restored(), m.opening_lab_screen({ n: '2' }), 80, 2500, 30, 65);
  } else {
    add(m.opening_lab_darkroom(), m.opening_lab_silver(), m.opening_lab_dark(), 180, 1100, 7, 20);
    add(m.opening_lab_botanical(), m.opening_lab_fabric(), m.opening_lab_sun(), 130, 700, 6, 16);
  }
  const windows = [3, 11, 18].map((day) => {
    const start = Date.UTC(2027, 11, day, cinema ? 15 : 6, cinema ? 45 : 0);
    return {
      id: crypto.randomUUID(),
      start,
      end: start + 3 * 3_600_000,
      cost: cinema ? 300000 : 180000,
      available: true,
      activityIds: activities.map((a) => a.id),
    };
  });
  const groups: Scenario['groups'] = [];
  function group(activity: number, count: number, price: number, only = -1, conflict = -1, noticeDays = 0, missed = 0) {
    const { id, version } = activities[activity]!;
    groups.push({
      count,
      missed,
      ceiling: price * 100,
      noticeHours: noticeDays * 24,
      choices: [{ activityId: id, version }],
      dates: windows.flatMap((w, i) => (only < 0 || i === only ? [{ windowId: w.id, available: i !== conflict }] : [])),
    });
  }
  if (cinema) {
    group(0, 20, 160);
    group(0, 16, 120);
    group(0, 6, 140, -1, 1);
    group(0, 2, 120, 0);
    group(0, 24, 120, 1, -1, 0, 6);
    group(0, 10, 120, 2);
    group(0, 10, 90);
    group(1, 15, 100);
    group(1, 15, 80);
    group(1, 4, 80, -1, 1);
    group(1, 6, 80, 0);
    group(1, 20, 80, 1);
    group(1, 12, 80, 2);
    group(1, 8, 50);
  } else {
    group(0, 6, 200);
    group(0, 3, 180);
    group(0, 2, 190, 2);
    group(0, 4, 180, 1);
    group(0, 3, 210, -1, 2, 14);
    group(1, 6, 170);
    group(1, 2, 130);
    group(1, 2, 130, 0);
    group(1, 1, 150, 1);
    group(1, 4, 130, 2);
    group(1, 1, 140, -1, 2);
  }
  return {
    format: 'rezics-opening-scenario/1',
    at: Date.UTC(2027, 10, 28, 4),
    title: cinema ? m.opening_lab_cinema() : m.opening_lab_workshop(),
    venue: cinema ? m.opening_lab_harbour() : m.opening_lab_arts(),
    region: m.opening_lab_city(),
    timezone: 'Asia/Shanghai',
    currency: 'CNY',
    exponent: 2,
    activities,
    windows,
    groups,
  };
}
