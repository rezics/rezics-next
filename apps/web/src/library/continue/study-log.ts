import { logLimit, passageId, type Decision, type Deck, type StudyCard } from './study-deck';

export type StudyChange = { decision: Decision } | { imported: ReadonlySet<string> } | { undo: Deck };

export function changedDeck(deck: Deck, cards: StudyCard[], change?: StudyChange): Deck {
  const { version, log } = deck;
  if (change && 'undo' in change) return { ...change.undo, version };
  if (!log) return { version, cards };
  if (change && 'decision' in change) {
    return { version, cards, log: [change.decision, ...log].slice(0, logLimit) };
  }
  // Changing source drops the old key. Transfer may also replace a card under the same key.
  const retained = new Set(cards.map(({ target }) => passageId(target)));
  return { version, cards, log: log.filter(({ key }) => retained.has(key) && !change?.imported.has(key)) };
}

export type Period = 'today' | 'week' | 'all';

export function midnightAfter(time: number) {
  return new Date(time).setHours(24, 0, 0, 0);
}

export function reviewLog(cards: StudyCard[], log: Decision[], period: Period, now: number, only?: string) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (period === 'week') start.setDate(start.getDate() - 6);
  const end = midnightAfter(now);
  const byKey = new Map(cards.map((card) => [passageId(card.target), card]));
  const totals = new Map<string, { card: StudyCard; latest: Decision; misses: number; reviews: number }>();
  const recent = [];
  let misses = 0;
  // Log order preserves separate taps even with identical timestamps or a clock correction.
  for (const entry of log) {
    const { key, at, grade } = entry;
    if (only && key !== only) continue;
    if (period !== 'all' && (at < start.getTime() || at >= end)) continue;
    const card = byKey.get(key);
    if (!card) continue;
    recent.push({ card, entry });
    const total = totals.get(key) ?? { card, latest: entry, reviews: 0, misses: 0 };
    total.reviews++;
    if (grade === 'again') {
      total.misses++;
      misses++;
    }
    totals.set(key, total);
  }
  const missed = [...totals.values()].filter((total) => total.misses).sort((a, b) => b.misses - a.misses);
  return { recent, missed, misses, questions: totals.size };
}
