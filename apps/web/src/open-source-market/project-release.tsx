import { pathManagerHref } from '../paths/address';
import { m } from '../paraglide/messages.js';
import { getLocale, isLocale } from '../paraglide/runtime.js';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useId, useSyncExternalStore } from 'react';
import { launcherBuildPin } from '@rezics/launcher-contract';
import { subjectHref } from '../subject/subject-href';
import { CopyLink } from '../media/copy-link';
import { Exposure } from '../kernel/exposure';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { useSession } from '../session/query';
import { useFeatureSlots } from '../shell/feature-slots';
import type { SubjectPurchaseContext } from '../features/pages/subject-slots';
import { buildChannel } from './release-choices';
import { LauncherHandoffButton } from './launcher-handoff-button';
import { projectReleaseHref, type ProjectReleaseData } from './project-release-data';

function downloadHref(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.hash) return url.href;
  } catch {
    // Refuse a malformed download address.
  }
}

function OptionalOffers({ context }: { context: SubjectPurchaseContext }) {
  const { state } = useSession();
  const { subjectPurchase } = useFeatureSlots();
  const Offers = subjectPurchase?.publicRegion;
  if (state !== 'signed-in' || !Offers) return null;
  return (
    <Exposure operation="offer.get">
      <section aria-label={m.launcher_download_offers()}>
        <Offers {...context} />
      </section>
    </Exposure>
  );
}

function subscribeBuildSelection(changed: () => void) {
  window.addEventListener('hashchange', changed);
  window.addEventListener('popstate', changed);
  return () => {
    window.removeEventListener('hashchange', changed);
    window.removeEventListener('popstate', changed);
  };
}

function ProjectDownloads({
  data,
  locale,
  subjectId,
}: {
  data: ProjectReleaseData;
  locale: string;
  subjectId: string;
}) {
  const o = { locale: isLocale(locale) ? locale : getLocale() };
  const hash = useSyncExternalStore(
    subscribeBuildSelection,
    () => window.location.hash,
    () => '',
  );
  const heading = useId();
  const explanation = useId();
  const { title, publisher, release } = data;
  const { repository, commit, license } = release.provenance;
  const source = downloadHref(`${repository}/commit/${commit}`);
  const size = new Intl.NumberFormat(o.locale, { style: 'unit', unit: 'byte', unitDisplay: 'long' });
  const page = projectReleaseHref(subjectHref({ id: subjectId, label: title }, locale), {
    packageId: release.packageId,
    releaseId: release.id,
  });
  const downloads = release.artifacts.flatMap((artifact) => {
    const href = downloadHref(artifact.url);
    if (!href) return [];
    const target = `${artifact.platform === 'win32' ? 'Windows' : 'Linux'} ${artifact.arch}`;
    const build = launcherBuildPin(artifact);
    const fragment = '#build?' + new URLSearchParams({ version: release.version, build });
    return [{ href, target: artifact.payload ? target + ' · ZIP' : target, artifact, build, fragment }];
  });
  const selection = downloads.find(({ fragment }) => fragment === hash);
  const changed = hash.startsWith('#build?') && !selection;

  return (
    <section aria-labelledby={heading} className="min-w-0 space-y-4 border-y py-4 wrap-anywhere">
      <div className="space-y-2">
        <h2 id={heading} className="text-lg font-semibold">
          {m.launcher_download_title({}, o)}
        </h2>
        <div className="flex flex-wrap items-center gap-x-3 text-sm">
          <ResourceIdentifier value={release.packageId} label={m.paths_package()} full />
          <ResourceIdentifier value={release.id} label={m.release_fidelity_title()} full />
        </div>
        <p className="text-sm">
          {buildChannel(release.channel)} · {release.version}
        </p>
        {release.changes && <p className="text-sm">{release.changes}</p>}
        <p id={explanation} className="text-sm text-muted-foreground">
          {m.launcher_download_guidance({ title, version: release.version }, o)}
        </p>
        <p className="text-sm">
          {publisher} · {m.launcher_download_license({ license }, o)}
          {source && (
            <>
              {' · '}
              <a href={source} rel="noreferrer" className="underline underline-offset-4">
                {m.launcher_download_source({}, o)}
              </a>
            </>
          )}
          {' · '}
          <a
            className="underline underline-offset-4"
            href={pathManagerHref(locale, { family: 'launcher-package', targetId: release.packageId })}
          >
            {m.paths_heading()}
          </a>
        </p>
      </div>
      {selection && (
        <p role="status" className="text-sm font-medium">
          {m.launcher_handoff_selected({ target: selection.target, version: release.version }, o)}
        </p>
      )}
      {changed ? (
        <p role="alert" className="text-sm">
          {m.launcher_handoff_changed({}, o)}{' '}
          <a className="underline underline-offset-4" href={page}>
            {m.launcher_download_title({}, o)}
          </a>
        </p>
      ) : (
        <LauncherHandoffButton
          {...(selection && { build: selection.build })}
          subjectId={subjectId}
          packageId={release.packageId}
          releaseId={release.id}
          version={release.version}
          locale={locale}
        />
      )}
      {downloads.length ? (
        <ul className="divide-y" aria-describedby={explanation}>
          {downloads.map(({ href, target, artifact }) => (
            <li
              key={`${artifact.platform}:${artifact.arch}`}
              className="flex min-w-0 flex-col items-start gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <a
                href={href}
                rel="noreferrer"
                className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
              >
                {m.launcher_download_for({ target }, o)}
              </a>
              <p className="text-sm text-muted-foreground">{size.format(artifact.size)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {m.launcher_download_unavailable({}, o)}
        </p>
      )}
      <details className="text-sm" key={hash} open={!!selection || changed}>
        <NativeDisclosureSummary className="ui-control cursor-pointer content-center underline underline-offset-4">
          {downloads.length ? m.launcher_handoff_computer({}, o) : m.release_fidelity_title({}, o)}
        </NativeDisclosureSummary>
        {downloads.length > 0 && <p className="py-2 text-muted-foreground">{m.launcher_handoff_transfer({}, o)}</p>}
        <dl className="space-y-3 py-2">
          <IdentifierDetail label={m.release_fidelity_title({}, o)} value={release.id} locale={locale} />
        </dl>
        {downloads.length > 0 && <h3 className="mt-2 font-medium">{m.launcher_handoff_verify({}, o)}</h3>}
        {downloads.map(({ target, artifact, fragment }) => (
          <div key={page + fragment} className="grid min-w-0 gap-2 border-b py-3 last:border-none">
            <dl>
              <IdentifierDetail label={target + ' · SHA-256'} value={artifact.sha256} locale={locale} />
              {artifact.payload && (
                <div className="space-y-1">
                  <a
                    href={downloadHref(artifact.payload.url)}
                    className="ui-control inline-flex items-center underline"
                    rel="noreferrer"
                  >
                    {target} · .index · {size.format(artifact.payload.size)}
                  </a>
                  <IdentifierDetail label=".index · SHA-256" value={artifact.payload.sha256} locale={locale} />
                </div>
              )}
            </dl>
            <CopyLink href={page + fragment} label={m.launcher_handoff_copy_build({ target }, o)} />
          </div>
        ))}
      </details>
    </section>
  );
}

export function ProjectRelease({ data, context }: { data: ProjectReleaseData; context: SubjectPurchaseContext }) {
  return (
    <>
      <ProjectDownloads data={data} locale={context.locale} subjectId={context.subjectId} />
      <OptionalOffers context={context} />
    </>
  );
}
