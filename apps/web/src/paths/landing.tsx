import { Link } from '@tanstack/react-router';
import { ReleaseChoices } from '../open-source-market/release-choices';
import { ROOT_NAMESPACE_ID } from '@rezics/operations/paths';
import { projectReleaseHref } from '../open-source-market/project-release-data';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { ResourceIdentifier } from '../resource-identifier';
import { subjectHref } from '../subject/subject-href';
import { useNameReturn } from './name-return';
import { pathHref } from './address';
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
  const nameReturn = useNameReturn('directory', data);
  const { binding } = data;
  const { target } = binding;
  const href = pathHref(locale, address.path, address.namespaceId);
  const pageHref = (next?: string) =>
    next ? href + (href.includes('?') ? '&' : '?') + new URLSearchParams({ after: next }) : href;
  const title =
    data.kind === 'namespace' ? data.title : data.kind === 'package' ? data.project.title : familyName(target.family);
  const root = binding.namespaceId === ROOT_NAMESPACE_ID && binding.primary ? binding.path : undefined;
  const subject =
    data.kind === 'package' && data.project.subjectId
      ? subjectHref({ id: data.project.subjectId, label: data.project.title }, locale)
      : null;
  return (
    <article {...nameReturn} className="mx-auto w-full min-w-0 max-w-3xl space-y-6 pb-12 wrap-anywhere">
      <header className="space-y-2">
        {data.kind !== 'plugin' && <p className="text-sm text-muted-foreground">{familyName(target.family)}</p>}
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <PageHeading>{title}</PageHeading>
          <Link
            to="/my/paths"
            preload={false}
            search={
              data.kind === 'namespace'
                ? { namespaceId: target.id }
                : { namespaceId: binding.namespaceId, family: target.family, targetId: target.id }
            }
            className={linkClass}
          >
            {data.kind === 'namespace' ? m.paths_heading() : m.people_names_heading()}
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <PathLink key={href} binding={binding} label={address.path} href={href} />
          <ResourceIdentifier
            label={familyName(target.family)}
            full={data.kind === 'plugin' || data.kind === 'package'}
            value={target.id}
          />
        </div>
        {data.kind === 'plugin' && (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            {m.paths_namespace()} {data.namespace && <bdi>{data.namespace}</bdi>}
            <ResourceIdentifier value={binding.namespaceId} label={m.paths_namespace()} />
          </p>
        )}
      </header>
      {data.kind === 'namespace' && (
        <section>
          <h2 className={headingClass}>{m.paths_names()}</h2>
          <ul key={href} className="divide-y">
            {data.bindings.items.map((item) => (
              <li key={item.path} className="min-w-0 py-2">
                <PathLink
                  row
                  binding={item}
                  compact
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
          <PageLinks
            section={m.paths_names()}
            viewer={data.viewer}
            after={after}
            next={data.bindings.next}
            href={pageHref}
          />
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
          <ReleaseChoices
            items={data.releases.map(({ id, version }) => ({
              id,
              version,
              href:
                subject && data.project.kind === 'native-game'
                  ? projectReleaseHref(subject, { packageId: target.id, releaseId: id })
                  : undefined,
            }))}
          />
          {!data.releases.length && <p role="status">{m.paths_no_matches()}</p>}
          <PageLinks section={m.feeds_releases()} viewer={data.viewer} after={after} next={data.next} href={pageHref} />
        </section>
      )}
    </article>
  );
}
