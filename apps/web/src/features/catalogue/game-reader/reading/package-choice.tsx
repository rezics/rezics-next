import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { X } from 'lucide-react';
import { pickText } from '@rezics/composition';
import { catalogueDestinationUrl } from '@rezics/definitions/contract';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../../paraglide/messages.js';
import { languageName } from '../../../../subject/language';
import { subjectHref } from '../../../../subject/subject-href';
import { assetCodeLabel } from '../../asset-codes';
import type { GameSlot } from '../../game-content-visit';
import { gameTarget } from '../../game-profile';
import { loadPackageChoice } from '../actions';
import { packageRequirement, type GameDefinitions } from '../contents';
import type { PackageAddress } from '../package-choice';
import { gameVisit, useGameReturnFocus } from './navigation';

export function Sources({ urls, locale, title }: { urls: string[]; locale: string; title: string }) {
  return urls.map((href, index) => {
    const source = catalogueDestinationUrl(href);
    if (!source) return null;
    const number = urls.length > 1 ? index + 1 : '';
    return (
      <a
        key={href}
        href={source.href}
        aria-label={[m.subject_source({}, { locale: locale as never }), title, source.host, number]
          .filter(Boolean)
          .join(' · ')}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="ui-touch-target inline-flex min-h-9 min-w-0 flex-wrap items-center gap-x-1 text-sm text-destination underline-offset-4 hover:underline"
      >
        {m.subject_source({}, { locale: locale as never })} <bdi dir="ltr">{source.host}</bdi> {number}
      </a>
    );
  });
}

export function PackageChoice({
  address,
  compare,
  definitions,
  digest,
  locale,
  origin,
  realm,
  remove,
  returning,
  current,
}: {
  address: PackageAddress;
  compare: GameSlot | undefined;
  definitions: GameDefinitions;
  digest: string;
  locale: string;
  origin: string;
  realm?: string | undefined;
  remove: () => void;
  returning: boolean;
  current: () => boolean;
}) {
  const o = { locale: locale as never };
  const instance = useId();
  const query = useQuery({
    queryKey: ['game-package-choice', instance, address],
    queryFn: ({ signal }) => loadPackageChoice({ data: address, signal }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const data = query.isSuccess && !query.isFetching ? query.data : null;
  const choice =
    data && definitions.types[data.type]?.properties.includes(packageRequirement) && data.requirement.digest === digest
      ? data
      : null;
  const ref = useGameReturnFocus(!!choice && returning);
  const close = m.game_reader_package_remove({}, o);
  const heading = choice?.label.value;
  const unknown = m.asset_versions_missing({}, o);
  const required = m.game_reader_required_version({}, o);
  const fields =
    choice?.fields.flatMap(({ property, values }) => {
      const field = definitions.properties[property];
      if (field?.datatype !== 'string' || !definitions.types[choice.type]?.properties.includes(property)) return [];
      const label =
        property === 'schema:inLanguage'
          ? m.game_reader_compare_language_label({}, o)
          : property === 'rezics:versionLabel'
            ? m.game_reader_package_version({}, o)
            : pickText(field.labels, locale).text;
      const text = values.map(({ value }) =>
        property === 'schema:inLanguage'
          ? (languageName(value, locale) ?? value)
          : property === 'rezics:packageKind'
            ? assetCodeLabel(value, locale)
            : value,
      );
      const evidence = values.map(({ sources }, index) => ({ label: [label, text[index]].join(' · '), sources }));
      return [{ label, text: text.join(' · ') || unknown, evidence }];
    }) ?? [];
  const others = choice?.others.filter((item) => gameTarget(definitions, packageRequirement, item.type)) ?? [];
  const evidence = [
    { label: required, sources: choice?.requirement.sources ?? [] },
    ...fields.flatMap((field) => field.evidence),
    ...others.map((item) => ({ label: item.label.text, sources: item.sources })),
  ];
  return (
    <div className="min-w-0 py-2" data-slot="package-choice">
      <div className="flex items-start justify-between gap-2">
        {choice ? (
          <a
            ref={ref}
            className="ui-touch-target inline-flex min-h-10 items-center text-balance font-semibold text-destination underline underline-offset-4"
            lang={choice.label.language}
            href={gameVisit(
              subjectHref({ id: address.holder, label: choice.label.value }, locale).href,
              origin,
              locale,
              realm,
              { ...address, group: 'package', ...(compare ? { compare } : {}) },
            )}
          >
            {heading}
          </a>
        ) : query.isFetching ? (
          <p role="status">{m.candidate_loading({}, o)}</p>
        ) : (
          <div role="alert" className="space-y-2">
            <p>{m.game_reader_package_changed({}, o)}</p>
            <Button
              variant="outline"
              onClick={() => {
                if (current()) void query.refetch();
              }}
            >
              {m.guide_retry({}, o)}
            </Button>
          </div>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="min-w-11"
          onClick={remove}
          title={close}
          aria-label={[close, heading].filter(Boolean).join(' · ')}
        >
          <X aria-hidden />
        </Button>
      </div>
      {choice && (
        <>
          <dl className="mt-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-1.5">
            <dt>{required}</dt>
            <dd className="font-semibold">
              <bdi>{choice.requirement.versions.join(' · ') || m.game_reader_version_unspecified({}, o)}</bdi>
            </dd>
            {fields.map(({ label, text }) => (
              <div className="contents" key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd>
                  <bdi>{text}</bdi>
                </dd>
              </div>
            ))}
            {others.length > 0 && (
              <>
                <dt className="text-muted-foreground">{m.game_reader_package_also({}, o)}</dt>
                <dd>
                  {others.map(({ label, versions }, index) => (
                    <p key={index}>
                      <bdi lang={label.lang ?? undefined}>{label.text}</bdi> ·{' '}
                      <bdi>{versions.join(' · ') || m.game_reader_version_unspecified({}, o)}</bdi>
                    </p>
                  ))}
                </dd>
              </>
            )}
          </dl>
          {!choice.caughtUp && <p role="status">{m.game_reader_packages_partial({}, o)}</p>}
          <details className="mt-1">
            <NativeDisclosureSummary className="min-h-10">{m.release_fidelity_sources({}, o)}</NativeDisclosureSummary>
            <dl className="space-y-2">
              {evidence.map(({ label, sources }, index) => (
                <div key={index}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="flex flex-wrap gap-x-2">
                    {sources.length ? (
                      <Sources urls={sources} title={choice.label.value + ' · ' + label} locale={locale} />
                    ) : (
                      unknown
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        </>
      )}
    </div>
  );
}
