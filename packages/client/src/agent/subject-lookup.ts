import { PAGE_GLOBAL_CONTEXT, pickText } from '@rezics/composition';
import { Type as t } from 'typebox';
import { IsDateTime } from 'typebox/format';
import { Value } from 'typebox/value';
import type { KernelClient } from '../index.ts';
import { AgentError, closed, id, language, result, tool, type AgentContext } from './runtime.ts';
import { subjectRole } from './subject-meaning.ts';
import { curie } from './subject-preview.ts';
import { searchInput, subjectCondition, subjectFilterInput } from './subject-search.ts';

const batchSize = 32;
type Preview = NonNullable<
  Awaited<ReturnType<KernelClient['subjects']['previews']['get']>>['data']
>['previews'][number];
type Participant = {
  typeLabel: Preview['typeLabel'];
  summary: Pick<Preview['summary'], 'id' | 'type' | 'types' | 'label' | 'description'>;
};

// A proposal can mention the same participant in several places. Preserve the original ID through redirects.
export async function readSubjectPreviews(client: KernelClient, requested: string[], language: string) {
  const ids = [...new Set(requested)];
  const found = new Map<string, Participant>();
  for (let start = 0; start < ids.length; start += batchSize) {
    const batch = ids.slice(start, start + batchSize);
    const { previews } = result(
      await client.subjects.previews.get({
        query: { ids: batch.join(',') },
        headers: { 'accept-language': language },
      }),
    );
    if (previews.length > batch.length) throw new AgentError('Invalid Subject preview page.');
    for (const row of previews) {
      const { original, summary } = row;
      if (
        !batch.includes(original) ||
        found.has(original) ||
        !Value.Check(id, summary.id) ||
        !Value.Check(curie, summary.type) ||
        !Array.isArray(summary.types)
      )
        throw new AgentError('Unexpected Subject preview identity.');
      const { id: subjectId, type, types, label, description } = summary;
      found.set(original, {
        typeLabel: row.typeLabel,
        summary: { id: subjectId, type, types, label, ...(description && { description }) },
      });
    }
  }
  return found;
}

const label = t.Object(
  { value: t.String({ minLength: 1, maxLength: 256 }), language: t.String({ minLength: 1, maxLength: 35 }) },
  closed,
);
const date = t.Union([
  ...(['year', 'month', 'day'] as const).map((precision) =>
    t.Object(
      {
        state: t.Literal('value'),
        property: curie,
        precision: t.Literal(precision),
        value: t.String({
          pattern:
            precision === 'year'
              ? '^\\d{4}$'
              : precision === 'month'
                ? '^\\d{4}-(0[1-9]|1[0-2])$'
                : '^\\d{4}-\\d{2}-\\d{2}$',
          ...(precision === 'day' && { format: 'date' }),
        }),
      },
      closed,
    ),
  ),
  t.Object(
    { state: t.Enum(['unknown', 'no_value', 'withheld', 'unavailable', 'not_applicable']), property: curie },
    closed,
  ),
]);
const workContext = t.Union([
  t.Object(
    {
      subjectId: id,
      status: t.Literal('available'),
      creator: t.Object({ id, label, property: curie, role: label }, closed),
      relation: t.Optional(t.Object({ kind: t.Enum(['release', 'work']), id, label, date: t.Optional(date) }, closed)),
      overflow: t.Optional(t.Literal(true)),
    },
    closed,
  ),
  t.Object({ subjectId: id, status: t.Enum(['absent', 'empty', 'not_applicable', 'unavailable', 'withheld']) }, closed),
]);

export function subjectLookupTools(host: AgentContext) {
  function inspect(subjectId: string, language: string) {
    return host.toolsFor('subject.get').includes('subject_inspect')
      ? { tool: 'subject_inspect', input: { subjectId, language, context: PAGE_GLOBAL_CONTEXT } }
      : null;
  }
  return [
    tool(
      'subject_suggest',
      'Resolve the beginning of a name, including a work and its creator or release. Choose picker or a native filter or typeId. Up to ten suggestions, never exhaustive. Verify the exact Subject before citing it.',
      t.Object(
        {
          text: t.String({ minLength: 1, maxLength: 128, pattern: '\\S' }),
          picker: t.Optional(t.Enum(['subject', 'work'] as const)),
          languages: t.Optional(t.Array(language, { minItems: 1, maxItems: 8, uniqueItems: true })),
          typeId: searchInput.properties.typeId,
          filter: subjectFilterInput(
            'Native Subject condition in place of typeId or picker. A Collection also needs Collection read access. For owner or inverse conditions use subject_search with the same filter.',
          ),
          limit: t.Optional(t.Integer({ minimum: 1, maximum: 10 })),
        },
        closed,
      ),
      async ({ text, languages = ['en'], limit = 8, picker, ...condition }) => {
        if ([...text].length > 64) throw new AgentError('Use at most 64 characters of the name.');
        const selection = subjectCondition(host, 'subject.suggest', condition);
        if (selection && picker) throw new AgentError('Choose either a picker or an exact filter.');
        const page = result(
          await host.kernel().subjects.$suggest.get({
            query: {
              q: text,
              languages,
              limit,
              ...(selection ? { filter: JSON.stringify(selection.filter) } : { picker: picker ?? 'subject' }),
            },
          }),
        );
        if (
          !IsDateTime(page.as_of) ||
          page.subjects.length > limit ||
          new Set(page.subjects.map((row) => row.id)).size !== page.subjects.length ||
          new TextEncoder().encode(
            JSON.stringify(page.subjects.flatMap(({ workContext }) => (workContext ? [workContext] : []))),
          ).length > 16_384
        )
          throw new AgentError('Unexpected Subject suggestion page.');
        return {
          scope: 'prefix',
          exhaustive: false,
          asOf: page.as_of,
          items: page.subjects.map(({ id: subjectId, type, labels, summary, workContext: work }) => {
            if (
              !Value.Check(id, subjectId) ||
              !Value.Check(curie, type) ||
              (summary !== null && (summary.id !== subjectId || summary.type !== type)) ||
              (work !== undefined && (!Value.Check(workContext, work) || work.subjectId !== subjectId))
            )
              throw new AgentError('Unexpected Subject suggestion identity.');
            const chosen = pickText(labels, languages[0]!);
            return {
              subjectId,
              type,
              role: subjectRole(type),
              label: summary?.label ?? (chosen.lang ? { value: chosen.text, language: chosen.lang } : null),
              description: summary?.description ?? null,
              workContext: work ?? null,
              inspect: inspect(subjectId, languages[0]!),
            };
          }),
        };
      },
      { access: 'read', operations: ['subject.suggest'] },
    ),
    tool(
      'subject_previews',
      'Resolve up to 32 known IDs in input order. An unavailable row says nothing about existence. A redirect needs renewed inspection before using the survivor in a contribution.',
      t.Object(
        { subjectIds: t.Array(id, { minItems: 1, maxItems: batchSize }), language: t.Optional(language) },
        closed,
      ),
      async ({ subjectIds, language = 'en' }) => {
        const originals = [...subjectIds];
        const found = await readSubjectPreviews(host.kernel(), originals, language);
        return {
          items: originals.map((original) => {
            const row = found.get(original);
            if (!row) return { original, state: 'unavailable' };
            const { id: subjectId, type, types, label, description } = row.summary;
            return {
              original,
              state: original === subjectId ? 'exact' : 'redirected',
              subjectId,
              type,
              types,
              typeLabel: row.typeLabel,
              role: subjectRole(type),
              label,
              description: description ?? null,
              inspect: inspect(subjectId, language),
            };
          }),
        };
      },
      { access: 'read', operations: ['subject.previews'] },
    ),
  ];
}
