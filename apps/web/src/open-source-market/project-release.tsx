import { pathManagerHref } from '../paths/address';
import { m } from '../paraglide/messages.js';
import { getLocale, isLocale } from '../paraglide/runtime.js';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useId } from 'react';
import { Exposure } from '../kernel/exposure';
import { IdentifierDetail } from '../resource-identifier';
import { useSession } from '../session/query';
import { useFeatureSlots } from '../shell/feature-slots';
import type { SubjectPurchaseContext } from '../features/pages/subject-slots';
import { LauncherHandoffButton } from './launcher-handoff-button';
import type { ProjectReleaseData } from './project-release-data';
import { ReleaseChoices, type ReleaseChoice } from './release-choices';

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

function ProjectDownloads({
  data,
  alternatives,
  locale,
  subjectId,
}: {
  data: ProjectReleaseData | undefined;
  alternatives: readonly ReleaseChoice[];
  locale: string;
  subjectId: string;
}) {
  const o = { locale: isLocale(locale) ? locale : getLocale() };
  const heading = useId();
  const explanation = useId();
  if (!data) {
    return (
      <section aria-labelledby={heading} className="min-w-0 space-y-3 border-y py-4">
        <h2 id={heading} className="text-lg font-semibold">
          {m.launcher_download_title({}, o)}
        </h2>
        <p className="text-sm text-muted-foreground" role="status">
          {m.launcher_download_unavailable({}, o)}
        </p>
        {alternatives.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">{m.launcher_download_alternatives({}, o)}</h3>
            <ReleaseChoices items={alternatives} />
          </div>
        )}
      </section>
    );
  }
  const { title, publisher, release } = data;
  const { repository, commit, license } = release.provenance;
  const source = downloadHref(`${repository}/commit/${commit}`);
  const size = new Intl.NumberFormat(o.locale, { style: 'unit', unit: 'byte', unitDisplay: 'long' });
  const downloads = release.artifacts.flatMap((artifact) => {
    const href = downloadHref(artifact.url);
    if (!href) return [];
    const target = `${artifact.platform === 'win32' ? 'Windows' : 'Linux'} ${artifact.arch}`;
    return [{ href, target, artifact }];
  });

  return (
    <section aria-labelledby={heading} className="min-w-0 space-y-4 border-y py-4 wrap-anywhere">
      <div className="space-y-2">
        <h2 id={heading} className="text-lg font-semibold">
          {m.launcher_download_title({}, o)}
        </h2>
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
      <LauncherHandoffButton
        subjectId={subjectId}
        packageId={release.packageId}
        releaseId={release.id}
        version={release.version}
        locale={locale}
      />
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
      <details className="text-sm">
        <NativeDisclosureSummary className="ui-control cursor-pointer content-center underline underline-offset-4">
          {downloads.length ? m.launcher_handoff_verify({}, o) : m.release_fidelity_title({}, o)}
        </NativeDisclosureSummary>
        <dl className="space-y-3 py-2">
          <IdentifierDetail label={m.release_fidelity_title({}, o)} value={release.id} locale={locale} />
          {downloads.map(({ target, artifact }) => (
            <IdentifierDetail key={target} label={target + ' · SHA-256'} value={artifact.sha256} locale={locale} />
          ))}
        </dl>
      </details>
    </section>
  );
}

export function ProjectRelease({
  data,
  alternatives,
  context,
}: {
  data: ProjectReleaseData | undefined;
  alternatives: readonly ReleaseChoice[];
  context: SubjectPurchaseContext;
}) {
  return (
    <>
      <ProjectDownloads data={data} alternatives={alternatives} locale={context.locale} subjectId={context.subjectId} />
      <OptionalOffers context={context} />
    </>
  );
}
