import * as v from 'valibot';
import { sharedSourceLimit } from '../public-reference';
import { sourceHref } from './evidence';
import { decodeWorkingFile, workingFile, workingFileLimit, type WorkingComparison } from './working-file';

export const projectLimit = 32;
export const projectNameLimit = 64;
const head = v.strictObject({
  id: v.pipe(v.string(), v.uuid()),
  version: v.pipe(v.string(), v.uuid()),
  name: v.pipe(
    v.string(),
    v.nonEmpty(),
    v.maxLength(projectNameLimit),
    v.check((s) => s === s.trim() && !/[\u0000-\u001f]/.test(s)),
  ),
  updated: v.pipe(v.number(), v.safeInteger(), v.minValue(0), v.maxValue(8.64e15)),
  count: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(sharedSourceLimit)),
});
export type ProjectHead = v.InferOutput<typeof head>;
const directory = v.pipe(
  v.array(head),
  v.maxLength(projectLimit),
  v.check(
    (entries) =>
      new Set(entries.map((row) => row.id)).size === entries.length &&
      new Set(entries.map((row) => row.name)).size === entries.length,
  ),
);

export type ProjectData = { text: string; paths: string[] };
export type Project = { head: ProjectHead; data: ProjectData };
export class ProjectError extends Error {
  constructor(readonly reason: 'conflict' | 'full' | 'taken' | 'invalid') {
    super(reason);
  }
}

// The empty string is a named blank project. All other content must round-trip as a working file.
// A failed new lookup must never add an unverified address to an autosaved project.
export function projectData(comparison: WorkingComparison, locale: string, known: string[] = []): ProjectData | null {
  const { claim, conclusion, sources } = comparison;
  if (!claim && !conclusion && !sources.length) return { text: '', paths: [] };
  const paths = sources.map((row) => sourceHref(row.request));
  if (sources.some((row, i) => !row.document && !known.includes(paths[i]!))) return null;
  const file = workingFile(comparison, locale);
  return file ? { text: file.text, paths } : null;
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rezics-research-projects', 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      request.result.createObjectStore('shelves');
      request.result.createObjectStore('files');
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Blocked'));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => (blocked ? request.result.close() : resolve(request.result));
  });
}

// All version comparisons, name checks and changes happen in one transaction.
// Reading the shelf never loads a project's private writing.
async function access<T>(
  owner: string,
  signal: AbortSignal,
  mode: IDBTransactionMode,
  apply: (entries: ProjectHead[], files: IDBObjectStore, finish: (value: T, next?: ProjectHead[]) => void) => void,
) {
  signal.throwIfAborted();
  const db = await openDatabase();
  try {
    signal.throwIfAborted();
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['shelves', 'files'], mode);
      const shelves = tx.objectStore('shelves');
      const files = tx.objectStore('files');
      const abort = () => {
        try {
          tx.abort();
        } catch {
          // The transaction already committed.
        }
      };
      signal.addEventListener('abort', abort, { once: true });
      let result: T;
      tx.onabort = () => {
        signal.removeEventListener('abort', abort);
        reject(tx.error);
      };
      tx.oncomplete = () => {
        signal.removeEventListener('abort', abort);
        if (signal.aborted) reject(signal.reason);
        else resolve(result);
      };
      const read = shelves.get(owner);
      read.onsuccess = () => {
        try {
          const entries = read.result === undefined ? [] : v.parse(directory, read.result, { abortEarly: true });
          apply(entries, files, (value, next) => {
            result = value;
            if (next?.length) shelves.put(next, owner);
            else if (next) shelves.delete(owner);
          });
        } catch (error) {
          abort();
          reject(error);
        }
      };
    });
  } finally {
    db.close();
  }
}

function requireVersion(entries: ProjectHead[], expected: ProjectHead) {
  if (!entries.some((item) => item.id === expected.id && item.version === expected.version))
    throw new ProjectError('conflict');
}

export function projectStore(owner: string) {
  return {
    list(signal: AbortSignal) {
      return access<ProjectHead[]>(owner, signal, 'readonly', (entries, _, done) => done(entries));
    },
    async open(expected: ProjectHead, locale: string, signal: AbortSignal) {
      const text = await access<unknown>(owner, signal, 'readonly', (entries, files, done) => {
        requireVersion(entries, expected);
        const file = files.get([owner, expected.id]);
        file.onsuccess = () => done(file.result);
      });
      try {
        if (typeof text !== 'string' || text.length > workingFileLimit) throw new ProjectError('invalid');
        const comparison: WorkingComparison = text
          ? decodeWorkingFile(new TextEncoder().encode(text), locale)
          : { claim: '', conclusion: '', sources: [] };
        if (comparison.sources.length !== expected.count) throw new ProjectError('invalid');
        const paths = comparison.sources.map((row) => sourceHref(row.request));
        // Paths are displayed in the current locale. Opening alone must never trigger a write.
        const data = projectData(comparison, locale, paths);
        if (!data) throw new ProjectError('invalid');
        return { comparison, project: { head: expected, data } };
      } catch {
        throw new ProjectError('invalid');
      }
    },
    save(name: string, data: ProjectData, signal: AbortSignal, previous?: ProjectHead) {
      return access<Project>(owner, signal, 'readwrite', (entries, files, done) => {
        if (previous) requireVersion(entries, previous);
        const rest = entries.filter((item) => item.id !== previous?.id);
        if (rest.length >= projectLimit) throw new ProjectError('full');
        if (rest.some((item) => item.name === name)) throw new ProjectError('taken');
        const item = v.parse(head, {
          id: previous?.id ?? crypto.randomUUID(),
          version: crypto.randomUUID(),
          updated: Date.now(),
          name,
          count: data.paths.length,
        });
        const key = [owner, item.id];
        if (previous) files.put(data.text, key);
        else files.add(data.text, key);
        done({ head: item, data }, [item, ...rest]);
      });
    },
    remove(expected: ProjectHead, signal: AbortSignal) {
      return access<ProjectHead[]>(owner, signal, 'readwrite', (entries, files, done) => {
        requireVersion(entries, expected);
        files.delete([owner, expected.id]);
        const rest = entries.filter((item) => item.id !== expected.id);
        done(rest, rest);
      });
    },
  };
}
