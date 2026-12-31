import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { checkSubjectStructure } from '@rezics/definitions/validate';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { revisionNumber } from '../subject-revisions.ts';
import { AgentError, closed, command, id, language, result, tool, type AgentContext } from './runtime.ts';
import {
  confirmed,
  editorialActions,
  requireReview,
  reviewHash,
  reviewOperations,
  reviewSha256,
  unknownReceipt,
} from './subject-review.ts';

const name = t.String({ pattern: '^\\S(?:.*\\S)?$', maxLength: 250 });
const field = t.Optional(t.Union([name, t.Null()]));
const edits = t.Array(
  t.Object(
    {
      language,
      label: field,
      description: field,
      aliases: t.Optional(t.Union([t.Array(name, { minItems: 1, maxItems: 32, uniqueItems: true }), t.Null()])),
    },
    { ...closed, minProperties: 2 },
  ),
  { minItems: 1, maxItems: 8 },
);

function patch(entries: Static<typeof edits>) {
  if (new Set(entries.map((row) => row.language)).size !== entries.length)
    throw new AgentError('Keep one edit per language.');
  const labels: Record<string, string | null> = {};
  const descriptions: Record<string, string | null> = {};
  const aliases: Record<string, string[] | null> = {};
  for (const entry of entries) {
    const { language } = entry;
    if (entry.label !== undefined) labels[language] = entry.label;
    if (entry.description !== undefined) descriptions[language] = entry.description;
    if (entry.aliases !== undefined) aliases[language] = entry.aliases;
  }
  return {
    ...(Object.keys(labels).length && { labels }),
    ...(Object.keys(descriptions).length && { descriptions }),
    ...(Object.keys(aliases).length && { aliases }),
  };
}

export function subjectTermsTools(host: AgentContext) {
  return [
    tool(
      'subject_terms_review',
      'Review public name, summary and alias edits by exact data language. Omit untouched fields. Use null for explicit removal and supply a complete replacement alias list. This is a direct revision, separate from a candidate.',
      t.Object({ subjectId: id, edits }, closed),
      async ({ subjectId, edits }) => {
        const context = PAGE_GLOBAL_CONTEXT;
        const [response, authority] = await Promise.all([
          host
            .kernel()
            .subjects({ id: subjectId })
            .get({
              query: { context, includeViewerActions: false, includeDocuments: false },
              fetch: { cache: 'no-store', redirect: 'manual' },
            }),
          editorialActions(host, context),
        ]);
        const { subject, account, collection } = result(response);
        if (
          response.status !== 200 ||
          account ||
          collection?.subjectOwner ||
          subject.id !== subjectId ||
          subject.context !== context ||
          !Value.Check(revisionNumber, subject.revision) ||
          new Headers(response.headers).get('etag') !== JSON.stringify(String(subject.revision))
        )
          throw new AgentError('Exact editable Subject and revision required.');
        const { labels, descriptions, aliases } = patch(edits);
        const proposed = {
          type: subject.type,
          labels: { ...subject.labels, ...labels },
          descriptions: { ...subject.descriptions, ...descriptions },
          aliases: { ...subject.aliases, ...aliases },
        };
        for (const terms of [proposed.labels, proposed.descriptions, proposed.aliases])
          for (const [key, value] of Object.entries(terms)) if (value === null) delete terms[key];
        if (checkSubjectStructure(proposed).violations.length)
          throw new AgentError('Check the names and languages. Keep at least one label.');
        const before = edits.map(({ language }) => ({
          language,
          label: subject.labels[language] ?? null,
          description: subject.descriptions?.[language] ?? null,
          aliases: subject.aliases?.[language] ?? null,
        }));
        const input = { subjectId, expectedRevision: subject.revision, edits };
        const enabled =
          authority.operations.includes('subject.terms') && host.toolsFor('subject.terms').includes('subject_terms');
        return {
          ...input,
          before,
          authority,
          action: enabled
            ? { tool: 'subject_terms', input: { ...input, reviewSha256: reviewHash(host, 'subject.terms', input) } }
            : null,
        };
      },
      { access: 'private', operations: reviewOperations(host, ['subject.get']) },
    ),
    tool(
      'subject_terms',
      'Apply only the reviewed translations with explicit permission. On revision conflict review the current terms again. Retry uncertain delivery only with the original command and key.',
      t.Object({ subjectId: id, expectedRevision: revisionNumber, edits, ...confirmed, reviewSha256 }, closed),
      async ({ key, reviewSha256, permissionConfirmed: _, ...input }) => {
        requireReview(host, 'subject.terms', input, reviewSha256);
        const { subjectId, expectedRevision, edits } = input;
        const response = await host
          .kernel()
          .subjects({ id: subjectId })
          .terms.patch(patch(edits), {
            headers: { ...command(key).headers, 'if-match': JSON.stringify(String(expectedRevision)) },
          });
        const { subject, revision } = result(response);
        if (
          response.status !== 200 ||
          subject !== subjectId ||
          !Value.Check(revisionNumber, revision) ||
          (revision !== expectedRevision && revision !== expectedRevision + 1)
        )
          unknownReceipt();
        return {
          subjectId,
          revision,
          changed: revision !== expectedRevision,
          inspect: { tool: 'subject_inspect', input: { subjectId, context: PAGE_GLOBAL_CONTEXT, revision } },
        };
      },
      { access: 'publish', operations: ['subject.terms'] },
    ),
  ];
}
