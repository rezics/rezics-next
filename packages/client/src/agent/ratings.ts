import { BOOK_REVIEW_QUESTION_ID, standardBookReviewRating } from '@rezics/composition';
import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { OwnVoteEntry, VoteRead } from '../index.ts';
import { requireGrant } from './collection-common.ts';
import { cursor, requireNoContent, resourceId } from './community-common.ts';
import type { AgentHost } from './host-approval.ts';
import { audience, reviewed } from './library-entry-record.ts';
import { invalid, readBack, revision as editableRevision } from './library-requests.ts';
import {
  checkQuestion,
  checkWindow,
  concealed,
  pair,
  revision,
  standardQuestion,
  subjectIdentity,
  subjectIdentityOf,
  unexpected,
} from './ratings-common.ts';
import { ratingEvidenceTools } from './ratings-evidence.ts';
import { personalRatingTools } from './ratings-personal.ts';
import { AgentError, closed, command, id, language, result, tool, type AgentContext } from './runtime.ts';
import { readSubjectPreviews } from './subject-lookup.ts';
import { requireReview, reviewSha256, unknownReceipt } from './subject-review.ts';

const list = 'rating.own_votes_page';
const get = 'rating.vote_get';
const edit = 'rating.vote_put';
const clear = 'rating.vote_delete';
const page = t.Object({ cursor, audience: t.Optional(audience) }, closed);
const vote = t.Object(
  {
    audience,
    units: t.Integer({ minimum: 0, maximum: 4096 }),
    revision,
    at: t.String({ minLength: 1, maxLength: 64 }),
  },
  closed,
);
const reason = t.Enum(['merged_source', 'identity_pending', 'read_only'] as const);
const score = t.Number({ minimum: 0, maximum: 10, multipleOf: 0.5 });
const change = t.Object({ score, audience }, closed);
const before = t.Object({ ...vote.properties, score }, closed);
const selection = { subject: subjectIdentity, question: standardQuestion, before };
const editReview = t.Object({ ...selection, after: change }, closed);
const clearReview = t.Object({ ...selection, after: t.Null() }, closed);
type Review = Static<typeof editReview> | Static<typeof clearReview>;
const impact = 'Even a private audience can affect shared totals. Earlier review citations stay unchanged.';

function checkVote(own: VoteRead, questionId: string) {
  if (
    !Value.Check(vote, own) ||
    !Number.isFinite(Date.parse(own.at)) ||
    (questionId === BOOK_REVIEW_QUESTION_ID && own.units > 20)
  )
    unexpected();
  return own;
}

function describe(entry: OwnVoteEntry, selected?: 'private' | 'public') {
  const { questionId, targetId, actions, realmTitle } = entry;
  const question = checkQuestion(entry.question, questionId);
  const own = checkVote(entry.own, questionId);
  const subject = subjectIdentityOf(entry.subject);
  const merged = subject.id !== targetId;
  const { min, max, displayStep } = question.scale;
  const path = '/v1/subjects/' + targetId + '/ratings/' + questionId + '/vote';
  if (
    !Value.Check(resourceId, targetId) ||
    (selected && own.audience !== selected) ||
    (realmTitle !== undefined &&
      (!question.realmId || typeof realmTitle !== 'string' || !realmTitle || realmTitle.length > 1024)) ||
    own.units < min ||
    own.units > max ||
    (own.units - min) % displayStep !== 0
  )
    unexpected();
  if (actions.state === 'unavailable') {
    if (!Value.Check(reason, actions.reason) || (actions.reason === 'merged_source') !== merged) unexpected();
  } else {
    if (merged || actions.clear !== path || actions.readback !== path) unexpected();
    const changed = ratingTargetGrain(subject.type) !== question.grain;
    if (changed) {
      if (actions.state !== 'clear_only' || actions.reason !== 'target_changed') unexpected();
    } else if (question.lifecycle?.state === 'retired') {
      if (actions.state !== 'retired' || actions.reason !== 'question_retired') unexpected();
    } else if (actions.state !== 'editable' || actions.put !== path) unexpected();
  }
  return {
    targetId,
    questionId,
    merged,
    subject,
    question,
    ...(realmTitle && { realmTitle }),
    own,
    score: standardBookReviewRating({ questionId, units: own.units }) ?? own.units,
    advice: { state: actions.state, ...(actions.state !== 'editable' && { reason: actions.reason }) },
  };
}

async function inventory(context: AgentContext, query: Static<typeof page>) {
  const data = result(await context.kernel().me['rating-votes'].get({ query }));
  if (data.viewer?.accountId !== context.account()) unexpected();
  checkWindow(data.votes, data.next, (row) => row.questionId + '/' + row.targetId, query.cursor);
  return { votes: data.votes.map((row) => describe(row, query.audience)), next: data.next, coverage: 'visible_page' };
}

async function exactVote(context: AgentContext, targetId: string, questionId: string) {
  try {
    const own = result(await context.kernel().subjects({ id: targetId }).ratings({ questionId }).vote.get());
    return {
      state: 'answered' as const,
      own: checkVote(own, questionId),
      score: standardBookReviewRating({ questionId, units: own.units }) ?? own.units,
    };
  } catch (error) {
    if (!concealed(error)) throw error;
    return { state: 'not_visible' as const, reason: 'absent_cleared_or_concealed' };
  }
}

function stale(): never {
  throw new AgentError('Reopen the original shared vote, audience and question before reviewing this change.', {
    code: 'review_changed',
    next: 'review_state',
  });
}

function previewTool(context: AgentContext) {
  return tool(
    'rating_vote_preview',
    'Preview an existing standard work vote from rating_own_votes. Repeat that page’s cursor and audience filter, original pair and expectedRevision. Set after with a 0–10 score and audience or use null to clear. No vote is sent. ' +
      impact,
    t.Object(
      {
        ...page.properties,
        questionId: t.Literal(BOOK_REVIEW_QUESTION_ID),
        targetId: resourceId,
        expectedRevision: editableRevision,
        after: t.Union([change, t.Null()]),
      },
      closed,
    ),
    async (input) => {
      const { targetId, questionId, expectedRevision, after, ...query } = structuredClone(input);
      const { votes } = await inventory(context, query);
      const row = votes.find((row) => row.targetId === targetId && row.question.id === questionId);
      if (
        !row ||
        row.merged ||
        !Value.Check(standardQuestion, row.question) ||
        row.own.revision !== expectedRevision ||
        (row.advice.state !== 'editable' && !(after === null && row.advice.state === 'clear_only'))
      )
        stale();
      if (after && after.score === row.score && after.audience === row.own.audience)
        invalid('The selected score and audience are unchanged.');
      const review = { subject: row.subject, question: row.question, before: { ...row.own, score: row.score }, after };
      const exact = reviewed(context, after ? edit : clear, review);
      return {
        impact,
        requiresDiscard: after === null,
        proposal: { rules: [{ tool: after ? 'rating_vote_edit' : 'rating_vote_clear', exact }] },
      };
    },
    { access: 'private', operations: [list] },
  );
}

// The host policy is the approval. The digest binds the preview to its original account, site and command.
async function submit(context: AgentContext, review: Review, key: string, digest: string) {
  const { subject, question, before, after } = review;
  requireReview(context, after ? edit : clear, { key, review }, digest);
  if (!after) requireGrant(context, 'discard');
  if (
    !Value.Check(editableRevision, before.revision) ||
    before.score !== standardBookReviewRating({ questionId: question.id, units: before.units }) ||
    (after &&
      (ratingTargetGrain(subject.type) !== 'work' ||
        (after.score === before.score && after.audience === before.audience)))
  )
    stale();
  const targetId = subject.id;
  const questionId = question.id;
  const expectedRevision = before.revision;
  const locale = subject.label?.language ?? 'en';
  if (!Value.Check(language, locale)) stale();
  const targets = await readSubjectPreviews(context.kernel(), [targetId], locale);
  const observed = targets.get(targetId)?.summary;
  if (!observed || !Value.Equal(subjectIdentityOf(observed), subject)) stale();
  const prior = await exactVote(context, targetId, questionId);
  // A lost reply can leave a later revision or no visible score. Preserve the original conditional
  // command for receipt replay. Only the native writer may test it against the locked, counted vote.
  if (
    prior.state === 'answered' &&
    (prior.own.revision < expectedRevision ||
      (prior.own.revision === expectedRevision && !Value.Equal({ ...prior.own, score: before.score }, before)))
  )
    stale();
  const observation = {
    subjectId: targetId,
    ownVoteRevision: expectedRevision,
    question: {
      id: questionId,
      revision: question.revision,
      grain: question.grain,
      meaning: question.label,
      scale: question.scale,
    },
  };
  const headers = { ...command(key).headers, 'x-rating-observation': JSON.stringify(observation) };
  const endpoint = context.kernel().subjects({ id: targetId }).ratings({ questionId }).vote;
  const current = () => exactVote(context, targetId, questionId);
  if (after === null) {
    requireNoContent(await endpoint.delete(undefined, { headers, query: { expectedRevision } }));
    const checked = await readBack({ targetId, questionId, clearedRevision: expectedRevision }, current, () => false);
    // A native 404 alone cannot distinguish a clear from a loss of visibility.
    return checked.current?.state === 'not_visible' ? { ...checked, verification: 'not_visible' } : checked;
  }
  const body = { units: after.score * 2, audience: after.audience, expectedRevision };
  const response = await endpoint.put(body, { headers });
  const receipt = result(response);
  if (
    response.status !== 200 ||
    !Value.Check(vote, receipt) ||
    !Number.isFinite(Date.parse(receipt.at)) ||
    receipt.units !== body.units ||
    receipt.audience !== body.audience ||
    receipt.revision !== expectedRevision + 1
  )
    unknownReceipt();
  const checked = await readBack(
    { targetId, questionId, ...receipt },
    current,
    (row) => row.state === 'answered' && Value.Equal(row.own, receipt),
  );
  return checked.current?.state === 'not_visible' ? { ...checked, verification: 'not_visible' } : checked;
}

function supervisedVotes(context: AgentContext, host: AgentHost) {
  // The separate approval terminal inspects schemas with a deny-only callback. A callback
  // alone cannot enable a vote. Dispatch additionally enforces the policy's exact arguments.
  const [rule, ...others] = host.policy?.rules ?? [];
  const exact = rule && 'exact' in rule && !others.length ? rule.tool : undefined;
  if (host.policy ? !exact : !host.authorize) return [];
  const approved = (name: string) => {
    if (exact !== name) throw new AgentError('Approve a single exact shared rating change in a separate account host.');
  };
  const proof = { key: id, reviewSha256 };
  const reads = ['subject.previews', get];
  return [
    tool(
      'rating_vote_edit',
      'Change one existing standard vote to the selected 0–10 score and audience. Requires a separate account host with one approved exact call. ' +
        impact,
      t.Object({ ...proof, review: editReview }, closed),
      ({ key, review, reviewSha256 }) => {
        approved('rating_vote_edit');
        return submit(context, review, key, reviewSha256);
      },
      { access: 'publish', operations: [edit, ...reads] },
    ),
    tool(
      'rating_vote_clear',
      'Clear one existing standard vote. Requires a separate account host with discard permission and one approved exact call. ' +
        impact,
      t.Object({ ...proof, review: clearReview }, closed),
      ({ key, review, reviewSha256 }) => {
        approved('rating_vote_clear');
        return submit(context, review, key, reviewSha256);
      },
      { access: 'publish', operations: [clear, ...reads] },
    ),
  ];
}

export function ratingTools(context: AgentContext, personal: boolean, standalone?: AgentHost) {
  return [
    ...ratingEvidenceTools(context, personal),
    ...personalRatingTools(context),
    tool(
      'rating_own_votes',
      'Read my visible votes on shared questions. Keep each original target and question ID. Optionally filter by saved audience and repeat it with next as cursor. ' +
        impact,
      page,
      (query) => inventory(context, query),
      { access: 'private', operations: [list] },
    ),
    tool(
      'rating_own_vote',
      'Check my current shared vote by exact original pair. A missing answer may be absent, cleared or concealed. Look up rating_question for scale and meaning. ' +
        impact,
      t.Object(pair, closed),
      async ({ targetId, questionId }) => ({
        targetId,
        questionId,
        ...(await exactVote(context, targetId, questionId)),
      }),
      { access: 'private', operations: [get] },
    ),
    previewTool(context),
    ...(standalone && !context.paired ? supervisedVotes(context, standalone) : []),
  ];
}
