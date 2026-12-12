import type { KernelClient } from '@rezics/client';
import { pickText } from '@rezics/composition';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { m } from '../paraglide/messages.js';
import { locales, type Locale } from '../paraglide/runtime.js';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';

type NativePoll = ReturnType<KernelClient['threads']>['poll'];
type NativePollRead = NonNullable<Awaited<ReturnType<NativePoll['get']>>['data']>;
export type ThreadPoll = NonNullable<NativePollRead['poll']>;

export type PollRead = { state: 'current'; poll: ThreadPoll | null } | { state: 'denied' | 'unavailable' };
export type PollMutationResult = 'changed' | 'stale' | 'stale-option' | 'denied' | 'unavailable';
export type PollReader = { threadId: string; viewerId: string | null };
export type PollMutation = { kind: 'ballot'; optionId: string | null; expectedRevision: number } | { kind: 'close' };
export type PollCommand = PollMutation & { threadId: string; viewerId: string; idempotencyKey: string };

const nativeId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const commandId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function validatePollReader(value: unknown): PollReader {
  if (
    !value ||
    typeof value !== 'object' ||
    !('threadId' in value) ||
    typeof value.threadId !== 'string' ||
    !nativeId.test(value.threadId) ||
    !('viewerId' in value) ||
    (value.viewerId !== null && (typeof value.viewerId !== 'string' || !nativeId.test(value.viewerId)))
  )
    throw new Error('Invalid community poll target');
  return { threadId: value.threadId, viewerId: value.viewerId };
}

export function validatePollCommand(value: unknown): PollCommand {
  const { threadId, viewerId } = validatePollReader(value);
  if (
    viewerId === null ||
    !value ||
    typeof value !== 'object' ||
    !('idempotencyKey' in value) ||
    typeof value.idempotencyKey !== 'string' ||
    !commandId.test(value.idempotencyKey) ||
    !('kind' in value)
  )
    throw new Error('Invalid community poll command');
  const base = { threadId, viewerId, idempotencyKey: value.idempotencyKey };
  if (value.kind === 'close') return { ...base, kind: 'close' };
  if (
    value.kind !== 'ballot' ||
    !('optionId' in value) ||
    (value.optionId !== null && (typeof value.optionId !== 'string' || !nativeId.test(value.optionId))) ||
    !('expectedRevision' in value) ||
    typeof value.expectedRevision !== 'number' ||
    !Number.isInteger(value.expectedRevision) ||
    value.expectedRevision < 0 ||
    value.expectedRevision > 2_147_483_647
  )
    throw new Error('Invalid community poll ballot');
  return {
    ...base,
    kind: 'ballot',
    optionId: value.optionId,
    expectedRevision: value.expectedRevision,
  };
}

const denied = (status: number) => status === 401 || status === 403 || status === 404;

export async function readCommunityPollRequest(
  { threadId, viewerId }: PollReader,
  request: Request,
  env: Partial<SessionEnv>,
  client: KernelClient,
): Promise<PollRead> {
  try {
    let authorization: string | null = null;
    if (viewerId !== null) {
      await prepareSession(request, env);
      authorization = viewerCredential(request);
      if (!authorization || sessionSubject(request) !== viewerId) return { state: 'denied' };
    }
    const result = await client.threads({ id: threadId }).poll.get({
      ...(authorization ? { headers: { authorization } } : {}),
      fetch: { cache: 'no-store', redirect: 'manual', signal: request.signal },
    });
    if (denied(result.status)) return { state: 'denied' };
    if (result.error || !result.data) return { state: 'unavailable' };
    return { state: 'current', poll: result.data.poll };
  } catch {
    return { state: 'unavailable' };
  }
}

export async function changeCommunityPollRequest(
  command: PollCommand,
  request: Request,
  env: Partial<SessionEnv>,
  client: KernelClient,
): Promise<PollMutationResult> {
  try {
    await prepareSession(request, env);
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== command.viewerId) return 'denied';
    request.signal.throwIfAborted();
    const config = {
      headers: { authorization, 'idempotency-key': JSON.stringify(command.idempotencyKey) },
      fetch: { cache: 'no-store', redirect: 'manual', signal: request.signal } as const,
    };
    const poll = client.threads({ id: command.threadId }).poll;
    const result =
      command.kind === 'close'
        ? await poll.$close.post(undefined, config)
        : await poll.ballot.put({ optionId: command.optionId, expectedRevision: command.expectedRevision }, config);
    if (result.status === 204) return 'changed';
    // A selected Subject may have become hidden while the poll remains readable.
    // Only a fresh poll read can distinguish that from losing access to the thread.
    if (result.status === 404 && command.kind === 'ballot' && command.optionId !== null) return 'stale-option';
    if (denied(result.status)) return 'denied';
    if (result.status === 409 || result.status === 412) return 'stale';
  } catch {
    return 'unavailable';
  }
  return 'unavailable';
}

export function validatePollSubjectReader(input: unknown): { subjectId: string; viewerId: string; locale: Locale } {
  if (
    !input ||
    typeof input !== 'object' ||
    !('subjectId' in input) ||
    typeof input.subjectId !== 'string' ||
    !nativeId.test(input.subjectId) ||
    !('viewerId' in input) ||
    typeof input.viewerId !== 'string' ||
    !nativeId.test(input.viewerId) ||
    !('locale' in input)
  )
    throw new Error('Invalid poll Subject lookup');
  const locale = locales.find((locale) => locale === input.locale);
  if (!locale) throw new Error('Invalid poll Subject locale');
  return { subjectId: input.subjectId.toLowerCase(), viewerId: input.viewerId.toLowerCase(), locale };
}

export async function readExactPollSubject(
  { subjectId, viewerId, locale }: ReturnType<typeof validatePollSubjectReader>,
  request: Request,
  env: Partial<SessionEnv>,
  client: KernelClient,
): Promise<EntityPickerSubject | null> {
  await prepareSession(request, env);
  const authorization = viewerCredential(request);
  if (!authorization || sessionSubject(request) !== viewerId) return null;
  request.signal.throwIfAborted();
  const result = await client.subjects({ id: subjectId }).get({
    query: { language: locale, includeViewerActions: false },
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual', signal: request.signal },
  });
  request.signal.throwIfAborted();
  if (result.status === 308 || result.status === 401 || result.status === 403 || result.status === 404) return null;
  if (result.status !== 200 || result.error || !result.data) throw new Error('Poll Subject read unavailable');
  const { subject, summary } = result.data;
  if (subject.id !== subjectId) return null;
  return {
    id: subjectId,
    title: summary?.label?.value || pickText(subject.labels, locale).text || m.subject_value_unlabelled({}, { locale }),
    types: summary?.types.length ? summary.types : [subject.type],
    typeLabel: '',
    cover: summary?.cover ?? null,
  };
}
