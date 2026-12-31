import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { statementRelationSlot, valueSchema } from '@rezics/definitions/contract';
import { checkStatementInput, type ItemTarget } from '@rezics/definitions/validate';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient, SubjectRead } from '../index.ts';
import { revisionNumber } from '../subject-revisions.ts';
import { AgentError, closed, command, id, language, result, tool, type AgentContext } from './runtime.ts';
import { observeSubject } from './subject-inspection.ts';
import { descriptor, fieldReading } from './subject-meaning.ts';
import { curie } from './subject-preview.ts';
import {
  confirmed,
  editorialActions,
  requireReview,
  reviewHash,
  reviewSha256,
  unknownReceipt,
} from './subject-review.ts';

export const proposalReceipt = t.Object(
  {
    subjectId: id,
    candidate: id,
    revision: revisionNumber,
    state: t.Literal('proposed'),
  },
  closed,
);

const quantity = t.Unsafe<object>(valueSchema('quantity', { units: ['*'] }));
const time = t.Unsafe<object>(valueSchema('time'));
const monolingualtext = t.Unsafe<object>(valueSchema('monolingualtext'));
const text = t.String({ pattern: '\\S', maxLength: 1500 });
const value = t.Union([text, quantity, time, monolingualtext]);

export function proposalValue(datatype: string, content: unknown) {
  switch (datatype) {
    case 'quantity':
      return Value.Check(quantity, content);
    case 'time':
      return Value.Check(time, content);
    case 'monolingualtext':
      return Value.Check(monolingualtext, content);
    case 'wikibase-item':
      return Value.Check(id, content);
    case 'url':
      return typeof content === 'string' && !!publicUrl(content);
    case 'string':
    case 'external-id':
      return Value.Check(text, content);
    default:
      return false;
  }
}
const source = t.String({ maxLength: 1500, pattern: '^https?://[^\\s]+$' });
const suggestion = t.Object(
  {
    propertyId: curie,
    value,
    sourceUrl: source,
    qualifiers: t.Optional(t.Array(t.Object({ propertyId: curie, value }, closed), { minItems: 1, maxItems: 16 })),
    additionalSources: t.Optional(t.Array(source, { minItems: 1, maxItems: 15, uniqueItems: true })),
  },
  closed,
);
const review = t.Object(
  {
    typeId: curie,
    revision: revisionNumber,
    releaseDigest: t.String({ minLength: 1, maxLength: 256 }),
    reviewSha256,
  },
  closed,
);

function publicUrl(source: string) {
  let url;
  try {
    url = new URL(source);
  } catch {
    throw new AgentError('A public source URL is required.');
  }
  if (url.username || url.password || !['https:', 'http:'].includes(url.protocol))
    throw new AgentError('Use a public HTTP(S) source without credentials.');
  return source;
}

function snak(property: string, content: Static<typeof value>) {
  if (typeof content === 'string' && /^https?:\/\//i.test(content)) publicUrl(content);
  return { property: { id: property }, value: { type: 'value' as const, content } };
}

function proposal({ propertyId, value, sourceUrl, qualifiers, additionalSources }: Static<typeof suggestion>) {
  if (additionalSources?.includes(sourceUrl)) throw new AgentError('Keep one copy of each citation.');
  return {
    ...snak(propertyId, value),
    rank: 'normal' as const,
    ...(qualifiers && { qualifiers: qualifiers.map(({ propertyId, value }) => snak(propertyId, value)) }),
    references: [sourceUrl, ...(additionalSources ?? [])].map((url) => ({
      parts: [snak('schema:url', publicUrl(url))],
    })),
  };
}

// At most eight assertions with one primary target and sixteen qualifiers each. Batch by the native preview limit.
async function participants(client: KernelClient, targets: ItemTarget[], language: string) {
  const ids = [...new Set(targets.map((target) => target.id))];
  const found = new Map<string, Pick<NonNullable<SubjectRead['summary']>, 'id' | 'label' | 'type' | 'types'>>();
  for (let start = 0; start < ids.length; start += 32) {
    const batch = ids.slice(start, start + 32);
    const page = result(
      await client.subjects.previews.get({
        query: { ids: batch.join(',') },
        headers: { 'accept-language': language },
      }),
    );
    if (page.previews.length > batch.length) throw new AgentError('Invalid proposal targets.');
    for (const { original, summary } of page.previews) {
      if (!batch.includes(original) || found.has(original)) throw new AgentError('Unexpected proposal target.');
      found.set(original, { id: summary.id, label: summary.label, type: summary.type, types: summary.types });
    }
  }
  return found;
}

export function subjectProposalTools(host: AgentContext) {
  return [
    tool(
      'subject_proposal_review',
      'Review up to eight sourced suggestions on one Global holder, in order. Check the current Type, qualifier and target identities. Omitted previews do not prove a new fact. No write. Each approved row needs its own subject_propose call and key.',
      t.Object(
        {
          subjectId: id,
          revision: t.Optional(revisionNumber),
          language: t.Optional(language),
          suggestions: t.Array(suggestion, { minItems: 1, maxItems: 8, uniqueItems: true }),
        },
        closed,
      ),
      async ({ suggestions, language = 'en', ...input }) => {
        const client = host.kernel();
        const context = PAGE_GLOBAL_CONTEXT;
        const { subjectId } = input;
        const { first, recheck } = await observeSubject(client, { ...input, context, language });
        const { type: typeId, revision } = first.subject;
        const type = await descriptor(client, typeId);
        const basis = { typeId, revision, releaseDigest: type.releaseDigest };
        const checked = suggestions.map((row) => {
          const field = type.properties[row.propertyId];
          if (!field || !type.definition.properties.includes(row.propertyId)) return { state: 'unsupported' as const };
          let statement;
          try {
            statement = proposal(row);
          } catch (error) {
            if (error instanceof AgentError) return { state: 'invalid' as const, reason: error.message };
            throw error;
          }
          const check = checkStatementInput(statement, type, {
            holderType: typeId,
            allowUnknownReferences: true,
            rejectContent: (property) => property.datatype === 'document' || property.datatype === 'media',
          });
          if (check.violations.length) return { state: 'invalid' as const, violations: check.violations };
          const slot = statementRelationSlot(row.propertyId, field.relation, statement, (target) =>
            Value.Check(id, target),
          );
          return { state: 'checked' as const, statement, targets: check.targets, slot };
        });
        const [targets, authority] = await Promise.all([
          participants(
            client,
            checked.flatMap((row) => (row.state === 'checked' ? row.targets : [])),
            language,
          ),
          editorialActions(host, context, subjectId),
        ]);
        const current = await recheck();
        const mayPropose =
          authority.inspection !== 'unavailable' &&
          authority.operations.includes('subject.propose') &&
          host.toolsFor('subject.propose').includes('subject_propose');
        const items = checked.map((item, index) => {
          if (item.state !== 'checked') return { index, ...item };
          const row = suggestions[index]!;
          const identities = item.targets.map(({ id, targets: admitted, pointer }) => {
            const participant = targets.get(id);
            if (!participant || participant.id !== id) return { pointer, state: 'unavailable' };
            const { label, type, types } = participant;
            return {
              pointer,
              id,
              type,
              label,
              state: admitted.some((target) => type === target || types.includes(target)) ? 'matched' : 'incompatible',
            };
          });
          const ready = identities.every((identity) => identity.state === 'matched');
          const reviewSha256 = reviewHash(host, 'subject.propose', { subjectId, ...basis, statement: item.statement });
          return {
            index,
            state: ready ? 'review' : 'check_targets',
            suggestion: row,
            identities,
            current: fieldReading(current, row.propertyId, language),
            competition:
              authority.inspection === 'allowed' &&
              host.toolsFor('subject.list_candidates').includes('subject_candidates')
                ? {
                    tool: 'subject_candidates',
                    input: { subjectId, context, propertyId: row.propertyId, ...(item.slot && { slot: item.slot }) },
                  }
                : null,
            action:
              ready && mayPropose
                ? { tool: 'subject_propose', input: { subjectId, ...row, review: { ...basis, reviewSha256 } } }
                : null,
          };
        });
        return { subjectId, context, ...basis, authority, items };
      },
      {
        access: 'private',
        operations: ['subject.get', 'definition_types.read', 'subject.previews', 'viewer_actions.read'],
      },
    ),
    tool(
      'subject_propose',
      'Propose one cited fact after explicit permission. For quantities, dates, language-tagged text, qualifiers or multiple citations pass the unchanged subject_proposal_review action. Keep the full receipt for subject_proposal_status.',
      t.Object({ ...confirmed, subjectId: id, ...suggestion.properties, review: t.Optional(review) }, closed),
      async ({ subjectId, key, permissionConfirmed: _, review, ...row }) => {
        const statement = proposal(row);
        if (review) {
          const { reviewSha256, ...basis } = review;
          requireReview(host, 'subject.propose', { subjectId, ...basis, statement }, reviewSha256);
        } else if (typeof row.value !== 'string' || row.qualifiers || row.additionalSources)
          throw new AgentError('Review this assertion with subject_proposal_review before submitting.');
        const response = await host.kernel().subjects({ id: subjectId }).candidates.post({ statement }, command(key));
        const { candidate, revision } = result(response);
        const receipt = { subjectId, candidate, revision, state: 'proposed' };
        if (response.status !== 201 || !Value.Check(proposalReceipt, receipt)) unknownReceipt();
        return receipt;
      },
      { access: 'publish', operations: ['subject.propose'] },
    ),
  ];
}
