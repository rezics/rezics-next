import { ChoiceField } from '@rezics/ui/choice-field';
import { useRouter } from '@tanstack/react-router';
import { specialistPage, specialistTitle } from '../features/catalogue/specialist-layout';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { useAdmittedWindow } from '../search/use-admitted-page-trail';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import type { SubjectHref } from '../subject/subject-href';
import { ProjectRelease } from './project-release';
import {
  buildTargets,
  projectBuildsHref,
  validBuildCursor,
  type BuildQuery,
  type BuildResults,
} from './project-release-data';
import { ReleaseChoices } from './release-choices';

type BuildPage = {
  subject: SubjectHref;
  label: string;
  type: string;
  query: BuildQuery;
  results: BuildResults;
};

const link = 'ui-control inline-flex items-center text-sm text-primary underline underline-offset-4';

export function ProjectBuilds({ subject, label, type, query, results }: BuildPage) {
  const router = useRouter();
  const locale = getLocale();
  const packages = results.state === 'packages';
  const current = packages ? query.packagesAfter : query.after;
  const next = 'next' in results && validBuildCursor(results.next) ? results.next : null;
  const section = packages ? m.drive_packages() : m.feeds_releases();
  const href = (cursor?: string) =>
    projectBuildsHref(subject, packages ? { packagesAfter: cursor } : { ...query, after: cursor });
  const packagesHref = projectBuildsHref(subject, { packagesAfter: query.packagesAfter });
  const releases =
    results.state === 'releases'
      ? results.items.filter(({ targets }) => !query.target || targets.includes(query.target))
      : [];

  const empty = results.state === 'packages' ? !results.items.length : results.state === 'releases' && !releases.length;
  const { trail, pending, cycle } = useAdmittedWindow(
    JSON.stringify([subject.params.id, locale, query.launcherPackage, query.launcherRelease, query.target]),
    current,
    next,
    'next' in results ? 'ready' : 'pending',
    packages ? 'game-packages' : 'game-releases',
    empty ? (cursor) => void router.navigate({ href: href(cursor), replace: true, resetScroll: false }) : undefined,
  );
  return (
    <article className={specialistPage} aria-busy={pending}>
      <header className="space-y-2">
        <nav className="flex flex-wrap items-center gap-x-4">
          <a href={subject.href} className={link}>
            {label}
          </a>
          {query.launcherPackage && (
            <a href={packagesHref} className={link}>
              {m.drive_packages()}
            </a>
          )}
          {results.state === 'published' && (
            <a href={projectBuildsHref(subject, { ...query, launcherRelease: undefined })} className={link}>
              {m.feeds_releases()}
            </a>
          )}
        </nav>
        <h1 className={specialistTitle}>
          {results.state === 'releases'
            ? results.project.title
            : results.state === 'published'
              ? results.data.title
              : m.launcher_builds()}
        </h1>
      </header>
      {results.state === 'packages' &&
        (results.items.length ? (
          <ul className="divide-y border-y">
            {results.items.map(({ id, title, publisher }) => (
              <li key={id} className="flex flex-wrap items-center gap-x-4 py-2">
                <a className={link} href={projectBuildsHref(subject, { ...query, launcherPackage: id })}>
                  {title}
                </a>
                <span className="text-sm">{publisher}</span>
                <ResourceIdentifier label={m.paths_package()} value={id} full />
              </li>
            ))}
          </ul>
        ) : (
          <p role="status">
            {pending
              ? m.subject_relation_loading()
              : cycle
                ? m.launcher_download_unavailable()
                : next
                  ? m.public_read_sparse()
                  : m.launcher_builds_empty()}
          </p>
        ))}
      {results.state === 'unavailable' && (
        <div>
          <p role="status">{m.launcher_download_unavailable()}</p>
          <a className={link} href={projectBuildsHref(subject)}>
            {m.launcher_builds()}
          </a>
        </div>
      )}
      {results.state === 'published' && (
        <ProjectRelease data={results.data} context={{ subjectId: subject.params.id, subjectType: type, locale }} />
      )}
      {results.state === 'releases' && (
        <section className="space-y-4">
          <p className="flex flex-wrap items-center gap-x-2 text-sm">
            {results.project.publisher}
            <ResourceIdentifier label={m.paths_package()} value={results.project.id} full />
          </p>
          {query.launcherRelease && (
            <div>
              <p role="status" className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                {m.launcher_download_unavailable()}
                <ResourceIdentifier label={m.release_fidelity_title()} value={query.launcherRelease} full />
              </p>
              <h2 className="text-lg font-semibold">{m.launcher_download_alternatives()}</h2>
            </div>
          )}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <ChoiceField
              className="max-w-60"
              label={m.release_search_platform()}
              items={[
                { value: '', label: m.library_state_all() },
                ...buildTargets.map((value) => ({ value, label: value })),
              ]}
              value={query.target ?? ''}
              onValueChange={(target) =>
                void router.navigate({
                  href: projectBuildsHref(subject, { ...query, after: undefined, target: target || undefined }),
                })
              }
            />
            <p role="status" className="text-sm text-muted-foreground">
              {pending
                ? m.subject_relation_loading()
                : cycle
                  ? m.launcher_download_unavailable()
                  : m.launcher_builds_count({ matches: releases.length, count: results.items.length })}
            </p>
          </div>
          <ReleaseChoices
            items={releases.map((release) => ({
              ...release,
              href: projectBuildsHref(subject, { ...query, launcherRelease: release.id }),
            }))}
          />
        </section>
      )}
      {'next' in results && !pending && (
        <VisitedPageNavigation
          section={section}
          current={current}
          offered={cycle ? null : next}
          trail={trail}
          href={href}
          onMove={({ href }) => void router.navigate({ href })}
        />
      )}
    </article>
  );
}
