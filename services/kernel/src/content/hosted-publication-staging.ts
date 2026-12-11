import { createHash } from 'node:crypto';
import type { QueryResultRow } from 'pg';
import type { AccessClient, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { ContentNotFoundError, snapshot } from './reads.ts';
import {
  observeHostedChapterAttachments,
  type HostedChapterAttachmentObservation,
} from './hosted-chapters-attachments.ts';
import type { HostedChapterTarget, HostedDependencies, OrderedHostedPlacement } from './hosted-chapters-model.ts';
import {
  prepareHostedPublicationLanguageTargets,
  applyHostedPublicationLanguageTargets,
} from './hosted-publication-language-targets.ts';
import {
  pageHostedPublicationOrderedSource,
  readHostedPublicationOrderedSourcePoints,
  resolveHostedPublicationOrderedSource,
  type HostedPublicationOrderedSource,
} from './hosted-publication-ordered-source.ts';
import {
  HOSTED_PUBLICATION_STAGING_BATCH_LIMIT,
  HOSTED_PUBLICATION_STAGING_STEP_LIMIT,
  HostedPublicationStagingCheckpointUnavailableError,
  HostedPublicationStagingConflictError,
  HostedPublicationStagingExpiredError,
  HostedPublicationStagingNotFoundError,
  requireSafeSourceOrder,
  type AppendHostedPublicationSelection,
  type BeginHostedPublicationStaging,
  type HostedPublicationStagedCandidate,
  type HostedPublicationStagingBatchResult,
  type HostedPublicationStagingCheckpoint,
  type HostedPublicationStagingLocator,
  type HostedPublicationStagingMode,
  type HostedPublicationStagingPage,
  type HostedPublicationStagingSeal,
  type HostedPublicationStagingState,
  type HostedPublicationStagingSourceKind,
  type HostedPublicationStagingStepResult,
  type HostedPublicationActivationTarget,
  type HostedPublicationTargetCursor,
  type HostedPublicationTargetObservation,
} from './hosted-publication-staging-model.ts';

/** A staging operation must run inside the catalogue-home transaction which
 * admitted the same account and epoch. These helpers stage private data only;
 * they never create an authorization grant or move publication_id. */
type AccountActor = Extract<Actor, { kind: 'account' }>;
type StageRow = QueryResultRow & {
  route: number;
  catalogue_id: string;
  stage_id: string;
  initiator_account_id: string;
  owner_epoch: string;
  source_revision_id: string;
  expected_head_revision_id: string;
  expected_publication_id: string | null;
  mode: HostedPublicationStagingMode;
  source_has_descriptor: boolean;
  source_kind: HostedPublicationStagingSourceKind;
  source_descriptor_revision_id: string | null;
  source_base_revision_id: string;
  source_base_placement_count: string | null;
  source_base_root_count: string | null;
  source_high_water: string;
  source_ordered_generation_id: string | null;
  source_ordered_sequence: string | null;
  expires_at: string;
  status: HostedPublicationStagingState;
  input_version: string;
  input_count: string;
  input_frozen_version: string | null;
  input_frontier: string;
  settled_input_count: string;
  candidate_count: string;
  duplicate_input_count: string;
  unknown_input_count: string;
  target_observation_count: string;
  language_occurrence_count: string;
  source_frontier: string;
  source_exhausted: boolean;
  closure_frontier: string;
  closure_checked_count: string;
  closure_missing_count: string;
  failure: string | null;
  is_expired: boolean;
};
type SourceRow = QueryResultRow & {
  source_order: string;
  occurrence_id: string;
  parent_id: string | null;
  position: string;
  source_segment: 'snapshot' | 'base' | 'append' | 'ordered';
  kind: 'part' | 'chapter';
  title: string | null;
  thread_id: string | null;
  post_id: string | null;
  target_revision_id: string | null;
  sha256: string | null;
  chapterRole?: import('./hosted-chapters-model.ts').HostedChapterRole;
  body_languages?: import('./hosted-chapters-model.ts').HostedChapterLanguages | null;
};
type InputRow = QueryResultRow & { input_position: string; occurrence_id: string };
type TargetIdentityRow = QueryResultRow & {
  thread_id: string;
  post_id: string;
  target_revision_id: string;
  sha256: string;
};
type PreparationAdvanceReceiptRow = QueryResultRow & {
  phase: HostedPublicationAdvancePhase;
  processed: number;
  result_checkpoint: HostedPublicationStagingCheckpoint | null;
  result_preparation: unknown | null;
};
export type HostedPublicationAdvanceReplay =
  | Readonly<{ kind: 'preparation'; response: unknown }>
  | Readonly<{ kind: 'staging'; progress: HostedPublicationStagingCheckpoint }>;
export type HostedPublicationAdvancePhase =
  | 'whole'
  | 'selection'
  | 'closure'
  | 'candidate_begin'
  | 'candidate_page'
  | 'language_targets'
  | 'exhausted'
  | 'terminal';
export type HostedPublicationAdvanceReceipt = Readonly<{
  phase: Exclude<HostedPublicationAdvancePhase, 'whole' | 'selection' | 'closure'>;
  processed: number;
  fromFrontier: string;
  toFrontier: string;
  progress: HostedPublicationStagingCheckpoint;
  response: unknown;
}>;

function savedStepCheckpoint(receipt: PreparationAdvanceReceiptRow): HostedPublicationStagingCheckpoint {
  if (receipt.result_checkpoint === null) throw new HostedPublicationStagingCheckpointUnavailableError();
  return receipt.result_checkpoint;
}

type PinnedSourceRow = QueryResultRow & {
  head_revision_id: string;
  publication_id: string | null;
  revision_kind: string;
  descriptor_revision_id: string | null;
  base_revision_id: string | null;
  base_placement_count: string | null;
  base_root_count: string | null;
  high_water: string | null;
};
type StepCandidate = Readonly<{
  sourceOrder: string;
  occurrenceId: string;
  parentId: string | null;
  position: string;
  sourceSegment: 'snapshot' | 'base' | 'append' | 'ordered';
  kind: 'part' | 'chapter';
  title: string | null;
  target: HostedChapterTarget | null;
  chapterRole?: import('./hosted-chapters-model.ts').HostedChapterRole;
  bodyLanguages?: import('./hosted-chapters-model.ts').HostedChapterLanguages;
}>;
type SourcePage = Readonly<{ rows: readonly SourceRow[]; exhausted: boolean }>;
type SelectionSettlement = Readonly<{
  input_position: string;
  settlement: 'selected' | 'duplicate' | 'unknown';
  source_order: string | null;
}>;
type WholeAdvancePlan = Readonly<{
  phase: 'whole';
  candidates: readonly StepCandidate[];
  exhausted: boolean;
  failure: 'source_redacted' | null;
}>;
type SelectionAdvancePlan = Readonly<{
  phase: 'selection';
  inputs: readonly InputRow[];
  settlements: readonly SelectionSettlement[];
  candidates: readonly StepCandidate[];
  failure: 'source_redacted' | null;
}>;
type StagingAdvancePlan = WholeAdvancePlan | SelectionAdvancePlan;
export type HostedPublicationStagingAdvancePreparation = Readonly<{
  stageFingerprint: string;
  pageFingerprint: string | null;
  targetKeys: readonly string[];
  observations: readonly HostedChapterAttachmentObservation[];
  targetUnavailable: boolean;
  languageTargets?: import('./hosted-publication-language-targets.ts').HostedPublicationLanguagePreparation | null;
}>;
type OutputTargetCursor = Readonly<{
  threadId: string;
  postId: string;
  revisionId: string;
  sha256: string;
}>;

const STAGE_SELECT = `
    SELECT route,catalogue_id,stage_id,initiator_account_id,owner_epoch::text AS owner_epoch,
    source_revision_id,expected_head_revision_id,expected_publication_id,mode,
    source_kind,source_has_descriptor,source_descriptor_revision_id,source_base_revision_id,source_base_placement_count::text,
    source_base_root_count::text,source_high_water::text,source_ordered_generation_id,
    source_ordered_sequence::text,status,input_version::text,
    input_count::text,input_frozen_version::text,input_frontier::text,
    settled_input_count::text,candidate_count::text,duplicate_input_count::text,
    unknown_input_count::text,target_observation_count::text,language_occurrence_count::text,source_frontier::text,
    source_exhausted,closure_frontier::text,closure_checked_count::text,
    closure_missing_count::text,failure,
    to_char(expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS expires_at,
    (expires_at<=clock_timestamp()) AS is_expired
  FROM content.hosted_publication_staging
  WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`;

const SOURCE_FIELDS = `
  p.ordinal::bigint::text AS source_order,p.occurrence_id,p.parent_id,p.position::bigint::text AS position,
  'snapshot'::text AS source_segment,o.kind,p.title,o.thread_id,o.post_id,p.target_revision_id,
  encode(p.body_sha256,'hex') AS sha256`;
const PREFIX_BASE_FIELDS = `
  p.ordinal::bigint::text AS source_order,p.occurrence_id,p.parent_id,p.position::bigint::text AS position,
  'base'::text AS source_segment,o.kind,p.title,o.thread_id,o.post_id,p.target_revision_id,
  encode(p.body_sha256,'hex') AS sha256`;
function stagingConflict(message?: string): HostedPublicationStagingConflictError {
  return new HostedPublicationStagingConflictError(message);
}
function accountActor(actor: Actor): AccountActor {
  if (actor.kind !== 'account' || !Number.isSafeInteger(actor.authnEpoch) || actor.authnEpoch < 0)
    throw new HostedPublicationStagingNotFoundError();
  return actor;
}
export function requireRoute(id: string, expected?: number): number {
  const route = routeOf(id);
  if (route === null || (expected !== undefined && route !== expected))
    throw stagingConflict('Hosted publication staging identifiers must share their native route');
  return route;
}
function validateLocator(locator: HostedPublicationStagingLocator): number {
  const route = requireRoute(locator.catalogueId);
  requireRoute(locator.stageId, route);
  return route;
}
function assertActorBinding(row: StageRow, actorInput: Actor): AccountActor {
  const actor = accountActor(actorInput);
  if (row.initiator_account_id !== actor.accountId || row.owner_epoch !== String(actor.authnEpoch))
    throw new HostedPublicationStagingNotFoundError();
  return actor;
}
function canonicalExpiry(value: Date | string): string {
  const expiry = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(expiry.getTime())) throw stagingConflict('Invalid staging expiry');
  // Keep the precision of the stored PostgreSQL UTC timestamp when native callers pass text.
  const fraction = typeof value === 'string' ? /:\d{2}\.(\d+)/u.exec(value)?.[1] : undefined;
  const submillisecond = fraction?.slice(3, 6).padEnd(3, '0') ?? '000';
  return `${expiry.toISOString().slice(0, -1)}${submillisecond}Z`;
}
function checkpoint(row: StageRow): HostedPublicationStagingCheckpoint {
  return {
    locator: { catalogueId: row.catalogue_id, stageId: row.stage_id },
    state: row.status,
    mode: row.mode,
    sourceRevisionId: row.source_revision_id,
    expectedHeadRevisionId: row.expected_head_revision_id,
    expectedPublicationId: row.expected_publication_id,
    inputVersion: row.input_version,
    inputCount: row.input_count,
    settledInputCount: row.settled_input_count,
    candidateCount: row.candidate_count,
    sourceFrontier: row.source_frontier,
    sourceExhausted: row.source_exhausted,
    closureFrontier: row.closure_frontier,
    closureCheckedCount: row.closure_checked_count,
    closureMissingCount: row.closure_missing_count,
    failure: row.failure,
  };
}
function sameOptional(left: string | null, right: string | null): boolean {
  return left === right;
}
function bytes(value: Buffer | Uint8Array | string): Buffer {
  return Buffer.isBuffer(value) ? value : typeof value === 'string' ? Buffer.from(value, 'hex') : Buffer.from(value);
}
function isTerminal(state: HostedPublicationStagingState): boolean {
  return state === 'cancelled' || state === 'expired' || state === 'failed';
}
async function lockStage(client: AccessClient, locator: HostedPublicationStagingLocator): Promise<StageRow> {
  const route = validateLocator(locator);
  const result = await client.query<StageRow>(`${STAGE_SELECT} FOR UPDATE`, [
    route,
    locator.catalogueId,
    locator.stageId,
  ]);
  const row = result.rows[0];
  if (!row) throw new HostedPublicationStagingNotFoundError();
  return row;
}

/** Lock the stage and find an acknowledged step before expiry or phase dispatch.
 * The indexed native receipt owns every new reply; old rows without a public
 * response still replay their immutable source checkpoint. */
export async function readHostedPublicationAdvanceReplay(
  client: AccessClient,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
  stepId: string,
): Promise<HostedPublicationAdvanceReplay | null> {
  const route = validateLocator(locator);
  requireRoute(stepId, route);
  const stage = await lockStage(client, locator);
  assertActorBinding(stage, actorInput);
  const prior = (
    await client.query<PreparationAdvanceReceiptRow>(
      `SELECT phase,processed,result_checkpoint,result_preparation
       FROM content.hosted_publication_staging_step
       WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3 AND step_id=$4`,
      [route, locator.catalogueId, locator.stageId, stepId],
    )
  ).rows[0];
  if (!prior) return null;
  return prior.result_preparation !== null
    ? { kind: 'preparation', response: prior.result_preparation }
    : { kind: 'staging', progress: savedStepCheckpoint(prior) };
}

/** Retain one bounded immutable non-source response in the native step index. */
export async function retainHostedPublicationAdvanceReceipt(
  client: AccessClient,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
  stepId: string,
  receipt: HostedPublicationAdvanceReceipt,
): Promise<void> {
  const route = validateLocator(locator);
  requireRoute(stepId, route);
  const stage = await lockStage(client, locator);
  assertActorBinding(stage, actorInput);
  await client.query(
    `INSERT INTO content.hosted_publication_staging_step
       (route,catalogue_id,stage_id,step_id,phase,from_frontier,to_frontier,processed,result_state,
        result_checkpoint,result_preparation)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb)`,
    [
      route,
      locator.catalogueId,
      locator.stageId,
      stepId,
      receipt.phase,
      receipt.fromFrontier,
      receipt.toFrontier,
      receipt.processed,
      receipt.progress.state === 'failed' ? 'failed' : receipt.progress.state === 'ready' ? 'ready' : 'more',
      JSON.stringify(receipt.progress),
      JSON.stringify(receipt.response),
    ],
  );
}

async function requireCurrentPinnedSource(client: AccessClient, stage: StageRow): Promise<void> {
  const current = (
    await client.query<QueryResultRow & { head_revision_id: string; publication_id: string | null }>(
      `SELECT head_revision_id,publication_id
       FROM content.hosted_catalogue
       WHERE route=$1 AND catalogue_id=$2
       FOR SHARE`,
      [stage.route, stage.catalogue_id],
    )
  ).rows[0];
  if (
    !current ||
    current.head_revision_id !== stage.expected_head_revision_id ||
    !sameOptional(current.publication_id, stage.expected_publication_id)
  )
    throw stagingConflict('Pinned draft or publication changed before source traversal');
}

/** Join activation to the existing cancellation/build/reclaim fence. Acquire it
 * before activation or candidate locks and retain it through the command's final
 * authorization, receipt and COMMIT. Lifecycle admission stays with activation:
 * its exact deadline comparison uses native command time, not wall-clock expiry. */
export async function lockHostedPublicationStagingForActivation(
  client: AccessClient,
  locator: HostedPublicationStagingLocator,
): Promise<void> {
  await lockStage(client, locator);
}

async function refreshExpiryWithEvidence(
  client: AccessClient,
  row: StageRow,
): Promise<Readonly<{ stage: StageRow; expired: boolean }>> {
  if (!row.is_expired || row.status === 'cancelled' || row.status === 'expired' || row.status === 'failed')
    return { stage: row, expired: false };
  const updated = await client.query(
    `UPDATE content.hosted_publication_staging SET status='expired'
     WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3 AND expires_at<=clock_timestamp()`,
    [row.route, row.catalogue_id, row.stage_id],
  );
  if (!updated.rowCount) return { stage: row, expired: false };
  return { stage: { ...row, status: 'expired' }, expired: true };
}
async function refreshExpiry(client: AccessClient, row: StageRow): Promise<StageRow> {
  return (await refreshExpiryWithEvidence(client, row)).stage;
}
async function requireLiveStage(client: AccessClient, row: StageRow): Promise<StageRow> {
  const refreshed = await refreshExpiry(client, row);
  if (refreshed.status === 'expired') throw new HostedPublicationStagingExpiredError();
  if (isTerminal(refreshed.status)) throw stagingConflict(`Staging is ${refreshed.status}`);
  return refreshed;
}
async function stageSnapshot(
  client: AccessClient,
  route: number,
  locator: HostedPublicationStagingLocator,
): Promise<StageRow> {
  const result = await client.query<StageRow>(STAGE_SELECT, [route, locator.catalogueId, locator.stageId]);
  const row = result.rows[0];
  if (!row) throw new HostedPublicationStagingNotFoundError();
  return row;
}

function orderedSource(stage: StageRow): HostedPublicationOrderedSource {
  if (
    stage.source_kind !== 'ordered' ||
    stage.source_ordered_generation_id === null ||
    stage.source_ordered_sequence === null
  )
    throw stagingConflict('The exact ordered source descriptor is unavailable');
  return {
    route: stage.route,
    catalogueId: stage.catalogue_id,
    revisionId: stage.source_revision_id,
    generationId: stage.source_ordered_generation_id,
    sequence: BigInt(stage.source_ordered_sequence),
  };
}

function orderedSourceRow(placement: OrderedHostedPlacement): SourceRow {
  const target = placement.kind === 'chapter' ? placement.target : null;
  return {
    source_order: String(placement.ordinal),
    occurrence_id: placement.occurrenceId,
    parent_id: placement.parentId,
    position: String(placement.position),
    source_segment: 'ordered',
    kind: placement.kind,
    title: placement.title,
    thread_id: target?.threadId ?? null,
    post_id: target?.postId ?? null,
    target_revision_id: target?.revisionId ?? null,
    sha256: target?.sha256 ?? null,
    body_languages: placement.kind === 'chapter' ? (placement.bodyLanguages ?? null) : null,
  };
}

/** Pin one current structure and its exact ordered, prefix or legacy source descriptor.
 * Existing stage rows are locked before the current catalogue row so preparation
 * start follows the same stage-to-catalogue order as fresh source steps. The
 * catalogue lock still serializes concurrent first creation for a missing stage. */
export async function beginHostedPublicationStaging(
  client: AccessClient,
  actorInput: Actor,
  input: BeginHostedPublicationStaging,
): Promise<Readonly<{ replayed: boolean; progress: HostedPublicationStagingCheckpoint }>> {
  const actor = accountActor(actorInput);
  const route = validateLocator(input);
  requireRoute(input.expectedHeadRevisionId, route);
  if (input.expectedPublicationId !== null) requireRoute(input.expectedPublicationId, route);
  if (input.mode !== 'whole' && input.mode !== 'selection') throw stagingConflict('Unknown staging mode');
  const expiry = canonicalExpiry(input.expiresAt);

  const existing = (
    await client.query<StageRow>(`${STAGE_SELECT} FOR UPDATE`, [route, input.catalogueId, input.stageId])
  ).rows[0];

  const current = (
    await client.query<QueryResultRow & { head_revision_id: string; publication_id: string | null }>(
      `SELECT head_revision_id,publication_id
       FROM content.hosted_catalogue
       WHERE route=$1 AND catalogue_id=$2
       FOR UPDATE`,
      [route, input.catalogueId],
    )
  ).rows[0];
  if (
    !current ||
    current.head_revision_id !== input.expectedHeadRevisionId ||
    !sameOptional(current.publication_id, input.expectedPublicationId)
  )
    throw stagingConflict('The expected draft or publication is stale');

  if (existing) {
    assertActorBinding(existing, actor);
    if (
      existing.source_revision_id !== input.expectedHeadRevisionId ||
      !sameOptional(existing.expected_publication_id, input.expectedPublicationId) ||
      existing.mode !== input.mode ||
      expiry !== existing.expires_at
    )
      throw stagingConflict('Staging ID was already used for different source inputs');
    return { replayed: true, progress: checkpoint(existing) };
  }

  const expiryCheck = await client.query<QueryResultRow & { valid: boolean }>(
    `SELECT $1::timestamptz>clock_timestamp() AS valid`,
    [expiry],
  );
  if (!expiryCheck.rows[0]?.valid) throw new HostedPublicationStagingExpiredError();

  const pinned = (
    await client.query<PinnedSourceRow>(
      `SELECT c.head_revision_id,c.publication_id,r.kind AS revision_kind,
         d.revision_id AS descriptor_revision_id,d.base_revision_id,
         d.base_placement_count::text,d.base_root_count::text,d.high_water::text
       FROM content.hosted_catalogue c
       JOIN content.hosted_structure_revision r
         ON r.route=c.route AND r.catalogue_id=c.catalogue_id AND r.revision_id=c.head_revision_id
       LEFT JOIN content.hosted_append_descriptor d
         ON d.route=c.route AND d.catalogue_id=c.catalogue_id AND d.revision_id=c.head_revision_id
       WHERE c.route=$1 AND c.catalogue_id=$2
         AND c.head_revision_id=$3 AND c.publication_id IS NOT DISTINCT FROM $4`,
      [route, input.catalogueId, input.expectedHeadRevisionId, input.expectedPublicationId],
    )
  ).rows[0];
  if (!pinned || pinned.revision_kind !== 'structure')
    throw stagingConflict('The expected draft or publication is stale');
  const hasDescriptor = pinned.descriptor_revision_id !== null;
  const ordered = await resolveHostedPublicationOrderedSource(client, input.catalogueId, input.expectedHeadRevisionId);
  if (ordered && hasDescriptor) throw stagingConflict('Pinned source has conflicting ordered and prefix descriptors');
  const sourceKind: HostedPublicationStagingSourceKind = ordered ? 'ordered' : hasDescriptor ? 'prefix' : 'snapshot';
  const sourceBaseRevisionId = hasDescriptor ? pinned.base_revision_id! : input.expectedHeadRevisionId;
  const sourceHighWater = hasDescriptor ? pinned.high_water! : '-1';
  const initialStatus = input.mode === 'whole' ? 'building' : 'collecting';
  const inserted = await client.query(
    `INSERT INTO content.hosted_publication_staging
       (route,catalogue_id,stage_id,initiator_account_id,owner_epoch,source_revision_id,
        expected_head_revision_id,expected_publication_id,mode,source_kind,source_has_descriptor,
        source_descriptor_revision_id,source_base_revision_id,source_base_placement_count,source_base_root_count,source_high_water,
        source_ordered_generation_id,source_ordered_sequence,status,expires_at)
     SELECT $1,$2,$3,$4,$5,$6,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::timestamptz
     WHERE $19::timestamptz>clock_timestamp()
     ON CONFLICT (route,catalogue_id,stage_id) DO NOTHING
     RETURNING stage_id`,
    [
      route,
      input.catalogueId,
      input.stageId,
      actor.accountId,
      String(actor.authnEpoch),
      input.expectedHeadRevisionId,
      input.expectedPublicationId,
      input.mode,
      sourceKind,
      hasDescriptor,
      hasDescriptor ? input.expectedHeadRevisionId : null,
      sourceBaseRevisionId,
      hasDescriptor ? pinned.base_placement_count : null,
      hasDescriptor ? pinned.base_root_count : null,
      sourceHighWater,
      ordered?.generationId ?? null,
      ordered?.sequence.toString() ?? null,
      initialStatus,
      expiry,
    ],
  );
  const row = await stageSnapshot(client, route, input);
  assertActorBinding(row, actor);
  if (inserted.rows.length) return { replayed: false, progress: checkpoint(row) };
  if (
    row.source_revision_id !== input.expectedHeadRevisionId ||
    !sameOptional(row.expected_publication_id, input.expectedPublicationId) ||
    row.mode !== input.mode ||
    expiry !== row.expires_at
  )
    throw stagingConflict('Staging ID was already used for different source inputs');
  return { replayed: true, progress: checkpoint(row) };
}

/** Persist one explicit selection batch. The 512 limit applies to this external
 * batch only; input positions and total selection have no 512 cap. */
export async function appendHostedPublicationSelectionBatch(
  client: AccessClient,
  actorInput: Actor,
  input: AppendHostedPublicationSelection,
): Promise<HostedPublicationStagingBatchResult> {
  const actor = accountActor(actorInput);
  const route = validateLocator(input);
  requireRoute(input.batchId, route);
  if (
    !Array.isArray(input.occurrenceIds) ||
    input.occurrenceIds.length < 1 ||
    input.occurrenceIds.length > HOSTED_PUBLICATION_STAGING_BATCH_LIMIT
  )
    throw stagingConflict(
      `Selection batches must contain 1 to ${HOSTED_PUBLICATION_STAGING_BATCH_LIMIT} occurrence IDs`,
    );
  for (const occurrenceId of input.occurrenceIds) requireRoute(occurrenceId, route);
  const payloadDigest = createHash('sha256').update(JSON.stringify(input.occurrenceIds)).digest();
  const row = await lockStage(client, input);
  assertActorBinding(row, actor);
  const previous = (
    await client.query<
      QueryResultRow & {
        input_version: string;
        first_input_position: string;
        item_count: number;
        payload_sha256: Buffer;
      }
    >(
      `SELECT input_version::text,first_input_position::text,item_count,payload_sha256
       FROM content.hosted_publication_staging_batch
       WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3 AND batch_id=$4`,
      [route, input.catalogueId, input.stageId, input.batchId],
    )
  ).rows[0];
  if (previous) {
    if (!bytes(previous.payload_sha256).equals(payloadDigest) || previous.item_count !== input.occurrenceIds.length)
      throw stagingConflict('Selection batch ID was already used for different IDs');
    return {
      replayed: true,
      inputVersion: previous.input_version,
      firstInputPosition: previous.first_input_position,
      itemCount: previous.item_count,
    };
  }
  const live = await requireLiveStage(client, row);
  if (live.mode !== 'selection' || live.status !== 'collecting' || live.input_frozen_version !== null)
    throw stagingConflict('Selection input is already frozen or not being collected');
  const current = (
    await client.query<QueryResultRow & { head_revision_id: string; publication_id: string | null }>(
      `SELECT head_revision_id,publication_id
       FROM content.hosted_catalogue
       WHERE route=$1 AND catalogue_id=$2
       FOR SHARE`,
      [route, live.catalogue_id],
    )
  ).rows[0];
  if (
    !current ||
    current.head_revision_id !== live.expected_head_revision_id ||
    !sameOptional(current.publication_id, live.expected_publication_id)
  )
    throw stagingConflict('Pinned draft or publication changed before selection input');
  const nextVersion = BigInt(live.input_version) + 1n;
  const first = BigInt(live.input_count);
  const inputRows = input.occurrenceIds.map((occurrenceId, index) => ({
    input_position: (first + BigInt(index)).toString(),
    occurrence_id: occurrenceId,
  }));
  await client.query(
    `INSERT INTO content.hosted_publication_staging_batch
       (route,catalogue_id,stage_id,batch_id,input_version,first_input_position,item_count,payload_sha256)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      route,
      input.catalogueId,
      input.stageId,
      input.batchId,
      nextVersion.toString(),
      first.toString(),
      inputRows.length,
      payloadDigest,
    ],
  );
  await client.query(
    `INSERT INTO content.hosted_publication_staging_input
       (route,catalogue_id,stage_id,input_position,occurrence_id)
     SELECT $1,$2,$3,x.input_position,x.occurrence_id
     FROM jsonb_to_recordset($4::jsonb) AS x(input_position bigint,occurrence_id uuid)`,
    [route, input.catalogueId, input.stageId, JSON.stringify(inputRows)],
  );
  await client.query(
    `UPDATE content.hosted_publication_staging
     SET input_version=$4,input_count=$5
     WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
    [route, input.catalogueId, input.stageId, nextVersion.toString(), (first + BigInt(inputRows.length)).toString()],
  );
  return {
    replayed: false,
    inputVersion: nextVersion.toString(),
    firstInputPosition: first.toString(),
    itemCount: inputRows.length,
  };
}

/** Freeze the imported input version. Later batches require a new stage and can
 * never alter a partially built or sealed selection. */
export async function freezeHostedPublicationSelection(
  client: AccessClient,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
): Promise<HostedPublicationStagingCheckpoint> {
  return (await freezeHostedPublicationSelectionWithEvidence(client, actorInput, locator)).checkpoint;
}

/** Mounted commands use the locked transition evidence to decide whether to
 * announce a change; native callers keep the checkpoint-only contract. */
export async function freezeHostedPublicationSelectionWithEvidence(
  client: AccessClient,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
): Promise<Readonly<{ checkpoint: HostedPublicationStagingCheckpoint; changed: boolean }>> {
  const actor = accountActor(actorInput);
  const row = await lockStage(client, locator);
  assertActorBinding(row, actor);
  const live = await requireLiveStage(client, row);
  if (live.mode !== 'selection') throw stagingConflict('Whole-source staging has no imported selection');
  if (live.input_frozen_version !== null) return { checkpoint: checkpoint(live), changed: false };
  if (live.status !== 'collecting') throw stagingConflict('Selection input cannot be frozen in its current state');
  await requireCurrentPinnedSource(client, live);
  const nextState = BigInt(live.input_count) === 0n ? 'closing' : 'building';
  const updated = await client.query(
    `UPDATE content.hosted_publication_staging
     SET input_frozen_version=input_version,status=$4
     WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
    [live.route, live.catalogue_id, live.stage_id, nextState],
  );
  if (updated.rowCount !== 1) throw stagingConflict();
  return { checkpoint: checkpoint(await stageSnapshot(client, live.route, locator)), changed: true };
}

/** Advance one page of at most twenty source or closure rows. A step key makes
 * response loss replay the original checkpoint without consuming another page.
 * Target attachment reads are exact metadata-only checks; their stored rows are
 * observations, never a retained current-authority proof. */
export async function advanceHostedPublicationStaging(
  deps: HostedDependencies,
  client: AccessClient,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
  stepId: string,
  deadline: number,
  preparationResponse?: (result: HostedPublicationStagingStepResult) => unknown,
  preparation?: HostedPublicationStagingAdvancePreparation,
): Promise<HostedPublicationStagingStepResult> {
  const actor = accountActor(actorInput);
  const route = validateLocator(locator);
  requireRoute(stepId, route);
  const row = await lockStage(client, locator);
  assertActorBinding(row, actor);
  const prior = (
    await client.query<PreparationAdvanceReceiptRow>(
      `SELECT phase,processed,result_checkpoint,result_preparation
       FROM content.hosted_publication_staging_step
       WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3 AND step_id=$4`,
      [route, locator.catalogueId, locator.stageId, stepId],
    )
  ).rows[0];
  if (prior) {
    if (prior.phase !== 'whole' && prior.phase !== 'selection' && prior.phase !== 'closure')
      throw stagingConflict('Advance step belongs to another preparation phase');
    return {
      replayed: true,
      phase: prior.phase,
      processed: prior.processed,
      progress: savedStepCheckpoint(prior),
    };
  }
  const live = await requireLiveStage(client, row);
  let result: HostedPublicationStagingStepResult;
  if (
    (live.mode === 'whole' && live.status === 'building') ||
    (live.mode === 'selection' && (live.status === 'building' || live.status === 'closing'))
  )
    await requireCurrentPinnedSource(client, live);
  if (live.mode === 'whole') {
    result = await advanceWhole(deps, client, actor, live, deadline, preparation);
  } else if (live.status === 'building')
    result = await advanceSelection(deps, client, actor, live, deadline, preparation);
  else if (live.status === 'closing') result = await advanceClosure(client, live);
  else throw stagingConflict('Staging is not ready for another step');
  const response = preparationResponse ? JSON.stringify(preparationResponse(result)) : null;
  await client.query(
    `INSERT INTO content.hosted_publication_staging_step
       (route,catalogue_id,stage_id,step_id,phase,from_frontier,to_frontier,processed,result_state,
        result_checkpoint,result_preparation)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb)`,
    [
      route,
      locator.catalogueId,
      locator.stageId,
      stepId,
      result.phase,
      result.phase === 'whole'
        ? live.source_frontier
        : result.phase === 'selection'
          ? live.input_frontier
          : live.closure_frontier,
      result.phase === 'whole'
        ? result.progress.sourceFrontier
        : result.phase === 'selection'
          ? result.progress.settledInputCount
          : result.progress.closureFrontier,
      result.processed,
      result.progress.state === 'failed' ? 'failed' : result.progress.state === 'ready' ? 'ready' : 'more',
      JSON.stringify(result.progress),
      response,
    ],
  );
  return result;
}

/** Prepare the exact source page and new target observations before a catalogue
 * write checkout. The snapshot connection is released before native disclosure. */
export async function prepareHostedPublicationStagingAdvance(
  deps: HostedDependencies,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
  stepId: string,
  deadline: number,
): Promise<HostedPublicationStagingAdvancePreparation | null> {
  const actor = accountActor(actorInput);
  const route = validateLocator(locator);
  requireRoute(stepId, route);
  const preview = (
    await snapshot(deps, locator.catalogueId, { deadline }, async (client) => {
      const stage = await stageSnapshot(client, route, locator);
      assertActorBinding(stage, actor);
      const prior = await client.query(
        `SELECT 1 FROM content.hosted_publication_staging_step
         WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3 AND step_id=$4`,
        [route, locator.catalogueId, locator.stageId, stepId],
      );
      if (prior.rowCount) return null;

      const plan = stage.is_expired ? null : await readStagingAdvancePlan(client, stage);
      const targets = plan && !plan.failure ? planTargets(plan) : [];
      const existing = plan ? await existingTargetKeys(client, stage, targets) : new Set<string>();
      const targetKeys = targets.filter((target) => !existing.has(targetKey(target))).map(targetKey);
      return {
        stageFingerprint: stagingStageFingerprint(stage),
        pageFingerprint: plan ? stagingPlanFingerprint(plan) : null,
        candidates: plan?.failure ? [] : plan ? plan.candidates : [],
        targetKeys,
        languageTargets: stage.status === 'ready' && BigInt(stage.language_occurrence_count) > 0n,
      };
    })
  ).value;
  if (!preview) return null;
  const languageTargets = preview.languageTargets
    ? await prepareHostedPublicationLanguageTargets(deps, actor, locator, deadline)
    : null;

  let observations: readonly HostedChapterAttachmentObservation[] = [];
  let targetUnavailable = false;
  if (preview.targetKeys.length) {
    const targets = new Set(preview.targetKeys);
    const placements = preview.candidates
      .filter((candidate) => candidate.target && targets.has(targetKey(candidate.target)))
      .map(toPlacement);
    try {
      observations = await observeHostedChapterAttachments(deps, placements, { actor, deadline });
    } catch (error) {
      if (!(error instanceof ContentNotFoundError)) throw error;
      targetUnavailable = true;
    }
  }
  return Object.freeze({
    stageFingerprint: preview.stageFingerprint,
    pageFingerprint: preview.pageFingerprint,
    targetKeys: Object.freeze([...preview.targetKeys]),
    observations: Object.freeze(
      observations.map((observation) =>
        Object.freeze({ ...observation, target: Object.freeze({ ...observation.target }) }),
      ),
    ),
    targetUnavailable,
    languageTargets,
  });
}

/** Lock and refresh the attempt's stage before phase selection. Expiry and
 * terminal transitions keep their established progress response. */
export async function readHostedPublicationAdvanceProgressWithPreparation(
  client: AccessClient,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
): Promise<Readonly<{ progress: HostedPublicationStagingCheckpoint; expired: boolean; stageFingerprint: string }>> {
  const actor = accountActor(actorInput);
  const stage = await lockStage(client, locator);
  assertActorBinding(stage, actor);
  const refreshed = await refreshExpiryWithEvidence(client, stage);
  return {
    progress: checkpoint(refreshed.stage),
    expired: refreshed.expired,
    stageFingerprint: stagingStageFingerprint(refreshed.stage),
  };
}

function stagingStageFingerprint(stage: StageRow): string {
  const { is_expired: _isExpired, ...stable } = stage;
  return createHash('sha256').update(JSON.stringify(stable)).digest('hex');
}

function stagingPlanFingerprint(plan: StagingAdvancePlan): string {
  return createHash('sha256').update(JSON.stringify(plan)).digest('hex');
}

function assertPreparedPlan(
  stage: StageRow,
  plan: StagingAdvancePlan,
  preparation?: HostedPublicationStagingAdvancePreparation,
): void {
  if (
    preparation &&
    (preparation.stageFingerprint !== stagingStageFingerprint(stage) ||
      preparation.pageFingerprint !== stagingPlanFingerprint(plan))
  )
    throw stagingConflict('Prepared source page changed before advance');
}

async function readStagingAdvancePlan(client: AccessClient, stage: StageRow): Promise<StagingAdvancePlan | null> {
  if (stage.mode === 'whole' && stage.status === 'building') return readWholeAdvancePlan(client, stage);
  if (stage.mode === 'selection' && stage.status === 'building') return readSelectionAdvancePlan(client, stage);
  return null;
}

function planTargets(plan: StagingAdvancePlan): HostedChapterTarget[] {
  return distinctTargets(plan.candidates);
}

function distinctTargets(candidates: readonly StepCandidate[]): HostedChapterTarget[] {
  const targets = new Map<string, HostedChapterTarget>();
  for (const candidate of candidates) if (candidate.target) targets.set(targetKey(candidate.target), candidate.target);
  return [...targets.values()];
}

async function advanceWhole(
  deps: HostedDependencies,
  client: AccessClient,
  actor: AccountActor,
  stage: StageRow,
  deadline: number,
  preparation?: HostedPublicationStagingAdvancePreparation,
): Promise<HostedPublicationStagingStepResult> {
  if (stage.status !== 'building') throw stagingConflict('Whole-source staging is not active');
  const plan = await readWholeAdvancePlan(client, stage);
  assertPreparedPlan(stage, plan, preparation);
  if (plan.failure) return failStep(client, stage, 'whole', plan.failure, 0);
  const candidates = plan.candidates;
  let observations: readonly HostedChapterAttachmentObservation[];
  try {
    const prepared = preparation
      ? await storePreparedTargetObservations(client, stage, candidates, preparation)
      : undefined;
    if (prepared === null) return failStep(client, stage, 'whole', 'target_unavailable', 0);
    observations = prepared ?? (await observeNewTargets(deps, client, actor, deadline, stage, candidates));
  } catch (error) {
    if (error instanceof ContentNotFoundError) return failStep(client, stage, 'whole', 'target_unavailable', 0);
    throw error;
  }
  await insertCandidates(client, stage, candidates);
  const nextFrontier = candidates.at(-1)?.sourceOrder ?? stage.source_frontier;
  const nextStatus = plan.exhausted ? 'ready' : 'building';
  await client.query(
    `UPDATE content.hosted_publication_staging
     SET source_frontier=$4,source_exhausted=$5,candidate_count=candidate_count+$6,
         target_observation_count=target_observation_count+$7,status=$8
     WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
    [
      stage.route,
      stage.catalogue_id,
      stage.stage_id,
      nextFrontier,
      plan.exhausted,
      candidates.length,
      observations.length,
      nextStatus,
    ],
  );
  const updated = await stageSnapshot(client, stage.route, {
    catalogueId: stage.catalogue_id,
    stageId: stage.stage_id,
  });
  return {
    replayed: false,
    phase: 'whole',
    processed: candidates.length,
    progress: checkpoint(updated),
  };
}

async function readWholeAdvancePlan(client: AccessClient, stage: StageRow): Promise<WholeAdvancePlan> {
  const page = await readWholeSourcePage(client, stage);
  const candidates = page.rows.map(toCandidate);
  return {
    phase: 'whole',
    candidates,
    exhausted: page.exhausted,
    failure: candidates.some((candidate) => candidate.title === null) ? 'source_redacted' : null,
  };
}

async function readWholeSourcePage(client: AccessClient, stage: StageRow): Promise<SourcePage> {
  const after = BigInt(stage.source_frontier);
  const limit = HOSTED_PUBLICATION_STAGING_STEP_LIMIT;
  if (stage.source_kind === 'ordered') {
    const page = await pageHostedPublicationOrderedSource(client, orderedSource(stage), stage.source_frontier, limit);
    return { rows: page.placements.map(orderedSourceRow), exhausted: page.exhausted };
  }
  if (!stage.source_has_descriptor) {
    const rows = (
      await client.query<SourceRow>(
        `SELECT ${SOURCE_FIELDS}
         FROM content.hosted_placement p
         JOIN content.hosted_occurrence o USING (route,catalogue_id,occurrence_id)
         WHERE p.route=$1 AND p.catalogue_id=$2 AND p.revision_id=$3 AND p.ordinal>$4
         ORDER BY p.ordinal LIMIT $5`,
        [stage.route, stage.catalogue_id, stage.source_revision_id, after.toString(), limit + 1],
      )
    ).rows;
    return { rows: rows.slice(0, limit), exhausted: rows.length <= limit };
  }

  const baseCount = BigInt(stage.source_base_placement_count!);
  const highWater = BigInt(stage.source_high_water);
  const result: SourceRow[] = [];
  let more = false;
  let room = limit;
  if (after < baseCount - 1n) {
    const base = (
      await client.query<SourceRow>(
        `SELECT ${PREFIX_BASE_FIELDS}
         FROM content.hosted_placement p
         JOIN content.hosted_occurrence o USING (route,catalogue_id,occurrence_id)
         WHERE p.route=$1 AND p.catalogue_id=$2 AND p.revision_id=$3 AND p.ordinal>$4 AND p.ordinal<$5
         ORDER BY p.ordinal LIMIT $6`,
        [
          stage.route,
          stage.catalogue_id,
          stage.source_base_revision_id,
          after.toString(),
          baseCount.toString(),
          room + 1,
        ],
      )
    ).rows;
    if (base.length > room) {
      result.push(...base.slice(0, room));
      more = true;
      room = 0;
    } else {
      result.push(...base);
      room -= base.length;
    }
  }
  const maximumOrder = baseCount + highWater;
  if (!more && room > 0 && highWater >= 0n && after < maximumOrder) {
    const afterOffset = after < baseCount ? -1n : after - baseCount;
    const appended = (
      await client.query<SourceRow>(
        `SELECT ($6::bigint+a.append_offset)::text AS source_order,a.occurrence_id,
           NULL::uuid AS parent_id,($7::bigint+a.append_offset)::text AS position,
           'append'::text AS source_segment,'chapter'::text AS kind,a.title,
           o.thread_id,o.post_id,a.target_revision_id,encode(a.body_sha256,'hex') AS sha256
         FROM content.hosted_append a
         JOIN content.hosted_occurrence o
           ON o.route=a.route AND o.catalogue_id=a.catalogue_id AND o.occurrence_id=a.occurrence_id
         WHERE a.route=$1 AND a.catalogue_id=$2 AND a.stream_id=$3
         AND a.append_offset>$4 AND a.append_offset<=$5
       ORDER BY a.append_offset LIMIT $8`,
        [
          stage.route,
          stage.catalogue_id,
          stage.source_base_revision_id,
          afterOffset.toString(),
          highWater.toString(),
          baseCount.toString(),
          stage.source_base_root_count,
          room + 1,
        ],
      )
    ).rows;
    if (appended.length > room) {
      result.push(...appended.slice(0, room));
      more = true;
      room = 0;
    } else {
      result.push(...appended);
      room -= appended.length;
    }
  }
  if (!more && result.length === limit) {
    const last = BigInt(result.at(-1)!.source_order);
    more = last < maximumOrder;
  }
  return { rows: result, exhausted: !more };
}

async function advanceSelection(
  deps: HostedDependencies,
  client: AccessClient,
  actor: AccountActor,
  stage: StageRow,
  deadline: number,
  preparation?: HostedPublicationStagingAdvancePreparation,
): Promise<HostedPublicationStagingStepResult> {
  if (stage.mode !== 'selection' || stage.input_frozen_version === null)
    throw stagingConflict('Selection input must be frozen before processing');
  const plan = await readSelectionAdvancePlan(client, stage);
  assertPreparedPlan(stage, plan, preparation);
  if (plan.failure) return failStep(client, stage, 'selection', plan.failure, 0);
  const { inputs, settlements, candidates } = plan;
  if (inputs.length === 0) {
    if (BigInt(stage.settled_input_count) !== BigInt(stage.input_count))
      throw stagingConflict('Selection frontier does not cover its frozen input');
    await client.query(
      `UPDATE content.hosted_publication_staging SET status='closing',closure_frontier=-1,closure_checked_count=0
       WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3 AND status='building'`,
      [stage.route, stage.catalogue_id, stage.stage_id],
    );
    const updated = await stageSnapshot(client, stage.route, {
      catalogueId: stage.catalogue_id,
      stageId: stage.stage_id,
    });
    return { replayed: false, phase: 'selection', processed: 0, progress: checkpoint(updated) };
  }

  let observations: readonly HostedChapterAttachmentObservation[];
  try {
    const prepared = preparation
      ? await storePreparedTargetObservations(client, stage, candidates, preparation)
      : undefined;
    if (prepared === null) return failStep(client, stage, 'selection', 'target_unavailable', 0);
    observations = prepared ?? (await observeNewTargets(deps, client, actor, deadline, stage, candidates));
  } catch (error) {
    if (error instanceof ContentNotFoundError) return failStep(client, stage, 'selection', 'target_unavailable', 0);
    throw error;
  }
  await insertCandidates(client, stage, candidates);
  await client.query(
    `UPDATE content.hosted_publication_staging_input i
     SET settlement=x.settlement,source_order=x.source_order
     FROM jsonb_to_recordset($4::jsonb) AS x(input_position bigint,settlement text,source_order bigint)
     WHERE i.route=$1 AND i.catalogue_id=$2 AND i.stage_id=$3 AND i.input_position=x.input_position`,
    [stage.route, stage.catalogue_id, stage.stage_id, JSON.stringify(settlements)],
  );
  const duplicate = settlements.filter((item) => item.settlement === 'duplicate').length;
  const unknown = settlements.filter((item) => item.settlement === 'unknown').length;
  const settledCount = BigInt(stage.settled_input_count) + BigInt(inputs.length);
  const allSettled = settledCount === BigInt(stage.input_count);
  const invalid =
    allSettled &&
    BigInt(stage.duplicate_input_count) + BigInt(duplicate) + BigInt(stage.unknown_input_count) + BigInt(unknown) > 0n;
  const nextStatus = invalid ? 'failed' : allSettled ? 'closing' : 'building';
  const nextFailure = invalid ? 'selection_invalid' : null;
  await client.query(
    `UPDATE content.hosted_publication_staging
     SET input_frontier=$4,settled_input_count=settled_input_count+$5,
         candidate_count=candidate_count+$6,duplicate_input_count=duplicate_input_count+$7,
         unknown_input_count=unknown_input_count+$8,target_observation_count=target_observation_count+$9,
         status=$10,failure=$11
     WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
    [
      stage.route,
      stage.catalogue_id,
      stage.stage_id,
      inputs.at(-1)!.input_position,
      inputs.length,
      candidates.length,
      duplicate,
      unknown,
      observations.length,
      nextStatus,
      nextFailure,
    ],
  );
  const updated = await stageSnapshot(client, stage.route, {
    catalogueId: stage.catalogue_id,
    stageId: stage.stage_id,
  });
  return { replayed: false, phase: 'selection', processed: inputs.length, progress: checkpoint(updated) };
}

async function readSelectionAdvancePlan(client: AccessClient, stage: StageRow): Promise<SelectionAdvancePlan> {
  if (stage.mode !== 'selection' || stage.input_frozen_version === null)
    throw stagingConflict('Selection input must be frozen before processing');
  const first = BigInt(stage.input_frontier);
  const inputs = (
    await client.query<InputRow>(
      `SELECT i.input_position::text,i.occurrence_id
       FROM content.hosted_publication_staging_input i
       WHERE i.route=$1 AND i.catalogue_id=$2 AND i.stage_id=$3 AND i.input_position>$4
       ORDER BY i.input_position LIMIT $5`,
      [stage.route, stage.catalogue_id, stage.stage_id, first.toString(), HOSTED_PUBLICATION_STAGING_STEP_LIMIT + 1],
    )
  ).rows.slice(0, HOSTED_PUBLICATION_STAGING_STEP_LIMIT);
  if (inputs.length === 0) {
    if (BigInt(stage.settled_input_count) !== BigInt(stage.input_count))
      throw stagingConflict('Selection frontier does not cover its frozen input');
    return { phase: 'selection', inputs, settlements: [], candidates: [], failure: null };
  }

  const inputJson = JSON.stringify(
    inputs.map((input) => ({ input_position: input.input_position, occurrence_id: input.occurrence_id })),
  );
  const duplicates = new Set(
    (
      await client.query<QueryResultRow & { occurrence_id: string }>(
        `WITH requested AS (
           SELECT x.input_position,x.occurrence_id
           FROM jsonb_to_recordset($4::jsonb) AS x(input_position bigint,occurrence_id uuid)
         )
         SELECT DISTINCT r.occurrence_id
         FROM requested r
         WHERE EXISTS (
           SELECT 1 FROM content.hosted_publication_staging_input prior
           WHERE prior.route=$1 AND prior.catalogue_id=$2 AND prior.stage_id=$3
             AND prior.occurrence_id=r.occurrence_id AND prior.input_position<r.input_position
         )`,
        [stage.route, stage.catalogue_id, stage.stage_id, inputJson],
      )
    ).rows.map((row) => row.occurrence_id),
  );
  const uniqueIds: string[] = [];
  for (const input of inputs)
    if (!duplicates.has(input.occurrence_id) && !uniqueIds.includes(input.occurrence_id))
      uniqueIds.push(input.occurrence_id);
  const sourceRows = await readExactSourceRows(client, stage, uniqueIds);
  const byOccurrence = new Map(sourceRows.map((source) => [source.occurrence_id, source]));
  const settlements: SelectionSettlement[] = [];
  const candidates: StepCandidate[] = [];
  const seen = new Set<string>();
  for (const input of inputs) {
    if (duplicates.has(input.occurrence_id) || seen.has(input.occurrence_id)) {
      settlements.push({ input_position: input.input_position, settlement: 'duplicate', source_order: null });
      seen.add(input.occurrence_id);
      continue;
    }
    seen.add(input.occurrence_id);
    const source = byOccurrence.get(input.occurrence_id);
    if (!source) {
      settlements.push({ input_position: input.input_position, settlement: 'unknown', source_order: null });
      continue;
    }
    candidates.push(toCandidate(source));
    settlements.push({
      input_position: input.input_position,
      settlement: 'selected',
      source_order: source.source_order,
    });
  }
  return {
    phase: 'selection',
    inputs,
    settlements,
    candidates,
    failure: candidates.some((candidate) => candidate.title === null) ? 'source_redacted' : null,
  };
}

async function readExactSourceRows(
  client: AccessClient,
  stage: StageRow,
  occurrenceIds: readonly string[],
): Promise<SourceRow[]> {
  if (!occurrenceIds.length) return [];
  if (stage.source_kind === 'ordered') {
    const placements = await readHostedPublicationOrderedSourcePoints(client, orderedSource(stage), occurrenceIds);
    return placements.flatMap((placement) => (placement === null ? [] : [orderedSourceRow(placement)]));
  }
  const baseRevision = stage.source_has_descriptor ? stage.source_base_revision_id : stage.source_revision_id;
  const base = (
    await client.query<SourceRow>(
      `SELECT ${stage.source_has_descriptor ? PREFIX_BASE_FIELDS : SOURCE_FIELDS}
       FROM content.hosted_placement p
       JOIN content.hosted_occurrence o USING (route,catalogue_id,occurrence_id)
       WHERE p.route=$1 AND p.catalogue_id=$2 AND p.revision_id=$3
         AND p.occurrence_id=ANY($4::uuid[]) ORDER BY p.ordinal`,
      [stage.route, stage.catalogue_id, baseRevision, [...occurrenceIds]],
    )
  ).rows;
  if (!stage.source_has_descriptor || BigInt(stage.source_high_water) < 0n) return base;
  const appended = (
    await client.query<SourceRow>(
      `SELECT ($4::bigint+a.append_offset)::text AS source_order,a.occurrence_id,
         NULL::uuid AS parent_id,($5::bigint+a.append_offset)::text AS position,
         'append'::text AS source_segment,'chapter'::text AS kind,a.title,
         o.thread_id,o.post_id,a.target_revision_id,encode(a.body_sha256,'hex') AS sha256
       FROM content.hosted_append a
       JOIN content.hosted_occurrence o
         ON o.route=a.route AND o.catalogue_id=a.catalogue_id AND o.occurrence_id=a.occurrence_id
       WHERE a.route=$1 AND a.catalogue_id=$2 AND a.stream_id=$3
         AND a.append_offset<=$6 AND a.occurrence_id=ANY($7::uuid[])
       ORDER BY a.append_offset`,
      [
        stage.route,
        stage.catalogue_id,
        stage.source_base_revision_id,
        stage.source_base_placement_count,
        stage.source_base_root_count,
        stage.source_high_water,
        [...occurrenceIds],
      ],
    )
  ).rows;
  return [...base, ...appended];
}

async function failStep(
  client: AccessClient,
  stage: StageRow,
  phase: 'whole' | 'selection',
  failure: string,
  processed: number,
): Promise<HostedPublicationStagingStepResult> {
  await client.query(
    `UPDATE content.hosted_publication_staging SET status='failed',failure=$4
     WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
    [stage.route, stage.catalogue_id, stage.stage_id, failure],
  );
  const updated = await stageSnapshot(client, stage.route, {
    catalogueId: stage.catalogue_id,
    stageId: stage.stage_id,
  });
  return { replayed: false, phase, processed, progress: checkpoint(updated) };
}

function toCandidate(row: SourceRow): StepCandidate {
  const sourceOrder = BigInt(row.source_order);
  if (sourceOrder < 0n || sourceOrder > BigInt(Number.MAX_SAFE_INTEGER))
    throw stagingConflict('Pinned source order exceeds the supported exact range');
  if (row.kind === 'part') {
    if (row.thread_id !== null || row.post_id !== null || row.target_revision_id !== null || row.sha256 !== null)
      throw stagingConflict('Pinned part has target fields');
    return {
      sourceOrder: sourceOrder.toString(),
      occurrenceId: row.occurrence_id,
      parentId: row.parent_id,
      position: row.position,
      sourceSegment: row.source_segment,
      kind: 'part',
      title: row.title,
      target: null,
    };
  }
  if (!row.thread_id || !row.post_id || !row.target_revision_id || !row.sha256 || !/^[0-9a-f]{64}$/.test(row.sha256))
    throw stagingConflict('Pinned chapter has an incomplete exact target');
  return {
    sourceOrder: sourceOrder.toString(),
    occurrenceId: row.occurrence_id,
    parentId: row.parent_id,
    position: row.position,
    sourceSegment: row.source_segment,
    kind: 'chapter',
    title: row.title,
    target: {
      threadId: row.thread_id,
      postId: row.post_id,
      revisionId: row.target_revision_id,
      sha256: row.sha256,
    },
    ...(row.chapterRole === undefined ? {} : { chapterRole: row.chapterRole }),
    ...(row.body_languages == null ? {} : { bodyLanguages: row.body_languages }),
  };
}
function toPlacement(candidate: StepCandidate): OrderedHostedPlacement {
  const ordinal = requireSafeSourceOrder(candidate.sourceOrder);
  const position = Number(candidate.position);
  if (!Number.isSafeInteger(position) || position < 0) throw stagingConflict('Pinned source position is invalid');
  const common = {
    occurrenceId: candidate.occurrenceId,
    parentId: candidate.parentId,
    position,
    ordinal,
    title: candidate.title!,
  };
  if (candidate.kind === 'part') return { ...common, kind: 'part' };
  return {
    ...common,
    kind: 'chapter',
    target: candidate.target!,
    ...(candidate.bodyLanguages === undefined ? {} : { bodyLanguages: candidate.bodyLanguages }),
  };
}
function targetKey(target: HostedChapterTarget): string {
  return `${target.threadId}/${target.postId}/${target.revisionId}/${target.sha256}`;
}
async function observeNewTargets(
  deps: HostedDependencies,
  client: AccessClient,
  actor: AccountActor,
  deadline: number,
  stage: StageRow,
  candidates: readonly StepCandidate[],
): Promise<readonly HostedChapterAttachmentObservation[]> {
  const targets = new Map<string, HostedChapterTarget>();
  for (const candidate of candidates) if (candidate.target) targets.set(targetKey(candidate.target), candidate.target);
  if (!targets.size) return [];
  const existing = await existingTargetKeys(client, stage, [...targets.values()]);
  const newTargetKeys = [...targets.keys()].filter((key) => !existing.has(key));
  if (!newTargetKeys.length) return [];
  const observations = await observeTargets(deps, actor, deadline, candidates, new Set(newTargetKeys));
  await insertTargetObservations(client, stage, observations);
  return observations;
}

async function existingTargetKeys(
  client: AccessClient,
  stage: StageRow,
  targets: readonly HostedChapterTarget[],
): Promise<Set<string>> {
  if (!targets.length) return new Set();
  const requested = [...targets.values()].map((target) => ({
    thread_id: target.threadId,
    post_id: target.postId,
    target_revision_id: target.revisionId,
    sha256: target.sha256,
  }));
  const found = (
    await client.query<TargetIdentityRow>(
      `WITH requested AS (
         SELECT x.thread_id,x.post_id,x.target_revision_id,decode(x.sha256,'hex') AS body_sha256
         FROM jsonb_to_recordset($4::jsonb)
           AS x(thread_id uuid,post_id uuid,target_revision_id uuid,sha256 text)
       )
       SELECT t.thread_id,t.post_id,t.target_revision_id,encode(t.body_sha256,'hex') AS sha256
       FROM content.hosted_publication_staging_target t
       JOIN requested r USING (thread_id,post_id,target_revision_id,body_sha256)
       WHERE t.route=$1 AND t.catalogue_id=$2 AND t.stage_id=$3`,
      [stage.route, stage.catalogue_id, stage.stage_id, JSON.stringify(requested)],
    )
  ).rows;
  return new Set(
    found.map((target) => `${target.thread_id}/${target.post_id}/${target.target_revision_id}/${target.sha256}`),
  );
}

async function observeTargets(
  deps: HostedDependencies,
  actor: AccountActor,
  deadline: number,
  candidates: readonly StepCandidate[],
  targetKeys: ReadonlySet<string>,
): Promise<readonly HostedChapterAttachmentObservation[]> {
  const placements = candidates
    .filter((candidate): candidate is StepCandidate & { target: HostedChapterTarget } => {
      const target = candidate.target;
      return target !== null && targetKeys.has(targetKey(target));
    })
    .map(toPlacement);
  return observeHostedChapterAttachments(deps, placements, { actor, deadline });
}

async function insertTargetObservations(
  client: AccessClient,
  stage: StageRow,
  observations: readonly HostedChapterAttachmentObservation[],
): Promise<number> {
  const observationRows = observations.map(({ target, authorId, licence }) => ({
    thread_id: target.threadId,
    post_id: target.postId,
    target_revision_id: target.revisionId,
    sha256: target.sha256,
    author_account_id: authorId,
    licence,
  }));
  if (observationRows.length) {
    const inserted = await client.query(
      `INSERT INTO content.hosted_publication_staging_target
         (route,catalogue_id,stage_id,thread_id,post_id,target_revision_id,body_sha256,author_account_id,licence)
       SELECT $1,$2,$3,x.thread_id,x.post_id,x.target_revision_id,decode(x.sha256,'hex'),x.author_account_id,x.licence
       FROM jsonb_to_recordset($4::jsonb)
         AS x(thread_id uuid,post_id uuid,target_revision_id uuid,sha256 text,author_account_id uuid,licence text)
       ON CONFLICT DO NOTHING RETURNING thread_id`,
      [stage.route, stage.catalogue_id, stage.stage_id, JSON.stringify(observationRows)],
    );
    return inserted.rows.length;
  }
  return 0;
}

async function storePreparedTargetObservations(
  client: AccessClient,
  stage: StageRow,
  candidates: readonly StepCandidate[],
  preparation: HostedPublicationStagingAdvancePreparation,
): Promise<readonly HostedChapterAttachmentObservation[] | null> {
  const targets = distinctTargets(candidates);
  const existing = await existingTargetKeys(client, stage, targets);
  const expected = targets.map(targetKey).filter((key) => !existing.has(key));
  if (!sameStringSet(expected, preparation.targetKeys))
    throw stagingConflict('Prepared target set does not match the locked source page');
  if (preparation.targetUnavailable) {
    if (preparation.observations.length) throw stagingConflict('Unavailable target preparation retained metadata');
    return null;
  }
  const observedKeys = preparation.observations.map((observation) => targetKey(observation.target));
  if (!sameStringSet(expected, observedKeys))
    throw stagingConflict('Prepared target observations do not match the locked source page');
  await insertTargetObservations(client, stage, preparation.observations);
  return preparation.observations;
}

function sameStringSet(left: readonly string[], right: readonly string[]): boolean {
  return (
    left.length === right.length && new Set(left).size === left.length && left.every((value) => right.includes(value))
  );
}
async function insertCandidates(
  client: AccessClient,
  stage: StageRow,
  candidates: readonly StepCandidate[],
): Promise<void> {
  if (!candidates.length) return;
  const rows = candidates.map((candidate) => ({
    source_order: candidate.sourceOrder,
    occurrence_id: candidate.occurrenceId,
    parent_id: candidate.parentId,
    position: candidate.position,
    source_segment: candidate.sourceSegment,
    kind: candidate.kind,
    thread_id: candidate.target?.threadId ?? null,
    post_id: candidate.target?.postId ?? null,
    target_revision_id: candidate.target?.revisionId ?? null,
    sha256: candidate.target?.sha256 ?? null,
    body_languages: candidate.bodyLanguages ?? null,
  }));
  await client.query(
    `INSERT INTO content.hosted_publication_staging_candidate
       (route,catalogue_id,stage_id,source_order,occurrence_id,parent_id,position,source_segment,kind,
        thread_id,post_id,target_revision_id,body_sha256,body_languages)
     SELECT $1,$2,$3,x.source_order,x.occurrence_id,x.parent_id,x.position,x.source_segment,x.kind,
       x.thread_id,x.post_id,x.target_revision_id,decode(x.sha256,'hex'),x.body_languages
     FROM jsonb_to_recordset($4::jsonb) AS x(
       source_order bigint,occurrence_id uuid,parent_id uuid,position bigint,source_segment text,kind text,
       thread_id uuid,post_id uuid,target_revision_id uuid,sha256 text,body_languages jsonb
     )`,
    [stage.route, stage.catalogue_id, stage.stage_id, JSON.stringify(rows)],
  );
  const languageCount = candidates.filter((candidate) => candidate.bodyLanguages !== undefined).length;
  if (languageCount)
    await client.query(
      `UPDATE content.hosted_publication_staging
    SET language_occurrence_count=language_occurrence_count+$4 WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
      [stage.route, stage.catalogue_id, stage.stage_id, languageCount],
    );
}

export async function advanceHostedPublicationLanguageTargets(
  client: AccessClient,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
  preparation: HostedPublicationStagingAdvancePreparation,
) {
  const stage = await lockStage(client, locator);
  assertActorBinding(stage, accountActor(actorInput));
  if (stage.status !== 'ready') throw stagingConflict('Language targets require complete source coverage');
  if (BigInt(stage.language_occurrence_count) === 0n) return { changed: false, complete: true, processed: 0 };
  const prepared = preparation.languageTargets;
  if (!prepared || prepared.locator.catalogueId !== locator.catalogueId || prepared.locator.stageId !== locator.stageId)
    throw stagingConflict('Language target preparation is unavailable');
  await requireCurrentPinnedSource(client, stage);
  return applyHostedPublicationLanguageTargets(client, prepared, (observations) =>
    insertTargetObservations(client, stage, observations),
  );
}

/** Seal only after indexed source exhaustion (whole) or frozen input settlement
 * plus an explicit closure pass (selection). No output-root or aggregate
 * authority proof is fabricated here. */
export async function sealHostedPublicationStaging(
  client: AccessClient,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
): Promise<Readonly<{ replayed: boolean; seal: HostedPublicationStagingSeal }>> {
  const actor = accountActor(actorInput);
  const stage = await lockStage(client, locator);
  assertActorBinding(stage, actor);
  const live = await refreshExpiry(client, stage);
  if (live.status === 'expired') throw new HostedPublicationStagingExpiredError();
  if (live.status === 'sealed') return { replayed: true, seal: await readSeal(client, live) };
  if (live.status !== 'ready') throw stagingConflict('Source coverage and selection closure are not complete');
  if (BigInt(live.language_occurrence_count) > 0n) {
    const languageProgress = await client.query<{ complete: boolean }>(
      `SELECT complete FROM content.hosted_publication_language_progress WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
      [live.route, live.catalogue_id, live.stage_id],
    );
    if (!languageProgress.rows[0]?.complete) throw stagingConflict('Language target coverage is incomplete');
  }
  if (live.mode === 'whole' && (!live.source_exhausted || live.failure !== null))
    throw stagingConflict('Whole-source input has not reached raw exhaustion');
  if (
    live.mode === 'selection' &&
    (live.input_frozen_version === null ||
      live.input_frozen_version !== live.input_version ||
      live.settled_input_count !== live.input_count ||
      live.duplicate_input_count !== '0' ||
      live.unknown_input_count !== '0' ||
      live.closure_checked_count !== live.candidate_count ||
      live.closure_missing_count !== '0')
  )
    throw stagingConflict('Explicit selection is incomplete, duplicated, unknown, or not ancestor-closed');
  const current = (
    await client.query<QueryResultRow & { head_revision_id: string; publication_id: string | null }>(
      `SELECT head_revision_id,publication_id
       FROM content.hosted_catalogue
       WHERE route=$1 AND catalogue_id=$2
       FOR SHARE`,
      [live.route, live.catalogue_id],
    )
  ).rows[0];
  if (
    !current ||
    current.head_revision_id !== live.expected_head_revision_id ||
    !sameOptional(current.publication_id, live.expected_publication_id)
  ) {
    await client.query(
      `UPDATE content.hosted_publication_staging SET status='failed',failure='stale_source'
       WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
      [live.route, live.catalogue_id, live.stage_id],
    );
    throw stagingConflict('Pinned draft or publication changed before seal');
  }
  const inserted = await client.query(
    `INSERT INTO content.hosted_publication_staging_seal
       (route,catalogue_id,stage_id,input_version,candidate_count,sealed_at)
     VALUES ($1,$2,$3,$4,$5,clock_timestamp())
     ON CONFLICT (route,catalogue_id,stage_id) DO NOTHING
     RETURNING stage_id`,
    [live.route, live.catalogue_id, live.stage_id, live.input_version, live.candidate_count],
  );
  if (!inserted.rows.length) return { replayed: true, seal: await readSeal(client, live) };
  await client.query(
    `UPDATE content.hosted_publication_staging
     SET status='sealed',sealed_at=(SELECT sealed_at FROM content.hosted_publication_staging_seal
       WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3)
     WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3 AND status='ready'`,
    [live.route, live.catalogue_id, live.stage_id],
  );
  return { replayed: false, seal: await readSeal(client, live) };
}

async function readSeal(client: AccessClient, stage: StageRow): Promise<HostedPublicationStagingSeal> {
  const row = (
    await client.query<QueryResultRow & { input_version: string; candidate_count: string; sealed_at: string }>(
      `SELECT input_version::text,candidate_count::text,
         to_char(sealed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS sealed_at
       FROM content.hosted_publication_staging_seal
       WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
      [stage.route, stage.catalogue_id, stage.stage_id],
    )
  ).rows[0];
  if (!row) throw stagingConflict('The exact staging seal is unavailable');
  return {
    locator: { catalogueId: stage.catalogue_id, stageId: stage.stage_id },
    sourceRevisionId: stage.source_revision_id,
    expectedHeadRevisionId: stage.expected_head_revision_id,
    expectedPublicationId: stage.expected_publication_id,
    mode: stage.mode,
    inputVersion: row.input_version,
    candidateCount: row.candidate_count,
    sealedAt: row.sealed_at,
  };
}

/** Narrow future-builder interface. Pages are private and ordered by immutable
 * source rank; title is read from the pinned source so terminal redaction cannot
 * leave a second authored copy in staging. */
export async function readHostedPublicationStagingCandidates(
  client: AccessClient,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
  afterSourceOrder: string | null,
  limit = HOSTED_PUBLICATION_STAGING_STEP_LIMIT,
): Promise<HostedPublicationStagingPage<HostedPublicationStagedCandidate>> {
  const actor = accountActor(actorInput);
  const route = validateLocator(locator);
  if (!Number.isInteger(limit) || limit < 1 || limit > HOSTED_PUBLICATION_STAGING_STEP_LIMIT)
    throw stagingConflict('Staged output pages are limited to the Book step size');
  const after = afterSourceOrder === null ? -1n : BigInt(requireSafeSourceOrder(afterSourceOrder));
  const stage = await lockStage(client, locator);
  assertActorBinding(stage, actor);
  await requireSealedStage(client, stage);
  let rows = (
    await client.query<SourceRow>(
      `SELECT c.source_order::text,c.occurrence_id,c.parent_id,c.position::text,c.source_segment,
         c.kind,
         CASE WHEN c.source_segment='append' THEN a.title ELSE p.title END AS title,
         c.thread_id,c.post_id,c.target_revision_id,encode(c.body_sha256,'hex') AS sha256
       FROM content.hosted_publication_staging_candidate c
       JOIN content.hosted_publication_staging s
         ON s.route=c.route AND s.catalogue_id=c.catalogue_id AND s.stage_id=c.stage_id
       LEFT JOIN content.hosted_placement p
         ON c.source_segment IN ('snapshot','base') AND p.route=c.route AND p.catalogue_id=c.catalogue_id
           AND p.revision_id=CASE WHEN s.source_has_descriptor THEN s.source_base_revision_id ELSE s.source_revision_id END
           AND p.occurrence_id=c.occurrence_id
       LEFT JOIN content.hosted_append a
         ON c.source_segment='append' AND a.route=c.route AND a.catalogue_id=c.catalogue_id
           AND a.stream_id=s.source_base_revision_id AND a.occurrence_id=c.occurrence_id
           AND a.append_offset<=s.source_high_water
       WHERE c.route=$1 AND c.catalogue_id=$2 AND c.stage_id=$3 AND c.source_order>$4
       ORDER BY c.source_order LIMIT $5`,
      [route, locator.catalogueId, locator.stageId, after.toString(), limit + 1],
    )
  ).rows;
  if (stage.source_kind === 'ordered' && rows.length) {
    const placements = await readHostedPublicationOrderedSourcePoints(
      client,
      orderedSource(stage),
      rows.map((row) => row.occurrence_id),
    );
    rows = rows.map((row, index) => {
      const placement = placements[index];
      if (!placement) throw stagingConflict('Staged candidate is missing from its pinned ordered source');
      const source = orderedSourceRow(placement);
      if (
        row.source_segment !== source.source_segment ||
        row.source_order !== source.source_order ||
        row.occurrence_id !== source.occurrence_id ||
        row.parent_id !== source.parent_id ||
        row.position !== source.position ||
        row.kind !== source.kind ||
        row.thread_id !== source.thread_id ||
        row.post_id !== source.post_id ||
        row.target_revision_id !== source.target_revision_id ||
        row.sha256 !== source.sha256
      )
        throw stagingConflict('Staged candidate no longer matches its pinned ordered source');
      return {
        ...row,
        title: placement.title,
        ...(placement.kind === 'chapter' && placement.chapterRole !== undefined
          ? { chapterRole: placement.chapterRole }
          : {}),
        body_languages: placement.kind === 'chapter' ? (placement.bodyLanguages ?? null) : null,
      };
    });
  }
  const more = rows.length > limit;
  const items = rows.slice(0, limit).map((row) => {
    const candidate = toCandidate(row);
    return {
      sourceOrder: candidate.sourceOrder,
      occurrenceId: candidate.occurrenceId,
      parentId: candidate.parentId,
      position: candidate.position,
      sourceSegment: candidate.sourceSegment,
      kind: candidate.kind,
      title: candidate.title,
      target: candidate.target,
      ...(candidate.chapterRole === undefined ? {} : { chapterRole: candidate.chapterRole }),
      ...(candidate.bodyLanguages === undefined
        ? {}
        : { bodyLanguages: { ...candidate.bodyLanguages, namespaceId: locator.stageId } }),
    };
  });
  return { items, next: more ? items.at(-1)!.sourceOrder : null };
}

/** Read successful exact target metadata observations separately from the
 * selected membership output. They do not provide current authority to a builder. */
export async function readHostedPublicationStagingTargetObservations(
  client: AccessClient,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
  after: OutputTargetCursor | null,
  limit = HOSTED_PUBLICATION_STAGING_STEP_LIMIT,
): Promise<HostedPublicationStagingPage<HostedPublicationTargetObservation, OutputTargetCursor>> {
  const actor = accountActor(actorInput);
  const route = validateLocator(locator);
  if (!Number.isInteger(limit) || limit < 1 || limit > HOSTED_PUBLICATION_STAGING_STEP_LIMIT)
    throw stagingConflict('Staged target pages are limited to the Book step size');
  if (after) {
    const targetRoute = routeOf(after.threadId);
    if (
      targetRoute === null ||
      routeOf(after.postId) !== targetRoute ||
      routeOf(after.revisionId) !== targetRoute ||
      !/^[0-9a-f]{64}$/.test(after.sha256)
    )
      throw stagingConflict('Invalid exact target cursor');
  }
  const stage = await lockStage(client, locator);
  assertActorBinding(stage, actor);
  await requireSealedStage(client, stage);
  const rows = (
    await client.query<TargetIdentityRow & { author_account_id: string; licence: string; observed_at: string }>(
      `SELECT thread_id,post_id,target_revision_id,encode(body_sha256,'hex') AS sha256,
         author_account_id,licence,
         to_char(observed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS observed_at
       FROM content.hosted_publication_staging_target
       WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3
         AND ($4::uuid IS NULL OR ROW(thread_id,post_id,target_revision_id,body_sha256)>
           ROW($4::uuid,$5::uuid,$6::uuid,decode($7,'hex')))
       ORDER BY thread_id,post_id,target_revision_id,body_sha256 LIMIT $8`,
      [
        route,
        locator.catalogueId,
        locator.stageId,
        after?.threadId ?? null,
        after?.postId ?? null,
        after?.revisionId ?? null,
        after?.sha256 ?? null,
        limit + 1,
      ],
    )
  ).rows;
  const more = rows.length > limit;
  const items: HostedPublicationTargetObservation[] = rows.slice(0, limit).map((row) => ({
    target: { threadId: row.thread_id, postId: row.post_id, revisionId: row.target_revision_id, sha256: row.sha256 },
    authorId: row.author_account_id,
    licence: row.licence,
    observedAt: row.observed_at,
  }));
  const last = items.at(-1);
  const next =
    more && last
      ? {
          threadId: last.target.threadId,
          postId: last.target.postId,
          revisionId: last.target.revisionId,
          sha256: last.target.sha256,
        }
      : null;
  return { items, next };
}

/** Read exact, distinct candidate targets with one candidate-owned occurrence
 * for consent membership. This remains private to the sealed candidate and is
 * ordered by target identity so a Book of any size can be checked in 20-target
 * authority pages. */
export async function readHostedPublicationStagingActivationTargets(
  client: AccessClient,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
  after: HostedPublicationTargetCursor | null,
  limit = HOSTED_PUBLICATION_STAGING_STEP_LIMIT,
): Promise<HostedPublicationStagingPage<HostedPublicationActivationTarget, HostedPublicationTargetCursor>> {
  const actor = accountActor(actorInput);
  const route = validateLocator(locator);
  if (!Number.isInteger(limit) || limit < 1 || limit > HOSTED_PUBLICATION_STAGING_STEP_LIMIT)
    throw stagingConflict('Activation target pages are limited to 20 distinct targets');
  if (after) {
    const targetRoute = routeOf(after.threadId);
    if (
      targetRoute === null ||
      routeOf(after.postId) !== targetRoute ||
      routeOf(after.revisionId) !== targetRoute ||
      !/^[0-9a-f]{64}$/.test(after.sha256)
    )
      throw stagingConflict('Invalid activation target cursor');
  }
  const stage = await lockStage(client, locator);
  assertActorBinding(stage, actor);
  await requireSealedStage(client, stage);
  const rows = (
    await client.query<
      TargetIdentityRow & {
        occurrence_id: string;
        author_account_id: string;
        licence: string;
        observed_at: string;
      }
    >(
      `SELECT t.thread_id,t.post_id,t.target_revision_id,encode(t.body_sha256,'hex') AS sha256,
         candidate.occurrence_id,t.author_account_id,t.licence,
         to_char(t.observed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS observed_at
       FROM (
         SELECT thread_id,post_id,target_revision_id,body_sha256,author_account_id,licence,observed_at
         FROM content.hosted_publication_staging_target
         WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3
           AND ($4::uuid IS NULL OR ROW(thread_id,post_id,target_revision_id,body_sha256)>
             ROW($4::uuid,$5::uuid,$6::uuid,decode($7,'hex')))
         ORDER BY thread_id,post_id,target_revision_id,body_sha256
         LIMIT $8
       ) t
       JOIN LATERAL (
         SELECT c.occurrence_id
         FROM content.hosted_publication_staging_candidate c
         WHERE c.route=$1 AND c.catalogue_id=$2 AND c.stage_id=$3 AND c.kind='chapter'
           AND c.thread_id=t.thread_id AND c.post_id=t.post_id
           AND c.target_revision_id=t.target_revision_id AND c.body_sha256=t.body_sha256
         UNION ALL
         SELECT language.occurrence_id FROM content.hosted_publication_language_target language
         WHERE language.route=$1 AND language.catalogue_id=$2 AND language.stage_id=$3
           AND language.thread_id=t.thread_id AND language.post_id=t.post_id
           AND language.target_revision_id=t.target_revision_id AND language.body_sha256=t.body_sha256
         ORDER BY occurrence_id
         LIMIT 1
       ) candidate ON true
       ORDER BY t.thread_id,t.post_id,t.target_revision_id,t.body_sha256
       LIMIT $8`,
      [
        route,
        locator.catalogueId,
        locator.stageId,
        after?.threadId ?? null,
        after?.postId ?? null,
        after?.revisionId ?? null,
        after?.sha256 ?? null,
        limit + 1,
      ],
    )
  ).rows;
  const more = rows.length > limit;
  const items: HostedPublicationActivationTarget[] = rows.slice(0, limit).map((row) => ({
    target: { threadId: row.thread_id, postId: row.post_id, revisionId: row.target_revision_id, sha256: row.sha256 },
    occurrenceId: row.occurrence_id,
    authorId: row.author_account_id,
    licence: row.licence,
    observedAt: row.observed_at,
  }));
  const last = items.at(-1);
  const next =
    more && last
      ? {
          threadId: last.target.threadId,
          postId: last.target.postId,
          revisionId: last.target.revisionId,
          sha256: last.target.sha256,
        }
      : null;
  return { items, next };
}

async function requireSealedStage(client: AccessClient, stageInput: StageRow): Promise<void> {
  const stage = await refreshExpiry(client, stageInput);
  if (stage.status === 'expired') throw new HostedPublicationStagingExpiredError();
  if (stage.status !== 'sealed') throw stagingConflict('Staged candidates are private until the exact seal exists');
  const seal = await client.query(
    `SELECT 1 FROM content.hosted_publication_staging_seal
     WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
    [stage.route, stage.catalogue_id, stage.stage_id],
  );
  if (!seal.rows.length) throw stagingConflict('Staged candidates are missing their exact seal');
}

/** Cancellation shares activation's stage fence: a committed cancellation keeps
 * a fresh activation private. An activation committed first retains its public
 * selection and receipt; withdrawing it uses the separate unpublish operation.
 * Retained source/candidate rows survive, and repeated cancellation is idempotent. */
export async function cancelHostedPublicationStagingWithEvidence(
  client: AccessClient,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
): Promise<Readonly<{ checkpoint: HostedPublicationStagingCheckpoint; changed: boolean }>> {
  const actor = accountActor(actorInput);
  const stage = await lockStage(client, locator);
  assertActorBinding(stage, actor);
  const refreshed = await refreshExpiryWithEvidence(client, stage);
  const live = refreshed.stage;
  if (live.status === 'expired' || live.status === 'cancelled' || live.status === 'failed')
    return { checkpoint: checkpoint(live), changed: refreshed.expired };
  await client.query(
    `UPDATE content.hosted_publication_staging SET status='cancelled'
     WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
    [stage.route, stage.catalogue_id, stage.stage_id],
  );
  return { checkpoint: checkpoint(await stageSnapshot(client, stage.route, locator)), changed: true };
}

/** Native callers keep the checkpoint-only contract; mounted commands use the
 * locked transition evidence to decide whether to announce a change. */
export async function cancelHostedPublicationStaging(
  client: AccessClient,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
): Promise<HostedPublicationStagingCheckpoint> {
  return (await cancelHostedPublicationStagingWithEvidence(client, actorInput, locator)).checkpoint;
}

/** A read-only progress snapshot remains author/epoch bound and expires through
 * the same durable terminal state as processing and output reads. */
export async function readHostedPublicationStagingProgress(
  client: AccessClient,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
): Promise<HostedPublicationStagingCheckpoint> {
  return (await readHostedPublicationStagingProgressWithExpiry(client, actorInput, locator)).progress;
}

/** Reports whether this locked observation itself persisted the terminal expiry transition. */
export async function readHostedPublicationStagingProgressWithExpiry(
  client: AccessClient,
  actorInput: Actor,
  locator: HostedPublicationStagingLocator,
): Promise<Readonly<{ progress: HostedPublicationStagingCheckpoint; expired: boolean }>> {
  const actor = accountActor(actorInput);
  const stage = await lockStage(client, locator);
  assertActorBinding(stage, actor);
  const refreshed = await refreshExpiryWithEvidence(client, stage);
  return { progress: checkpoint(refreshed.stage), expired: refreshed.expired };
}

async function advanceClosure(client: AccessClient, stage: StageRow): Promise<HostedPublicationStagingStepResult> {
  if (stage.mode !== 'selection' || stage.status !== 'closing')
    throw stagingConflict('Selection is not ready for closure');
  const after = BigInt(stage.closure_frontier);
  const limit = HOSTED_PUBLICATION_STAGING_STEP_LIMIT;
  const rows = (
    await client.query<QueryResultRow & { source_order: string; occurrence_id: string; parent_id: string | null }>(
      `SELECT c.source_order::text,c.occurrence_id,c.parent_id
       FROM content.hosted_publication_staging_candidate c
       WHERE c.route=$1 AND c.catalogue_id=$2 AND c.stage_id=$3 AND c.source_order>$4
       ORDER BY c.source_order LIMIT $5`,
      [stage.route, stage.catalogue_id, stage.stage_id, after.toString(), limit + 1],
    )
  ).rows;
  const page = rows.slice(0, limit);
  const parentIds = [...new Set(page.flatMap((candidate) => (candidate.parent_id ? [candidate.parent_id] : [])))];
  const parents = parentIds.length
    ? (
        await client.query<QueryResultRow & { occurrence_id: string; kind: 'part' | 'chapter' }>(
          `SELECT occurrence_id,kind
           FROM content.hosted_publication_staging_candidate
           WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3 AND occurrence_id=ANY($4::uuid[])`,
          [stage.route, stage.catalogue_id, stage.stage_id, parentIds],
        )
      ).rows
    : [];
  const present = new Map(parents.map((parent) => [parent.occurrence_id, parent.kind]));
  const missing = page.filter(
    (candidate) => candidate.parent_id !== null && present.get(candidate.parent_id) !== 'part',
  ).length;
  const checked = BigInt(stage.closure_checked_count) + BigInt(page.length);
  const candidateCount = BigInt(stage.candidate_count);
  const hasMore = rows.length > limit;
  const frontier = page.at(-1)?.source_order ?? stage.closure_frontier;
  const failed = missing > 0;
  const ready = !hasMore && !failed && checked === candidateCount;
  const inconsistent = !hasMore && !failed && checked !== candidateCount;
  const nextState = failed || inconsistent ? 'failed' : ready ? 'ready' : 'closing';
  await client.query(
    `UPDATE content.hosted_publication_staging
     SET closure_frontier=$4,closure_checked_count=closure_checked_count+$5,
         closure_missing_count=closure_missing_count+$6,status=$7,failure=$8
     WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
    [
      stage.route,
      stage.catalogue_id,
      stage.stage_id,
      frontier,
      page.length,
      missing,
      nextState,
      failed ? 'missing_ancestor' : inconsistent ? 'closure_incomplete' : null,
    ],
  );
  const updated = await stageSnapshot(client, stage.route, {
    catalogueId: stage.catalogue_id,
    stageId: stage.stage_id,
  });
  return { replayed: false, phase: 'closure', processed: page.length, progress: checkpoint(updated) };
}
