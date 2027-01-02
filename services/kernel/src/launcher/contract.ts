import { nativeSaveDirectory, nativeSaveFormat } from '@rezics/launcher-contract';
import { maxArtifactMirrors } from '@rezics/distribution/artifacts';
import type { ExtensionRelease } from '@rezics/launcher-contract/registry';
import { t } from 'elysia';
import type { Static, TSchema } from 'typebox';
import { memoizedValue } from '../memoized.ts';
import { MAX_TOKEN_LENGTH } from '../tokens/seal.ts';

const closed = { additionalProperties: false } as const;
const end = '(?![\\s\\S])';
const printable = `^[^\\u0000-\\u001f\\u007f]*${end}`;
const version = t.String({ minLength: 1, maxLength: 128, pattern: printable });
export const LAUNCHER_PAGE_SIZE = 25;
export const LAUNCHER_REQUIRED_RELEASE_LIMIT = 16;
export const LAUNCHER_TITLE_KEY_BYTES = 1024;
export const PACKAGE_ID_PATTERN = `^[a-z0-9][a-z0-9-]{0,62}\\.[a-z0-9][a-z0-9._-]{0,95}${end}`;
export const RELEASE_ID_PATTERN = `^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,127}${end}`;
export const packageId = t.String({ pattern: PACKAGE_ID_PATTERN, maxLength: 160 });
export const releaseId = t.String({ pattern: RELEASE_ID_PATTERN, maxLength: 128 });
const standardKinds = [t.Literal('overlay-panel'), t.Literal('minecraft-mod'), t.Literal('native-game')] as const;
const extensionKind = t.Literal('workbench-extension');
export const packageKind = t.Union([...standardKinds, extensionKind]);
export const subjectId = t.String({ pattern: `^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}${end}` });

const packageFields = {
  id: packageId,
  kind: packageKind,
  publisher: t.String({ minLength: 1, maxLength: 120, pattern: printable }),
  title: t.String({ minLength: 1, maxLength: 160, pattern: printable }),
  summary: t.String({ maxLength: 1000, pattern: printable }),
  subjectId: t.Optional(subjectId),
};
export const cataloguePackage = t.Object(packageFields, closed);

const compatibility = t.Union([
  t.Object(
    {
      kind: t.Literal('overlay-panel'),
      launcherRange: version,
    },
    closed,
  ),
  t.Object(
    {
      kind: t.Literal('minecraft-mod'),
      gameVersion: version,
      loader: t.Literal('fabric'),
      workshop: t.Optional(
        t.Object(
          {
            license: t.String({ minLength: 1, maxLength: 128, pattern: printable }),
            changes: t.String({ minLength: 1, maxLength: 2048, pattern: printable }),
          },
          closed,
        ),
      ),
    },
    closed,
  ),
]);

const artifactIdentityFields = {
  size: t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
  sha256: t.String({ pattern: `^[a-f0-9]{64}${end}` }),
};
const artifactFields = {
  url: t.String({ minLength: 9, maxLength: 2048, pattern: `^https://[^\\u0000-\\u0020\\u007f]+${end}` }),
  ...artifactIdentityFields,
};
const nativeBuildFields = {
  platform: t.Union([t.Literal('linux'), t.Literal('win32')]),
  arch: t.Union([t.Literal('x64'), t.Literal('arm64')]),
};
const releaseFields = { packageId, id: releaseId, version };
export const releaseReference = t.Object({ packageId, releaseId }, closed);
const nativeGameLicenses = [
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'ISC',
  'MIT',
  'MPL-2.0',
] as const;
const githubRepository = `^https://github[.]com/[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?/(?![.]{1,2}${end})(?![^/]*[.]git${end})[A-Za-z0-9_.-]{1,100}${end}`;
const githubId = t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
const extensionArtifact = t.Object(
  {
    ...artifactFields,
    kind: t.Literal('github'),
    size: t.Integer({ minimum: 1, maximum: 262144 }),
    repository: t.String({ pattern: `^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}/(?![.]{1,2}${end})[a-zA-Z0-9_.-]{1,100}${end}` }),
    repositoryId: githubId,
    tag: releaseId,
    releaseId: githubId,
    asset: t.String({ pattern: `^[a-zA-Z0-9][a-zA-Z0-9._-]{0,191}[.]rezext${end}` }),
    assetId: githubId,
  },
  closed,
);
const extensionProvenance = t.Object(
  {
    accountId: subjectId,
    publicKey: t.String({ pattern: `^[A-Za-z0-9_-]{43}${end}` }),
    signature: t.String({ pattern: `^[A-Za-z0-9_-]{86}${end}` }),
  },
  closed,
);
export const extensionSubmission = t.Object(
  {
    package: t.Object({ ...packageFields, kind: extensionKind }, closed),
    artifact: extensionArtifact,
    provenance: extensionProvenance,
    content: t.String({ minLength: 1, maxLength: 349526, pattern: `^[A-Za-z0-9_-]+${end}` }),
  },
  closed,
);

// Response-only projections come from the SDK validator. Authors cannot supply permissions.
const permission = t.Object(
  {
    kind: t.Enum([
      'libraries',
      'servers',
      'settings',
      'games',
      'collection',
      'resources',
      'surfaces',
      'views',
      'commands',
      'loaders',
    ] as const),
    id: t.String(),
    title: t.String(),
    address: t.Optional(t.String()),
    executable: t.Optional(t.String()),
    evidence: t.Optional(t.Array(t.String())),
    saveDirectories: t.Optional(t.Array(t.String())),
    modId: t.Optional(t.String()),
    folder: t.Optional(t.String()),
    format: t.Optional(t.String()),
    slot: t.Optional(t.String()),
    game: t.Optional(t.String()),
    mode: t.Optional(t.String()),
    control: t.Optional(t.String()),
    location: t.Optional(t.String()),
    directory: t.Optional(t.String()),
    strategy: t.Optional(t.String()),
    stateFile: t.Optional(t.String()),
    extensions: t.Optional(t.Array(t.String())),
  },
  closed,
);
export const catalogueExtension = t.Unsafe<ExtensionRelease>(
  t.Object(
    {
      ...releaseFields,
      compatibility: t.Object(
        { kind: extensionKind, schemaVersion: t.Literal(1), targets: t.Array(t.String()) },
        closed,
      ),
      requires: t.Tuple([]),
      dependencies: t.Array(
        t.Object(
          {
            id: packageId,
            version,
            optional: t.Optional(t.Boolean()),
            github: t.Optional(t.String()),
          },
          closed,
        ),
        { maxItems: 16 },
      ),
      permissions: t.Array(permission),
      artifact: extensionArtifact,
      provenance: extensionProvenance,
    },
    closed,
  ),
);
export const extensionStatus = t.Object(
  {
    state: t.Union([t.Literal('published'), t.Literal('withdrawn'), t.Literal('revoked')]),
    release: catalogueExtension,
    reason: t.Optional(t.String()),
  },
  closed,
);
export const extensionHistoryEntry = t.Object(
  {
    ...extensionStatus.properties,
    publishedAt: t.String(),
    withdrawnAt: t.Optional(t.String()),
    revokedAt: t.Optional(t.String()),
  },
  closed,
);
export const observationStages = [
  'impression',
  'wishlist',
  'download',
  'downloaded',
  'verified',
  'first-launch',
  'retry',
  'download-error',
  'verification-error',
  'launch-error',
  'update-error',
  'recovered',
] as const;
const observationTarget = {
  ...releaseReference.properties,
  ...nativeBuildFields,
  day: t.String({ pattern: `^[0-9]{4}-[0-9]{2}-[0-9]{2}${end}` }),
};
export const gameObservation = t.Object(
  {
    ...observationTarget,
    consent: t.Literal(true),
    stages: t.Array(t.Enum(observationStages), { minItems: 1, maxItems: observationStages.length, uniqueItems: true }),
  },
  closed,
);
export const observationReceipt = t.Object({ accepted: t.Literal(true) }, closed);
export const insightsQuery = t.Object(observationTarget, closed);
export const minimumAccounts = 5;
export const gameInsights = t.Object(
  {
    ...observationTarget,
    subjectId,
    unit: t.Literal('consenting-account-day'),
    minimumAccounts: t.Literal(minimumAccounts),
    stages: t.Array(
      t.Object(
        {
          stage: t.Enum(['participants', ...observationStages] as const),
          accounts: t.Union([t.Integer({ minimum: minimumAccounts }), t.Null()]),
        },
        closed,
      ),
      { maxItems: observationStages.length + 1 },
    ),
  },
  closed,
);
export type GameObservation = Static<typeof gameObservation>;
export type InsightsQuery = Static<typeof insightsQuery>;
export type GameInsights = Static<typeof gameInsights>;

export const channelName = t.Enum(['stable', 'preview', 'test'] as const);
export const channelReference = t.Object({ packageId, channel: channelName }, closed);
const channelTarget = {
  releaseId,
  rollout: t.Integer({ minimum: 1, maximum: 100 }),
  compatibilityNotes: t.String({ minLength: 1, maxLength: 1000, pattern: printable }),
};
const channelExpected = {
  ...channelReference.properties,
  expectedRevision: t.Integer({ minimum: 0, maximum: 2147483646 }),
};
export const channelChange = t.Union([
  t.Object({ ...channelExpected, action: t.Literal('promote'), ...channelTarget }, closed),
  t.Object({ ...channelExpected, action: t.Enum(['pause', 'rollback'] as const) }, closed),
]);
export const gameChannel = t.Object(
  {
    ...channelReference.properties,
    ...channelTarget,
    revision: t.Integer({ minimum: 1 }),
    paused: t.Boolean(),
    previousReleaseId: t.Optional(releaseId),
    previousCompatibilityNotes: t.Optional(channelTarget.compatibilityNotes),
  },
  closed,
);
export type ChannelChange = Static<typeof channelChange>;
export type GameChannel = Static<typeof gameChannel>;
export const studioMember = t.Object(
  {
    accountId: subjectId,
    subjectId,
    publisher: packageFields.publisher,
    role: t.Enum(['submitter', 'analyst', 'producer', 'remove'] as const),
  },
  closed,
);
export const studioBinding = t.Object(
  {
    ...releaseReference.properties,
    subjectId,
    previousSubjectId: t.Union([subjectId, t.Null()]),
  },
  closed,
);
export const reviewRecord = t.Object(
  {
    id: subjectId,
    decision: t.Enum(['approved', 'bound', 'curated'] as const),
    reviewedAt: t.String(),
    subjectId: t.Union([subjectId, t.Null()]),
    previousSubjectId: t.Union([subjectId, t.Null()]),
  },
  closed,
);
export type StudioMember = Static<typeof studioMember>;
export type StudioBinding = Static<typeof studioBinding>;

export const reasonInput = t.Object(
  { reason: t.String({ minLength: 1, maxLength: 1000, pattern: printable }) },
  closed,
);
export const reportReference = t.Object({ reportId: subjectId }, closed);
export const reportRecord = t.Object(
  { ...reportReference.properties, ...releaseReference.properties, ...reasonInput.properties, createdAt: t.String() },
  closed,
);
export const reportResolution = t.Object(
  { decision: t.Union([t.Literal('withdrawn'), t.Literal('revoked'), t.Literal('dismissed')]) },
  closed,
);
const cursor = t.Optional(t.String({ minLength: 1, maxLength: 4096 }));
export const packageQuery = t.Object(
  {
    kind: packageKind,
    subjectId: t.Optional(subjectId),
    q: t.Optional(t.String({ maxLength: 160, pattern: printable })),
    cursor,
  },
  closed,
);
export const releaseQuery = t.Object({ cursor }, closed);

const handoffReferenceFields = { packageId, releaseId, subjectId };
const handoffSelectionFields = {
  version,
  artifacts: t.Array(
    t.Object(
      {
        ...nativeBuildFields,
        ...artifactIdentityFields,
        payload: t.Optional(t.Object(artifactIdentityFields, closed)),
      },
      closed,
    ),
    {
      minItems: 1,
      maxItems: 4,
    },
  ),
};
export const handoffCreateInput = t.Object({ subjectId, version }, closed);
export const handoffSelection = t.Object(handoffSelectionFields, closed);
export const handoffProof = t.Object(
  { ...handoffReferenceFields, ...handoffSelectionFields, expiresAt: t.Integer({ minimum: 1 }) },
  closed,
);

export function launcherRouteSchemas() {
  return memoizedValue(launcherRouteSchemas, () => {
    const downloadFields = {
      ...artifactFields,
      mirrors: t.Optional(
        t.Array(artifactFields.url, { minItems: 1, maxItems: maxArtifactMirrors, uniqueItems: true }),
      ),
    };
    const addonRelease = t.Object(
      {
        ...releaseFields,
        compatibility,
        artifact: t.Object({ ...downloadFields, size: t.Integer({ minimum: 1, maximum: 2 * 1024 ** 3 }) }, closed),
        requires: t.Array(releaseReference, { maxItems: LAUNCHER_REQUIRED_RELEASE_LIMIT }),
      },
      closed,
    );
    const nativeGameRelease = t.Object(
      {
        ...releaseFields,
        compatibility: t.Object({ kind: t.Literal('native-game') }, closed),
        channel: t.Optional(channelName),
        changes: t.Optional(t.String({ minLength: 1, maxLength: 2048, pattern: printable })),
        requires: t.Tuple([]),
        provenance: t.Object(
          {
            repository: t.String({ pattern: githubRepository }),
            commit: t.String({ pattern: `^[a-f0-9]{40}${end}` }),
            license: t.Enum(nativeGameLicenses),
          },
          closed,
        ),
        artifacts: t.Array(
          t.Object(
            {
              ...downloadFields,
              ...nativeBuildFields,
              saves: t.Optional(
                t.Object(
                  {
                    directory: t.String({ pattern: nativeSaveDirectory.source }),
                    format: t.String({ pattern: nativeSaveFormat.source }),
                    portable: t.Boolean(),
                  },
                  closed,
                ),
              ),

              payload: t.Optional(t.Object(downloadFields, closed)),
            },
            closed,
          ),
          { minItems: 1, maxItems: 4 },
        ),
      },
      closed,
    );
    const catalogueRelease = t.Union([addonRelease, nativeGameRelease, catalogueExtension]);
    const gameSubmission = t.Object(
      {
        package: t.Object({ ...packageFields, kind: t.Literal('native-game'), subjectId }, closed),
        release: nativeGameRelease,
      },
      closed,
    );
    const publishedRelease = t.Object(
      {
        package: t.Object({ ...packageFields, kind: t.Union([...standardKinds]) }, closed),
        release: t.Union([addonRelease, nativeGameRelease]),
        submittedBy: t.Optional(subjectId),
      },
      closed,
    );
    const ticket = t.String({
      minLength: 45,
      maxLength: MAX_TOKEN_LENGTH,
      pattern: `^[A-Za-z0-9_-]+[.][A-Za-z0-9_-]{43}${end}`,
    });
    const handoffTicket = t.Object({ ticket }, closed);
    const handoffResolveInput = t.Object({ ...handoffReferenceFields, ticket }, closed);
    return {
      catalogueRelease,
      nativeGameRelease,
      gameSubmission,
      publishedRelease,
      handoffTicket,
      handoffResolveInput,
    };
  });
}

export function cataloguePage<T extends TSchema>(item: T) {
  return t.Object(
    { items: t.Array(item, { maxItems: LAUNCHER_PAGE_SIZE }), nextCursor: t.Union([t.String(), t.Null()]) },
    closed,
  );
}

type LauncherRouteSchemas = ReturnType<typeof launcherRouteSchemas>;
export type LauncherPackage = Static<typeof cataloguePackage>;
export type LauncherRelease = Static<LauncherRouteSchemas['catalogueRelease']>;
export type NativeGameRelease = Static<LauncherRouteSchemas['nativeGameRelease']>;
export type LauncherReleaseReference = Static<typeof releaseReference>;
export type StudioSubmission = Static<LauncherRouteSchemas['gameSubmission']>;
export type PublishLauncherRelease = Static<LauncherRouteSchemas['publishedRelease']>;
export type LauncherHandoffProof = Static<typeof handoffProof>;
export type LauncherHandoffResolveInput = Static<LauncherRouteSchemas['handoffResolveInput']>;
