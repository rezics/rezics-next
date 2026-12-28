import * as v from 'valibot';
import { syncChanged } from '../../account-sync';
import { studyRange } from './study-window';
import { hostedId } from '../../books/reader/native-api';
import type { PassageKey } from './passage-directory-read';

export const cardLimit = 256;
export const promptLimit = 360;
export const retryMinutes = 10;
const minute = 60_000;
const day = 1440 * minute;
const count = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const card = v.strictObject({
  target: v.strictObject({ catalogueId: hostedId, publicationRevisionId: hostedId, id: hostedId }),
  range: v.exactOptional(studyRange),
  prompt: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(promptLimit)),
  due: v.pipe(count, v.maxValue(8_640_000_000_000_000)),
  days: v.pipe(count, v.maxValue(365)),
  reviews: count,
  misses: count,
});
export type StudyCard = v.InferOutput<typeof card>;
export function passageId({ catalogueId, publicationRevisionId, id }: PassageKey) {
  return [catalogueId, publicationRevisionId, id].join('/');
}
export const studyCards = v.pipe(
  v.array(card),
  v.maxLength(cardLimit),
  v.check((cards) => new Set(cards.map(({ target }) => passageId(target))).size === cards.length),
  v.check((cards) =>
    cards.every(
      ({ reviews, misses, days }) =>
        reviews < Number.MAX_SAFE_INTEGER && misses <= reviews && (days ? reviews > misses : !reviews || misses > 0),
    ),
  ),
);
export const setLimit = 16;
export const setNameLimit = 64;
export function setNameKey(name: string) {
  return name.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

const studySet = v.strictObject({
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(setNameLimit)),
  keys: v.pipe(v.array(v.string()), v.maxLength(cardLimit)),
  retired: v.pipe(count, v.maxValue(cardLimit)),
});
export type StudySet = v.InferOutput<typeof studySet>;

export const logLimit = 256;
const grades = ['again', 'good', 'easy'] as const;
const decision = v.strictObject({
  key: v.string(),
  at: v.pipe(count, v.maxValue(8_640_000_000_000_000)),
  grade: v.picklist(grades),
});
export type Decision = v.InferOutput<typeof decision>;
export const pauseDays = 7;
const pauseSize = v.pipe(count, v.maxValue(cardLimit));
const queue = v.pipe(v.array(v.string()), v.maxLength(cardLimit));
const paused = v.strictObject({
  remaining: queue,
  revisit: queue,
  total: v.pipe(pauseSize, v.minValue(1)),
  removed: pauseSize,
  expires: v.pipe(count, v.maxValue(8_640_000_000_000_000)),
});
export type Paused = v.InferOutput<typeof paused>;

// The 4,096 possible memberships use positions in this exact snapshot, never references to another record.
const member = v.pipe(count, v.maxValue(cardLimit - 1));
const compactSet = v.strictObject({
  ...studySet.entries,
  keys: v.pipe(v.array(member), v.maxLength(cardLimit)),
});
const gradesLog = v.exactOptional(v.pipe(v.array(decision), v.maxLength(logLimit)));
export const studyRecord = v.strictObject({
  format: v.literal(1),
  cards: studyCards,
  paused: v.exactOptional(paused),
  sets: v.exactOptional(v.pipe(v.array(compactSet), v.maxLength(setLimit))),
  log: gradesLog,
});

export const deckSchema = v.pipe(
  v.strictObject({
    version: v.nullable(v.pipe(v.string(), v.uuid())),
    cards: studyCards,
    paused: v.exactOptional(paused),
    sets: v.exactOptional(v.pipe(v.array(studySet), v.maxLength(setLimit))),
    // Absent until this reader opts in. An empty array means recording is on.
    log: gradesLog,
  }),
  v.check(({ cards, log, sets = [], paused }) => {
    if (new Set(sets.map((set) => setNameKey(set.name))).size !== sets.length) return false;
    const keys = new Set(cards.map(({ target }) => passageId(target)));
    if (paused) {
      const pending = [...paused.remaining, ...paused.revisit];
      if (
        pending.length + paused.removed > paused.total ||
        (!pending.length && !paused.removed) ||
        new Set(pending).size !== pending.length ||
        !pending.every((key) => keys.has(key))
      )
        return false;
    }
    return (
      (!log || log.every(({ key }) => keys.has(key))) &&
      sets.every(
        (set) =>
          set.keys.length + set.retired <= cardLimit &&
          set.keys.length + set.retired > 0 &&
          new Set(set.keys).size === set.keys.length &&
          set.keys.every((key) => keys.has(key)),
      )
    );
  }),
);
export type Deck = v.InferOutput<typeof deckSchema>;

export function withoutPause({ paused: _paused, ...deck }: Deck): Deck {
  return deck;
}

export function unexpired(deck: Deck) {
  return deck.paused && deck.paused.expires <= Date.now() ? withoutPause(deck) : deck;
}

export function newCard(target: PassageKey, prompt: string): StudyCard {
  return { target, prompt, due: Date.now(), days: 0, reviews: 0, misses: 0 };
}

/** Preview and commit share the interval. A miss restarts the sequence. */
export function schedule(card: StudyCard) {
  const intervals = { again: 0, good: Math.min(180, card.days * 2 || 1), easy: Math.min(365, card.days * 3 || 3) };
  return grades.map((grade) => {
    const days = intervals[grade];
    const delay = days ? days * day : retryMinutes * minute;
    return {
      grade,
      days,
      delay,
      apply() {
        const at = Date.now();
        return {
          rated: {
            ...card,
            days,
            due: at + delay,
            reviews: card.reviews + 1,
            misses: card.misses + Number(grade === 'again'),
          },
          decision: { key: passageId(card.target), grade, at },
        };
      },
    };
  });
}

function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rezics-reader-study', 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore('decks');
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject();
    };
    request.onsuccess = () => (blocked ? request.result.close() : resolve(request.result));
  });
}

type Result = { state: 'ready'; deck: Deck } | { state: 'unavailable' | 'conflict' };

/** Compare and replace one bounded, reader-owned set in one transaction, including for Undo. */
export async function studyDeck(
  reader: string,
  signal: AbortSignal,
  change?: Deck | ((stored: Deck) => Deck | undefined),
): Promise<Result> {
  const unavailable = { state: 'unavailable' } as const;
  if (!reader || signal.aborted) return unavailable;
  try {
    const database = await connect();
    try {
      if (signal.aborted) return unavailable;
      return await new Promise<Result>((resolve) => {
        const tx = database.transaction('decks', 'readwrite');
        const store = tx.objectStore('decks');
        const request = store.get(reader);
        const abort = () => {
          try {
            tx.abort();
          } catch {
            // Already committed when the session retired.
          }
        };
        signal.addEventListener('abort', abort, { once: true });
        let result: Result = unavailable;
        const finish = (value: Result) => {
          signal.removeEventListener('abort', abort);
          resolve(value);
        };
        let wrote = false;
        const write = (value: Deck) => {
          try {
            store.put(value, reader);
            wrote = true;
          } catch {
            // Some browser storage failures occur synchronously inside the request callback.
            abort();
          }
        };
        // Failure to purge an expired pause cannot prevent reading the rest of the deck.
        tx.onabort = () => finish(!change && !signal.aborted ? result : unavailable);
        tx.oncomplete = () => {
          finish(signal.aborted ? unavailable : result);
          if (wrote && typeof change !== 'function') syncChanged(reader, 'study');
        };
        request.onsuccess = () => {
          const saved = v.safeParse(
            deckSchema,
            request.result === undefined ? { version: null, cards: [] } : request.result,
          );
          if (!saved.success) return;
          if (!change) {
            // Expiry removes only the checkpoint. A later stale write cannot restore it.
            const current = unexpired(saved.output);
            if (current !== saved.output) write(current);
            result = { state: 'ready', deck: current };
            return;
          }
          // A remote replacement must still match the exact local data inside this transaction.
          const proposed = typeof change === 'function' ? change(unexpired(saved.output)) : change;
          if (!proposed || proposed.version !== saved.output.version) {
            result = { state: 'conflict' };
            return;
          }
          const next = v.safeParse(deckSchema, { ...unexpired(proposed), version: crypto.randomUUID() });
          if (!next.success) return;
          write(next.output);
          result = { state: 'ready', deck: next.output };
        };
      });
    } finally {
      database.close();
    }
  } catch {
    return unavailable;
  }
}
