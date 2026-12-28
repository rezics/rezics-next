import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime';
import { useWorkspaceAdmission } from '../reader/workspace-admission';
import { useSession } from '../session/query';
import { isKnowledgeId } from './private-knowledge';
import { prepareKnowledgeOrganizationVisit, readKnowledgeMemoVisit, writeKnowledgeMemoVisit } from './private-server';
import type { MemoOperations } from './memo-workspace';

const operations = [
  'knowledge_memo.create',
  'knowledge_memo.list',
  'knowledge_memo.read',
  'knowledge_memo.revise',
  'knowledge_memo.history',
  'knowledge_memo.trash',
  'knowledge_memo.restore',
  'knowledge_memo.search',
] as const;

export function useMemoAccess(capture: boolean) {
  const client = useQueryClient();
  const session = useSession();
  const source = readerSessionSource(client);
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const { store, value, exposure } = useWorkspaceAdmission(operations);
  const locale = getLocale();
  const viewer = session.state === 'signed-in' ? session.subject : null;
  const csrfToken = session.state === 'signed-in' ? session.csrfToken : null;
  const [retired, setRetired] = useState<string>();
  // The reader revision also retires a replaced CSRF token. Keep credentials out of React keys.
  const owner = JSON.stringify([value.observation?.id, revision, locale, value.dispatch, capture]);
  const access = useMemo<MemoOperations | null>(() => {
    if (!isKnowledgeId(viewer) || !csrfToken || value.subject !== viewer || !value.observation) return null;
    const expected = { viewer, csrfToken };
    const headers = { 'X-CSRF-Token': csrfToken };
    let active = true;
    const current = () =>
      active &&
      source.snapshot() === revision &&
      getLocale() === locale &&
      store.read() === value &&
      store.headers(viewer)?.['x-csrf-token'] === csrfToken;
    function check<T extends { state: string }>(result: T) {
      if (!current()) return { state: 'retired' } as const;
      if (result.state === 'retired' || result.state === 'signed-out') {
        active = false;
        setRetired(owner);
        return { state: 'retired' } as const;
      }
      return result;
    }
    return {
      current,
      can: (action) => store.allowed(`knowledge_memo.${action}`),
      read: async (request, signal) => {
        if (!current()) return { state: 'retired' };
        return check(
          await readKnowledgeMemoVisit({ data: { expected, request }, headers, ...(signal ? { signal } : {}) }).catch(
            () => ({
              state: 'unavailable' as const,
            }),
          ),
        );
      },
      prepare: async () => {
        if (!current()) return { state: 'retired' };
        const result = await prepareKnowledgeOrganizationVisit({ data: expected, headers }).catch(() => ({
          state: 'unavailable' as const,
        }));
        if (result.state !== 'ready')
          return check({ state: result.state === 'unavailable' ? ('unavailable' as const) : ('retired' as const) });
        if (result.binding.viewer !== viewer || result.binding.csrfToken !== csrfToken)
          return check({ state: 'retired' as const });
        return check(result);
      },
      write: async (intent) => {
        if (!current()) return { state: 'retired' };
        return check(
          await writeKnowledgeMemoVisit({ data: intent, headers }).catch(() => ({ state: 'uncertain' as const })),
        );
      },
    };
  }, [viewer, csrfToken, value, store, source, revision, locale, owner]);

  return { client, session, source, revision, value, exposure, locale, viewer, csrfToken, owner, retired, access };
}
