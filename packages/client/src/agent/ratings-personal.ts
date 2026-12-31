import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { PersonalAnswersInput, PersonalDefinition, PersonalQuestionPage } from '../index.ts';
import { requireGrant } from './collection-common.ts';
import { cursor, resourceId } from './community-common.ts';
import { reviewed } from './library-entry-record.ts';
import { confirmed, invalid, readBack, revision as editableRevision } from './library-requests.ts';
import {
  checkPrefix,
  checkWindow,
  concealed,
  label,
  lifecycle,
  meaning,
  pair,
  prefix,
  revision,
  state,
  subjectIdentityOf,
  unexpected,
} from './ratings-common.ts';
import { AgentError, closed, command, result, tool, type AgentContext } from './runtime.ts';
import { requireReview, reviewSha256, unknownReceipt } from './subject-review.ts';

const answers = 'rating.personal_answers';
const questions = 'rating.personal_questions';
const transition = 'rating.personal_question_lifecycle';
const save = 'rating.personal_answer_set';
const words = { label, meaning };
const definition = t.Object(
  {
    ...words,
    id: resourceId,
    lifecycle,
    grain: t.Literal('work'),
    scale: t.Object({ min: t.Literal(0), max: t.Literal(10), displayStep: t.Literal(1) }, closed),
  },
  closed,
);
const units = t.Integer({ minimum: 0, maximum: 10 });
const score = t.Union([units, t.Null()]);
const answerSchema = t.Union([t.Null(), t.Object({ units: score, revision }, closed)]);
const work = t.Object(
  {
    targetId: resourceId,
    questionId: t.Optional(resourceId),
    state: t.Optional(state),
    cursor,
    proposedUnits: t.Optional(score),
  },
  closed,
);
const lifecycleReview = t.Object({ question: definition, state }, closed);
const answerReview = t.Object(
  { targetId: resourceId, question: definition, targetChanged: t.Boolean(), before: answerSchema, units: score },
  closed,
);
type AnswerReview = Static<typeof answerReview>;

function checkDefinition(question: PersonalDefinition) {
  if (!Value.Check(definition, question)) unexpected();
  return question;
}

function checkTransition({ question, state }: Static<typeof lifecycleReview>) {
  if (question.lifecycle.state === state || !Value.Check(editableRevision, question.lifecycle.revision))
    invalid('Review the current lifecycle and choose the opposite state.');
}

function checkChange({ before, units, question, targetChanged }: AnswerReview) {
  if (before && !Value.Check(editableRevision, before.revision)) invalid('The answer cannot advance another revision.');
  if (units === null) {
    if (before?.units == null) invalid('Only an observed score can be cleared.');
  } else {
    if (targetChanged || question.lifecycle.state !== 'active')
      invalid('Only an active question on its original current work can take a score.');
    if (before?.units === units) invalid('The selected answer already has this score.');
  }
}

function slot({ answer, targetChanged, ...definition }: PersonalQuestionPage['questions'][number]) {
  const question = checkDefinition(definition);
  if (!Value.Check(answerSchema, answer) || typeof targetChanged !== 'boolean' || (targetChanged && !answer))
    unexpected();
  const state = answer === null ? 'unanswered' : answer.units === null ? 'cleared' : 'answered';
  return { question, targetChanged, state, answer };
}

async function comparisonPage(context: AgentContext, selection: PersonalAnswersInput) {
  const data = result(await context.kernel().me['rating-questions'].$answers.post(selection));
  if (
    data.viewer?.accountId !== context.account() ||
    checkDefinition(data.question).id !== selection.questionId ||
    typeof data.canClear !== 'boolean'
  )
    unexpected();
  checkWindow(data.answers, data.next, (row) => row.targetId, selection.cursor);
  const items = data.answers.map(({ targetId, subject, targetState, units: value, revision: version, at }, index) => {
    const previous = data.answers[index - 1];
    const expected =
      targetId !== subject.id ? 'merged' : ratingTargetGrain(subject.type) === 'work' ? 'current' : 'retyped';
    if (
      !Value.Check(resourceId, targetId) ||
      targetState !== expected ||
      !Value.Check(units, value) ||
      !Value.Check(revision, version) ||
      typeof at !== 'string' ||
      !Number.isFinite(Date.parse(at)) ||
      (previous && (previous.units < value || (previous.units === value && previous.targetId <= targetId)))
    )
      unexpected();
    return { targetId, targetState, subject: subjectIdentityOf(subject), units: value, revision: version, at };
  });
  return {
    question: data.question,
    canClear: data.canClear,
    answers: items,
    next: data.next,
    coverage: 'visible_page',
  };
}

async function readWork(context: AgentContext, query: Omit<Static<typeof work>, 'proposedUnits'>) {
  const { questionId, state, targetId, cursor } = query;
  if (questionId && (cursor !== undefined || state !== undefined))
    invalid('Choose one question ID alone or a state and optional cursor.');
  const page = result(await context.kernel().me['rating-questions'].get({ query }));
  if (page.targetId !== targetId) unexpected();
  checkWindow(page.questions, page.next, (row) => row.id, cursor);
  const items = page.questions.map(slot);
  if (
    questionId
      ? items.length !== 1 || items[0]!.question.id !== questionId || page.next !== null
      : items.some((row) => row.targetChanged || row.question.lifecycle.state !== (state ?? 'active'))
  )
    unexpected();
  return { targetId, questions: items, next: page.next };
}

async function exact(context: AgentContext, targetId: string, questionId: string) {
  const page = await readWork(context, { targetId, questionId });
  return page.questions[0]!;
}

async function compare(context: AgentContext, questionId: string, targets: string[]) {
  let question: PersonalDefinition | null = null;
  const items = [];
  for (const targetId of targets) {
    try {
      const { question: observed, ...row } = await exact(context, targetId, questionId);
      if (question && !Value.Equal(question, observed))
        throw new AgentError('The criterion changed during the comparison. Review it again.', {
          code: 'review_changed',
          next: 'review_state',
        });
      question = observed;
      items.push({ targetId, ...row });
    } catch (error) {
      if (!concealed(error)) throw error;
      items.push({ targetId, state: 'unavailable' });
    }
  }
  return { questionId, question, items, coverage: 'separate_reads' };
}

export function personalRatingTools(context: AgentContext) {
  const endpoint = () => context.kernel().me['rating-questions'];
  const currentQuestion = async (questionId: string) => (await comparisonPage(context, { questionId })).question;
  return [
    tool(
      'rating_personal_directory',
      'Find my private work rating criteria by state and optional literal name prefix. Choose by meaning and ID even for identical labels. Follow next as cursor with the same selection.',
      t.Object({ state, prefix, cursor }, closed),
      async (selection) => {
        checkPrefix(selection.prefix);
        const page = result(await endpoint().$directory.post(selection));
        if (page.viewer?.accountId !== context.account()) unexpected();
        checkWindow(page.questions, page.next, (row) => row.id, selection.cursor);
        if (page.questions.some((row) => checkDefinition(row).lifecycle.state !== selection.state)) unexpected();
        return { questions: page.questions, next: page.next };
      },
      { access: 'private', operations: ['rating.personal_directory'] },
    ),
    tool(
      'rating_personal_answers',
      'Compare my visible personal scores for one criterion, highest first. Follow next even after an empty page. A merged label names only the destination. Optional proposedState previews retirement or restoration across all works.',
      t.Object({ questionId: resourceId, cursor, proposedState: t.Optional(state) }, closed),
      async ({ proposedState, ...selection }) => {
        const page = await comparisonPage(context, selection);
        if (!proposedState) return page;
        const review = { question: page.question, state: proposedState };
        checkTransition(review);
        return { ...page, command: reviewed(context, transition, review) };
      },
      { access: 'private', operations: [answers] },
    ),
    tool(
      'rating_personal_work',
      'Read my private rating questions and answers on one work by state (default active) and cursor. Or pass questionId alone with targetId for an exact read. Include proposedUnits (integer 0–10, null to clear) only on that exact read for a preview.',
      work,
      async ({ proposedUnits, ...query }) => {
        if (proposedUnits !== undefined && !query.questionId) invalid('Select a single question for a preview.');
        const page = await readWork(context, query);
        if (proposedUnits === undefined) return page;
        const { question, targetChanged, answer } = page.questions[0]!;
        const review = { targetId: page.targetId, question, targetChanged, before: answer, units: proposedUnits };
        checkChange(review);
        return { ...page, requiresDiscard: proposedUnits === null, command: reviewed(context, save, review) };
      },
      { access: 'private', operations: [questions] },
    ),
    tool(
      'rating_personal_compare',
      'Compare one private criterion across two to eight distinct original works in your chosen order. Each work needs one exact read. Unavailable can mean concealed. Keep unanswered, cleared and zero separate.',
      t.Object(
        {
          questionId: pair.questionId,
          targetIds: t.Array(pair.targetId, { minItems: 2, maxItems: 8, uniqueItems: true }),
        },
        closed,
      ),
      ({ questionId, targetIds }) => compare(context, questionId, [...targetIds]),
      { access: 'private', operations: [questions] },
    ),
    tool(
      'rating_personal_create',
      'After confirmation create one private work criterion with immutable label, meaning and integer 0–10 scale. Identical names create distinct questions. Use the same key and wording after a lost reply.',
      t.Object({ ...words, ...confirmed }, closed),
      async ({ label, meaning, key }) => {
        if ([label, meaning].some((text) => text.includes('\0') || !text.isWellFormed()))
          invalid('Use a nonblank label and meaning without null characters.');
        const response = await endpoint().post({ label, meaning }, command(key));
        const { id } = result(response);
        if (response.status !== 201 || !Value.Check(resourceId, id)) unknownReceipt();
        return readBack(
          { questionId: id },
          () => currentQuestion(id),
          (q) =>
            q.label === label && q.meaning === meaning && q.lifecycle.state === 'active' && q.lifecycle.revision === 1,
        );
      },
      { access: 'draft', operations: ['rating.personal_question_create', answers] },
    ),
    tool(
      'rating_personal_lifecycle',
      'After approval pass the exact command from rating_personal_answers plus confirmed:true. Retire or restore that question for all works. Saved answers survive. Keep the reviewed revision and key on retry.',
      t.Object({ ...confirmed, review: lifecycleReview, reviewSha256 }, closed),
      async ({ key, review, reviewSha256 }) => {
        requireReview(context, transition, { key, review }, reviewSha256);
        checkTransition(review);
        const { question, state } = review;
        const expectedLifecycleRevision = question.lifecycle.revision;
        const response = await endpoint()({ questionId: question.id }).lifecycle.put(
          { state, expectedLifecycleRevision },
          command(key),
        );
        const receipt = result(response);
        if (
          response.status !== 200 ||
          receipt.questionId !== question.id ||
          receipt.lifecycle?.state !== state ||
          receipt.lifecycle.revision !== expectedLifecycleRevision + 1
        )
          unknownReceipt();
        return readBack(
          { questionId: question.id, state, revision: receipt.lifecycle.revision },
          () => currentQuestion(question.id),
          (q) => Value.Equal(q, { ...question, lifecycle: receipt.lifecycle }),
        );
      },
      { access: 'draft', operations: [transition, answers] },
      'replace',
    ),
    tool(
      'rating_personal_answer_set',
      'After approval pass the exact rating_personal_work command plus confirmed:true. Clear requires discard permission. The original target, lifecycle and prior revision stay fixed, including when re-answering after a clear. Check verification.',
      t.Object({ ...confirmed, review: answerReview, reviewSha256 }, closed),
      async ({ key, review, reviewSha256 }) => {
        requireReview(context, save, { key, review }, reviewSha256);
        checkChange(review);
        const { question, targetId, units, before } = review;
        if (units === null) requireGrant(context, 'discard');
        const questionId = question.id;
        const expectedRevision = before?.revision ?? null;
        const body = { units, expectedRevision, expectedLifecycleRevision: question.lifecycle.revision };
        const response = await endpoint()({ questionId }).answers({ targetId }).put(body, command(key));
        const receipt = result(response);
        if (response.status !== 200 || receipt.revision !== (expectedRevision ?? 0) + 1) unknownReceipt();
        return readBack(
          { targetId, questionId, revision: receipt.revision },
          () => exact(context, targetId, questionId),
          (row) =>
            Value.Equal(row.question, question) &&
            row.targetChanged === review.targetChanged &&
            row.answer?.revision === receipt.revision &&
            row.answer.units === units,
        );
      },
      { access: 'draft', operations: [save, questions] },
      'replace',
    ),
  ];
}
