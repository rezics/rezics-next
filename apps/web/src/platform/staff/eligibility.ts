import type { KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { withVerificationDeadline } from '../../account-verification/deadline';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import { moderationDirectoryPage } from '../../moderation/workbench-queue/directory';
import { nativeModerationDirectory } from '../../moderation/workbench-queue/native-directory';
import { readCurrentExposure } from '../exposure/data';

type Permission<Destination extends string> = { state: 'permitted'; validUntil: number; destination: Destination };
type Failure = { state: 'denied' | 'unavailable' };
export type StaffDuties = {
  moderation: Permission<'workbench' | 'directory'> | Failure;
  catalogue: Permission<'catalogue'> | Failure;
  verification: Permission<'verification'> | Failure;
  imports: Permission<'imports'> | Failure;
  publication: Permission<'publication'> | Failure;
  exposure: Permission<'exposure'> | Failure;
};
type EditorialDuties = Pick<StaffDuties, 'imports' | 'publication'>;
type ModerationDuties = Pick<StaffDuties, 'moderation' | 'catalogue'>;
export type StaffDuty = StaffDuties[keyof StaffDuties];

const shortObservationLifetime = 30_000;

async function directoryDuty(
  client: KernelClient,
  authorization: string,
  signal: AbortSignal,
): Promise<ModerationDuties> {
  const unavailable = { state: 'unavailable' } as const;
  const denied = { state: 'denied' } as const;
  try {
    const response = await withVerificationDeadline(
      (deadline) => nativeModerationDirectory(client, authorization, deadline)({ limit: 20 }),
      signal,
    );
    const page = moderationDirectoryPage(response);
    if (page.state === 'denied') return { moderation: denied, catalogue: denied };
    if (page.state !== 'ready') return { moderation: unavailable, catalogue: unavailable };
    const validUntil = Date.parse(page.validUntil);
    const boards = page.items.filter(({ scope }) => scope.kind === 'board');
    const catalogue = page.items.find(({ scope }) => scope.kind === 'catalogue');
    const boardAdmitted = boards.some(({ viewer }) => viewer.open === 'permitted');
    return {
      moderation:
        boardAdmitted || page.next !== null
          ? { state: 'permitted', validUntil, destination: boardAdmitted ? 'workbench' : 'directory' }
          : boards.some(({ viewer }) => viewer.open === 'unavailable')
            ? unavailable
            : denied,
      catalogue:
        catalogue?.viewer.open === 'permitted'
          ? { state: 'permitted', validUntil, destination: 'catalogue' }
          : catalogue?.viewer.open === 'unavailable'
            ? unavailable
            : denied,
    };
  } catch {
    return { moderation: unavailable, catalogue: unavailable };
  }
}

async function moderationDuty(
  client: KernelClient,
  authorization: string,
  signal: AbortSignal,
): Promise<ModerationDuties> {
  const directory = await directoryDuty(client, authorization, signal);
  if (directory.catalogue.state === 'permitted' || directory.moderation.state === 'permitted') return directory;
  const started = Date.now();
  try {
    const result = await withVerificationDeadline(
      (deadline) =>
        client.catalogue.reports.get({
          headers: { authorization },
          fetch: { cache: 'no-store', signal: deadline },
          query: { limit: 1, targetKind: 'subject' },
        }),
      signal,
    );
    if (result.status === 200 && !result.error && Array.isArray(result.data?.reports)) {
      return {
        ...directory,
        catalogue: { state: 'permitted', validUntil: started + shortObservationLifetime, destination: 'catalogue' },
      };
    }
    return { ...directory, catalogue: { state: [401, 403, 404].includes(result.status) ? 'denied' : 'unavailable' } };
  } catch (error) {
    return { ...directory, catalogue: { state: isPlatformClosedError(error) ? 'denied' : 'unavailable' } };
  }
}

async function verificationDuty(
  client: KernelClient,
  authorization: string,
  signal: AbortSignal,
): Promise<StaffDuties['verification']> {
  const started = Date.now();
  try {
    const result = await withVerificationDeadline(
      (deadline) =>
        client['verification-requests'].get({
          headers: { authorization },
          fetch: { cache: 'no-store', signal: deadline },
          query: { state: 'pending', limit: 1 },
        }),
      signal,
    );
    if (result.status === 200 && !result.error && Array.isArray(result.data?.verificationRequests)) {
      return { state: 'permitted', validUntil: started + shortObservationLifetime, destination: 'verification' };
    }
    return { state: [401, 403, 404].includes(result.status) ? 'denied' : 'unavailable' };
  } catch (error) {
    return { state: isPlatformClosedError(error) ? 'denied' : 'unavailable' };
  }
}

async function exposureDuty(
  client: KernelClient,
  authorization: string,
  signal: AbortSignal,
): Promise<StaffDuties['exposure']> {
  const validUntil = Date.now() + shortObservationLifetime;
  try {
    const page = await withVerificationDeadline(
      (deadline) => readCurrentExposure(client, authorization, { limit: 1 }, deadline),
      signal,
    );
    if (page.status === 'available') return { state: 'permitted', validUntil, destination: 'exposure' };
    return { state: page.status === 'denied' || page.status === 'signed-out' ? 'denied' : 'unavailable' };
  } catch {
    return { state: 'unavailable' };
  }
}

function editorialFailure(state: Failure['state']): EditorialDuties {
  return { imports: { state }, publication: { state } };
}

async function editorialDuties(
  client: KernelClient,
  authorization: string,
  signal: AbortSignal,
): Promise<EditorialDuties> {
  const type = 'semantic.context';
  const id = PAGE_GLOBAL_CONTEXT;
  const validUntil = Date.now() + shortObservationLifetime;
  try {
    const result = await withVerificationDeadline(
      (deadline) =>
        client.viewerActions.post(
          { resources: [{ type, id }] },
          { headers: { authorization }, fetch: { cache: 'no-store', signal: deadline } },
        ),
      signal,
    );
    if (result.status === 401 || result.status === 403) return editorialFailure('denied');
    if (result.status !== 200 || result.error || result.data?.resources.length !== 1)
      return editorialFailure('unavailable');
    const resource = result.data.resources[0];
    if (resource?.type !== type || resource.id !== id) return editorialFailure('unavailable');
    if (!('viewerActions' in resource))
      return editorialFailure('error' in resource && resource.error === 'not_found' ? 'denied' : 'unavailable');
    const entries = resource.viewerActions;
    if (
      !Array.isArray(entries) ||
      entries.length > 64 ||
      entries.some(
        (entry) =>
          typeof entry?.action !== 'string' ||
          !Array.isArray(entry.operations) ||
          entry.operations.length > 256 ||
          entry.operations.some((operation) => typeof operation !== 'string'),
      ) ||
      entries.reduce((total, entry) => total + entry.operations.length, 0) > 256
    )
      return editorialFailure('unavailable');
    const canReviewImports = entries.some(
      ({ action, operations }) =>
        action === 'context:accept' &&
        operations.some(
          (operation) => operation === 'subject.accept_candidate' || operation === 'subject.reject_candidate',
        ),
    );
    const canStartPublication = entries.some(
      ({ action, operations }) => action === 'definitions:publish' && operations.includes('definitions.import'),
    );
    return {
      imports: canReviewImports ? { state: 'permitted', validUntil, destination: 'imports' } : { state: 'denied' },
      publication: canStartPublication
        ? { state: 'permitted', validUntil, destination: 'publication' }
        : { state: 'denied' },
    };
  } catch {
    return editorialFailure('unavailable');
  }
}

export async function readStaffDuties(
  client: KernelClient,
  authorization: string,
  signal: AbortSignal,
): Promise<StaffDuties> {
  const [moderation, verification, editorial, exposure] = await Promise.all([
    moderationDuty(client, authorization, signal),
    verificationDuty(client, authorization, signal),
    editorialDuties(client, authorization, signal),
    exposureDuty(client, authorization, signal),
  ]);
  return { ...moderation, verification, ...editorial, exposure };
}
