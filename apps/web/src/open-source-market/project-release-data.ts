import type { KernelClient } from '@rezics/client';
import { isLauncherBuildPin } from '@rezics/launcher-contract';
import { keepSearch, subjectUrlForView, type SubjectHref } from '../subject/subject-href';

type PackageRoute = ReturnType<KernelClient['launcher']['packages']>;
type ReleaseRoute = ReturnType<PackageRoute['releases']>;
type ReleaseData = NonNullable<Awaited<ReturnType<ReleaseRoute['get']>>['data']>;
type NativeGameRelease = Extract<ReleaseData, { artifacts: unknown[] }>;
type Package = Pick<NonNullable<Awaited<ReturnType<PackageRoute['get']>>['data']>, 'id' | 'title' | 'publisher'>;

export type LauncherReleaseRef = Readonly<{ packageId: string; releaseId: string }>;

export function buildFragment(version: string, build: string) {
  return '#build?' + new URLSearchParams({ version, build });
}

export function isBuildFragment(hash: string) {
  if (!hash.startsWith('#build?') || hash.length > 2048) return false;
  const params = new URLSearchParams(hash.slice('#build?'.length));
  const version = params.get('version');
  const build = params.get('build');
  return (
    !!version &&
    [...version].length <= 128 &&
    !/[\u0000-\u001f\u007f]/u.test(version) &&
    isLauncherBuildPin(build) &&
    hash === buildFragment(version, build)
  );
}
export type ProjectReleaseData = Readonly<{ title: string; publisher: string; release: NativeGameRelease }>;
export const buildTargets = ['Windows x64', 'Windows arm64', 'Linux x64', 'Linux arm64'] as const;
export type BuildQuery = {
  launcherPackage?: string | undefined;
  launcherRelease?: string | undefined;
  after?: string | undefined;
  packagesAfter?: string | undefined;
  target?: string | undefined;
};
export type BuildResults =
  | { state: 'packages'; items: Package[]; next: string | null }
  | {
      state: 'releases';
      project: Package;
      items: { id: string; version: string; channel: 'test' | 'preview' | 'stable'; targets: string[] }[];
      next: string | null;
    }
  | { state: 'published'; data: ProjectReleaseData }
  | { state: 'unavailable' };

const packagePattern = /^[a-z0-9][a-z0-9-]{0,62}\.[a-z0-9][a-z0-9._-]{0,95}(?![\s\S])/u;
const releasePattern = /^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,127}(?![\s\S])/u;

export function launcherReleaseRef(packageId: unknown, releaseId: unknown): LauncherReleaseRef | undefined {
  if (
    typeof packageId === 'string' &&
    packagePattern.test(packageId) &&
    typeof releaseId === 'string' &&
    releasePattern.test(releaseId)
  ) {
    return { packageId, releaseId };
  }
}

export function validBuildCursor(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_.-]{1,4096}$/u.test(value);
}

export function parseBuildQuery(input: Record<string, unknown>): BuildQuery {
  const { launcherPackage, launcherRelease, packagesAfter, after, target } = input;
  if (
    (launcherPackage !== undefined && (typeof launcherPackage !== 'string' || !packagePattern.test(launcherPackage))) ||
    (launcherRelease !== undefined && !launcherReleaseRef(launcherPackage, launcherRelease)) ||
    (target !== undefined && !buildTargets.some((name) => name === target)) ||
    (!launcherPackage && (after !== undefined || target !== undefined)) ||
    [packagesAfter, after].some((value) => value !== undefined && !validBuildCursor(value))
  )
    throw new Error('Invalid build address');
  return { launcherPackage, launcherRelease, packagesAfter, after, target } as BuildQuery;
}

export function projectBuildsHref(subject: SubjectHref, query: BuildQuery = {}) {
  const values = new URLSearchParams({ builds: '1' });
  for (const [key, value] of Object.entries(parseBuildQuery(query))) if (value) values.set(key, value);
  return keepSearch(subjectUrlForView(subject, 'release'), values.toString());
}

export function projectReleaseHref(
  subject: SubjectHref,
  { packageId, releaseId }: LauncherReleaseRef,
  search = '',
  hash = '',
): string {
  const query = new URLSearchParams(search);
  query.set('launcherPackage', packageId);
  query.set('launcherRelease', releaseId);
  return keepSearch(subjectUrlForView(subject, 'release'), query.toString(), hash);
}

export async function readProjectBuilds(
  client: Pick<KernelClient, 'launcher'>,
  subjectId: string,
  { launcherPackage: packageId, launcherRelease: releaseId, packagesAfter, after }: BuildQuery,
  signal: AbortSignal,
): Promise<BuildResults> {
  const fetch = { signal, cache: 'no-store', redirect: 'manual' } as const;
  const unavailable = { state: 'unavailable' } as const;
  try {
    if (!packageId) {
      const found = await client.launcher.packages.get({
        query: { kind: 'native-game', subjectId, ...(packagesAfter ? { cursor: packagesAfter } : {}) },
        fetch,
      });
      if (found.status !== 200 || !found.data) return unavailable;
      return {
        state: 'packages',
        items: found.data.items
          .filter((pkg) => pkg.kind === 'native-game' && pkg.subjectId === subjectId)
          .map(({ id, title, publisher }) => ({ id, title, publisher })),
        next: found.data.nextCursor,
      };
    }
    const pkg = client.launcher.packages({ packageId });
    const project = await pkg.get({ fetch });
    if (
      project.status !== 200 ||
      project.data?.id !== packageId ||
      project.data.kind !== 'native-game' ||
      project.data.subjectId !== subjectId
    )
      return unavailable;
    const { id, title, publisher } = project.data;
    if (releaseId) {
      const exact = await pkg.releases({ releaseId }).get({ fetch });
      if (exact.status !== 404) {
        if (
          exact.status !== 200 ||
          !exact.data ||
          exact.data.packageId !== packageId ||
          exact.data.id !== releaseId ||
          !('artifacts' in exact.data) ||
          exact.data.compatibility.kind !== 'native-game'
        )
          return unavailable;
        return { state: 'published', data: { title, publisher, release: exact.data } };
      }
    }
    const page = await pkg.releases.get({ query: after ? { cursor: after } : {}, fetch });
    if (page.status !== 200 || !page.data) return unavailable;
    const items = page.data.items.flatMap((release) => {
      if (
        release.packageId !== packageId ||
        release.id === releaseId ||
        !('artifacts' in release) ||
        release.compatibility.kind !== 'native-game' ||
        !launcherReleaseRef(packageId, release.id)
      )
        return [];
      return [
        {
          id: release.id,
          version: release.version,
          channel: release.channel ?? ('stable' as const),
          targets: release.artifacts.map(
            ({ platform, arch }) => `${platform === 'win32' ? 'Windows' : 'Linux'} ${arch}`,
          ),
        },
      ];
    });
    return { state: 'releases', project: { id, title, publisher }, items, next: page.data.nextCursor };
  } catch {
    return unavailable;
  }
}
