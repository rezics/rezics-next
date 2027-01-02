import { canonicalLanguageKey } from '@rezics/definitions/language';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { hostedOccurrenceId, hostedReleaseReadiness, validHostedActivation } from '../hosted-book.ts';
import type { HostedPublicationActivationProgress, HostedPublicationPreparationProgress } from '../index.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';
import { reviewDigest } from './subject-preview.ts';
import {
  chapterFor,
  checkedPage,
  digest,
  hostedId,
  nullableId,
  requireReceipt,
  requireSelection,
} from './studio-contract.ts';

const locator = { catalogueId: hostedId, stageId: hostedId };
const stageCommand = t.Object({ ...locator, key: id }, closed);
const binding = {
  ...locator,
  sourceRevisionId: hostedId,
  expectedPublicationId: nullableId,
  candidateGenerationId: hostedId,
};
const review = t.Object({ ...binding, reviewSha256: digest }, closed);
const outlinePosition = t.Union([
  t.Null(),
  t.Object(
    {
      kind: t.Union([t.Literal('chapter'), t.Literal('part')]),
      title: t.String(),
      parentTitle: t.Union([t.String(), t.Null()]),
      parentId: nullableId,
      ordinal: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 1 }),
    },
    closed,
  ),
]);
const outlineChange = t.Object(
  { occurrenceId: hostedId, unavailable: t.Boolean(), before: outlinePosition, after: outlinePosition },
  closed,
);
const check = t.Object({ key: id, review }, closed);
const count = t.String({ pattern: '^(0|[1-9][0-9]*)$', maxLength: 20 });
const stopped = new Set(['expired', 'failed', 'cancelled']);
type Locator = { catalogueId: string; stageId: string };
type Binding = Static<typeof review>;
type Response<T> = { status: number; data: T | null };

function sameStage(a: Locator, b: Locator) {
  return a.catalogueId === b.catalogueId && a.stageId === b.stageId;
}

function comparisonSide(catalogueId: string, side: { title: string; target: unknown; isDefault: boolean } | null) {
  return (
    side === null ||
    (typeof side.title === 'string' && typeof side.isDefault === 'boolean' && chapterFor(catalogueId, side.target))
  );
}

function preparation(response: Response<HostedPublicationPreparationProgress>, where: Locator, status = 200) {
  const value = result(response);
  const { stage, candidate, candidateReady } = value;
  requireReceipt(
    response.status === status &&
      sameStage(value, where) &&
      stage?.locator &&
      sameStage(stage.locator, where) &&
      ['whole', 'selection'].includes(stage.mode) &&
      (stopped.has(stage.state) || ['collecting', 'building', 'closing', 'ready', 'sealed'].includes(stage.state)) &&
      Value.Check(hostedId, stage.sourceRevisionId) &&
      stage.expectedHeadRevisionId === stage.sourceRevisionId &&
      Value.Check(nullableId, stage.expectedPublicationId) &&
      typeof candidateReady === 'boolean' &&
      [
        stage.inputVersion,
        stage.inputCount,
        stage.settledInputCount,
        stage.candidateCount,
        stage.closureCheckedCount,
        stage.closureMissingCount,
      ].every((n) => Value.Check(count, n)) &&
      (candidate === null ||
        (candidate &&
          Value.Check(hostedId, candidate.generationId) &&
          typeof candidate.coverageComplete === 'boolean' &&
          typeof candidate.sealed === 'boolean' &&
          [candidate.placementCount, candidate.rootCount, candidate.chapterCount].every((n) => Value.Check(count, n)) &&
          BigInt(candidate.chapterCount) <= BigInt(candidate.placementCount))),
  );
  const readiness = hostedReleaseReadiness(value);
  requireReceipt(readiness !== 'invalid');
  const selection =
    candidateReady && candidate && candidate.chapterCount !== '0'
      ? {
          catalogueId: where.catalogueId,
          stageId: where.stageId,
          sourceRevisionId: stage.sourceRevisionId,
          expectedPublicationId: stage.expectedPublicationId,
          candidateGenerationId: candidate.generationId,
        }
      : null;
  // The source can be sealed while the private candidate still needs pages.
  const next = stopped.has(stage.state)
    ? null
    : stage.state === 'collecting'
      ? stage.inputCount === '0'
        ? 'append'
        : 'append_or_freeze'
      : readiness === 'advance'
        ? 'advance'
        : readiness === 'ready'
          ? 'seal'
          : selection
            ? 'review'
            : 'empty_candidate';
  return { ...value, selection, next };
}

// This binds the review to one viewer and immutable candidate across CLI processes.
// The trusted host still owns approval. A checksum cannot grant publication.
function reviewed(context: AgentContext, input: Omit<Binding, 'reviewSha256'>) {
  const { catalogueId, stageId, candidateGenerationId, sourceRevisionId, expectedPublicationId } = input;
  return reviewDigest({
    origin: context.origin(),
    accountId: context.account(),
    catalogueId,
    stageId,
    candidateGenerationId,
    sourceRevisionId,
    expectedPublicationId,
  });
}

function activation(response: Response<HostedPublicationActivationProgress>, binding: Binding) {
  const value = result(response);
  requireReceipt(
    response.status === 200 &&
      sameStage(value, binding) &&
      value.candidateGenerationId === binding.candidateGenerationId &&
      ['checking', 'ready', 'restart', 'activated'].includes(value.state) &&
      Value.Check(hostedId, value.passId) &&
      Value.Check(nullableId, value.publicationId) &&
      Value.Check(count, value.totalTargetCount) &&
      Value.Check(count, value.checkedTargetCount) &&
      validHostedActivation(value) &&
      (value.state !== 'activated' || value.publicationId !== binding.expectedPublicationId),
  );
  return {
    ...value,
    next: value.state === 'activated' ? 'read_back' : value.state === 'ready' ? 'await_approval' : 'check',
  };
}

export function studioReleaseTools(context: AgentContext) {
  const book = (id: string) => context.kernel().hostedCatalogues({ id });
  const stage = ({ catalogueId, stageId }: Locator) => book(catalogueId).publicationPreparations({ stageId });
  const progress = async (where: Locator, key: string) =>
    preparation(await stage(where).$progress.post({}, command(key)), where);

  async function verifyReview(input: Binding) {
    const selection = { ...input };
    requireSelection(selection.reviewSha256 === (await reviewed(context, selection)));
    return selection;
  }

  return [
    tool(
      'studio_release_prepare',
      'Start a private 24-hour release stage for this exact outline and current publication (null for the first release). Choose whole or a selection built in batches. Retain the stage ID. Nothing is published.',
      t.Object(
        {
          catalogueId: hostedId,
          expectedRevisionId: hostedId,
          expectedPublicationId: nullableId,
          mode: t.Union([t.Literal('whole'), t.Literal('selection')]),
          gamebookEntryId: t.Optional(hostedId),
          key: id,
        },
        closed,
      ),
      async ({ catalogueId, key, ...input }) => {
        const stageId = await hostedOccurrenceId(catalogueId, key);
        const response = await book(catalogueId).$prepareRelease.post({ ...input, stageId }, command(key));
        const saved = preparation(response, { catalogueId, stageId }, 202);
        requireReceipt(
          saved.stage.sourceRevisionId === input.expectedRevisionId &&
            saved.stage.expectedPublicationId === input.expectedPublicationId &&
            saved.stage.mode === input.mode &&
            saved.stage.gamebookEntryId === input.gamebookEntryId,
        );
        return saved;
      },
      { access: 'draft', operations: ['hosted_catalogue.prepare_release'] },
    ),
    tool(
      'studio_release_append',
      'Add one batch of distinct occurrence IDs to this selection. Include all ancestors once across batches. Order comes from the pinned outline. Keep this exact batch and key until acknowledged.',
      t.Object(
        {
          ...locator,
          key: id,
          expectedInputCount: t.Optional(count),
          occurrenceIds: t.Array(hostedId, { minItems: 1, maxItems: 1024, uniqueItems: true }),
        },
        closed,
      ),
      async ({ key, occurrenceIds: ids, expectedInputCount, ...where }) => {
        const occurrenceIds = [...ids];
        const batchId = await hostedOccurrenceId(where.catalogueId, key);
        const response = await stage(where).$appendSelectionBatch.post(
          { batchId, occurrenceIds, ...(expectedInputCount === undefined ? {} : { expectedInputCount }) },
          command(key),
        );
        const saved = preparation(response, where);
        requireReceipt(
          saved.stage.mode === 'selection' &&
            saved.batch?.itemCount === occurrenceIds.length &&
            Value.Check(count, saved.batch.inputVersion) &&
            Value.Check(count, saved.batch.firstInputPosition),
        );
        return { ...saved, batchId };
      },
      { access: 'draft', operations: ['hosted_catalogue.prepare_release_append_batch'] },
    ),
    tool(
      'studio_release_freeze',
      'Close input on this nonempty selection only after reconciling all batches. Use the exact decimal inputCount. To change the selection prepare a new stage.',
      t.Object({ ...locator, key: id, inputCount: t.String({ pattern: '^[1-9][0-9]*$', maxLength: 20 }) }, closed),
      async ({ key, inputCount, ...where }) => {
        const saved = preparation(
          await stage(where).$freezeSelection.post({ expectedInputCount: inputCount }, command(key)),
          where,
        );
        requireReceipt(saved.stage.mode === 'selection' && saved.stage.inputCount === inputCount);
        return saved;
      },
      {
        access: 'draft',
        operations: ['hosted_catalogue.prepare_release_freeze_selection'],
      },
    ),
    tool(
      'studio_release_advance',
      'Process one bounded source, verification or candidate step. Use a fresh key per step and reuse it on uncertainty. Pause between calls. Follow next even when stage.state is sealed.',
      stageCommand,
      async ({ key, ...where }) => {
        const stepId = await hostedOccurrenceId(where.catalogueId, key);
        const response = await stage(where).$advance.post({ stepId }, command(key));
        return { ...preparation(response, where), stepId };
      },
      { access: 'draft', operations: ['hosted_catalogue.prepare_release_advance'] },
    ),
    tool(
      'studio_release_progress',
      'Inspect private preparation. Optionally check at most 20 visible occurrence IDs before adding only unsaved choices with the observed expectedInputCount. Use a fresh key per read. Can record expiry but never advances or publishes.',
      t.Object(
        {
          ...locator,
          key: id,
          checkOccurrenceIds: t.Optional(t.Array(hostedId, { minItems: 1, maxItems: 20, uniqueItems: true })),
        },
        closed,
      ),
      async ({ key, checkOccurrenceIds, ...where }) => {
        if (!checkOccurrenceIds) return progress(where, key);
        const ids = [...checkOccurrenceIds];
        const saved = preparation(await stage(where).$progress.post({ checkOccurrenceIds: ids }, command(key)), where);
        if (saved.stage.state === 'collecting')
          requireReceipt(
            Array.isArray(saved.savedOccurrenceIds) &&
              saved.savedOccurrenceIds.length <= ids.length &&
              saved.savedOccurrenceIds.every((id) => ids.includes(id)),
          );
        return saved;
      },
      { access: 'draft', operations: ['hosted_catalogue.prepare_release_progress'] },
    ),
    tool(
      'studio_release_seal',
      'Seal the completely built private candidate. Only a nonempty sealed candidate supplies a selection for review. This never activates it.',
      stageCommand,
      async ({ key, ...where }) => preparation(await stage(where).$seal.post({}, command(key)), where),
      { access: 'draft', operations: ['hosted_catalogue.prepare_release_seal'] },
    ),
    tool(
      'studio_release_cancel',
      'After explicit confirmation stop this private stage. Cancellation cannot undo a committed activation. Reconcile any lost command reply and read studio_book.',
      t.Object({ ...locator, key: id, cancelConfirmed: t.Literal(true) }, closed),
      async ({ catalogueId, stageId, key }) => {
        const where = { catalogueId, stageId };
        const saved = preparation(await stage(where).$cancel.post({}, command(key)), where);
        requireReceipt(stopped.has(saved.stage.state));
        return saved;
      },
      { access: 'draft', operations: ['hosted_catalogue.prepare_release_cancel'] },
      'replace',
    ),
    tool(
      'studio_release_review',
      'Compare one page of the sealed selection with the expected release. Inspect every change and follow nextCursor even on empty pages. Compare outline positions, parts and parent placements by occurrence ID. Positions start at zero and include parts. A paired host stops at the final review. Release checks require separate authority.',
      t.Object({ ...binding, cursor: t.Optional(t.String({ minLength: 1, maxLength: 2048 })) }, closed),
      async ({ cursor, ...selection }) => {
        const { catalogueId, sourceRevisionId, expectedPublicationId, candidateGenerationId } = selection;
        const response = await stage(selection).comparison.get({
          query: {
            candidateGenerationId,
            ...(expectedPublicationId && { expectedPublicationId }),
            ...(cursor && { cursor }),
          },
        });
        const page = checkedPage(result(response), cursor);
        requireSelection(
          sameStage(page, selection) &&
            page.candidateGenerationId === candidateGenerationId &&
            page.sourceRevisionId === sourceRevisionId &&
            page.expectedPublicationId === expectedPublicationId &&
            (page.nextCursor === null || page.nextCursor.length <= 2048) &&
            Value.Check(t.Array(outlineChange, { maxItems: 20 }), page.outline) &&
            page.outline.every(
              ({ before, after, unavailable }) =>
                unavailable === (!before && !after) &&
                [before, after].every((side) => !side || (side.parentId === null) === (side.parentTitle === null)),
            ) &&
            page.items.every(
              ({ occurrenceId, language, change, before, after }) =>
                Value.Check(hostedId, occurrenceId) &&
                canonicalLanguageKey(language) === language &&
                comparisonSide(catalogueId, before) &&
                comparisonSide(catalogueId, after) &&
                (change === 'added'
                  ? !before && after
                  : change === 'removed'
                    ? before && !after
                    : change === 'replaced'
                      ? before && after
                      : change === 'unavailable' && !before && !after),
            ),
        );
        if (page.outline.some((row) => row.unavailable) || page.items.some((item) => item.change === 'unavailable'))
          throw new AgentError('A release change is unavailable. Check access and retry this comparison page.', {
            code: 'review_incomplete',
            next: 'check_access',
          });
        return {
          ...page,
          review: page.nextCursor === null ? { ...selection, reviewSha256: await reviewed(context, selection) } : null,
        };
      },
      { access: 'private', operations: ['hosted_catalogue.prepare_release_comparison'] },
    ),
    tool(
      'studio_release_start_check',
      'Start or recover the authority pass for the reviewed candidate. This never publishes. A ready pass still needs separate approval.',
      check,
      async ({ review: input, key }) => {
        const review = await verifyReview(input);
        return activation(await stage(review).$startActivation.post({}, command(key)), review);
      },
      { access: 'draft', operations: ['hosted_catalogue.prepare_release_start_activation'] },
    ),
    tool(
      'studio_release_check',
      'Check one page of release targets or explicitly restart the authority pass after restartRequired. Keep the same review and use a fresh key for each new check.',
      check,
      async ({ review: input, key }) => {
        const review = await verifyReview(input);
        return activation(await stage(review).$advanceActivation.post({}, command(key)), review);
      },
      { access: 'draft', operations: ['hosted_catalogue.prepare_release_advance_activation'] },
    ),
    tool(
      'studio_release_activate',
      'Publish only this reviewed candidate after a ready authority pass and explicit approval of the complete change. Only activated acknowledges publication. On restart check again and renew approval.',
      t.Object({ ...check.properties, permissionConfirmed: t.Literal(true) }, closed),
      async ({ review: input, key }) => {
        const review = await verifyReview(input);
        // The native activation accepts only a stage path and {}. Bind that stage BEFORE submission.
        // Replaying this guard with its own original key also works after publication or later cancellation.
        const current = await progress(review, 'studio.activate.' + key);
        requireSelection(
          current.selection &&
            current.selection.sourceRevisionId === review.sourceRevisionId &&
            current.selection.expectedPublicationId === review.expectedPublicationId &&
            current.selection.candidateGenerationId === review.candidateGenerationId,
        );
        return activation(await stage(review).$activate.post({}, command(key)), review);
      },
      {
        access: 'publish',
        operations: ['hosted_catalogue.prepare_release_progress', 'hosted_catalogue.prepare_release_activate'],
      },
    ),
  ];
}
