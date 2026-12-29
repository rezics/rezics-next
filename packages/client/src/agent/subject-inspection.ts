import { Type as t, type Static, type TObject } from 'typebox';
import type { KernelClient, SubjectRead } from '../index.ts';
import { AgentError, id, language, result } from './runtime.ts';

export const relationLimit = 10;
const cursorLimit = 32768;
export const inspectionFields = {
  subjectId: id,
  language: t.Optional(language),
  offset: t.Optional(t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER })),
  cursor: t.Optional(t.String({ minLength: 1, maxLength: cursorLimit })),
  revision: t.Optional(t.Integer({ minimum: 1 })),
};

type Inspection = Static<TObject<typeof inspectionFields>> & {
  context?: string;
  propertyId?: string;
  relation?: string;
};
type Selection = Pick<Inspection, 'subjectId' | 'language' | 'revision' | 'context'>;

export function staleSubject() {
  return new AgentError('Restart on the first page of the current Subject revision.', {
    code: 'stale_revision',
    next: 'restart_selection',
  });
}

/** Both directions use native cursors. A disclosed page can be empty before the raw range is exhausted. */
export function validRelationPage(
  rows: readonly unknown[],
  page: { freshness: { caught_up: boolean }; next: string | null },
  cursor?: string,
) {
  return (
    Array.isArray(rows) &&
    rows.length <= relationLimit &&
    typeof page.freshness?.caught_up === 'boolean' &&
    (page.next === null ||
      (typeof page.next === 'string' &&
        page.next.length > 0 &&
        page.next.length <= cursorLimit &&
        page.next !== cursor))
  );
}

/** Related endpoints do not carry the Subject revision. Check the same observation on both sides. */
export async function observeSubject(
  client: KernelClient,
  { subjectId, language = 'en', revision, context }: Selection,
) {
  const endpoint = client.subjects({ id: subjectId });
  async function read() {
    const response = await endpoint.get({
      query: { language, ...(context && { context }), includeViewerActions: false, includeDocuments: false },
    });
    const data = result(response);
    const { subject, summary } = data;
    if (
      response.status !== 200 ||
      subject?.id !== subjectId ||
      (context && subject.context !== context) ||
      (summary && (summary.id !== subjectId || summary.type !== subject.type)) ||
      data.collection?.subjectOwner === 'library' ||
      !subject.release ||
      !Number.isSafeInteger(subject.revision) ||
      subject.revision < 1
    )
      throw new AgentError('Exact Subject unavailable.');
    if (revision !== undefined && subject.revision !== revision) throw staleSubject();
    return data;
  }
  const first = await read();
  async function recheck() {
    const current = await read();
    const { subject } = first;
    if (
      current.subject.revision !== subject.revision ||
      current.subject.release !== subject.release ||
      current.subject.context !== subject.context ||
      current.subject.type !== subject.type
    )
      throw staleSubject();
    return current;
  }
  return { endpoint, first, recheck };
}

// Offsets address the embedded preview only. Even an empty group can have later disclosed relations.
function preview(groups: SubjectRead['subject']['statements'], properties: readonly string[], offset: number) {
  const statements: SubjectRead['subject']['statements'][string] = [];
  let skip = offset;
  for (const property of properties) {
    const group = groups[property];
    if (!group) continue;
    if (skip >= group.length) {
      skip -= group.length;
      continue;
    }
    statements.push(...group.slice(skip, skip + relationLimit + 1 - statements.length));
    if (statements.length > relationLimit) break;
    skip = 0;
  }
  return {
    statements: statements.slice(0, relationLimit),
    page: { scope: 'preview' as const, nextOffset: statements.length > relationLimit ? offset + relationLimit : null },
  };
}

export async function inspectSubject(client: KernelClient, input: Inspection, properties?: readonly string[]) {
  const { language = 'en', revision, context, cursor, offset, propertyId, relation } = input;
  if ((relation && (propertyId || offset !== undefined)) || (cursor && !relation))
    throw new AgentError('Use relation and cursor separately from the preview propertyId and offset.');
  if ((cursor || offset) && revision === undefined) throw staleSubject();
  const { endpoint, first, recheck } = await observeSubject(client, input);
  const { subject } = first;
  if (!relation) {
    const groups = subject.statements;
    const fields = propertyId ? [propertyId] : (properties ?? Object.keys(groups).sort());
    return { subject, ...preview(groups, fields, offset ?? 0) };
  }

  const response = await endpoint.relations.get({
    query: {
      property: relation,
      language,
      limit: relationLimit,
      ...(context && { context }),
      ...(cursor && { cursor }),
    },
  });
  const page = result(response);
  if (
    response.status !== 200 ||
    !('relations' in page) ||
    !validRelationPage(page.relations, page, cursor) ||
    page.relations.some(({ statement }) => statement.property.id !== relation)
  )
    throw new AgentError('Unexpected Subject relation page.');
  const current = await recheck();
  return {
    subject: current.subject,
    statements: page.relations.map(({ statement }) => statement),
    page: { scope: 'relations' as const, relation, freshness: page.freshness, nextCursor: page.next },
  };
}
