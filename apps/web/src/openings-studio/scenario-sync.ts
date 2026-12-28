import { SyncCapacityError, type SyncAdapter } from '@rezics/account-sync/core';
import { syncLimits } from '@rezics/operations/account-sync';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { population, readScenario, type Scenario } from './scenario';

const slot = 'scenario';
export const scenarioKey = (owner: string) => 'rezics.openings.scenario.' + owner;
export function tooLarge(text: string) {
  return text.length > syncLimits.bytes || new TextEncoder().encode(text).length > syncLimits.bytes;
}

// Only the one explicit browser save can travel. An unreadable or large file never means deletion.
function checked(text: string) {
  if (tooLarge(text)) throw new SyncCapacityError();
  const value = readScenario(text);
  if (JSON.stringify(value) !== text) throw new Error('Unexpected opening scenario representation');
  return value;
}

export function scenarioSummary(s: Scenario) {
  return [s.title, s.venue, m.opening_lab_count() + ' ' + population(s.groups)].join(' · ');
}

// The same named screening often differs by only one cost, bid or availability reply.
function difference(s: Scenario, other: Scenario) {
  const amount = (n: number) => s.currency + ' ' + (n / 10 ** s.exponent).toFixed(s.exponent);
  const date = (time: number) =>
    new Date(time).toLocaleString(getLocale(), { timeZone: s.timezone, dateStyle: 'medium', timeStyle: 'short' });
  if (s.region !== other.region || s.timezone !== other.timezone || s.at !== other.at) {
    return [s.region, s.timezone, m.opening_lab_at(), date(s.at)].filter(Boolean).join(' ');
  }
  if (s.currency !== other.currency || s.exponent !== other.exponent) return amount(s.activities[0]!.price);
  // Examples have fresh IDs on each device. Compare the numbers and referenced positions,
  // so a different anonymous bid is still visible for two copies of the same example.
  function refs(value: Scenario) {
    const positions = new Map([...value.activities, ...value.windows].map((x, i) => [x.id, i]));
    return (key: string, input: unknown) => {
      if (key === 'id') return;
      if (key === 'activityIds' && Array.isArray(input)) return input.map((id) => positions.get(id));
      return (key === 'activityId' || key === 'windowId') && typeof input === 'string' ? positions.get(input) : input;
    };
  }
  const here = refs(s);
  const there = refs(other);
  const differs = (a: unknown, b: unknown) => JSON.stringify(a, here) !== JSON.stringify(b, there);
  if (
    s.activities.length !== other.activities.length ||
    s.windows.length !== other.windows.length ||
    s.groups.length !== other.groups.length
  )
    return [
      m.opening_lab_groups() + ' ' + s.groups.length,
      ...s.activities.map((a) => a.title),
      ...s.windows.map((w) => date(w.start)),
    ].join(' · ');
  for (const [i, a] of s.activities.entries()) {
    const b = other.activities[i];
    if (differs(a, b)) {
      return [
        a.title,
        a.version,
        a.room,
        m.opening_price() + ' ' + amount(a.price),
        m.opening_cost() + ' ' + amount(a.cost),
        a.min + '–' + a.capacity,
        (a.authorized ? '✓ ' : '× ') + m.opening_lab_authorized(),
        (a.ready ? '✓ ' : '× ') + m.opening_lab_ready(),
      ].join(' · ');
    }
  }
  for (const [i, w] of s.windows.entries()) {
    if (differs(w, other.windows[i])) {
      return [
        (w.available ? '✓ ' : '× ') + date(w.start) + ' – ' + date(w.end),
        amount(w.cost),
        ...s.activities.filter((a) => w.activityIds.includes(a.id)).map((a) => a.title),
      ].join(' · ');
    }
  }
  for (const [i, g] of s.groups.entries()) {
    const h = other.groups[i];
    if (!differs(g, h)) continue;
    const parts = [
      m.opening_lab_group({ n: String(i + 1) }),
      m.opening_lab_count() + ' ' + g.count,
      m.opening_lab_bid() + ' ' + (g.bid === undefined ? '—' : amount(g.bid)),
      m.opening_lab_missed() + ' ' + g.missed,
    ];
    if (g.ceiling !== h?.ceiling) parts.push(m.opening_ceiling() + ' ' + amount(g.ceiling));
    if (g.noticeHours !== h?.noticeHours) parts.push(m.opening_notice() + ' ' + g.noticeHours);
    const choice = g.choices.find((c, j) => differs(c, h?.choices[j]));
    if (choice) parts.push(s.activities.find((a) => a.id === choice.activityId)!.title, choice.version);
    const reply = g.dates.find((d, j) => differs(d, h?.dates[j]));
    if (reply)
      parts.push((reply.available ? '✓ ' : '× ') + date(s.windows.find((w) => w.id === reply.windowId)!.start));
    return parts.join(' · ');
  }
  return '';
}

export function scenarioSync(owner: string): SyncAdapter<'opening-scenarios'> {
  const key = scenarioKey(owner);
  return {
    owner,
    area: 'opening-scenarios',
    async read(signal) {
      signal.throwIfAborted();
      const raw = localStorage.getItem(key);
      if (raw === null) return new Map();
      checked(raw);
      return new Map([[slot, raw]]);
    },
    async apply(id, expected, next, signal) {
      signal.throwIfAborted();
      if (id !== slot) return false;
      if (next !== null) checked(next);
      if (localStorage.getItem(key) !== expected) return false;
      try {
        if (next === null) localStorage.removeItem(key);
        else localStorage.setItem(key, next);
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === 'QuotaExceededError') throw new SyncCapacityError();
        throw cause;
      }
      return true;
    },
    describe(id, value, other) {
      if (id !== slot) return m.opening_lab_invalid();
      const saved = checked(value);
      return [scenarioSummary(saved), other && difference(saved, checked(other))].filter(Boolean).join(' · ');
    },
  };
}
