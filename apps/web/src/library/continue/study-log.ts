import { sameRange } from './study-window';
import {
  withoutPause,
  logLimit,
  passageId,
  type Decision,
  type Deck,
  type StudyCard,
  type StudySet,
} from './study-deck';

export type StudyChange =
  | { decision: Decision }
  | { imported: ReadonlySet<string> }
  | { undo: Deck }
  | { reset: string };

// The count explains a smaller set without retaining an obsolete private bookmark ID.
function retainMembers(set: StudySet, keep: (key: string) => boolean): StudySet {
  const keys = set.keys.filter(keep);
  return { ...set, keys, retired: set.retired + set.keys.length - keys.length };
}

// Apply an explicit set edit to the current deck and to the pending card Undo.
// The earlier deck may lack a new source or have a different import at that key.
export function editStudySet(
  deck: Deck,
  original: string | undefined,
  next?: StudySet,
  replaced?: ReadonlySet<string>,
): Deck {
  const { sets = [], ...rest } = deck;
  const updated = sets.slice();
  const index = original === undefined ? sets.length : sets.findIndex((set) => set.name === original);
  if (index < 0) return deck;
  if (next) {
    const present = new Set(deck.cards.map((card) => passageId(card.target)));
    updated[index] = retainMembers(next, (key) => present.has(key) && !replaced?.has(key));
  } else updated.splice(index, 1);
  return updated.length ? { ...rest, sets: updated } : rest;
}

export function changedDeck(deck: Deck, cards: StudyCard[], change?: StudyChange): Deck {
  const next = changeCards(deck, cards, change);
  // Undo restores cards, never an older pause. Reusing a bookmark cannot attach a different question.
  const { paused } = deck;
  if (!paused) return next.paused ? withoutPause(next) : next;
  const before = new Map(deck.cards.map((card) => [passageId(card.target), card]));
  const unchanged = new Set<string>();
  for (const card of next.cards) {
    const key = passageId(card.target);
    const previous = before.get(key);
    if (previous?.prompt === card.prompt && sameRange(previous.range, card.range)) unchanged.add(key);
  }
  const remaining = paused.remaining.filter((key) => unchanged.has(key));
  const revisit = paused.revisit.filter((key) => unchanged.has(key));
  const removed = paused.removed + paused.remaining.length + paused.revisit.length - remaining.length - revisit.length;
  return { ...next, paused: { ...paused, remaining, revisit, removed } };
}

function changeCards(deck: Deck, cards: StudyCard[], change?: StudyChange): Deck {
  const { version, log, sets } = deck;
  if (change && 'undo' in change) return { ...change.undo, version };
  if (change && 'decision' in change) {
    return { ...deck, cards, ...(log && { log: [change.decision, ...log].slice(0, logLimit) }) };
  }
  if (change && 'reset' in change) {
    return { ...deck, cards, ...(log && { log: log.filter(({ key }) => key !== change.reset) }) };
  }
  const retained = new Set(cards.map(({ target }) => passageId(target)));
  const keep = (key: string) => retained.has(key) && !change?.imported.has(key);
  return {
    version,
    cards,
    ...(log && { log: log.filter(({ key }) => keep(key)) }),
    ...(sets && { sets: sets.map((set) => retainMembers(set, keep)) }),
  };
}

export type Period = 'today' | 'week' | 'all';

export function midnightAfter(time: number) {
  return new Date(time).setHours(24, 0, 0, 0);
}

export function reviewLog(cards: StudyCard[], log: Decision[], period: Period, now: number) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (period === 'week') start.setDate(start.getDate() - 6);
  const end = midnightAfter(now);
  // Compare each card to the whole retained log. A missing grade has no known date or cause.
  const byKey = new Map(
    cards.map((card) => [passageId(card.target), { card, reviews: card.reviews, misses: card.misses }]),
  );
  const totals = new Map<string, { card: StudyCard; latest: Decision; misses: number; reviews: number }>();
  const recent = [];
  let misses = 0;
  // Log order preserves separate taps even with identical timestamps or a clock correction.
  for (const entry of log) {
    const { key, at, grade } = entry;
    const remaining = byKey.get(key);
    if (!remaining) continue;
    remaining.reviews--;
    if (grade === 'again') remaining.misses--;
    if (period !== 'all' && (at < start.getTime() || at >= end)) continue;
    const { card } = remaining;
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
  const remaining = [...byKey.values()];
  const unlogged = remaining.some((item) => item.misses > 0)
    ? 'misses'
    : remaining.some((item) => item.reviews > 0)
      ? 'reviews'
      : undefined;
  return { recent, missed, misses, questions: totals.size, unlogged };
}
