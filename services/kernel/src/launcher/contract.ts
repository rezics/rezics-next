import { t } from 'elysia';
import type { Static, TSchema } from 'typebox';
import { MAX_TOKEN_LENGTH } from '../tokens/seal.ts';

const closed = { additionalProperties: false } as const;
const end = '(?![\\s\\S])';
const printable = `^[^\\u0000-\\u001f\\u007f]*${end}`;
const version = t.String({ minLength: 1, maxLength: 128, pattern: printable });
export const LAUNCHER_PAGE_SIZE = 25;
export const LAUNCHER_REQUIRED_RELEASE_LIMIT = 16;
export const LAUNCHER_TITLE_KEY_BYTES = 1024;
export const LAUNCHER_ARTIFACT_MAX_BYTES = 2 * 1024 ** 3;
export const PACKAGE_ID_PATTERN = `^[a-z0-9][a-z0-9-]{0,62}\\.[a-z0-9][a-z0-9._-]{0,95}${end}`;
export const RELEASE_ID_PATTERN = `^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,127}${end}`;
export const packageId = t.String({ pattern: PACKAGE_ID_PATTERN, maxLength: 160 });
export const releaseId = t.String({ pattern: RELEASE_ID_PATTERN, maxLength: 128 });
export const packageKind = t.Union([t.Literal('overlay-panel'), t.Literal('minecraft-mod'), t.Literal('native-game')]);
export const subjectId = t.String({ pattern: `^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}${end}` });

export const cataloguePackage = t.Object(
  {
    id: packageId,
    kind: packageKind,
    publisher: t.String({ minLength: 1, maxLength: 120, pattern: printable }),
    title: t.String({ minLength: 1, maxLength: 160, pattern: printable }),
    summary: t.String({ maxLength: 1000, pattern: printable }),
    subjectId: t.Optional(subjectId),
  },
  closed,
);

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
    },
    closed,
  ),
]);

const artifactIdentityFields = {
  size: t.Integer({ minimum: 1, maximum: LAUNCHER_ARTIFACT_MAX_BYTES }),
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
const addonRelease = t.Object(
  {
    ...releaseFields,
    compatibility,
    artifact: t.Object(artifactFields, closed),
    requires: t.Array(releaseReference, { maxItems: LAUNCHER_REQUIRED_RELEASE_LIMIT }),
  },
  closed,
);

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
const nativeGameRelease = t.Object(
  {
    ...releaseFields,
    compatibility: t.Object({ kind: t.Literal('native-game') }, closed),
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
          ...artifactFields,
          ...nativeBuildFields,
        },
        closed,
      ),
      { minItems: 1, maxItems: 4 },
    ),
  },
  closed,
);
export const catalogueRelease = t.Union([addonRelease, nativeGameRelease]);

export const publishedRelease = t.Object({ package: cataloguePackage, release: catalogueRelease }, closed);
const cursor = t.Optional(t.String({ minLength: 1, maxLength: 4096 }));
export const packageQuery = t.Object(
  { kind: packageKind, q: t.Optional(t.String({ maxLength: 160, pattern: printable })), cursor },
  closed,
);
export const releaseQuery = t.Object({ cursor }, closed);

const handoffReferenceFields = { packageId, releaseId, subjectId };
const ticket = t.String({
  minLength: 45,
  maxLength: MAX_TOKEN_LENGTH,
  pattern: `^[A-Za-z0-9_-]+[.][A-Za-z0-9_-]{43}${end}`,
});
const handoffSelectionFields = {
  version,
  artifacts: t.Array(t.Object({ ...nativeBuildFields, ...artifactIdentityFields }, closed), {
    minItems: 1,
    maxItems: 4,
  }),
};
export const handoffCreateInput = t.Object({ subjectId, version }, closed);
export const handoffTicket = t.Object({ ticket }, closed);
export const handoffResolveInput = t.Object({ ...handoffReferenceFields, ticket }, closed);
export const handoffSelection = t.Object(handoffSelectionFields, closed);
export const handoffProof = t.Object(
  { ...handoffReferenceFields, ...handoffSelectionFields, expiresAt: t.Integer({ minimum: 1 }) },
  closed,
);

export function cataloguePage<T extends TSchema>(item: T) {
  return t.Object(
    { items: t.Array(item, { maxItems: LAUNCHER_PAGE_SIZE }), nextCursor: t.Union([t.String(), t.Null()]) },
    closed,
  );
}

export type LauncherPackage = Static<typeof cataloguePackage>;
export type LauncherRelease = Static<typeof catalogueRelease>;
export type NativeGameRelease = Static<typeof nativeGameRelease>;
export type LauncherReleaseReference = Static<typeof releaseReference>;
export type PublishLauncherRelease = Static<typeof publishedRelease>;
export type LauncherHandoffProof = Static<typeof handoffProof>;
export type LauncherHandoffResolveInput = Static<typeof handoffResolveInput>;
