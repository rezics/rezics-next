import type { KernelClient } from '@rezics/client';
import { decodeKernelFailure, parseRetryAfterDeadline } from '@rezics/client/problem';
import * as v from 'valibot';
import { chapterTargetInBook, hostedId, hostedTargetSchema, type HostedRead } from './native-api';
import { nativeBodySource, type NativeBodyTarget } from './languages';
import { sameBookBody, type BookBodySelection } from './source';
import { canonicalLanguageKey } from '@rezics/definitions/language';

const digest = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/));
const revision = v.pipe(v.string(), v.regex(/^[1-9][0-9]{0,18}$/));
const observedRevision = v.union([v.literal('0'), revision]);
const bodyLanguage = v.pipe(
  v.string(),
  v.check((value) => canonicalLanguageKey(value) === value),
);
const positionFields = {
  blockId: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  offset: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(2097152)),
};
const position = v.strictObject(positionFields);
export const deviceCheckpointResponseSchema = v.strictObject({
  position: v.nullable(v.strictObject({ ...positionFields, revision: v.pipe(v.string(), v.uuid()) })),
});
export type DeviceCheckpoint = NonNullable<v.InferOutput<typeof deviceCheckpointResponseSchema>['position']>;
/** Checkpoints and both passage stores pin the same chapter with different position payloads. */
export function readingAddressSchema<const T extends v.ObjectEntries>(extra: T) {
  const fields = {
    catalogueId: hostedId,
    publicationRevisionId: hostedId,
    occurrenceId: hostedId,
    bodyLanguage: v.exactOptional(bodyLanguage),
    targetRevisionId: hostedId,
    targetSha256: digest,
    ...extra,
  };
  return v.union([
    v.strictObject({ ...fields, targetPostId: hostedId }),
    v.pipe(
      v.strictObject({ ...fields, targetDocumentId: hostedId }),
      v.check((address) => address.targetDocumentId !== address.catalogueId),
    ),
  ]);
}

export function checkpointBody(address: NativeBodyTarget): BookBodySelection {
  return {
    ...('targetDocumentId' in address ? { documentId: address.targetDocumentId } : { postId: address.targetPostId }),
    revisionId: address.targetRevisionId,
    sha256: address.targetSha256,
  };
}

export function sameReadingTarget(left: NativeBodyTarget, right: NativeBodyTarget) {
  return sameBookBody(checkpointBody(left), checkpointBody(right));
}

export const checkpointAddressSchema = readingAddressSchema({ documentPosition: v.nullable(position) });
const savedAddress = { subjectId: hostedId, revision, address: checkpointAddressSchema };
const metadata = v.variant('availability', [
  v.strictObject({
    availability: v.literal('unavailable'),
    occurrenceId: hostedId,
    kind: v.picklist(['chapter', 'part', 'unknown']),
  }),
  v.strictObject({
    availability: v.literal('available'),
    occurrenceId: hostedId,
    parentId: v.nullable(hostedId),
    position: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
    kind: v.literal('chapter'),
    title: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
    bodyLanguage: v.exactOptional(bodyLanguage),
    target: hostedTargetSchema,
  }),
]);
const responseSchema = v.variant('state', [
  v.strictObject({ state: v.literal('none'), subjectId: hostedId, revision: observedRevision }),
  v.strictObject({
    state: v.literal('saved'),
    ...savedAddress,
    metadata,
  }),
]);
type WireView = NonNullable<Awaited<ReturnType<KernelClient['libraryHostedReading']['metadata']['get']>>['data']>;
export type CheckpointAddress = Extract<WireView, { state: 'saved' }>['address'];
export function sameCheckpointPosition(
  left: CheckpointAddress['documentPosition'],
  right: CheckpointAddress['documentPosition'],
): boolean {
  return left === right || (left?.blockId === right?.blockId && left?.offset === right?.offset);
}

export function sameCheckpointAddress(left: CheckpointAddress, right: CheckpointAddress) {
  return (
    left.catalogueId === right.catalogueId &&
    left.publicationRevisionId === right.publicationRevisionId &&
    left.occurrenceId === right.occurrenceId &&
    left.bodyLanguage === right.bodyLanguage &&
    sameReadingTarget(left, right) &&
    sameCheckpointPosition(left.documentPosition, right.documentPosition)
  );
}

/** The metadata response contains no body; the browser needs only its exact address and availability. */
export type CheckpointView =
  | Extract<WireView, { state: 'none' }>
  | {
      state: 'saved';
      subjectId: string;
      revision: string;
      address: CheckpointAddress;
      resume:
        | ({ availability: 'available'; title: string; position?: number; canonicalLanguage?: string } & ReturnType<
            typeof nativeBodySource
          >)
        | { availability: 'unavailable'; publicContentsHref?: string };
    };
export const checkpointCommandSchema = v.variant('kind', [
  v.strictObject({
    kind: v.literal('save'),
    subjectId: hostedId,
    address: checkpointAddressSchema,
    expectedRevision: observedRevision,
  }),
  v.strictObject({ kind: v.literal('clear'), subjectId: hostedId, expectedRevision: revision }),
]);
export type CheckpointCommand = v.InferOutput<typeof checkpointCommandSchema>;
type Recovery = {
  access?: 'closed' | 'denied';
  retryAfterSeconds?: number;
};
export type CheckpointRead = HostedRead<CheckpointView> & Recovery;
export type CheckpointWrite = CheckpointRead | ({ state: 'conflict' | 'uncertain' | 'retry' | 'applied' } & Recovery);

/** The BFF passes the recovery decision to the reader, never the native problem's private extensions. */
function checkpointFailure(result: unknown, writing: true): CheckpointWrite;
function checkpointFailure(result: unknown, writing: false): CheckpointRead;
function checkpointFailure(result: unknown, writing: boolean): CheckpointWrite {
  const failure = decodeKernelFailure(result);
  const problem = failure.kind === 'problem' ? failure.problem : undefined;
  const advice: Recovery = {};
  if (problem?.code === 'platform_closed') advice.access = 'closed';
  else if (failure.status === 401 || failure.status === 403) advice.access = 'denied';
  const now = Date.now();
  const retryAt = parseRetryAfterDeadline(failure.retryAfter, now);
  if (retryAt !== undefined && retryAt > now) advice.retryAfterSeconds = Math.ceil((retryAt - now) / 1000);
  if (!writing) return { state: advice.access ? 'denied' : 'unavailable', ...advice };
  if (problem?.effect_status === 'applied') return { state: 'applied', ...advice };
  if (problem?.effect_status !== 'not_applied') return { state: 'uncertain', ...advice };
  if (advice.access) return { state: 'denied', ...advice };
  if (problem.retryable) return { state: 'retry', ...advice };
  return { state: problem.status === 409 ? 'conflict' : 'changed', ...advice };
}

export async function readHostedCheckpoint(
  client: KernelClient,
  authorization: string,
  subjectId: string,
  signal: AbortSignal,
): Promise<CheckpointRead> {
  const result = await client.libraryHostedReading.metadata
    .get({
      query: { subjectId },
      headers: { authorization },
      fetch: { signal, cache: 'no-store', redirect: 'manual' },
    })
    .catch((error: unknown) => checkpointFailure(error, false));
  if ('state' in result) return result;
  if (result.status !== 200 || result.error) return checkpointFailure(result, false);
  const parsed = v.safeParse(responseSchema, result.data);
  if (!parsed.success || parsed.output.subjectId !== subjectId) return { state: 'unavailable' };
  const value: WireView = parsed.output;
  if (value.state === 'none') return { state: 'ready', value };
  const { address, metadata } = value;
  // A mismatched third-party target must never make another chapter a resume destination.
  if (
    metadata.occurrenceId !== address.occurrenceId ||
    (metadata.availability === 'available' &&
      ((address.bodyLanguage !== undefined && metadata.bodyLanguage !== address.bodyLanguage) ||
        !chapterTargetInBook(metadata.target, address.catalogueId) ||
        !sameBookBody(metadata.target, checkpointBody(address))))
  )
    return { state: 'unavailable' };
  return {
    state: 'ready',
    value: {
      state: 'saved',
      subjectId,
      revision: value.revision,
      address,
      resume:
        metadata.availability === 'available'
          ? {
              availability: 'available',
              title: metadata.title,
              position: metadata.position,
              ...nativeBodySource(metadata.target),
              // Content resolves an omitted selector to the release's canonical body. Keep the saved address intact.
              ...(address.bodyLanguage === undefined && metadata.bodyLanguage !== undefined
                ? { canonicalLanguage: metadata.bodyLanguage }
                : {}),
            }
          : { availability: 'unavailable' },
    },
  };
}

/** Native CAS and idempotency remain authoritative; success requires current native readback. */
export async function writeHostedCheckpoint(
  client: KernelClient,
  authorization: string,
  command: CheckpointCommand,
  key: string,
  signal: AbortSignal,
): Promise<CheckpointWrite> {
  const options = {
    headers: { authorization, 'idempotency-key': JSON.stringify(key) },
    fetch: { signal, cache: 'no-store', redirect: 'manual' } as const,
  };
  const result = await (
    command.kind === 'save'
      ? client.libraryHostedReading.put(
          { ...command.address, subjectId: command.subjectId, expectedRevision: command.expectedRevision },
          options,
        )
      : client.libraryHostedReading.$clear.post(
          { subjectId: command.subjectId, expectedRevision: command.expectedRevision },
          options,
        )
  ).catch((error: unknown) => checkpointFailure(error, true));
  if ('state' in result) return result;
  if (result.status !== 200 || result.error) return checkpointFailure(result, true);
  const schema =
    command.kind === 'save'
      ? v.strictObject(savedAddress)
      : v.strictObject({ subjectId: hostedId, cleared: v.literal(true) });
  const parsed = v.safeParse(schema, result.data);
  if (!parsed.success || parsed.output.subjectId !== command.subjectId) return { state: 'uncertain' };
  const receipt = parsed.output;
  if (command.kind === 'save' && (!('address' in receipt) || !sameCheckpointAddress(receipt.address, command.address)))
    return { state: 'uncertain' };
  const readback = await readHostedCheckpoint(client, authorization, command.subjectId, signal);
  if (readback.state !== 'ready') return { ...readback, state: 'applied' };
  // A replay can acknowledge an earlier save even after another device saved the very same position.
  if ('revision' in receipt && (readback.value.state !== 'saved' || readback.value.revision !== receipt.revision))
    return { state: 'applied' };
  return readback;
}
