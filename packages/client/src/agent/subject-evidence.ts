import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { catalogueWebUrl, RELEASE_LIMITS } from '@rezics/definitions/contract';
import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { IsDateTime } from 'typebox/format';
import { checkPage, cursor } from './collection-common.ts';
import { AgentError, closed, id, language, result, tool, type AgentContext } from './runtime.ts';
import { curie } from './subject-preview.ts';

function count(value: number | undefined) {
  if (value === undefined) return null;
  if (!Number.isSafeInteger(value) || value < 0) throw new AgentError('Invalid disclosed count.');
  return value;
}

function directions(value?: { in?: number; out?: number }) {
  return { in: count(value?.in), out: count(value?.out) };
}

const reports = t.Array(
  t.Object(
    {
      id,
      recordedAt: t.String({ minLength: 24, maxLength: 24 }),
      sourceModifiedOn: t.String({ format: 'date', pattern: '^(?!0000)\\d{4}-\\d\\d-\\d\\d$' }),
      evidenceUrl: t.String({ maxLength: 2048 }),
    },
    closed,
  ),
  { maxItems: 20 },
);

export function subjectEvidenceTools(host: AgentContext) {
  return [
    tool(
      'subject_counts',
      'Check disclosed Global relation counts, optionally for one property. A null direction is unknown. Use the returned page readers for actual evidence even when no counters are disclosed.',
      t.Object(
        {
          subjectId: id,
          propertyId: t.Optional(curie),
          language: t.Optional(language),
          offset: t.Optional(t.Integer({ minimum: 0, maximum: RELEASE_LIMITS.properties })),
        },
        closed,
      ),
      async ({ subjectId, propertyId, language = 'en', offset = 0 }) => {
        if (propertyId && offset) throw new AgentError('Omit offset for a single property.');
        const data = result(await host.kernel().subjects({ id: subjectId }).counts.get());
        if (!('content' in data) || data.content !== null) throw new AgentError('Unexpected relation counts.');
        const properties = propertyId ? [propertyId] : Object.keys(data.properties ?? {}).sort();
        const root = { subjectId, context: PAGE_GLOBAL_CONTEXT, language };
        const incoming = host.toolsFor('subject.links').includes('subject_links');
        const outgoing = host.allows('subject.relations') && host.toolsFor('subject.get').includes('subject_inspect');
        // Stored totals can be withheld independently of any one current relationship page.
        return {
          ...root,
          scope: 'disclosed',
          content: null,
          disclosure: {
            properties: data.properties ? 'available' : 'unknown',
            groups: data.groups ? 'available' : 'unknown',
          },
          properties: properties.slice(offset, offset + 20).map((property) => {
            if (!Value.Check(curie, property)) throw new AgentError('Invalid counted property.');
            return {
              propertyId: property,
              ...directions(data.properties?.[property]),
              incoming: incoming ? { tool: 'subject_links', input: { ...root, propertyId: property } } : null,
              outgoing: outgoing ? { tool: 'subject_inspect', input: { ...root, relation: property } } : null,
            };
          }),
          groups: Object.entries(data.groups ?? {}).map(([group, values]) => ({ group, ...directions(values) })),
          next: properties.length > offset + 20 ? { subjectId, language, offset: offset + 20 } : null,
          links: incoming ? { tool: 'subject_links', input: root } : null,
          inspect: host.toolsFor('subject.get').includes('subject_inspect')
            ? { tool: 'subject_inspect', input: root }
            : null,
        };
      },
      { access: 'read', operations: ['subject.counts'] },
    ),
    tool(
      'subject_source_updates',
      'Read up to twenty recent source-change reports. The reported date and the recording time are distinct. URLs are unverified user evidence. A report alone establishes no Wiki change.',
      t.Object({ subjectId: id }, closed),
      async ({ subjectId }) => {
        const data = result(await host.kernel().subjects({ id: subjectId })['source-updates'].get());
        if (
          !Value.Check(reports, data.reports) ||
          new Set(data.reports.map((row) => row.id)).size !== data.reports.length
        )
          throw new AgentError('Unexpected source reports.');
        return {
          subjectId,
          scope: 'recent',
          evidence: 'unverified',
          items: data.reports.map(({ id, sourceModifiedOn, recordedAt, evidenceUrl }) => {
            const url = catalogueWebUrl(evidenceUrl);
            if (
              !url ||
              !evidenceUrl.isWellFormed() ||
              !IsDateTime(recordedAt) ||
              new Date(recordedAt).toISOString() !== recordedAt
            )
              throw new AgentError('Invalid source report.');
            return { id, sourceModifiedOn, recordedAt, evidenceUrl, host: url.host };
          }),
          history: host.toolsFor('subject.list_revisions').includes('subject_history')
            ? { tool: 'subject_history', input: { subjectId } }
            : null,
        };
      },
      { access: 'read', operations: ['subject.list_source_updates'] },
    ),
    tool(
      'subject_collections',
      'Find public Collections containing an exact Subject. Count refers to Collections. Multiplicity counts occurrences within one Collection. Pass next unchanged through empty pages.',
      t.Object({ subjectId: id, cursor: t.Optional(cursor) }, closed),
      async ({ subjectId, cursor }) => {
        const query = { limit: 20, view: 'BASIC' as const, ...(cursor && { cursor }) };
        const page = result(await host.kernel().subjects({ id: subjectId }).collections.get({ query }));
        checkPage(page.collections, page.next, query);
        if (
          page.count?.exact !== true ||
          count(page.count.value) === null ||
          new Set(page.collections.map((row) => row.id)).size !== page.collections.length
        )
          throw new AgentError('Invalid public Collection page.');
        const members = host.toolsFor('collection_member.list').includes('collection_member_list');
        return {
          subjectId,
          scope: 'public',
          count: { value: page.count.value, exact: true },
          items: page.collections.map(({ id: collectionId, title, multiplicity }) => {
            if (
              !Value.Check(id, collectionId) ||
              typeof title !== 'string' ||
              !Number.isSafeInteger(multiplicity) ||
              multiplicity < 1
            )
              throw new AgentError('Invalid Collection membership.');
            return {
              collectionId,
              title,
              multiplicity,
              members: members ? { tool: 'collection_member_list', input: { collectionId, view: 'BASIC' } } : null,
            };
          }),
          next: page.next && { subjectId, cursor: page.next },
        };
      },
      { access: 'read', operations: ['subject_collection.list'] },
    ),
  ];
}
