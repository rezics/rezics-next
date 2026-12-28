import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useMemo, useState, useSyncExternalStore } from 'react';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime';
import { useWorkspaceAdmission } from '../reader/workspace-admission';
import { memoViewSet, type MemoView, type MemoViews, type MemoViewsRead } from './memo-views-data';
import { isKnowledgeId } from './private-knowledge';
import { prepareKnowledgeOrganizationVisit, readMemoViewsVisit, replaceMemoViewsVisit } from './private-server';

export { memoViewName, memoViewNameKey, type MemoView, type MemoViews, type MemoViewsRead } from './memo-views-data';

export type MemoViewsOutcome =
  | { state: 'saved'; value: MemoViews }
  | { state: 'conflict' | 'rejected' | 'retired' | 'unavailable' }
  | { state: 'uncertain'; retry: () => Promise<MemoViewsOutcome> };
export type MemoViewsAccess = {
  key: string;
  current(): boolean;
  canWrite: boolean;
  load(signal?: AbortSignal): Promise<MemoViewsRead>;
  replace(expectedVersionId: string | null, views: MemoView[]): Promise<MemoViewsOutcome>;
};

const operations = ['knowledge_memo.views', 'knowledge_memo.replace_views'] as const;
const retired = { state: 'retired' } as const;

/** The caller keeps one copy for this visit. No account criteria or command enter the query cache. */
export function useMemoViewsAccess(): MemoViewsAccess | undefined {
  const source = readerSessionSource(useContext(QueryClientContext));
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const { store, value } = useWorkspaceAdmission(operations);
  const locale = getLocale();
  const [closed, setClosed] = useState<string>();
  return useMemo<MemoViewsAccess | undefined>(() => {
    const viewer = value.subject;
    const csrfToken = store.headers(viewer)?.['x-csrf-token'];
    if (!isKnowledgeId(viewer) || !csrfToken || !value.observation || !value.allowed[0]) return undefined;
    const key = JSON.stringify([value.observation.id, revision, locale, value.dispatch]);
    if (closed === key) return undefined;
    const canWrite = value.allowed[1] === true;
    const expected = { viewer, csrfToken };
    const headers = { 'X-CSRF-Token': csrfToken };
    let active = true;
    const current = () =>
      active &&
      source.snapshot() === revision &&
      getLocale() === locale &&
      store.read() === value &&
      store.headers(viewer)?.['x-csrf-token'] === csrfToken;
    function retire() {
      if (current()) {
        active = false;
        setClosed(key);
      }
      return retired;
    }
    return {
      key,
      current,
      canWrite,
      async load(signal) {
        if (!current()) return retired;
        const result = await readMemoViewsVisit({ data: expected, headers, ...(signal ? { signal } : {}) }).catch(
          () => ({ state: 'unavailable' as const }),
        );
        if (!current() || result.state === 'retired') return retire();
        return signal?.aborted ? { state: 'unavailable' } : result;
      },
      async replace(expectedVersionId, views) {
        if (!current()) return retired;
        if (!canWrite) return { state: 'unavailable' };
        let snapshot: MemoViews;
        try {
          snapshot = memoViewSet(expectedVersionId, views);
        } catch {
          return { state: 'rejected' };
        }
        const prepared = await prepareKnowledgeOrganizationVisit({ data: expected, headers }).catch(() => ({
          state: 'unavailable' as const,
        }));
        if (!current()) return retired;
        if (prepared.state === 'unavailable') return { state: 'unavailable' };
        if (
          prepared.state !== 'ready' ||
          prepared.binding.viewer !== viewer ||
          prepared.binding.csrfToken !== csrfToken
        )
          return retire();
        const binding = { ...prepared.binding, idempotencyKey: crypto.randomUUID() };
        const data = { binding, expectedVersionId, views: snapshot.views };
        async function send(replay: boolean): Promise<MemoViewsOutcome> {
          if (!current()) return retired;
          const result = await replaceMemoViewsVisit({ data, headers }).catch(() => ({ state: 'uncertain' as const }));
          if (!current() || result.state === 'retired') return retire();
          if (result.state === 'saved')
            return { state: 'saved', value: { versionId: result.versionId, views: data.views } };
          // A failed credential check before dispatch cannot resolve an earlier ambiguous attempt.
          if (result.state === 'uncertain' || (replay && result.state === 'unavailable'))
            return { state: 'uncertain', retry: () => send(true) };
          return { state: result.state };
        }
        return send(false);
      },
    };
  }, [closed, locale, revision, source, store, value]);
}
