import { challengeId, challengeOf, readChallenges, writeChallenge, type SavedChallenge } from './challenge-shelf';
import * as v from 'valibot';
import { m } from '../../../../paraglide/messages.js';
import { SyncCapacityError, syncChanged, type SyncAdapter } from '../../../../account-sync';
import { accountPlans, currentPlan, snapshot, storePlan, type SavedPlan } from './reading-plan';
import { portableReading } from './session-file';
import { changeSession, savedSessions, sessionKey, type Session, type SessionNote } from './session-notes';

const area = 'reading-plans';
const uuid = v.pipe(v.string(), v.uuid());
export const shelfOwner = (value: unknown) => (v.is(uuid, value) ? value : null);
const readingId = (row: Session) => 'reading_' + row.collectionId + '_' + row.id;
const planId = (collectionId: string) => 'plan_' + collectionId;
const accountPlan = v.strictObject({ collectionId: uuid, plan: snapshot });
export const shelfEvent = 'rezics:reading-shelf';

export function refreshShelf() {
  window.dispatchEvent(new Event(shelfEvent));
}

// Public titles and personal free text can themselves contain pasted capability URLs.
function safeText(text: string) {
  return !/(?:https?:)?\/\/\S+[?#]|[?&#](?:token|sig|signature|x-amz-[\w-]+|x-goog-[\w-]+|access_token|key-pair-id)=/i.test(
    text,
  );
}

function challenge(value: unknown) {
  const row = challengeOf(value);
  if (!safeText(row.title)) throw new Error('Unsafe challenge');
  return row;
}

function reading(value: unknown) {
  const row = v.parse(portableReading, value);
  if (![row.guide, row.title, row.chapter, row.question].every(safeText)) throw new Error('Unsafe reading');
  return row;
}

function calendar(value: unknown) {
  const row = v.parse(accountPlan, value);
  const { entries, visible } = row.plan;
  if (
    new Set(entries.map((entry) => entry.id)).size !== entries.length ||
    new Set(visible).size !== visible.length ||
    entries.some(
      (entry) =>
        !entry.chapter.trim() || /[\r\n]/.test(entry.chapter) || !safeText(entry.title) || !safeText(entry.chapter),
    )
  ) {
    throw new Error('Invalid calendar selection');
  }
  return row;
}

// Both local edits and inbound writes take the same lock, including edits in other tabs.
function locked<T>(owner: string, signal: AbortSignal, work: () => T): Promise<T> {
  v.parse(uuid, owner);
  return navigator.locks.request('rezics:reading-plans:' + owner, { signal }, () => {
    signal.throwIfAborted();
    return work();
  });
}

export function readingAdapter(owner: string): SyncAdapter {
  return {
    owner,
    area,
    async read(signal) {
      return locked(owner, signal, () => {
        const rows = savedSessions(owner);
        if (!rows) throw new Error('Unreadable reading shelf');
        const records = new Map<string, string>();
        for (const row of rows) records.set(readingId(row), JSON.stringify(reading(row)));
        for (const row of readChallenges(owner)) records.set(challengeId(row), JSON.stringify(challenge(row)));
        for (const [collectionId, plan] of Object.entries(accountPlans(owner))) {
          records.set(planId(collectionId), JSON.stringify(calendar({ collectionId, plan })));
          if (records.size > 4096) throw new SyncCapacityError();
        }
        return records;
      });
    },
    async apply(id, expected, next, signal) {
      return locked(owner, signal, () => {
        try {
          if (id.startsWith('challenge_')) {
            return writeChallenge(owner, id, expected, next === null ? null : challenge(JSON.parse(next)));
          }
          if (id.startsWith('plan_')) {
            const collectionId = v.parse(uuid, id.slice(5));
            const current = currentPlan(owner, collectionId);
            if ((current && JSON.stringify(calendar({ collectionId, plan: current }))) !== expected) return false;
            const incoming = next === null ? null : calendar(JSON.parse(next));
            if (incoming && collectionId !== incoming.collectionId) return false;
            return storePlan(owner, collectionId, incoming?.plan ?? null);
          }
          const rows = savedSessions(owner);
          if (!rows) return false;
          const current = rows.find((row) => readingId(row) === id);
          if ((current ? JSON.stringify(reading(current)) : null) !== expected) return false;
          const incoming = next === null ? null : reading(JSON.parse(next));
          const row = incoming ?? current;
          if (!row || readingId(row) !== id) return false;
          const result = changeSession(owner, row, current, incoming);
          if (result === 'full') throw new SyncCapacityError();
          return result === 'saved';
        } catch (error) {
          if (error instanceof SyncCapacityError) throw error;
          if (error instanceof DOMException && error.name === 'QuotaExceededError') throw new SyncCapacityError();
          return false;
        }
      });
    },
    describe(id, text) {
      try {
        const value = JSON.parse(text);
        if (id.startsWith('challenge_')) {
          const row = challenge(value);
          return [row.title, row.minimum + '/' + row.members.length, ...row.members.map((id) => id.slice(-8))].join(
            ' · ',
          );
        }
        if (id.startsWith('plan_')) {
          const { plan } = calendar(value);
          return plan.entries
            .map((entry) => [entry.day, entry.chapter, entry.title, entry.id.slice(-8)].join(' · '))
            .join(' / ');
        }
        const row = reading(value);
        return [
          row.guide,
          row.title,
          row.day,
          row.chapter,
          row.id.slice(-8),
          row.finished ? m.collection_session_finished() : m.collection_session_todo(),
          row.question,
        ]
          .filter(Boolean)
          .join(' · ');
      } catch {
        return id;
      }
    },
  };
}

export async function saveReading(
  owner: string | null,
  session: Session,
  previous: SessionNote | undefined,
  next: SessionNote | null,
  signal: AbortSignal,
  device?: SessionNote,
) {
  try {
    signal.throwIfAborted();
    const commit = () => {
      if (device) {
        const original = savedSessions(null)?.find((row) => sessionKey(row) === sessionKey(device));
        if (JSON.stringify(original) !== JSON.stringify(device)) return 'changed' as const;
      }
      if (owner && next) reading(next);
      return changeSession(owner, session, previous, next);
    };
    const result = owner ? await locked(owner, signal, commit) : commit();
    if (result === 'saved') {
      refreshShelf();
      if (owner) syncChanged(owner, area);
    }
    return result;
  } catch {
    return 'storage' as const;
  }
}

export async function saveCalendar(
  owner: string | null,
  collectionId: string,
  previous: SavedPlan | undefined,
  plan: SavedPlan | null,
  signal: AbortSignal,
) {
  try {
    signal.throwIfAborted();
    const commit = () => {
      if (
        JSON.stringify(currentPlan(owner, collectionId)) !==
        JSON.stringify(previous ? v.parse(snapshot, previous) : null)
      )
        return false;
      if (owner && plan) calendar({ collectionId, plan });
      return storePlan(owner, collectionId, plan);
    };
    const saved = owner ? await locked(owner, signal, commit) : commit();
    if (saved) {
      refreshShelf();
      if (owner) syncChanged(owner, area);
    }
    return saved;
  } catch {
    return false;
  }
}

export async function saveChallenge(
  owner: string | null,
  previous: SavedChallenge | undefined,
  next: SavedChallenge | null,
  signal: AbortSignal,
) {
  try {
    const row = previous ?? next;
    if (!row) return 'changed';
    signal.throwIfAborted();
    const commit = () =>
      writeChallenge(
        owner,
        challengeId(row),
        previous ? JSON.stringify(previous) : null,
        next && (owner ? challenge(next) : challengeOf(next)),
      );
    const saved = owner ? await locked(owner, signal, commit) : commit();
    if (!saved) return 'changed';
    refreshShelf();
    if (owner) syncChanged(owner, area);
    return 'saved';
  } catch (error) {
    return error instanceof SyncCapacityError ? 'full' : 'storage';
  }
}
