import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime';
import { useWorkspaceAdmission } from '../reader/workspace-admission';
import { isKnowledgeId } from './private-knowledge';
import { prepareKnowledgeOrganizationVisit, readKnowledgeTableVisit, writeKnowledgeTableVisit } from './private-server';
import type { TableFailure, TableIntent, TablePage, TableRead, TableSaved } from './table-account-wire';

export type { TableFailure, TableIntent, TableSummary } from './table-account-wire';
export type TableAccount = {
  current(): boolean;
  can(action: TableIntent['kind']): boolean;
  list(cursor?: string): Promise<TablePage | TableFailure>;
  read(tableId: string): Promise<TableRead | TableFailure>;
  write(intent: TableIntent): Promise<TableSaved | TableFailure>;
};

const operations = [
  'knowledge_table.list',
  'knowledge_table.read',
  'knowledge_table.create',
  'knowledge_table.revise',
  'knowledge_table.rename',
  'knowledge_table.delete',
] as const;

// A rejected or replaced grant closes account controls. Local table and export actions stay independent.
export function useTableAccount(): { key: string; access: TableAccount | null; refreshing: boolean } {
  const source = readerSessionSource(useQueryClient());
  const revision = source.snapshot();
  const locale = getLocale();
  const { store, value } = useWorkspaceAdmission(operations);
  const [retired, setRetired] = useState<typeof value>();
  // A new observation retires callbacks immediately. Only a changed viewer or a lost read
  // ends custody of the open draft. Replacing a write grant can leave it open read-only.
  const key = JSON.stringify([locale, value.viewer, value.episodes[0], value.episodes[1], retired === value]);
  const refreshing = !value.allowed[0] || !value.allowed[1];
  const access = useMemo<TableAccount | null>(() => {
    const viewer = value.subject;
    const headers = store.headers(viewer);
    if (
      !isKnowledgeId(viewer) ||
      !headers ||
      !value.observation ||
      value.rejected ||
      !value.granted[0] ||
      !value.granted[1] ||
      retired === value
    )
      return null;
    const expected = { viewer, csrfToken: headers['x-csrf-token'] };
    let active = true;
    const current = () =>
      active &&
      !refreshing &&
      source.snapshot() === revision &&
      store.read() === value &&
      getLocale() === locale &&
      store.headers(viewer)?.['x-csrf-token'] === expected.csrfToken;
    function check<T extends { state: string }>(result: T): T | { state: 'retired' } {
      if (!current()) return { state: 'retired' };
      if (result.state === 'retired') {
        active = false;
        setRetired(value);
      }
      return result;
    }
    // An uncertain retry reuses its original Website credential, even across a token refresh.
    const prepare = () => prepareKnowledgeOrganizationVisit({ data: expected, headers });
    let pending: { id: string; preparation: ReturnType<typeof prepare> } | undefined;
    const can = (action: TableIntent['kind']) => current() && store.allowed(`knowledge_table.${action}`);
    return {
      current,
      can,
      async list(cursor) {
        if (!current()) return { state: 'retired' };
        const result = await readKnowledgeTableVisit({
          data: { expected, query: { kind: 'list', ...(cursor === undefined ? {} : { cursor }) } },
          headers,
        }).catch(() => ({ state: 'unavailable' as const }));
        return check(result.state === 'ready' ? { state: 'unavailable' as const } : result);
      },
      async read(tableId) {
        if (!current()) return { state: 'retired' };
        const result = await readKnowledgeTableVisit({
          data: { expected, query: { kind: 'read', tableId } },
          headers,
        }).catch(() => ({ state: 'unavailable' as const }));
        return check(result.state === 'page' ? { state: 'unavailable' as const } : result);
      },
      async write(intent) {
        if (!current()) return { state: 'retired' };
        if (!can(intent.kind)) return { state: 'denied' };
        const change = structuredClone(intent);
        const id = change.idempotencyKey;
        if (!pending || pending.id !== id) pending = { id, preparation: prepare() };
        const attempt = pending;
        const auth = await attempt.preparation.catch(() => ({ state: 'unavailable' as const }));
        if (!current() || attempt !== pending) return { state: 'retired' };
        if (auth.state !== 'ready') {
          pending = undefined;
          return check({ state: auth.state === 'unavailable' ? ('unavailable' as const) : ('retired' as const) });
        }
        if (auth.binding.viewer !== viewer || auth.binding.csrfToken !== expected.csrfToken)
          return check({ state: 'retired' as const });
        const result = await writeKnowledgeTableVisit({
          data: { binding: { ...auth.binding, idempotencyKey: id }, change },
          headers,
        }).catch(() => ({ state: 'uncertain' as const }));
        if (pending === attempt && result.state !== 'uncertain') pending = undefined;
        return check(result);
      },
    };
  }, [source, revision, locale, store, value, retired, refreshing]);
  return { key, access, refreshing: !!access && refreshing };
}
