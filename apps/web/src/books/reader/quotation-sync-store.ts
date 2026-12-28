import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import * as v from 'valibot';
import { SyncCapacityError, syncChanged, syncLimits, type SyncAdapter } from '../../account-sync';
import { readingAddressSchema } from './checkpoint-api';
import {
  devicePassageKey,
  devicePassageLimit,
  devicePassageRows,
  devicePassageStore,
  openPassages,
  quotationSelector,
  sameDevicePassage,
  type DevicePassageBookmark,
} from './device-passage-bookmarks';
import { passageBookmarkName, passageBookmarkPosition } from './passage-bookmarks';

const area = 'passage-bookmarks';
const maximum = syncLimits.entries;
const account = v.pipe(v.string(), v.uuid());
export const isQuotationOwner = (owner: string) => v.is(account, owner);
const record = v.strictObject({
  name: v.pipe(
    passageBookmarkName,
    v.check((name) => name === name.trim()),
  ),
  address: readingAddressSchema({ documentPosition: passageBookmarkPosition, quotation: quotationSelector }),
});
type Copy = v.InferOutput<typeof record>;
export type SavedQuotation = Copy & { id: string };

// The same occurrence on two devices competes on name. The name never chooses the location.
function identity({ address }: Copy) {
  return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(address))));
}

function decode(id: string, value: string): Copy {
  if (value.length > 4096) throw new Error('Invalid quotation size');
  const copy = v.parse(record, JSON.parse(value));
  if (identity(copy) !== id || JSON.stringify(copy) !== value) throw new Error('Invalid quotation reference');
  return copy;
}

/** Array keys never overlap the original device-only string buckets. */
export function quotationLibrary(owner: string, current: () => boolean) {
  const prefix = [area, owner];
  function range(key: string[]) {
    return IDBKeyRange.bound(key, [...key, []], false, true);
  }

  async function access<T>(
    signal: AbortSignal,
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore, finish: (result: T) => void) => void,
  ): Promise<T> {
    if (signal.aborted || !current() || !isQuotationOwner(owner)) throw new Error('Inactive reader');
    const db = await openPassages();
    try {
      return await new Promise<T>((resolve, reject) => {
        if (signal.aborted || !current()) return reject(new Error('Inactive reader'));
        const tx = db.transaction(devicePassageStore, mode);
        const abort = () => {
          try {
            tx.abort();
          } catch {
            // The final commit may already have settled.
          }
        };
        let outcome: { value: T } | undefined;
        signal.addEventListener('abort', abort, { once: true });
        tx.onabort = tx.oncomplete = (event) => {
          signal.removeEventListener('abort', abort);
          if (event.type === 'complete' && outcome && current() && !signal.aborted) resolve(outcome.value);
          else reject(new Error('Quotation storage unavailable'));
        };
        run(tx.objectStore(devicePassageStore), (value) => {
          outcome = { value };
        });
      });
    } finally {
      db.close();
    }
  }

  async function list(signal: AbortSignal, catalogueId?: string) {
    const key = catalogueId ? [...prefix, catalogueId] : prefix;
    const limit = catalogueId ? devicePassageLimit : maximum;
    const [keys, values] = await access<[IDBValidKey[], unknown[]]>(signal, 'readonly', (store, finish) => {
      const scope = range(key);
      const keys = store.getAllKeys(scope, limit + 1);
      const rows = store.getAll(scope, limit + 1);
      rows.onsuccess = () => finish([keys.result, rows.result]);
    });
    if (keys.length > limit) throw new SyncCapacityError();
    return values.map((value, index) => {
      const copy = v.parse(record, value);
      const id = identity(copy);
      if (JSON.stringify(keys[index]) !== JSON.stringify([...prefix, copy.address.catalogueId, id]))
        throw new Error('Invalid quotation key');
      return { id, ...copy };
    });
  }

  // Compare the exact local value and, on deliberate adoption, the selected device source in one transaction.
  async function change(
    id: string,
    expected: string | null,
    next: string | null,
    signal: AbortSignal,
    edit?: { kind: 'add'; source: DevicePassageBookmark } | { kind: 'remove' },
  ) {
    const before = expected === null ? null : decode(id, expected);
    const after = next === null ? null : decode(id, next);
    const copy = before ?? after;
    if (!copy) return false;
    const book = [...prefix, copy.address.catalogueId];
    const key = [...book, id];
    const result = await access<boolean | 'full'>(signal, 'readwrite', (store, finish) => {
      const source = edit?.kind === 'add' ? edit.source : undefined;
      const local = source && store.get(devicePassageKey(owner, copy.address.catalogueId));
      const prior = store.get(key);
      const total = !before && store.count(range(prefix));
      const count = store.count(range(book));
      count.onsuccess = () => {
        if (!current() || signal.aborted) return finish(false);
        if (source && local) {
          const rows = v.safeParse(devicePassageRows, local.result);
          const saved = rows.success && rows.output.find((item) => item.id === source.id);
          if (!saved || saved.name !== copy.name || !sameDevicePassage(saved.address, copy.address))
            return finish(false);
        }
        const old = v.safeParse(v.nullable(record), prior.result === undefined ? null : prior.result);
        if (!old.success || (old.output === null ? null : JSON.stringify(old.output)) !== expected)
          return finish(false);
        if (total && (total.result >= maximum || count.result >= devicePassageLimit)) return finish('full');
        if (after) store.put(after, key);
        else store.delete(key);
        // Closing the disclosure can retire its caller while this transaction is committing.
        if (edit) store.transaction.addEventListener('complete', () => syncChanged(owner, area), { once: true });
        finish(true);
      };
    });
    if (result === 'full') throw new SyncCapacityError();
    return result;
  }

  const adapter: SyncAdapter = {
    area,
    owner,
    async read(signal) {
      return new Map((await list(signal)).map(({ id, ...copy }) => [id, JSON.stringify(copy)]));
    },
    apply: (id, expected, next, signal) => change(id, expected, next, signal),
    describe: (id, value) => decode(id, value).name,
  };
  return {
    adapter,
    list,
    add(source: DevicePassageBookmark, signal: AbortSignal) {
      const copy = v.parse(record, { name: source.name, address: source.address });
      return change(identity(copy), null, JSON.stringify(copy), signal, { kind: 'add', source });
    },
    remove({ id, ...copy }: SavedQuotation, signal: AbortSignal) {
      return change(id, JSON.stringify(copy), null, signal, { kind: 'remove' });
    },
  };
}
