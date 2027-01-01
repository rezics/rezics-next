import type { Instance, OpenSourceArtifactIdentity, OpenSourceReleaseReview, ReleaseRef } from './index.ts';

export const launcherReleaseActivationScheme = 'rezics-install';

export type LauncherReleaseActivation = ReleaseRef & { subjectId: string; ticket: string; build?: string };
export type LauncherReleaseActivationResult =
  | { kind: 'review'; review: OpenSourceReleaseReview }
  | { kind: 'installed'; instance: Instance };

const subjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![\s\S])/u;
const packageId = /^[a-z0-9][a-z0-9-]{0,62}\.[a-z0-9][a-z0-9._-]{0,95}(?![\s\S])/u;
const releaseId = /^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,127}(?![\s\S])/u;
const ticket = /^[A-Za-z0-9_-]{1,4052}\.[A-Za-z0-9_-]{43}(?![\s\S])/u;
const prefix = `${launcherReleaseActivationScheme}://release/v1/`;

// A shared selection can only narrow the ticket's compatible builds.
export function launcherBuildPin({ platform, arch, size, sha256, payload }: OpenSourceArtifactIdentity) {
  return [platform, arch, size, sha256, ...(payload ? [payload.size, payload.sha256] : [])].join('.');
}

export function isLauncherBuildPin(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const pin =
    /^(?:win32|linux)\.(?:x64|arm64)\.([1-9][0-9]{0,15})\.[0-9a-f]{64}(?:\.([1-9][0-9]{0,15})\.[0-9a-f]{64})?(?![\s\S])/u.exec(
      value,
    );
  return (
    !!pin && Number.isSafeInteger(Number(pin[1])) && (pin[2] === undefined || Number.isSafeInteger(Number(pin[2])))
  );
}

export function isLauncherReleaseActivation(value: unknown): value is LauncherReleaseActivation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const activation = value as Partial<LauncherReleaseActivation>;
  return (
    ('build' in activation
      ? Object.keys(value).length === 5 && isLauncherBuildPin(activation.build)
      : Object.keys(value).length === 4) &&
    typeof activation.subjectId === 'string' &&
    subjectId.test(activation.subjectId) &&
    typeof activation.packageId === 'string' &&
    packageId.test(activation.packageId) &&
    typeof activation.releaseId === 'string' &&
    releaseId.test(activation.releaseId) &&
    typeof activation.ticket === 'string' &&
    ticket.test(activation.ticket)
  );
}

export function launcherReleaseActivationHref(activation: LauncherReleaseActivation): string | undefined {
  if (!isLauncherReleaseActivation(activation)) return;
  const { subjectId, packageId, releaseId, ticket, build } = activation;
  return `${prefix}${subjectId}/${packageId}/${encodeURIComponent(releaseId)}?ticket=${ticket}${build ? `&build=${build}` : ''}`;
}

export function parseLauncherReleaseActivation(href: string): LauncherReleaseActivation | undefined {
  if (href.length > 5000 || !href.startsWith(prefix)) return;
  const match = /^([^/]+)\/([^/]+)\/([^/?]+)\?ticket=([^&#]+)(?:&build=([^&#]+))?(?![\s\S])/u.exec(
    href.slice(prefix.length),
  );
  if (!match) return;
  const [, subjectId, packageId, encodedReleaseId, ticket, build] = match;
  try {
    const activation = {
      subjectId,
      packageId,
      releaseId: decodeURIComponent(encodedReleaseId!),
      ticket,
      ...(build && { build }),
    };
    if (isLauncherReleaseActivation(activation) && launcherReleaseActivationHref(activation) === href)
      return activation;
  } catch {
    return;
  }
}

/** The catalogue can ask Library to show copies. Only a release ticket can request online review. */
export type LibraryActivation = LauncherReleaseActivation | { kind: 'copies'; subjectId: string };

const copiesPrefix = `${launcherReleaseActivationScheme}://copies/v1/`;

export function libraryCopiesHref(id: string) {
  return subjectId.test(id) ? copiesPrefix + id : undefined;
}

export function parseLibraryActivation(href: string): LibraryActivation | undefined {
  if (!href.startsWith(copiesPrefix)) return parseLauncherReleaseActivation(href);
  const id = href.slice(copiesPrefix.length);
  if (libraryCopiesHref(id) === href) return { kind: 'copies', subjectId: id };
}
