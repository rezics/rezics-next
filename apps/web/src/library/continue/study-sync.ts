import * as v from 'valibot';
import { SyncCapacityError, type SyncAdapter } from '../../account-sync';
import { getLocale } from '../../paraglide/runtime.js';
import { readingSyncCopy } from './reading-sync-copy';
import { comparisonLabels } from './comparison-reference';
import { compareCards } from './study-file';
import { m } from '../../paraglide/messages.js';
import {
  cardLimit,
  deckSchema,
  logLimit,
  setLimit,
  passageId,
  setNameKey,
  studyDeck,
  studyRecord,
  unexpired,
  type Decision,
  type Deck,
  type StudyCard,
  type StudySet,
} from './study-deck';
import { changedDeck } from './study-log';

const id = 'deck';
const keyOf = (card: StudyCard) => passageId(card.target);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// The device version guards a single transaction. Empty recording is distinct from recording turned off.
function encode({ cards, sets, paused, log }: Deck) {
  if (!cards.length && !sets?.length && !paused && !log) return null;
  const index = new Map(cards.map((card, i) => [keyOf(card), i]));
  return JSON.stringify({
    format: 1,
    cards,
    ...(paused && { paused }),
    ...(sets?.length && {
      sets: sets.map(({ name, keys, retired }) => ({
        name,
        keys: keys.map((key) => index.get(key)),
        retired,
      })),
    }),
    ...(log && { log }),
  });
}

function decode(value: string | null): Deck {
  if (value === null) return { version: null, cards: [] };
  const { format: _format, sets, ...record } = v.parse(studyRecord, JSON.parse(value), { abortEarly: true });
  const keys = record.cards.map(keyOf);
  const deck = v.parse(
    deckSchema,
    {
      ...record,
      version: null,
      ...(sets && { sets: sets.map((set) => ({ ...set, keys: set.keys.map((i) => keys[i]) })) }),
    },
    { abortEarly: true },
  );
  if (encode(deck) !== value) throw new Error('Invalid study record');
  return unexpired(deck);
}

function choose<T>(base: T, local: T, remote: T): T {
  if (same(local, remote) || same(base, remote)) return local;
  if (same(base, local)) return remote;
  // An edit to a removed item needs a decision. Never infer a winner from the device clock.
  throw new Error('Overlapping study changes');
}

function combine<T>(
  key: (row: T) => string,
  base: T[],
  local: T[],
  remote: T[],
  resolve: (old: T | undefined, here: T | undefined, there: T | undefined) => T | undefined = choose,
) {
  const byKey = (rows: T[]) => new Map(rows.map((row) => [key(row), row]));
  const old = byKey(base);
  const here = byKey(local);
  const there = byKey(remote);
  const rows: T[] = [];
  for (const id of new Set([...old.keys(), ...here.keys(), ...there.keys()])) {
    const row = resolve(old.get(id), here.get(id), there.get(id));
    if (row) rows.push(row);
  }
  return rows;
}

// Card removal also retires memberships. Independent removals from one set commute.
function membership(old?: StudySet, here?: StudySet, there?: StudySet) {
  if (old && here && there) {
    const losses = (set: StudySet) => {
      const kept = new Set(set.keys);
      return (
        old.name === set.name &&
        old.keys.length + old.retired === set.keys.length + set.retired &&
        same(
          old.keys.filter((key) => kept.has(key)),
          set.keys,
        )
      );
    };
    if (losses(here) && losses(there)) {
      const keep = new Set(there.keys);
      const keys = here.keys.filter((key) => keep.has(key));
      return { name: old.name, keys, retired: old.retired + old.keys.length - keys.length };
    }
  }
  return choose(old, here, there);
}

function byQuestion(entries: Decision[]) {
  const groups = new Map<string, Decision[]>();
  for (const entry of entries) {
    const previous = groups.get(entry.key);
    if (previous) previous.push(entry);
    else groups.set(entry.key, [entry]);
  }
  return groups;
}

function decisions(base: Deck, local: Deck, remote: Deck) {
  // Explicit erasure stops recording. Never repopulate a cleared log with another device's history.
  if (base.log && (!local.log || !remote.log)) return;
  const before = base.log ?? [];
  const a = local.log;
  const b = remote.log;
  if (!a || !b) return a ?? b;
  if (same(a, b) || same(a, before) || same(b, before)) return choose(before, a, b);
  const old = byQuestion(before);
  const here = byQuestion(a);
  const there = byQuestion(b);
  const fromHere = new Set<string>();
  for (const key of new Set([...old.keys(), ...here.keys(), ...there.keys()])) {
    if (choose(old.get(key), here.get(key), there.get(key)) === here.get(key)) fromHere.add(key);
  }
  // Keep the original log order even after a clock correction. Count identical taps separately.
  const counts = new Map<string, number>();
  const localEntries = a.filter(({ key }) => fromHere.has(key));
  const remoteEntries = b.filter(({ key }) => !fromHere.has(key));
  for (const entry of [...localEntries, ...remoteEntries]) {
    const row = JSON.stringify(entry);
    counts.set(row, (counts.get(row) ?? 0) + 1);
  }
  const take = (entry: Decision) => {
    const row = JSON.stringify(entry);
    const count = counts.get(row);
    if (!count) return false;
    counts.set(row, count - 1);
    return true;
  };
  const retained = before.filter(take);
  const left = localEntries.filter(take);
  const right = remoteEntries.filter(take);
  const entries: Decision[] = [];
  let i = 0,
    j = 0;
  while ((i < left.length || j < right.length) && entries.length < logLimit) {
    entries.push(j >= right.length || (i < left.length && left[i]!.at >= right[j]!.at) ? left[i++]! : right[j++]!);
  }
  return [...entries, ...retained].slice(0, logLimit);
}

function reconcile(base: Deck, local: Deck, remote: Deck) {
  const cards = combine(keyOf, base.cards, local.cards, remote.cards);
  const sets = combine((set) => setNameKey(set.name), base.sets ?? [], local.sets ?? [], remote.sets ?? [], membership);
  if (cards.length > cardLimit || sets.length > setLimit) throw new SyncCapacityError();
  const log = decisions(base, local, remote);
  // Ignore automatic pruning when comparing explicit pauses. Prune once more against the merged questions.
  const explicit = (next: Deck) => (same(changedDeck(base, next.cards).paused, next.paused) ? base : next);
  const left = explicit(local);
  const right = explicit(remote);
  const picked = choose(base.paused, left.paused, right.paused);
  const paused = changedDeck(picked === left.paused ? left : right, cards).paused;
  return v.parse(deckSchema, {
    version: null,
    cards,
    ...(sets.length && { sets }),
    ...(log && { log }),
    ...(paused && { paused }),
  });
}

export function studySync(owner: string): SyncAdapter {
  return {
    owner,
    area: 'study',
    async read(signal) {
      const value = await studyDeck(owner, signal);
      if (value.state !== 'ready') throw new Error('Study storage unavailable');
      const record = encode(value.deck);
      return record ? new Map([[id, record]]) : new Map();
    },
    async apply(key, expected, next, signal) {
      if (id !== key) return false;
      let updated: Deck;
      try {
        updated = decode(next);
      } catch {
        return false;
      }
      const result = await studyDeck(owner, signal, (current) =>
        encode(current) === expected ? { ...updated, version: current.version } : undefined,
      );
      return result.state === 'ready';
    },
    merge(key, base, local, remote) {
      if (key !== id || (base === null && (local === null || remote === null))) return;
      try {
        return encode(reconcile(decode(base), decode(local), decode(remote)));
      } catch (error) {
        if (error instanceof SyncCapacityError) throw error;
        return;
      }
    },
    describe(_key, value, other?: string | null) {
      const { cards, sets = [], log, paused } = decode(value);
      const peer = decode(other ?? null);
      const locale = getLocale();
      const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium' });
      const now = Date.now();
      const parts = [
        readingSyncCopy[locale].whole,
        m.study_count({
          total: cards.length,
          due: cards.filter((card) => card.due <= now).length,
        }),
      ];
      const { rows } = compareCards(peer.cards, cards);
      const targets = [...cards, ...peer.cards].map((card) => card.target);
      // Display the conflicting questions ahead of independent additions, without revealing their answers.
      for (const { incoming: card, local } of rows.slice(0, 3)) {
        const due =
          local && local.due !== card.due && date.format(local.due) === date.format(card.due)
            ? new Date(card.due).toISOString()
            : date.format(card.due);
        parts.push(card.prompt, ...comparisonLabels(card.target, targets));
        if (card.reviews !== local?.reviews || card.misses !== local?.misses) {
          parts.push(m.study_history({ reviews: card.reviews, misses: card.misses }));
        }
        if (card.due !== local?.due || card.days !== local?.days) parts.push(m.study_next({ date: due }));
        if (!same(card.range, local?.range)) {
          parts.push(
            card.range
              ? m.study_window_range({ start: card.range.start + 1, end: card.range.end })
              : m.study_window_default(),
          );
        }
      }
      if (rows.length > 3) parts.push('+' + (rows.length - 3));
      if (!same(sets, peer.sets ?? [])) {
        parts.push(m.study_group_list({ count: sets.length }));
        const byName = new Map(peer.sets?.map((set) => [setNameKey(set.name), set]));
        const byKey = new Map(cards.map((card) => [keyOf(card), card.prompt]));
        for (const set of sets) {
          const previous = byName.get(setNameKey(set.name));
          if (same(set, previous)) continue;
          const earlier = new Set(previous?.keys);
          const members = set.keys.filter((key) => !earlier.has(key));
          parts.push(
            set.name,
            m.study_group_changes({
              added: members.length,
              removed: earlier.size + members.length - set.keys.length,
              count: set.keys.length,
            }),
          );
          for (const key of members.slice(0, 2)) parts.push(byKey.get(key)!);
        }
      }
      if (log && !same(log, peer.log))
        parts.push(
          m.study_log_summary({
            grades: log.length,
            cards: byQuestion(log).size,
            misses: log.filter((entry) => entry.grade === 'again').length,
          }),
        );
      if (paused && !same(paused, peer.paused)) {
        parts.push(
          m.study_set_practicing({ total: paused.total, left: paused.remaining.length, later: paused.revisit.length }),
        );
        const next = cards.find((card) => keyOf(card) === (paused.remaining[0] ?? paused.revisit[0]));
        if (next) parts.push(next.prompt);
        if (paused.expires !== peer.paused?.expires)
          parts.push(readingSyncCopy[locale].until.replace('{date}', date.format(paused.expires)));
      }
      return parts.join(' · ');
    },
  };
}
