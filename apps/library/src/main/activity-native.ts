import { createKernelClient } from '@rezics/client';
import { acceptsProfileDecimal, MAX_PROGRESS_MEASURES, type ProgressScalarMeasure } from '@rezics/progress';
import type { ActivityView, Delivery } from '../shared/activity-cloud';
import type { CloudContext } from './cloud-context';
import { ActivityError, rating, requireActivity, revision, uuid, type Pending } from './activity-store';

const question = {
  id: '00000000-0000-7000-8000-000000000001',
  revision: 1,
  grain: 'work',
  meaning: 'How much did you like this work?',
  scale: { min: 0, max: 20, displayStep: 1 },
};

export function serviceRoot(endpoint: string) {
  const url = new URL(endpoint);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  requireActivity(
    !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      (url.protocol === 'https:' || (loopback && url.protocol === 'http:')),
    'Check the configured REZICS service address.',
  );
  return url.href.replace(/\/+$/, '').replace(/\/v1$/, '');
}

export class RemoteFailure extends ActivityError {
  constructor(readonly status: Exclude<Delivery, 'queued'>) {
    super(
      {
        denied: 'Review device permissions and sign in again to access this activity.',
        uncertain: 'Could not confirm the result with REZICS. Check your connection and retry.',
        conflict: 'The saved version differs. Read the current online value before deciding again.',
        rejected: 'This Subject or operation is unavailable. Check the linked game and its supported options.',
      }[status],
    );
  }
}

function success(status: number, expected: number[]) {
  if (expected.includes(status)) return;
  if (status === 401 || status === 403) throw new RemoteFailure('denied');
  if (status === 409 || status === 410 || status === 422) throw new RemoteFailure('conflict');
  if ([400, 404, 413].includes(status)) throw new RemoteFailure('rejected');
  throw new RemoteFailure('uncertain');
}

async function native(ctx: CloudContext, accountId: string, scopes: string[], fetcher: typeof fetch) {
  const root = serviceRoot(ctx.catalogUrl);
  const grant = await ctx.authorize(['subject:read', ...scopes]).catch(() => {
    throw new RemoteFailure('denied');
  });
  if (grant.accountId !== accountId || !grant.token) throw new RemoteFailure('denied');
  grant.signal.throwIfAborted();
  const client = createKernelClient(root, { fetch: grant.signedFetch(fetcher) });
  const signal = AbortSignal.any([grant.signal, AbortSignal.timeout(15_000)]);
  return { client, options: { fetch: { signal, credentials: 'omit', cache: 'no-store', redirect: 'error' } as const } };
}

// Keep one ordered projection for single- and multi-measure scalar sessions.
function sessionMeasures(row: ProgressScalarMeasure & { mode: string; measures?: ProgressScalarMeasure[] }) {
  if (row.mode !== 'scalar_amount') return [];
  const measures = row.measures === undefined ? [row] : row.measures;
  requireActivity(
    Array.isArray(measures) &&
      measures.length > 0 &&
      measures.length <= MAX_PROGRESS_MEASURES &&
      measures[0]?.unit === row.unit &&
      measures[0].amount === row.amount &&
      measures[0].total === row.total,
  );
  const seen = new Set<string>();
  return measures.map(({ unit, amount, total }) => {
    requireActivity(
      typeof unit === 'string' &&
        unit.length > 0 &&
        unit.length <= 64 &&
        !seen.has(unit) &&
        (amount === null || acceptsProfileDecimal({}, amount)) &&
        (total === null || acceptsProfileDecimal({}, total)),
    );
    seen.add(unit);
    return { unit, amount, total };
  });
}

type Page = { view: ActivityView; next: string | null };
export async function readNative(
  ctx: CloudContext,
  account: string,
  subjectId: string,
  kind: Exclude<ActivityView['kind'], 'runs'>,
  cursor: string | null,
  fetcher: typeof fetch,
): Promise<Page> {
  const scope = {
    history: 'footprint:read',
    library: 'library_entry:read',
    progress: 'progress_session:list',
    rating: 'rating:vote',
  }[kind];
  const { client, options } = await native(ctx, account, [scope], fetcher);
  switch (kind) {
    case 'history': {
      const { status, data } = await client.footprints.get({
        ...options,
        query: { targetId: subjectId, ...(cursor && { cursor }) },
      });
      success(status, [200]);
      requireActivity(data && Array.isArray(data.entries) && data.entries.length <= 20);
      const records = data.entries.map((row) => {
        requireActivity(
          row.targetId === subjectId &&
            uuid(row.id) &&
            revision(row.revision) &&
            (row.measurement === 'process_elapsed' || row.measurement === 'reported'),
        );
        const when = row.startedAt ?? row.day ?? null;
        const seconds = row.durationSeconds ?? null;
        requireActivity(
          (when === null || (typeof when === 'string' && Number.isFinite(Date.parse(when)))) &&
            (seconds === null || Number.isSafeInteger(seconds)),
        );
        return { id: row.id, revision: row.revision, measurement: row.measurement, when, seconds };
      });
      return { view: { kind, records }, next: data.next };
    }
    case 'library': {
      const { status, data } = await client.libraryEntries({ subjectId }).get({ ...options, query: { view: 'BASIC' } });
      if (status === 404) return { view: { kind, entry: null }, next: null };
      success(status, [200]);
      const entry = data?.libraryEntry;
      requireActivity(
        entry &&
          entry.subjectId === subjectId &&
          revision(entry.revision) &&
          typeof entry.state === 'string' &&
          (entry.incarnationId == null || uuid(entry.incarnationId)),
      );
      return {
        view: {
          kind,
          entry: { state: entry.state, revision: entry.revision, incarnationId: entry.incarnationId ?? null },
        },
        next: null,
      };
    }
    case 'progress': {
      const { status, data } = await client.progressSessions.get({
        ...options,
        query: { subjectId, view: 'BASIC', limit: 20, ...(cursor && { cursor }) },
      });
      success(status, [200]);
      requireActivity(data && Array.isArray(data.progressSessions) && data.progressSessions.length <= 20);
      const sessions = data.progressSessions.map((row) => {
        const { id, revision: version, state, unit, mode, startedAt, versionSubjectId } = row;
        requireActivity(
          row.subjectId === subjectId &&
            uuid(id) &&
            revision(version) &&
            [state, unit, mode, startedAt].every((value) => typeof value === 'string' && value.length <= 120) &&
            (versionSubjectId === null || uuid(versionSubjectId)),
        );
        return {
          id,
          revision: version,
          state,
          unit,
          mode,
          measures: sessionMeasures(row),
          startedAt,
          versionSubjectId,
        };
      });
      return { view: { kind, sessions }, next: data.next };
    }
    case 'rating': {
      const { status, data } = await client
        .subjects({ id: subjectId })
        .ratings({ questionId: question.id })
        .vote.get(options);
      if (status === 404) return { view: { kind, vote: null }, next: null };
      success(status, [200]);
      requireActivity(data && rating(data.units) && revision(data.revision));
      return { view: { kind, vote: { units: data.units, revision: data.revision } }, next: null };
    }
  }
}

function scopesFor({ change }: Pending) {
  switch (change.kind) {
    case 'upload':
      return ['footprint:write', 'footprint:read'];
    case 'retire':
      return ['footprint:write'];
    case 'library':
      return ['library_entry:update'];
    case 'start':
      return ['progress_session:create'];
    case 'rating':
      return ['rating:vote'];
    default:
      return ['progress_session:update'];
  }
}

export async function sendNative(ctx: CloudContext, account: string, item: Pending, fetcher: typeof fetch) {
  const { change, key, subjectId } = item;
  const { client, options } = await native(ctx, account, scopesFor(item), fetcher);
  // Web import uses the bare origin ID. Receipts include client identity, while origin deduplication spans clients.
  const requestKey = change.kind === 'upload' ? 'launcher-run-' + key : key;
  const write = { ...options, headers: { 'idempotency-key': JSON.stringify(requestKey) } };
  switch (change.kind) {
    case 'upload': {
      const { originId, startedAt, endedAt, durationSeconds } = change.run;
      const { status, data } = await client.footprints.post(
        { targetId: subjectId, originId, startedAt, endedAt, durationSeconds },
        write,
      );
      success(status, [201]);
      requireActivity(data && uuid(data.id) && revision(data.revision));
      // The native command can return a receipt for an earlier import or a since-corrected run.
      options.fetch.signal.throwIfAborted();
      const current = await client.footprints({ id: data.id }).get(options);
      if (current.status === 404) throw new RemoteFailure('conflict');
      success(current.status, [200]);
      const row = current.data?.record;
      if (
        !row ||
        row.id !== data.id ||
        row.targetId !== subjectId ||
        row.measurement !== 'process_elapsed' ||
        row.startedAt !== startedAt ||
        row.endedAt !== endedAt ||
        row.durationSeconds !== durationSeconds
      )
        throw new RemoteFailure('conflict');
      return;
    }
    case 'retire': {
      const { status, data } = await client
        .footprints({ id: change.id })
        .$retire.post({ revision: change.revision }, write);
      success(status, [200]);
      requireActivity(data?.id === change.id && revision(data.revision));
      return;
    }
    case 'library': {
      const { state, revision: base, incarnationId } = change;
      const { status, data } = await client.libraryEntries({ subjectId }).put(
        {
          state,
          ...(base && { revision: base }),
          ...(incarnationId && { incarnationId }),
        },
        write,
      );
      success(status, [200, 201]);
      requireActivity(
        data?.libraryEntry.subjectId === subjectId &&
          data.libraryEntry.state === state &&
          revision(data.libraryEntry.revision),
      );
      return;
    }
    case 'rating': {
      const vote = client.subjects({ id: subjectId }).ratings({ questionId: question.id }).vote;
      const headers = {
        ...write.headers,
        'x-rating-observation': JSON.stringify({ subjectId, question, ownVoteRevision: change.revision }),
      };
      if (change.units === null) {
        success((await vote.delete(undefined, { ...options, headers })).status, [204]);
      } else {
        const { status, data } = await vote.put({ units: change.units }, { ...options, headers });
        success(status, [200]);
        requireActivity(data?.units === change.units && revision(data.revision));
      }
      return;
    }
    case 'start': {
      const [unit, additional] = change.units;
      const { status, data } = await client.progressSessions.post(
        { subjectId, mode: 'scalar_amount', unit, ...(additional && { additionalMeasures: [{ unit: additional }] }) },
        write,
      );
      success(status, [201]);
      requireActivity(
        data?.progressSession.subjectId === subjectId &&
          uuid(data.progressSession.id) &&
          data.progressSession.unit === unit &&
          revision(data.progressSession.revision),
      );
      const measures = sessionMeasures(data.progressSession);
      requireActivity(
        measures.length === change.units.length && measures.every((measure, i) => measure.unit === change.units[i]),
      );
      return;
    }
    case 'record':
    case 'complete':
    case 'abandon': {
      const resource = client.progressSessions({ sessionId: change.sessionId });
      const body = { revision: change.revision };
      const { status, data } =
        change.kind === 'record'
          ? await resource.$record.post({ ...body, measureId: change.unit, amount: change.amount }, write)
          : change.kind === 'complete'
            ? await resource.$complete.post(body, write)
            : await resource.$abandon.post(body, write);
      success(status, [200]);
      requireActivity(
        data?.progressSession.id === change.sessionId &&
          data.progressSession.subjectId === subjectId &&
          revision(data.progressSession.revision),
      );
      if (change.kind === 'record') {
        const measure = sessionMeasures(data.progressSession).find(({ unit }) => unit === change.unit);
        requireActivity(measure?.amount === change.amount);
      }
    }
  }
}
