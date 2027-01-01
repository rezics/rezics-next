import { resourceKey, sameResource, type Resource } from '@rezics/operations/resource';
import type {
  LibraryPresentationCapability,
  LibraryEmbedding,
  LibraryAccountSummary,
  LibraryTargetSummary,
  FollowingRealmProjection,
  NativeFollowTargetAdapter,
  NativeFollowProjection,
  LibraryActor,
} from '../contract/index.ts';
import { mapPresentationBounded } from './presentation-bounds.ts';

/** BASIC preserves object identity; FULL reads one ordered related-key set and embeds without hydration. */
export function createLibraryPresentationApplication<Summary, Attribution>(
  capabilities: LibraryPresentationCapability<Summary, Attribution>,
) {
  return async function fullView<T>(
    view: string | undefined,
    body: T,
    options: Readonly<{
      withholdChangedSource?: boolean;
      nativeFollowTargets?: Readonly<{
        adapters: readonly NativeFollowTargetAdapter[];
        publicRecords?: boolean;
        actor: LibraryActor;
        deadline: number;
      }>;
      followingRealms?: (ids: readonly string[]) => Promise<ReadonlyMap<string, FollowingRealmProjection>>;
    }> = {},
  ): Promise<LibraryEmbedding<T, Summary, Attribution>> {
    if (view !== 'FULL') return body as LibraryEmbedding<T, Summary, Attribution>;
    const rows = Object.values(body as Record<string, unknown>).flatMap((value) =>
      Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : [],
    ) as Record<string, unknown>[];
    const subjectIds = new Set<string>(),
      accountIds = new Set<string>();
    const targets = new Map<string, Resource>();
    const realmTargetIds = new Set<string>();
    const nativeTargets = new Map<string, { resource: Resource; adapter: NativeFollowTargetAdapter }>();
    for (const row of rows) {
      if (typeof row.subjectId === 'string') subjectIds.add(row.subjectId);
      if (typeof row.versionSubjectId === 'string') subjectIds.add(row.versionSubjectId);
      for (const key of ['curatorAccountId', 'accountId']) if (typeof row[key] === 'string') accountIds.add(row[key]);
      if (typeof row.targetId === 'string' && typeof row.targetType === 'string') {
        const resource = { family: row.targetType, id: row.targetId };
        const native = options.nativeFollowTargets?.adapters.find((adapter) => adapter.targetType === row.targetType);
        if (native) nativeTargets.set(resourceKey(resource), { resource, adapter: native });
        else if (row.targetType === 'subject') subjectIds.add(row.targetId);
        else if (row.targetType === 'realm' && options.followingRealms) realmTargetIds.add(row.targetId);
        else targets.set(resourceKey(resource), resource);
      }
    }
    const subjects = await capabilities.subjects([...subjectIds]);
    const attributions = await capabilities.attributions([...accountIds]);
    const accounts = await mapPresentationBounded([...accountIds], async (id) => ({
      id,
      observation: await capabilities.account(id),
    }));
    const targetObservations = await mapPresentationBounded([...targets], async ([key, resource]) => ({
      key,
      resource,
      observation: await capabilities.target(resource.id, resource.family),
    }));
    const followingRealms = options.followingRealms
      ? await options.followingRealms([...realmTargetIds])
      : new Map<string, FollowingRealmProjection>();
    const nativeObservations = await mapPresentationBounded(
      [...nativeTargets],
      async ([key, { resource, adapter }]) => ({
        key,
        resource,
        observation: await adapter.observe(
          options.nativeFollowTargets!.actor,
          resource.id,
          options.nativeFollowTargets!.deadline,
          options.nativeFollowTargets!.publicRecords ? 'public-records' : undefined,
        ),
      }),
    );
    // Final disclosure occurs after every released related read. No cached allow is authority.
    const subjectsCurrent = await subjects.current();
    if (!subjectsCurrent && !options.withholdChangedSource) throw capabilities.unavailable();
    const attributionCurrent = await attributions.current();
    if (!attributionCurrent && !options.withholdChangedSource) throw capabilities.unavailable();
    const currentAccounts = new Map<string, LibraryAccountSummary | null>();
    await mapPresentationBounded(accounts, async ({ id, observation }) => {
      const current = await observation.current();
      if (!current && !options.withholdChangedSource) throw capabilities.unavailable();
      currentAccounts.set(id, current ? observation.value : null);
    });
    const matches = (resource: Resource, value: LibraryTargetSummary) =>
      sameResource(resource, { family: value.type, id: value.id });
    const currentTargets = new Map<string, LibraryTargetSummary>();
    await mapPresentationBounded(targetObservations, async ({ key, resource, observation }) => {
      const current = await observation.current();
      if (!current && !options.withholdChangedSource) throw capabilities.unavailable();
      const value = observation.value;
      if (current && value && matches(resource, value)) currentTargets.set(key, value);
    });
    const currentNative = new Map<string, NativeFollowProjection>();
    await mapPresentationBounded(nativeObservations, async ({ key, resource, observation }) => {
      const current = await observation.current();
      const value = observation.value;
      if (current && value && matches(resource, value.target)) currentNative.set(key, value);
    });
    const enrich = (row: Record<string, unknown>) => {
      const realmProjection =
        typeof row.targetId === 'string' && row.targetType === 'realm' && options.followingRealms
          ? followingRealms.get(row.targetId)
          : undefined;
      const key =
        typeof row.targetId === 'string' && typeof row.targetType === 'string'
          ? resourceKey({ family: row.targetType, id: row.targetId })
          : null;
      const native = key !== null && nativeTargets.has(key);
      const nativeProjection = native ? currentNative.get(key) : undefined;
      return {
        ...row,
        ...(typeof row.subjectId === 'string'
          ? { subject: subjectsCurrent ? (subjects.value.get(row.subjectId) ?? null) : null }
          : {}),
        ...(typeof row.versionSubjectId === 'string'
          ? { versionSubject: subjectsCurrent ? (subjects.value.get(row.versionSubjectId) ?? null) : null }
          : {}),
        ...(typeof row.curatorAccountId === 'string'
          ? { curator: currentAccounts.get(row.curatorAccountId) ?? null }
          : {}),
        ...(typeof row.accountId === 'string'
          ? {
              account: currentAccounts.get(row.accountId) ?? null,
              attribution: attributionCurrent ? (attributions.value.get(row.accountId) ?? null) : null,
            }
          : {}),
        ...(typeof row.targetId === 'string'
          ? {
              target: native
                ? (nativeProjection?.target ?? null)
                : row.targetType === 'subject'
                  ? subjectsCurrent
                    ? (subjects.value.get(row.targetId) ?? null)
                    : null
                  : options.followingRealms && row.targetType === 'realm'
                    ? (realmProjection?.target ?? null)
                    : key !== null
                      ? (currentTargets.get(key) ?? null)
                      : null,
            }
          : {}),
        ...(native ? { destination: nativeProjection?.destination ?? { kind: 'unavailable' as const } } : {}),
        ...(options.followingRealms && typeof row.targetId === 'string' && row.targetType === 'realm'
          ? {
              destination: realmProjection?.destination ?? { kind: 'unavailable' as const },
              actions: realmProjection?.actions ?? { status: 'unavailable' as const },
            }
          : {}),
      };
    };
    return Object.fromEntries(
      Object.entries(body as Record<string, unknown>).map(([key, value]) => [
        key,
        Array.isArray(value)
          ? value.map((row) => (row && typeof row === 'object' ? enrich(row) : row))
          : value && typeof value === 'object'
            ? enrich(value as Record<string, unknown>)
            : value,
      ]),
    ) as LibraryEmbedding<T, Summary, Attribution>;
  };
}
