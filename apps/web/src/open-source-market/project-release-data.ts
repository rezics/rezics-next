import type { KernelClient } from '@rezics/client';

type PackageRoute = ReturnType<KernelClient['launcher']['packages']>;
type ReleaseRoute = ReturnType<PackageRoute['releases']>;
type ReleaseData = NonNullable<Awaited<ReturnType<ReleaseRoute['get']>>['data']>;
type NativeGameRelease = Extract<ReleaseData, { artifacts: unknown[] }>;

export type LauncherReleaseRef = Readonly<{ packageId: string; releaseId: string }>;
export type ProjectReleaseData = Readonly<{ title: string; release: NativeGameRelease }>;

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

export async function readProjectRelease(
  client: Pick<KernelClient, 'launcher'>,
  subjectId: string,
  { packageId, releaseId }: LauncherReleaseRef,
): Promise<ProjectReleaseData | undefined> {
  const pkg = client.launcher.packages({ packageId });
  const fetch = { cache: 'no-store', redirect: 'error' } as const;
  try {
    const [project, exact] = await Promise.all([pkg.get({ fetch }), pkg.releases({ releaseId }).get({ fetch })]);
    if (
      project.data?.id !== packageId ||
      project.data.kind !== 'native-game' ||
      project.data.subjectId !== subjectId ||
      !exact.data ||
      exact.data.packageId !== packageId ||
      exact.data.id !== releaseId ||
      !('artifacts' in exact.data) ||
      exact.data.compatibility.kind !== 'native-game'
    ) {
      return;
    }
    return { title: project.data.title, release: exact.data };
  } catch {
    // The release reader still works when Launcher distribution cannot be reached.
  }
}
