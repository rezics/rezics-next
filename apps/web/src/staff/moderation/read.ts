import { readNativeWindow } from '@rezics/ui/lib/read-native-window';
import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { withReviewDeadline } from '../../settings/managed-read-deadline';
import { kernelClient } from '../../kernel/client';
import { preparedPrivateReaderOrigin, type PrivateReaderOrigin } from '../../moderation/private-reader-origin';
import { caseId, triageCase, type ModerationTasksPage } from '../../moderation/triage-model';
import { readInitialModerationDirectory } from '../../moderation/workbench-queue/initial-directory';
import { readWorkbenchPage } from '../../moderation/workbench-queue/read';
import { workbenchSearch } from '../../moderation/workbench-queue/scope';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';

type Input = { expanded: boolean; cursor?: string; reportId?: string; scope?: string };
type QueueMetrics = {
  scopes: { key: string; label: string }[];
  selected: string;
  pending: number | null;
  urgent: number | null;
  appeals: number | null;
  more: boolean;
  validUntil: number;
};
export type ModerationOverview = {
  origin: PrivateReaderOrigin;
  tasks: ModerationTasksPage | null;
  queues: QueueMetrics | null;
  validUntil: number;
};

async function metrics(
  client: KernelClient,
  authorization: string,
  origin: PrivateReaderOrigin,
  signal: AbortSignal,
  scope?: string,
): Promise<QueueMetrics | null> {
  const page = await readInitialModerationDirectory(client, authorization, (read) => read(signal));
  if (page.state !== 'ready') return null;
  const scopes = page.items.flatMap(({ scope, viewer, label, parent }) =>
    viewer.open === 'permitted'
      ? [
          {
            key: scope.kind === 'publication' ? scope.id : 'catalogue',
            label: parent && parent.label !== label ? `${parent.label} · ${label}` : label,
          },
        ]
      : [],
  );
  const selected = scope ?? (scopes.find(({ key }) => key !== 'catalogue') ?? scopes[0])?.key;
  if (!selected || !scopes.some(({ key }) => key === selected)) return null;
  const catalogue = selected === 'catalogue';
  const search = catalogue ? { scope: selected } : { place: selected };
  const read = (queue: 'reports' | 'appeals') =>
    readWorkbenchPage(client, workbenchSearch({ ...search, queue }), authorization, origin, signal, 'metrics');
  const [reports, appeals] = await Promise.all([read('reports'), catalogue ? null : read('appeals')]);
  return {
    scopes,
    selected,
    pending: reports.state === 'ready' ? reports.cases.length : null,
    urgent: reports.state === 'ready' ? reports.cases.filter((entry) => entry.triage?.urgent).length : null,
    appeals: appeals?.state === 'ready' ? appeals.cases.length : null,
    more: !!reports.next || !!appeals?.next,
    validUntil: Date.parse(page.validUntil),
  };
}

async function assigned(
  client: KernelClient,
  authorization: string,
  signal: AbortSignal,
  input: Input,
  viewer: string,
): Promise<ModerationTasksPage | null> {
  const read = (cursor?: string) =>
    taskWindow(client, authorization, signal, { ...input, ...(cursor ? { cursor } : {}) }, viewer);
  if (input.reportId || !input.expanded) return read(input.cursor);
  return readNativeWindow(input.cursor, signal, read, (page) =>
    page ? { empty: !page.entries.length, next: page.next } : null,
  );
}

async function taskWindow(
  client: KernelClient,
  authorization: string,
  signal: AbortSignal,
  input: Input,
  viewer: string,
): Promise<ModerationTasksPage | null> {
  const limit = input.reportId ? 1 : input.expanded ? 20 : 3;
  const response = await client.me['moderation-tasks'].get({
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual', signal },
    query: {
      limit,
      ...(input.cursor ? { cursor: input.cursor } : {}),
      ...(input.reportId ? { reportId: input.reportId } : {}),
    },
  });
  const page = response.data;
  if (
    response.status !== 200 ||
    response.error ||
    !page ||
    !Array.isArray(page.entries) ||
    page.entries.length > limit ||
    (page.next !== null && (input.reportId || typeof page.next !== 'string' || !page.next || page.next.length > 4096))
  )
    return null;
  const entries = page.entries.map(
    ({ reportId, targetKind, targetId, placeId, publicationKind, pending, reason, createdAt, triage }) => {
      const state = triageCase(triage).triage;
      const publication = ['thread', 'post', 'board'].includes(targetKind);
      if (
        !state ||
        !caseId.test(reportId) ||
        !caseId.test(targetId) ||
        (publication
          ? !placeId || !caseId.test(placeId) || !['discussion', 'review'].includes(String(publicationKind))
          : placeId !== null ||
            publicationKind !== null ||
            !['realm', 'subject', 'account', 'manuscript'].includes(targetKind)) ||
        typeof pending !== 'boolean' ||
        (reason === 'realm_rule'
          ? targetKind !== 'thread' && targetKind !== 'post'
          : !['off_topic', 'inappropriate', 'spam', 'illegal', 'other'].includes(reason)) ||
        !Number.isFinite(Date.parse(createdAt)) ||
        (input.reportId
          ? reportId !== input.reportId
          : !pending || (state.assigneeId !== viewer && state.offeredTo !== viewer))
      )
        throw new Error('Invalid moderation task');
      return { reportId, targetKind, targetId, placeId, publicationKind, pending, reason, createdAt, triage: state };
    },
  );
  return { entries, next: page.next };
}

export const loadStaffModeration = createServerFn({ method: 'GET' })
  .validator((input: Input): Input => {
    if (
      typeof input.expanded !== 'boolean' ||
      (input.cursor !== undefined &&
        (typeof input.cursor !== 'string' || !input.cursor || input.cursor.length > 4096)) ||
      (input.reportId !== undefined &&
        (input.cursor || typeof input.reportId !== 'string' || !caseId.test(input.reportId))) ||
      (input.scope !== undefined && (typeof input.scope !== 'string' || input.scope.length > 128))
    )
      throw new Error('Invalid moderation selection');
    return input;
  })
  .handler(async ({ data }): Promise<ModerationOverview | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await withReviewDeadline(() => prepareSession(request, env as Partial<SessionEnv>), request.signal);
    const authorization = viewerCredential(request);
    const origin = await preparedPrivateReaderOrigin(request, authorization);
    if (!authorization || !origin) return null;
    const validUntil = Date.now() + 60_000;
    const [tasks, queues] = await Promise.all([
      withReviewDeadline(
        (signal) => assigned(kernelClient(), authorization, signal, data, origin.subject),
        request.signal,
      ).catch(() => null),
      data.expanded || data.reportId
        ? null
        : withReviewDeadline(
            (signal) => metrics(kernelClient(), authorization, origin, signal, data.scope),
            request.signal,
          ).catch(() => null),
    ]);
    request.signal.throwIfAborted();
    return { origin, tasks, queues, validUntil: Math.min(validUntil, queues?.validUntil ?? validUntil) };
  });
