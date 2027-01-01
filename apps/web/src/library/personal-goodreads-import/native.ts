import { isPlatformClosedError, type KernelClient } from '@rezics/client';
import { archiveTransportLost } from '../archive-entry-recovery/native';

const goodreads = (client: KernelClient) => client.libraryImports.goodreads;
type Native = ReturnType<typeof goodreads>;
type Data<Call extends (...args: never[]) => unknown> = NonNullable<
  Awaited<ReturnType<Call>> extends { data: infer T } ? T : never
>;

export type GoodreadsPreview = Data<Native['$preview']['post']>;
export type GoodreadsReview = Data<Native['$review']['post']>;
export type GoodreadsOutcome = Data<Native['$apply']['post']>['rows'][number];
export type GoodreadsRow = GoodreadsPreview['rows'][number];
export type GoodreadsCandidate = GoodreadsRow['candidates'][number];
export type GoodreadsStatus = { targetId: string; state: string | null };
export type GoodreadsRequest =
  | { kind: 'status'; body: { targetId: string } }
  | { kind: 'preview'; body: Parameters<Native['$preview']['post']>[0] }
  | { kind: 'review'; body: Parameters<Native['$review']['post']>[0] }
  | { kind: 'apply'; body: Parameters<Native['$apply']['post']>[0] };

export type GoodreadsReply<T> = { kind: 'ok'; value: T } | { kind: 'refused'; status: number } | { kind: 'uncertain' };

export async function goodreadsNative(
  client: KernelClient,
  authorization: string,
  command: GoodreadsRequest,
  signal?: AbortSignal,
) {
  const native = goodreads(client);
  const options = {
    headers: { authorization },
    fetch: { cache: 'no-store' as const, ...(signal ? { signal } : {}) },
  };
  async function receive<T>(
    call: () => Promise<{ data: T | null; error: unknown; status: number }>,
  ): Promise<GoodreadsReply<T>> {
    try {
      const { data, error, status } = await call();
      if (!error && data !== null) return { kind: 'ok', value: data };
      if (status === 0 || status >= 500) return { kind: 'uncertain' };
      return { kind: 'refused', status };
    } catch (error) {
      if (isPlatformClosedError(error)) return { kind: 'refused', status: 403 };
      if (signal?.aborted || archiveTransportLost(error)) return { kind: 'uncertain' };
      throw error;
    }
  }

  switch (command.kind) {
    case 'preview':
      return receive(() => native.$preview.post(command.body, options));
    case 'review':
      return receive(() => native.$review.post(command.body, options));
    case 'status': {
      const { targetId } = command.body;
      const result = await receive(() =>
        client
          .libraryEntries({ subjectId: targetId })
          .get({ ...options, fetch: { ...options.fetch, redirect: 'manual' } }),
      );
      if (result.kind === 'refused' && result.status === 404)
        return { kind: 'ok' as const, value: { targetId, state: null } };
      if (result.kind !== 'ok') return result;
      const entry = result.value?.libraryEntry;
      if (
        entry?.subjectId !== targetId ||
        !Number.isSafeInteger(entry.revision) ||
        entry.revision < 1 ||
        typeof entry.state !== 'string' ||
        !entry.state.trim()
      )
        return { kind: 'uncertain' as const };
      return { kind: 'ok' as const, value: { targetId, state: entry.state } };
    }
    case 'apply':
      return receive(() => native.$apply.post(command.body, options));
  }
}
