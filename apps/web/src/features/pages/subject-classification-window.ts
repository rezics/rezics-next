import type { KernelClient } from '@rezics/client';
import { readNativeSpoilerLevel } from '@rezics/filter';
import type { Related, Subject } from '../../subject/read-contract';
import { CONNECTION_LIMIT } from './subject-connections-contract';
import { SUBJECT_VIEW_CURSOR_LIMIT } from './view-cursor';

type Endpoint = ReturnType<KernelClient['subjects']>;
type Relations = NonNullable<Awaited<ReturnType<Endpoint['relations']['get']>>['data']>;
export type ClassificationWindow = {
  statements: Subject['statements'][string];
  related: Related;
  next: string | null;
};
export type ClassificationPosition = { property: string; cursor: string | null };
export type ClassificationWindowRequest = ClassificationPosition & {
  id: string;
  context: string;
  release: string;
  revision: number;
  locale: string;
  realm?: string | undefined;
  viewer?: string | undefined;
};
export type ClassificationWindowReader = (
  request: ClassificationWindowRequest,
  signal: AbortSignal,
) => Promise<ClassificationWindow>;

/** A relation already carries the selected assertion and the authorized summaries for its original IDs. */
export function classificationWindow(
  body: Relations,
  { property, cursor }: ClassificationPosition,
): ClassificationWindow {
  const { relations, next } = body;
  if (
    !Array.isArray(relations) ||
    relations.length > CONNECTION_LIMIT ||
    (next !== null && (typeof next !== 'string' || !next || next.length > SUBJECT_VIEW_CURSOR_LIMIT || next === cursor))
  )
    throw new Error('Invalid classification window');
  const statements: ClassificationWindow['statements'] = [];
  const related: Related = Object.create(null);
  const seen = new Set<string>();
  for (const row of relations) {
    const { statement, target } = row;
    if (
      !statement.id ||
      statement.property.id !== property ||
      statement.property.data_type !== 'wikibase-item' ||
      !Array.isArray(statement.qualifiers) ||
      !Array.isArray(statement.references) ||
      seen.has(statement.id)
    )
      throw new Error('Invalid classification assertion');
    seen.add(statement.id);
    if (statement.rank === 'deprecated' || statement.value.type !== 'value' || !target) continue;
    if (target !== statement.value.content) throw new Error('Invalid classification target');
    statements.push(statement);
    for (const [id, entry] of Object.entries(row.related ?? {})) {
      if (!entry) continue;
      related[id] = {
        type: entry.type,
        labels: entry.label ? { [entry.label.language]: entry.label.value } : {},
        ...(entry.redirect ? { redirect: entry.redirect } : {}),
      };
    }
    // Some authorized rows carry only a target summary. Keep a survivor distinct from the original.
    if (!related[target] && row.summary) {
      const { id, type, label } = row.summary;
      related[target] = {
        type,
        labels: label ? { [label.language]: label.value } : {},
        ...(id !== target && { redirect: id }),
      };
    }
  }
  return { statements, related, next };
}

/** Resolve one property through the same current Subject, Realm and release checks as Connections. */
export const readClassificationWindow: ClassificationWindowReader = async (request, signal) => {
  const { id, locale, context, realm, release, revision, viewer, property, cursor } = request;
  const stream = 'out:' + property;
  const { loadSubjectConnections } = await import('./subject-connections-query');
  signal.throwIfAborted();
  const result = await loadSubjectConnections({
    data: {
      id,
      locale,
      context,
      realm,
      subjectVersion: { release, revision },
      viewer,
      only: 'relations',
      selection: { relations: { stream, ...(cursor === null ? {} : { cursor }) } },
    },
    signal,
  });
  const population = result.ok ? result.context?.population : undefined;
  if ((population?.kind === 'realm' ? population.id : undefined) !== realm)
    throw new Error('Classification population changed');
  const current = result.ok && result.id === id && result.sections.relations;
  const page = current && current.stream.key === stream && current.section;
  if (
    !page ||
    !page.ok ||
    page.read.kind !== 'relations' ||
    page.read.id !== id ||
    page.read.property !== property ||
    page.read.limit !== CONNECTION_LIMIT ||
    page.read.context !== context ||
    (page.read.cursor ?? null) !== cursor
  )
    throw new Error('Classification window unavailable');
  return classificationWindow(page.body as unknown as Relations, request);
};

/** Revalidate a later statement against one current authorized window. Never return its neighbours. */
export async function readClassificationSource(
  client: KernelClient,
  address: {
    id: string;
    property: string;
    context?: string;
    locale: string;
    statement: string;
    relationCursor?: string;
  },
  headers: Record<string, string>,
  signal?: AbortSignal,
) {
  const { id, property, context, locale, statement, relationCursor: cursor } = address;
  if (!context || !cursor) return;
  const response = await client.subjects({ id }).relations.get({
    query: { property, context, language: locale, limit: CONNECTION_LIMIT, cursor },
    headers,
    fetch: { cache: 'no-store', redirect: 'manual', ...(signal && { signal }) },
  });
  if (response.status !== 200 || !response.data) return;
  const relations = response.data.relations.filter((row) => row.statement.id === statement);
  const page = classificationWindow({ ...response.data, relations }, { property, cursor });
  const selected = page.statements[0];
  if (
    !selected ||
    selected.qualifiers.some(
      (part) =>
        part.property.id === 'rezics:spoilerLevel' &&
        (part.value.type !== 'value' || readNativeSpoilerLevel(part.value.content) === null),
    )
  )
    return;
  return { selected, related: page.related };
}
