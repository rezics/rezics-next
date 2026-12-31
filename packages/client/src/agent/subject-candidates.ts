import { PAGE_GLOBAL_CONTEXT, pickText, publicRelatedWorkStatement } from '@rezics/composition';
import { MAX_SLOT_SELECTION, relationHasTargetSlot, statementRelationSlot } from '@rezics/definitions/contract';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { revisionNumber } from '../subject-revisions.ts';
import { AgentError, closed, command, id, language, result, tool, type AgentContext } from './runtime.ts';
import { observeSubject, staleSubject } from './subject-inspection.ts';
import { descriptor, evidence, propertyMeaning } from './subject-meaning.ts';
import { checkNext } from './subject-navigation.ts';
import { curie, detail, statementDetail, type Statement } from './subject-preview.ts';
import {
  confirmed,
  editorialActions,
  requireReview,
  reviewHash,
  reviewOperations,
  reviewSha256,
  unknownReceipt,
} from './subject-review.ts';

const slot = t.Union([
  t.Object({ target: id, key: t.Optional(id) }, closed),
  t.Object({ sameAs: t.String({ pattern: '^[A-Za-z][A-Za-z0-9+.-]*:[^\\s]+$', maxLength: 1500 }) }, closed),
]);
const scope = { subjectId: id, propertyId: curie, context: id, slot: t.Optional(slot) };
const headNumber = t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
const expectedHead = t.Union([headNumber, t.Null()]);
const mode = t.Union([t.Literal('replace'), t.Literal('suppress'), t.Literal('inherit')]);
const choice = { candidate: id, rank: t.Union([t.Literal('normal'), t.Literal('preferred')]) };
const selection = t.Array(t.Object(choice, closed), { maxItems: MAX_SLOT_SELECTION });
const plan = t.Object({ mode, selection, expectedHead }, closed);
const pageInput = t.Object(
  {
    ...scope,
    language: t.Optional(language),
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
    detail,
    reviewAdoption: t.Optional(
      t.Object(
        {
          mode,
          expectedHead,
          selection: t.Array(t.Object({ ...choice, reviewSha256 }, closed), { maxItems: MAX_SLOT_SELECTION }),
        },
        closed,
      ),
    ),
  },
  closed,
);
const decide = t.Object(
  { subjectId: id, context: id, candidate: id, expectedHead, reviewSha256, ...confirmed },
  closed,
);
const adopt = t.Object({ ...scope, ...plan.properties, reviewSha256, ...confirmed }, closed);

function validatePlan(context: string, { mode, selection }: Static<typeof plan>) {
  if (
    (mode !== 'replace' && (context === PAGE_GLOBAL_CONTEXT || selection.length !== 0)) ||
    new Set(selection.map((row) => row.candidate)).size !== selection.length
  )
    throw new AgentError(
      'Use distinct candidates for a full replacement. Only community Contexts can inherit or suppress with an empty selection.',
    );
}

async function candidates(
  host: AgentContext,
  { cursor, language = 'en', reviewAdoption, detail, ...address }: Static<typeof pageInput>,
) {
  const { subjectId, context, propertyId, slot } = address;
  const client = host.kernel();
  const { endpoint, first, recheck } = await observeSubject(client, { subjectId, context, language });
  const type = await descriptor(client, first.subject.type);
  const property = type.properties[propertyId];
  if (!property || !type.definition.properties.includes(propertyId))
    throw new AgentError('Choose a released property on this Subject.');
  if (
    !!slot !== relationHasTargetSlot(propertyId, property.relation, type.typeId) ||
    (slot && 'key' in slot && !property.relation?.slotKey)
  )
    throw new AgentError('Check the slot and key qualifier in subject_describe.');
  const matches = (statement: Statement) => {
    const target = statementRelationSlot(
      propertyId, property.relation, statement, (value) => Value.Check(id, value), type.typeId,
    );
    if (!slot) return !target;
    return 'target' in slot
      ? !!target && target.target === slot.target && target.key === slot.key
      : target?.sameAs === slot.sameAs;
  };
  const [response, info, authority] = await Promise.all([
    endpoint.candidates.get({
      query: { property: propertyId, context, ...slot, limit: 10, ...(cursor && { cursor }) },
    }),
    host.allows('context.get') ? client.contexts({ id: context }).get() : null,
    editorialActions(host, context, subjectId),
  ]);
  const current = info && result(info).context;
  const page = result(response);
  if (
    (info &&
      (info.status !== 200 ||
        current?.id !== context ||
        current.kind !== (context === PAGE_GLOBAL_CONTEXT ? 'global' : 'community'))) ||
    response.status !== 200 ||
    !Array.isArray(page.candidates) ||
    page.candidates.length > 10 ||
    new Set(page.candidates.map((row) => row.id)).size !== page.candidates.length ||
    (page.adoption !== null &&
      (!Value.Check(mode, page.adoption?.mode) || !Value.Check(headNumber, page.adoption?.head)))
  )
    throw new AgentError('Invalid Context or candidate page.');
  checkNext(page.next, cursor);
  const { subject } = await recheck();
  const explicit = page.adoption?.mode;
  // A native candidate page proves its own adoption. A Context's defaults require a separate read.
  const policy = current
    ? (explicit ?? (current.kind === 'global' ? 'replace' : (current.defaults[propertyId] ?? 'inherit')))
    : null;
  const head = page.adoption?.head ?? null;
  const can = (operation: string, name: string) =>
    current !== null &&
    authority.inspection === 'allowed' &&
    authority.operations.includes(operation) &&
    host.toolsFor(operation).includes(name);
  const mayAdopt = can('subject.adopt', 'subject_adopt');
  const member = (candidate: string) => ({ ...address, candidate, expectedHead: head });
  const disclosed: Statement[] = [];
  const items = page.candidates.flatMap((row) => {
    // A withdrawn locator, private participant metadata or withheld evidence cannot supply a review.
    if ('deleted' in row) return [];
    const { id: candidate, statement, revision, decision, rank, retracted, release } = row;
    if (
      !Value.Check(id, candidate) ||
      !Value.Check(revisionNumber, revision) ||
      revision > subject.revision ||
      statement.id !== candidate ||
      statement.property.id !== propertyId ||
      statement.rezics.revision !== revision ||
      !release ||
      statement.rezics.release !== release ||
      !matches(statement) ||
      !Value.Check(expectedHead, row.head) ||
      (row.head === null) !== (decision === null) ||
      (decision !== null && !['accepted', 'rejected', 'abstained'].includes(decision)) ||
      (rank !== null && !['normal', 'preferred', 'deprecated'].includes(rank))
    )
      throw staleSubject();
    if (!publicRelatedWorkStatement(statement)) return [];
    disclosed.push(statement);
    const active = rank === 'normal' || rank === 'preferred';
    const eligibility = !current
      ? 'unavailable'
      : retracted !== null
        ? 'retracted'
        : decision === 'accepted'
          ? 'accepted'
          : decision === null && context !== PAGE_GLOBAL_CONTEXT
            ? 'check_global'
            : 'needs_acceptance';
    const change = { subjectId, context, candidate, expectedHead: row.head };
    const actions = [];
    if (retracted === null && decision !== 'accepted' && can('subject.accept_candidate', 'subject_accept'))
      actions.push({
        tool: 'subject_accept',
        input: { ...change, reviewSha256: reviewHash(host, 'subject.accept_candidate', change) },
      });
    if (
      retracted === null &&
      decision !== 'rejected' &&
      !(active && policy === 'replace') &&
      can('subject.reject_candidate', 'subject_reject')
    )
      actions.push({
        tool: 'subject_reject',
        input: { ...change, reviewSha256: reviewHash(host, 'subject.reject_candidate', change) },
      });
    return [
      {
        candidate,
        revision,
        release,
        decision,
        decisionHead: row.head,
        rank,
        selected: rank !== null,
        active,
        retractedAtRevision: retracted,
        provenance: !row.source ? 'unattributed' : 'kind' in row.source ? 'agent' : 'source_record',
        evidence: evidence(statement, subjectId, context),
        actions,
        eligibility,
        forSelection:
          mayAdopt && (eligibility === 'accepted' || eligibility === 'check_global')
            ? { candidate, reviewSha256: reviewHash(host, 'subject.adopt.member', member(candidate)) }
            : null,
        lifecycle: host.toolsFor('statement.read_lifecycle').includes('subject_proposal_lifecycle')
          ? { tool: 'subject_proposal_lifecycle', input: { subjectId, propertyId, candidate } }
          : null,
      },
    ];
  });
  let adoption = null;
  if (reviewAdoption) {
    validatePlan(context, reviewAdoption);
    if (reviewAdoption.expectedHead !== head)
      throw new AgentError('The slot changed. Review its current selection.', {
        code: 'stale_editorial_head',
        next: 'review_state',
      });
    if (!property.multivalued && reviewAdoption.selection.length > 1)
      throw new AgentError('This property admits one selected candidate.');
    // Carry the exact disclosed candidates across pages without collecting the whole slot in the host.
    if (mayAdopt && page.next === null) {
      const selection = reviewAdoption.selection.map(({ candidate, rank, reviewSha256 }) => {
        requireReview(host, 'subject.adopt.member', member(candidate), reviewSha256);
        if (
          page.candidates.some((row) => row.id === candidate) &&
          !items.some((row) => row.forSelection?.candidate === candidate)
        )
          throw new AgentError('This candidate is no longer eligible. Review the slot again.');
        return { candidate, rank };
      });
      const input = { ...address, ...reviewAdoption, selection };
      adoption = { tool: 'subject_adopt', input: { ...input, reviewSha256: reviewHash(host, 'subject.adopt', input) } };
    }
  }
  return {
    ...address,
    revision: subject.revision,
    typeId: subject.type,
    releaseDigest: type.releaseDigest,
    field: { ...propertyMeaning(subject.type, propertyId, property), multivalued: property.multivalued },
    contextName: current ? pickText(current.labels, language) : null,
    policy: {
      state: current ? 'available' : 'unavailable',
      effective: policy,
      explicit: explicit ?? null,
      adoptionHead: head,
    },
    authority,
    mayAdopt,
    adoption,
    items,
    ...(detail && { detail: statementDetail(disclosed, detail) }),
    omitted: page.candidates.length - items.length,
    compare:
      context === PAGE_GLOBAL_CONTEXT
        ? null
        : {
            tool: 'subject_compare',
            input: {
              propertyId,
              language,
              left: { subjectId, context, revision: subject.revision },
              right: { subjectId, context: PAGE_GLOBAL_CONTEXT, revision: subject.revision },
            },
          },
    next: page.next && { ...address, language, cursor: page.next, ...(reviewAdoption && { reviewAdoption }) },
  };
}

function decisionTool(host: AgentContext, verdict: 'accept' | 'reject') {
  const operation = verdict === 'accept' ? 'subject.accept_candidate' : 'subject.reject_candidate';
  return tool(
    verdict === 'accept' ? 'subject_accept' : 'subject_reject',
    'Record one ' +
      verdict +
      ' decision in the reviewed Context with its exact decision head. Requires explicit permission. Selection is separate. Retry uncertain delivery only with the original input and key.',
    decide,
    async ({ subjectId, context, candidate, expectedHead, key, reviewSha256 }) => {
      requireReview(host, operation, { subjectId, context, candidate, expectedHead }, reviewSha256);
      const endpoint = host.kernel().subjects({ id: subjectId }).candidates({ candidate });
      const body = { context, expected_head: expectedHead };
      const response =
        verdict === 'accept'
          ? await endpoint.$accept.post(body, command(key))
          : await endpoint.$reject.post(body, command(key));
      const { acceptance, revision } = result(response);
      if (
        response.status !== 200 ||
        !Value.Check(revisionNumber, revision) ||
        acceptance?.context !== context ||
        acceptance.candidate !== candidate ||
        acceptance.decision !== verdict ||
        acceptance.head !== (expectedHead ?? 0) + 1
      )
        unknownReceipt();
      return {
        subjectId,
        context,
        candidate,
        decision: verdict,
        head: acceptance.head,
        revision,
        inspect: { tool: 'subject_revision', input: { subjectId, revision } },
      };
    },
    { access: 'publish', operations: [operation] },
  );
}

export function subjectCandidateTools(host: AgentContext) {
  const adoptionReview =
    host.allows('context.get') && host.allows('viewer_actions.read') && host.allows('subject.adopt');
  return [
    tool(
      'subject_candidates',
      'Review candidates in one Context. For relations supply slot.target with optional key, or slot.sameAs for external targets. Omit slot for scalar fields. Pass next unchanged after empty pages. ' +
        (adoptionReview
          ? 'When mayAdopt, repeat the last page with reviewAdoption, the slot head and all desired forSelection entries with ranks. Verify check_global candidates in Global first.'
          : 'Read the recorded adoption mode and head separately. An unavailable policy leaves the Context defaults unknown.'),
      adoptionReview ? pageInput : t.Omit(pageInput, ['reviewAdoption'], closed),
      (input) => candidates(host, input),
      {
        access: 'private',
        operations: reviewOperations(host, ['subject.get', 'definition_types.read', 'subject.list_candidates'], true),
      },
    ),
    decisionTool(host, 'accept'),
    decisionTool(host, 'reject'),
    tool(
      'subject_adopt',
      'Apply the complete reviewed slot selection after separate explicit authorization. Replacement drops omitted entries. Community Contexts can also inherit or suppress. Use the adoption head, never a decision head.',
      adopt,
      async ({ key, permissionConfirmed: _, reviewSha256, ...input }) => {
        requireReview(host, 'subject.adopt', input, reviewSha256);
        const { context, subjectId, propertyId, expectedHead, selection, slot, mode } = input;
        validatePlan(context, input);
        const response = await host
          .kernel()
          .subjects({ id: subjectId })
          .$adopt.post(
            {
              context,
              property: propertyId,
              ...slot,
              expected_head: expectedHead,
              selection,
              mode,
            },
            command(key),
          );
        const { adoption, revision } = result(response);
        if (
          response.status !== 200 ||
          !Value.Check(revisionNumber, revision) ||
          adoption?.context !== context ||
          adoption.property !== propertyId ||
          adoption.mode !== mode ||
          adoption.head !== (expectedHead ?? 0) + 1 ||
          !Array.isArray(adoption.selection) ||
          adoption.selection.length !== selection.length ||
          !selection.every((entry) =>
            adoption.selection.some((row) => row.candidate === entry.candidate && row.rank === entry.rank),
          )
        )
          unknownReceipt();
        return {
          ...input,
          revision,
          head: adoption.head,
          inspect: { tool: 'subject_revision', input: { subjectId, revision } },
        };
      },
      { access: 'publish', operations: ['subject.adopt'] },
    ),
  ];
}
