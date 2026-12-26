import type { KernelClient } from '@rezics/client';
import { keepSearch, subjectUrlForView, type SubjectHref } from '../subject/subject-href';

type PackageRoute = ReturnType<KernelClient['launcher']['packages']>;
type ReleaseRoute = ReturnType<PackageRoute['releases']>;
type ReleaseData = NonNullable<Awaited<ReturnType<ReleaseRoute['get']>>['data']>;
type NativeGameRelease = Extract<ReleaseData, { artifacts: unknown[] }>;

export type LauncherReleaseRef = Readonly<{ packageId: string; releaseId: string }>;
export type ProjectReleaseData = Readonly<{ title: string; publisher: string; release: NativeGameRelease }>;
type ProjectReleaseSelection =
  | { state: 'published'; data: ProjectReleaseData }
  | { state: 'unavailable'; alternatives: { ref: LauncherReleaseRef; version: string }[] };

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

export async function readProjectRelease(
  client: Pick<KernelClient, 'launcher'>,
  subjectId: string,
  { packageId, releaseId }: LauncherReleaseRef,
  signal: AbortSignal,
): Promise<ProjectReleaseSelection | undefined> {
  const pkg = client.launcher.packages({ packageId });
  const fetch = { signal, cache: 'no-store', redirect: 'manual' } as const;
  try {
    const [project, exact] = await Promise.all([pkg.get({ fetch }), pkg.releases({ releaseId }).get({ fetch })]);
    if (
      project.status !== 200 ||
      project.data?.id !== packageId ||
      project.data.kind !== 'native-game' ||
      project.data.subjectId !== subjectId
    )
      return;
    if (exact.status === 404) {
      const published = await pkg.releases.get({ fetch });
      if (published.status !== 200) return;
      const alternatives = (published.data?.items ?? []).flatMap((release) => {
        if (release.packageId !== packageId || release.id === releaseId || release.compatibility.kind !== 'native-game')
          return [];
        const ref = launcherReleaseRef(release.packageId, release.id);
        return ref ? [{ ref, version: release.version }] : [];
      });
      return { state: 'unavailable', alternatives };
    }
    if (
      exact.status !== 200 ||
      !exact.data ||
      exact.data.packageId !== packageId ||
      exact.data.id !== releaseId ||
      !('artifacts' in exact.data) ||
      exact.data.compatibility.kind !== 'native-game'
    ) {
      return;
    }
    return {
      state: 'published',
      data: { title: project.data.title, publisher: project.data.publisher, release: exact.data },
    };
  } catch {
    // The release reader still works when Launcher distribution cannot be reached.
  }
}
