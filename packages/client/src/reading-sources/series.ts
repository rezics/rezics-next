import { PAGE_GLOBAL_CONTEXT, publicRelatedWorkStatement } from '@rezics/composition';
import type { Static } from 'typebox';
import * as t from 'typebox/type';
import { Value } from 'typebox/value';
import type { KernelClient, SubjectRead } from '../index.ts';
import { readBookIdentity, type BookIdentity } from '../reading-book-identity.ts';
import {
  ChoiceSourceError,
  checkWindow,
  closed,
  encodeChoiceCursor,
  id,
  limit,
  request,
  unavailable,
  type ChoiceWindow,
  type References,
} from './page.ts';

const membership = 'wdt:P179';
const ordinal = t.Integer({ minimum: 0, maximum: 9998 });
export const seriesSource = t.Object(
  {
    kind: t.Literal('series'),
    id,
    after: t.Optional(ordinal),
  },
  {
    ...closed,
    description:
      'Use a reference book or edition ID. With after, use a BookSeries ID and the last volume number (0 to begin).',
  },
);
type Series = Static<typeof seriesSource>;

// Each visit reads one membership and one window of ties for the next ordinal.
// Resume the same membership while ties remain, then advance the forward cursor.
const nativeLimit = 8192;
export const seriesCursorLimit = 20_000;
const token = t.String({ minLength: 1, maxLength: nativeLimit });
const continuation = t.Object(
  {
    reference: id,
    after: t.Optional(ordinal),
    memberships: t.Optional(token),
    members: t.Optional(
      t.Object({ series: id, statement: t.Union([id, t.Null()]), position: t.Integer(), cursor: token }, closed),
    ),
  },
  closed,
);
type Continuation = Static<typeof continuation>;

function resume(source: Series, cursor?: string): Continuation {
  if (!cursor) return { reference: source.id, ...(source.after !== undefined && { after: source.after }) };
  let value: unknown;
  try {
    value = JSON.parse(cursor);
  } catch {
    throw new ChoiceSourceError(400);
  }
  if (
    !Value.Check(continuation, value) ||
    value.reference !== source.id ||
    value.after !== source.after ||
    (!value.memberships && !value.members) ||
    (value.memberships && source.after !== undefined)
  )
    throw new ChoiceSourceError(409);
  return value;
}

function position(statement: SubjectRead['subject']['statements'][string][number], series: string) {
  const [qualifier] = statement.qualifiers;
  if (
    !Value.Check(id, statement.id) ||
    !publicRelatedWorkStatement(statement) ||
    statement.property.id !== membership ||
    statement.property.data_type !== 'wikibase-item' ||
    statement.value.type !== 'value' ||
    statement.value.content !== series ||
    statement.qualifiers.length !== 1 ||
    qualifier?.property.id !== 'schema:position' ||
    qualifier.property.data_type !== 'string' ||
    qualifier.value.type !== 'value' ||
    typeof qualifier.value.content !== 'string' ||
    !/^[1-9][0-9]{0,3}$/.test(qualifier.value.content)
  )
    return null;
  return Number(qualifier.value.content);
}

async function reference(
  client: KernelClient,
  source: Series,
  input: ChoiceWindow,
  cursor?: string,
  selected?: BookIdentity,
) {
  const { language } = input;
  const fetch = request(input);
  if (source.after !== undefined) {
    const result = await client.subjects({ id: source.id }).get({
      query: { language, includeViewerActions: false, includeDocuments: false },
      fetch,
    });
    if (result.status !== 200 || !result.data) throw unavailable(result);
    const { subject, account, summary } = result.data;
    if (
      account ||
      subject.id !== source.id ||
      subject.context !== PAGE_GLOBAL_CONTEXT ||
      subject.type !== 'schema:BookSeries' ||
      (summary && (summary.id !== source.id || summary.type !== subject.type))
    )
      throw new ChoiceSourceError(422);
    return {
      anchor: { series: source.id, statement: null, position: source.after + 1, work: null },
      next: null,
    };
  }

  const book = selected ?? (await readBookIdentity(client, source.id, input));
  if (!book?.workId || book.subjectId !== source.id) throw new ChoiceSourceError(422);
  const response = await client.subjects({ id: book.workId }).relations.get({
    query: { property: membership, type: 'schema:BookSeries', language, limit: 1, ...(cursor && { cursor }) },
    fetch,
  });
  const page = response.data;
  if (response.status !== 200 || !page?.freshness.caught_up) throw unavailable(response);
  checkWindow(page.relations.length, page.next, cursor, 1, nativeLimit);
  const [row] = page.relations;
  const after =
    row?.target &&
    Value.Check(id, row.target) &&
    row.summary?.id === row.target &&
    row.summary.type === 'schema:BookSeries' &&
    (row.type === undefined || row.type === row.summary.type)
      ? position(row.statement, row.target)
      : null;
  return {
    anchor:
      row?.target && after !== null
        ? { series: row.target, statement: row.statement.id, position: after + 1, work: book.workId }
        : null,
    next: page.next,
    missing: !!row && after === null,
  };
}

export async function seriesReferences(
  client: KernelClient,
  source: Series,
  input: ChoiceWindow,
  selected?: BookIdentity,
): Promise<References> {
  const { memberships, members, ...selection } = resume(source, input.cursor);
  const { anchor, next, missing } = await reference(client, source, input, memberships, selected);
  // A continuation never supplies a new Subject or a missing relationship.
  if (
    members &&
    (anchor?.series !== members.series ||
      anchor.statement !== members.statement ||
      anchor.position !== members.position)
  )
    throw new ChoiceSourceError(409);

  const result: References = {
    rows: missing ? [null] : [],
    next: next ? encodeChoiceCursor({ ...selection, memberships: next }, seriesCursorLimit) : null,
  };
  if (!anchor || anchor.position > 9999) return result;
  if (selected) result.installment = { seriesId: anchor.series, position: anchor.position };

  const response = await client.subjects({ id: anchor.series }).links.get({
    query: {
      property: membership,
      type: 'schema:Book',
      language: input.language,
      limit,
      ...(members ? { cursor: members.cursor } : { position: String(anchor.position) }),
    },
    fetch: request(input),
  });
  const page = response.data;
  if (response.status !== 200 || !page?.freshness.caught_up || page.partial) throw unavailable(response);
  checkWindow(page.links.length, page.next, members?.cursor, limit, nativeLimit);
  for (const row of page.links) {
    const { subject, assertion, summary } = row;
    const order =
      row.property === membership && assertion && assertion.id === row.statement
        ? position(assertion, anchor.series)
        : null;
    // A seek may skip a missing position and start on a later volume.
    if (order !== null && order > anchor.position) return result;
    result.rows.push(
      order === anchor.position &&
        subject !== anchor.work &&
        summary?.id === subject &&
        summary.type === 'schema:Book' &&
        row.type === summary.type
        ? { subjectId: subject, type: summary.type }
        : null,
    );
  }
  if (page.next) {
    const { series, statement, position } = anchor;
    result.next = encodeChoiceCursor(
      {
        ...selection,
        memberships,
        members: { series, statement, position, cursor: page.next },
      },
      seriesCursorLimit,
    );
  }
  return result;
}
