import { identityPeers } from '@rezics/ui/short-identifier';
import { ROOT_NAMESPACE_ID } from '@rezics/operations/paths';
import { projectReleaseHref } from '../open-source-market/project-release-data';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { ResourceIdentifier } from '../resource-identifier';
import { subjectHref } from '../subject/subject-href';
import { pathHref, pathManagerHref } from './address';
import type { resolvePath } from './server';
import { familyName, headingClass, linkClass, PageLinks, PathLink, TargetIdentity } from './shared';

type Landing = NonNullable<Awaited<ReturnType<typeof resolvePath>>>;
export function PathLanding({
  data,
  address,
  after,
}: {
  data: Landing;
  address: { path: string; namespaceId?: string };
  after: string | undefined;
}) {
  const locale = getLocale();
  const { binding } = data;
  const { target } = binding;
  const href = pathHref(locale, address.path, address.namespaceId);
  const pageHref = (next?: string) =>
    next ? href + (href.includes('?') ? '&' : '?') + new URLSearchParams({ after: next }) : href;
  const title =
    data.kind === 'namespace' ? data.title : data.kind === 'package' ? data.project.title : familyName(target.family);
  const root = binding.namespaceId === ROOT_NAMESPACE_ID && binding.primary ? binding.path : undefined;
  const versions =
    data.kind === 'package'
      ? identityPeers(
          data.releases,
          (release) => release.id,
          (release) => [release.version],
        )
      : undefined;
  const subject =
    data.kind === 'package' && data.project.subjectId
      ? subjectHref({ id: data.project.subjectId, label: data.project.title }, locale)
      : null;
  return (
    <article className="mx-auto w-full min-w-0 max-w-3xl space-y-6 pb-12 wrap-anywhere">
      <header className="space-y-2">
        {data.kind !== 'plugin' && <p className="text-sm text-muted-foreground">{familyName(target.family)}</p>}
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <PageHeading>{title}</PageHeading>
          <a
            href={pathManagerHref(
              locale,
              data.kind === 'namespace' ? { namespaceId: target.id } : { family: target.family, targetId: target.id },
            )}
            className={linkClass}
          >
            {m.paths_heading()}
          </a>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <PathLink label={address.path} href={href} />
          <ResourceIdentifier
            label={familyName(target.family)}
            full={data.kind === 'plugin' || data.kind === 'package'}
            value={target.id}
          />
        </div>
        {data.kind === 'plugin' && (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            {m.paths_namespace()}{' '}
            {data.namespace ? (
              <bdi>{data.namespace}</bdi>
            ) : (
              <ResourceIdentifier value={binding.namespaceId} label={m.paths_namespace()} />
            )}
          </p>
        )}
      </header>
      {data.kind === 'namespace' && (
        <section>
          <h2 className={headingClass}>{m.paths_names()}</h2>
          <ul className="divide-y">
            {data.bindings.items.map((item) => (
              <li key={item.path} className="min-w-0 py-2">
                <PathLink
                  label={item.path}
                  href={root ? pathHref(locale, root + '/' + item.path) : pathHref(locale, item.path, item.namespaceId)}
                />
                <TargetIdentity target={item.target} bindings={data.bindings.items} />
              </li>
            ))}
          </ul>
          {!data.bindings.items.length && (
            <p role="status" className="py-3 text-sm text-muted-foreground">
              {m.paths_no_matches()}
            </p>
          )}
          <PageLinks after={after} next={data.bindings.next} href={pageHref} />
        </section>
      )}
      {data.kind === 'package' && (
        <section className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {data.project.publisher} · {data.project.kind}
          </p>
          {data.project.summary && <p>{data.project.summary}</p>}
          {subject && (
            <a className={linkClass} href={subject.href}>
              {m.home_card_kind_subject()}
            </a>
          )}
          <h2 className={headingClass}>{m.feeds_releases()}</h2>
          <ul className="divide-y">
            {data.releases.map((release) => (
              <li key={release.id} className="flex flex-wrap items-center gap-3 py-2">
                {subject && data.project.kind === 'native-game' ? (
                  <a
                    className={linkClass}
                    href={projectReleaseHref(subject, { packageId: target.id, releaseId: release.id })}
                  >
                    {release.version}
                  </a>
                ) : (
                  <span>{release.version}</span>
                )}
                {versions?.has(release.id) && (
                  <ResourceIdentifier value={release.id} peers={versions.get(release.id)} />
                )}
              </li>
            ))}
          </ul>
          {!data.releases.length && <p role="status">{m.paths_no_matches()}</p>}
          <PageLinks after={after} next={data.next} href={pageHref} />
        </section>
      )}
    </article>
  );
}
