import * as v from 'valibot';
import { parseCatalogueJson } from '@rezics/definitions/catalogue';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { SyncCapacityError, syncChanged, type SyncAdapter } from '../../account-sync';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { knowledgeIdPattern } from '../public-address';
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
  // Two devices can independently name different projects alike. Only the ID identifies a project.
  v.check((entries) => new Set(entries.map((row) => row.id)).size === entries.length),
);

export type ProjectData = { text: string; paths: string[] };
export type Project = { head: ProjectHead; data: ProjectData };
export class ProjectError extends Error {
  constructor(readonly reason: 'conflict' | 'removed' | 'full' | 'taken' | 'invalid') {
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

function decode(text: unknown, locale: string, count?: number) {
  if (typeof text !== 'string' || text.length > workingFileLimit) throw new ProjectError('invalid');
  const comparison: WorkingComparison = text
    ? decodeWorkingFile(new TextEncoder().encode(text), locale)
    : { claim: '', conclusion: '', sources: [] };
  if (count !== undefined && comparison.sources.length !== count) throw new ProjectError('invalid');
  const paths = comparison.sources.map((row) => sourceHref(row.request));
  const data = projectData(comparison, locale, paths);
  if (!data) throw new ProjectError('invalid');
  return { comparison, data };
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
  const current = entries.find((item) => item.id === expected.id);
  if (!current) throw new ProjectError('removed');
  if (current.version !== expected.version) throw new ProjectError('conflict');
}

export function projectStore(owner: string) {
  // Signal a committed account edit even if its view retires before delivery.
  function changed() {
    if (owner.startsWith('account:')) syncChanged(owner.slice('account:'.length), 'research-projects');
  }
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
        // Paths are displayed in the current locale. Opening alone must never trigger a write.
        const { comparison, data } = decode(text, locale, expected.count);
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
        if (previous?.name !== name && rest.some((item) => item.name === name)) throw new ProjectError('taken');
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
        files.transaction.addEventListener('complete', changed, { once: true });
        done({ head: item, data }, [item, ...rest]);
      });
    },
    remove(expected: ProjectHead, signal: AbortSignal) {
      return access<ProjectHead[]>(owner, signal, 'readwrite', (entries, files, done) => {
        requireVersion(entries, expected);
        files.delete([owner, expected.id]);
        files.transaction.addEventListener('complete', changed, { once: true });
        const rest = entries.filter((item) => item.id !== expected.id);
        done(rest, rest);
      });
    },
  };
}

const transfer = v.strictObject({ name: head.entries.name, updated: head.entries.updated, data: v.unknown() });
function encode({ name, updated }: Pick<ProjectHead, 'name' | 'updated'>, data: ProjectData) {
  return JSON.stringify({ name, updated, data: data.text ? JSON.parse(data.text) : null });
}

// Use the same path locale on every device. Only the project opener relocalizes and fetches sources.
function packed(item: ProjectHead, text: unknown) {
  return encode(item, decode(text, 'en', item.count).data);
}

function unpack(value: string) {
  const input = v.parse(transfer, parseCatalogueJson(new TextEncoder().encode(value), workingFileLimit + 1024));
  const { data, comparison } = decode(input.data === null ? '' : JSON.stringify(input.data), 'en');
  if (encode(input, data) !== value) throw new ProjectError('invalid');
  return { name: input.name, updated: input.updated, data, comparison };
}

// A different name can accompany a change to the writing. Never splice together the arguments of
// two investigations, even if one device changed the question and the other changed the conclusion.
function mergeProject(_id: string, base: string | null, local: string | null, remote: string | null) {
  if (!local || !remote || !base) return;
  const original = unpack(base);
  const left = unpack(local);
  const right = unpack(remote);
  if (left.name !== right.name && left.name !== original.name && right.name !== original.name) return;
  if (
    left.data.text !== right.data.text &&
    left.data.text !== original.data.text &&
    right.data.text !== original.data.text
  )
    return;
  return encode(
    { name: left.name === original.name ? right.name : left.name, updated: Math.max(left.updated, right.updated) },
    left.data.text === original.data.text ? right.data : left.data,
  );
}

export function researchProjects(owner: string): SyncAdapter | null {
  if (!knowledgeIdPattern.test(owner)) return null;
  const shelf = 'account:' + owner;
  return {
    owner,
    area: 'research-projects',
    describe(id, value) {
      const { name, updated, comparison } = unpack(value);
      const when = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'medium' }).format(updated);
      const brief = (text: string) => (text.length > 80 ? text.slice(0, 79) + '…' : text);
      const labels = {
        supports: m.research_supports(),
        challenges: m.research_challenges(),
        unclear: m.research_unclear(),
      };
      return [
        name,
        shortenIdentifier(id),
        when,
        brief(comparison.claim),
        brief(comparison.conclusion),
        ...comparison.sources.map(({ request, previousFinding, comment }, index) =>
          [
            '[' + (index + 1) + ']',
            shortenIdentifier(request.revisionId ?? request.documentId),
            request.citation?.blockId && shortenIdentifier(request.citation.blockId),
            previousFinding && labels[previousFinding],
            brief(comment),
          ]
            .filter(Boolean)
            .join(' '),
        ),
      ]
        .filter(Boolean)
        .join(' · ');
    },
    merge: mergeProject,
    async read(signal) {
      // One snapshot includes the directory and at most 32 working files. A partial map could imply deletions.
      const rows = await access<[ProjectHead, unknown][]>(shelf, signal, 'readonly', (entries, files, done) => {
        const requests = entries.map((item) => files.get([shelf, item.id]));
        const last = requests.at(-1);
        if (!last) return done([]);
        last.onsuccess = () => done(entries.map((item, i) => [item, requests[i]!.result]));
      });
      return new Map(rows.map(([item, text]) => [item.id, packed(item, text)]));
    },
    async apply(id, expected, next, signal) {
      if (!v.is(head.entries.id, id)) return false;
      let incoming: ReturnType<typeof unpack> | undefined;
      try {
        if (next !== null) incoming = unpack(next);
      } catch {
        return false;
      }
      return access<boolean>(shelf, signal, 'readwrite', (entries, files, done) => {
        const previous = entries.find((item) => item.id === id);
        if (Boolean(previous) !== (expected !== null)) return done(false);
        if (!previous && incoming && entries.length >= projectLimit) throw new SyncCapacityError();
        const key = [shelf, id];
        const commit = () => {
          const rest = entries.filter((item) => item.id !== id);
          if (!incoming) {
            files.delete(key);
            return done(true, rest);
          }
          const { name, updated, data } = incoming;
          const item = { name, updated, id, count: data.paths.length, version: crypto.randomUUID() };
          files.put(data.text, key);
          done(
            true,
            [item, ...rest].sort((a, b) => b.updated - a.updated),
          );
        };
        if (!previous) return commit();
        const request = files.get(key);
        request.onsuccess = () => {
          try {
            if (packed(previous, request.result) !== expected) return done(false);
          } catch {
            return done(false);
          }
          commit();
        };
      });
    },
  };
}
