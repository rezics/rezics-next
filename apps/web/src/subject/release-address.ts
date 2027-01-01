import { notFound } from '@tanstack/react-router';
import { releaseSearch, releaseVisitFromHash } from '../features/catalogue/release-fidelity/navigation';
import { subjectVisitReturn } from '../features/pages/subject-visit-navigation';
import { candidateContext } from '../features/catalogue/candidate-context';
import { isBuildFragment, parseBuildQuery, type BuildQuery } from '../open-source-market/project-release-data';
import { getLocale } from '../paraglide/runtime';

export function subjectReleaseSearch(input: Record<string, unknown>) {
  try {
    const { builds, launcherPackage, launcherRelease, after, packagesAfter, target, ...reader } = input;
    const selected = releaseSearch(reader);
    const browse = builds === '1' || launcherRelease !== undefined;
    if (builds !== undefined && builds !== '1') throw notFound();
    if (!browse && [launcherPackage, after, packagesAfter, target].some((v) => v !== undefined)) throw notFound();
    if (
      browse &&
      (selected.context !== candidateContext || selected.realm || selected.reviewProperty || selected.candidate)
    )
      throw notFound();
    const launcher = browse
      ? parseBuildQuery({ launcherPackage, launcherRelease, after, packagesAfter, target })
      : undefined;
    const via = subjectVisitReturn(input.via, getLocale());
    if (input.via !== undefined && !via) throw notFound();
    return {
      ...selected,
      via,
      launcher,
    };
  } catch {
    throw notFound();
  }
}

/** A direct server request must pass its own checks even when the route has already parsed the address. */
export function canonicalReleaseInput(input: {
  id: string;
  slug: string;
  locale: string;
  search: string;
  hash: string;
  context: string;
  realm?: string;
  launcher?: BuildQuery;
}) {
  if (
    !input ||
    typeof input.id !== 'string' ||
    input.id.length > 128 ||
    typeof input.slug !== 'string' ||
    input.slug.length > 768 ||
    typeof input.locale !== 'string' ||
    typeof input.hash !== 'string' ||
    typeof input.search !== 'string' ||
    input.search.length > 32768
  )
    throw notFound();
  if (
    input.hash &&
    !(input.launcher?.launcherRelease && isBuildFragment(input.hash)) &&
    !releaseVisitFromHash(input.hash)
  )
    throw notFound();
  if (input.launcher !== undefined) {
    if (!input.launcher || typeof input.launcher !== 'object' || input.context !== candidateContext || input.realm)
      throw notFound();
    try {
      return { ...input, launcher: parseBuildQuery(input.launcher) };
    } catch {
      throw notFound();
    }
  }
  releaseSearch({ context: input.context, realm: input.realm });
  return input;
}
