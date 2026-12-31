import { useEffect, useMemo, useState } from 'react';
import { isBookShelf, type WorkShelfEntry } from '../features/feed/home-work-library/action';
import { admittedCatalogueWorkId } from '../features/feed/home-work-library/catalogue';
import { useWorkspaceAdmission } from '../session/reader';
import { readResultShelf, resultShelfBatchSize } from './result-shelf-server';
import type { ResultHit } from './results';

const operations = ['library_entry.states', 'library_entry.get', 'library_entry.put'] as const;
const pending = { state: 'pending' } as const;

function selectedBooks(hits: readonly ResultHit[]) {
  const selected = new Map<string, string>();
  for (const hit of hits) {
    if (isBookShelf(hit.type) && hit.summary?.type === hit.type && admittedCatalogueWorkId(hit))
      selected.set(hit.id, hit.type);
  }
  return selected;
}

/** A public result page can render immediately. A different source or admission retires the entire overlay. */
export function useResultShelfEntries(hits: readonly ResultHit[], signedIn: boolean | undefined) {
  const { store, value, exposure } = useWorkspaceAdmission(operations);
  const scope = useMemo(() => {
    if (!signedIn || !value.subject || !value.observation || !value.allowed.every(Boolean)) return;
    const headers = store.headers(value.subject);
    if (!headers || hits.length > resultShelfBatchSize) return;
    const books = selectedBooks(hits);
    if (!books.size) return;
    return { books, headers, expectedReader: value.subject };
  }, [hits, signedIn, store, value]);
  const [reading, setReading] = useState<{
    scope: NonNullable<typeof scope>;
    entries: Map<string, WorkShelfEntry>;
  }>();

  useEffect(() => {
    if (!scope) {
      setReading(undefined);
      return;
    }
    const { books, headers, expectedReader } = scope;
    const controller = new AbortController();
    const subjectIds = [...books.keys()];
    void readResultShelf({
      data: { subjectIds, expectedReader, expectedCredential: headers['x-csrf-token'] },
      headers,
      signal: controller.signal,
    })
      .catch(() => null)
      .then((page) => {
        if (controller.signal.aborted || store.read() !== value) return;
        const entries = new Map<string, WorkShelfEntry>();
        const requested = new Set(subjectIds);
        for (const { subjectId, type, entry } of page?.rows ?? []) {
          if (requested.delete(subjectId) && books.get(subjectId) === type) entries.set(subjectId, entry);
          else entries.delete(subjectId);
        }
        setReading({ scope, entries });
      });
    return () => controller.abort();
  }, [scope, store, value]);

  return (hit: ResultHit): WorkShelfEntry | undefined => {
    if (!signedIn || !isBookShelf(hit.type) || hit.summary?.type !== hit.type || !admittedCatalogueWorkId(hit)) return;
    if (!scope) return value.observation && exposure.isPending ? pending : undefined;
    if (scope.books.get(hit.id) !== hit.type) return;
    return reading?.scope === scope ? reading.entries.get(hit.id) : pending;
  };
}
