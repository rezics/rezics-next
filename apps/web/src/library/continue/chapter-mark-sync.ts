import * as v from 'valibot';
import { SyncCapacityError, type SyncAdapter } from '@rezics/account-sync/core';
import { syncLimits } from '@rezics/operations/account-sync';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { markedChapter } from './chapter-coordinate';
import { chapterMarkScope, markStore } from './chapter-marks';

const markLimit = syncLimits.entries;
const ownerKeys = (owner: string) => IDBKeyRange.bound([owner], [owner, []], false, true);
const encoder = new TextEncoder();
type Mark = v.InferOutput<typeof markedChapter>;

function keyFor(owner: string, { subjectId, catalogueId, language, occurrence, body }: Mark) {
  return [...chapterMarkScope(owner, subjectId, catalogueId, language), occurrence, body];
}

// Address the exact edition, language, placement and text. The service scopes IDs to the account.
async function markId({ subjectId, catalogueId, language, occurrence, body }: Mark) {
  const bytes = encoder.encode(JSON.stringify([subjectId, catalogueId, language ?? '', occurrence, body]));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromKey(key: IDBValidKey, owner: string): Mark {
  if (!Array.isArray(key) || key.length !== 6 || key[0] !== owner) throw new Error('Invalid read mark');
  const [, subjectId, catalogueId, language, occurrence, body] = key;
  return v.parse(markedChapter, { subjectId, catalogueId, occurrence, body, ...(language !== '' && { language }) });
}

export function chapterMarkSync(owner: string): SyncAdapter<'chapter-marks'> {
  return {
    owner,
    area: 'chapter-marks',
    async read(signal) {
      const keys = await markStore(signal, 'readonly', (store) => {
        const range = ownerKeys(owner);
        const keys = store.getAllKeys(range, markLimit + 1);
        const values = store.getAll(range, markLimit + 1);
        return () => {
          if (keys.result.length > markLimit) throw new SyncCapacityError();
          if (values.result.some((value) => value !== true)) throw new Error('Unreadable chapter marks');
          return keys.result;
        };
      });
      const rows = new Map<string, string>();
      for (let i = 0; i < keys.length; i += 32) {
        signal.throwIfAborted();
        const batch = await Promise.all(
          keys.slice(i, i + 32).map(async (key) => {
            const mark = fromKey(key, owner);
            return [await markId(mark), JSON.stringify(mark)] as const;
          }),
        );
        for (const [id, value] of batch) rows.set(id, value);
      }
      return rows;
    },
    describe(id, value) {
      try {
        const { occurrence, language, body } = v.parse(markedChapter, JSON.parse(value));
        return [language, shortenIdentifier(occurrence), shortenIdentifier(body.split('/')[3]!, [], 6)]
          .filter(Boolean)
          .join(' / ');
      } catch {
        return shortenIdentifier(id);
      }
    },
    async apply(id, expected, next, signal) {
      // Presence means read. A changed text uses another key, never a replacement value.
      const value = next ?? expected;
      if (!value || (next !== null && expected !== null && next !== expected)) return false;
      let mark: Mark;
      try {
        mark = v.parse(markedChapter, JSON.parse(value));
        if (JSON.stringify(mark) !== value || (await markId(mark)) !== id) return false;
      } catch {
        return false;
      }
      return markStore(signal, 'readwrite', (store) => {
        const key = keyFor(owner, mark);
        const prior = store.get(key);
        let result: 'unchanged' | 'applied' | 'capacity' = 'unchanged';
        prior.onsuccess = () => {
          if (prior.result !== (expected === null ? undefined : true)) return;
          if (next === null) {
            store.delete(key);
            result = 'applied';
            return;
          }
          const count = store.count(ownerKeys(owner));
          count.onsuccess = () => {
            if (prior.result !== true && count.result >= markLimit) {
              result = 'capacity';
              return;
            }
            store.put(true, key);
            result = 'applied';
          };
        };
        return () => {
          if (result === 'capacity') throw new SyncCapacityError();
          return result === 'applied';
        };
      });
    },
  };
}
