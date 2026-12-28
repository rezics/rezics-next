import { Type as t, type Static, type TObject } from 'typebox';
import type { KernelClient, SubjectRead } from '../index.ts';
import { AgentError, id, language, result } from './runtime.ts';

const limit = 10;
const cursorLimit = 32768;
export const inspectionFields = {
  subjectId: id,
  language: t.Optional(language),
  offset: t.Optional(t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER })),
  cursor: t.Optional(t.String({ minLength: 1, maxLength: cursorLimit })),
  revision: t.Optional(t.Integer({ minimum: 1 })),
};

type Inspection = Static<TObject<typeof inspectionFields>> & {
  propertyId?: string;
  relation?: string;
};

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
    statements.push(...group.slice(skip, skip + limit + 1 - statements.length));
    if (statements.length > limit) break;
    skip = 0;
  }
  return {
    statements: statements.slice(0, limit),
    page: { scope: 'preview' as const, nextOffset: statements.length > limit ? offset + limit : null },
  };
}

export async function inspectSubject(client: KernelClient, input: Inspection, properties?: readonly string[]) {
  const { subjectId, language = 'en', revision, cursor, offset, propertyId, relation } = input;
  if ((relation && (propertyId || offset !== undefined)) || (cursor && !relation))
    throw new AgentError('Use relation and cursor separately from the preview propertyId and offset.');
  const restart = () =>
    new AgentError('Restart inspection on the first page of the current Subject revision.', {
      code: 'stale_revision',
      next: 'restart_selection',
    });
  if ((cursor || offset) && revision === undefined) throw restart();
  const endpoint = client.subjects({ id: subjectId });
  async function read() {
    const response = await endpoint.get({ query: { language, includeViewerActions: false, includeDocuments: false } });
    const { subject } = result(response);
    if (response.status !== 200 || subject?.id !== subjectId || !Number.isSafeInteger(subject.revision))
      throw new AgentError('Exact Subject unavailable.');
    if (revision !== undefined && subject.revision !== revision) throw restart();
    return subject;
  }
  const subject = await read();
  if (!relation) {
    const groups = subject.statements;
    const fields = propertyId ? [propertyId] : (properties ?? Object.keys(groups).sort());
    return { subject, ...preview(groups, fields, offset ?? 0) };
  }

  // Kernel binds the reader, property, release and language to the native cursor. The page itself
  // has no holder revision, so check the exact Subject on both sides of the read.
  const response = await endpoint.relations.get({
    query: { property: relation, language, limit, ...(cursor ? { cursor } : {}) },
  });
  const page = result(response);
  if (
    response.status !== 200 ||
    !('relations' in page) ||
    page.relations.length > limit ||
    page.relations.some(({ statement }) => statement.property.id !== relation) ||
    typeof page.freshness?.caught_up !== 'boolean' ||
    (page.next !== null &&
      (typeof page.next !== 'string' || !page.next || page.next.length > cursorLimit || page.next === cursor))
  )
    throw new AgentError('Unexpected Subject relation page.');
  const current = await read();
  if (current.revision !== subject.revision || current.release !== subject.release) throw restart();
  return {
    subject: current,
    statements: page.relations.map(({ statement }) => statement),
    page: { scope: 'relations' as const, relation, freshness: page.freshness, nextCursor: page.next },
  };
}
