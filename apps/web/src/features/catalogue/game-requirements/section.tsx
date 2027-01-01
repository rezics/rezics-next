import { DeviceComparison } from './device';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useId, useState, type ReactNode } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { pickText } from '@rezics/composition';
import { m } from '../../../paraglide/messages.js';
import { quantityPresentation } from '../../../subject/quantity-presentation';
import { ReleaseStatementEvidence } from '../release-fidelity/reading/detail';
import { ReleasePartValue } from '../release-fidelity/reading/value';
import {
  gameRequirementsScope,
  readGameReleaseRequirements,
  type Platform,
  type RequirementDefinitions,
  type RequirementEdition,
  type RequirementSubject,
} from './read';

export type GameRequirementsCopy = {
  title: string;
  allPlatforms: string;
  emptyRelease: string;
  chooseEdition: string;
};

const byte = 'http://www.wikidata.org/entity/Q8799';
const units = [
  [1024n ** 4n, 'TiB'],
  [1000n ** 4n, 'TB'],
  [1024n ** 3n, 'GiB'],
  [1000n ** 3n, 'GB'],
  [1024n ** 2n, 'MiB'],
  [1000n ** 2n, 'MB'],
  [1024n, 'KiB'],
  [1000n, 'kB'],
] as const;

/** Show exact SI and IEC multiples in readable units and retain the byte quantity in evidence. */
function readableBytes(content: unknown, locale: string): string | undefined {
  const quantity = quantityPresentation(content, {}, locale);
  if (!quantity || (content as { unit: string }).unit !== byte) return;
  if (/^\+[1-9][0-9]*$/.test(quantity.numbers)) {
    const bytes = BigInt(quantity.numbers);
    const unit = units.find(([factor]) => bytes % factor === 0n);
    if (unit) return `${new Intl.NumberFormat(locale).format(bytes / unit[0])} ${unit[1]}`;
  }
  return `${quantity.numbers} B`;
}

function PlatformFilter({
  platforms,
  locale,
  allPlatforms,
  children,
}: {
  platforms: Platform[];
  locale: string;
  allPlatforms: string;
  children: (platform: string) => ReactNode;
}) {
  const id = useId();
  const [selected, setSelected] = useState('');
  const current = platforms.some((platform) => platform.id === selected) ? selected : '';
  return (
    <>
      {platforms.length > 1 ? (
        <div className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:items-center">
          <label htmlFor={id} className="text-sm font-medium">
            {m.game_reader_compare_platform_label({}, { locale: locale as never })}
          </label>
          <ChoiceField
            id={id}
            className="sm:w-fit"
            value={current}
            onValueChange={setSelected}
            items={[
              { value: '', label: allPlatforms },
              ...platforms.map(({ id, label, language }) => ({ value: id, label, lang: language ?? undefined })),
            ]}
          />
        </div>
      ) : null}
      {children(current)}
    </>
  );
}

export function GameReleaseRequirements({
  read,
  definitions,
  digest,
  locale,
  copy,
  showHeading = true,
}: {
  read: RequirementSubject;
  definitions: RequirementDefinitions;
  digest: string;
  locale: string;
  copy: GameRequirementsCopy;
  showHeading?: boolean;
}) {
  const heading = useId();
  if (gameRequirementsScope(definitions, read.subject.type) !== 'release') return null;
  const requirements = readGameReleaseRequirements(read, definitions, locale);
  const platforms = requirements.map(({ platform }) => platform);
  const evidenceRead = {
    release: definitions,
    public: { related: { ...read.related, [byte]: { type: 'skos:Concept', labels: { en: 'B' } } } },
  };
  const label = (property: string) => pickText(definitions.properties[property]?.labels ?? {}, locale);
  const o = { locale: locale as never };
  return (
    <section
      aria-labelledby={showHeading ? heading : undefined}
      aria-label={showHeading ? undefined : copy.title}
      className="min-w-0 space-y-4"
      data-slot="game-release-requirements"
    >
      {showHeading && (
        <h2 id={heading} className="text-xl font-semibold">
          {copy.title}
        </h2>
      )}
      {requirements.length === 0 ? <p>{copy.emptyRelease}</p> : null}
      <PlatformFilter
        key={platforms.map(({ id }) => id).join(' ')}
        platforms={platforms}
        locale={locale}
        allPlatforms={copy.allPlatforms}
      >
        {(platformId) =>
          requirements
            .filter(({ platform }) => !platformId || platform.id === platformId)
            .map(({ platform, tiers, tests }) => (
              <section key={platform.id} className="min-w-0 space-y-3 border-t border-border pt-4">
                <h3 className="break-words font-semibold" lang={platform.language ?? undefined}>
                  {platform.label}
                </h3>
                <DeviceComparison
                  key={[read.subject.id, read.subject.revision, digest, locale].join('/')}
                  statements={tests ?? []}
                  read={read}
                  definitions={definitions}
                  locale={locale}
                  digest={digest}
                />
                <div className="grid min-w-0 gap-3 md:grid-cols-2">
                  {tiers.map(({ property, statements }) => {
                    const title = label(property);
                    return (
                      <div key={property} className="min-w-0 space-y-2">
                        <h4 lang={title.lang ?? undefined} className="font-medium first-letter:uppercase">
                          {title.text}
                        </h4>
                        {statements.map((statement) => (
                          <div
                            key={statement.id}
                            className="min-w-0 space-y-3 border-t border-border pt-3 first-of-type:border-t-0 first-of-type:pt-0"
                          >
                            <dl className="grid min-w-0 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2 text-sm">
                              {statement.qualifiers.map((part, index) => {
                                const field = label(part.property.id);
                                if (
                                  !field.text ||
                                  !definitions.properties[property]?.qualifiers?.includes(part.property.id)
                                )
                                  return null;
                                const size =
                                  part.property.data_type === 'quantity' && part.value.type === 'value'
                                    ? readableBytes(part.value.content, locale)
                                    : undefined;
                                return (
                                  <div key={index} className="contents">
                                    <dt
                                      lang={field.lang ?? undefined}
                                      className="break-words text-muted-foreground first-letter:uppercase"
                                    >
                                      {field.text}
                                    </dt>
                                    <dd className="min-w-0 break-words">
                                      {size ?? <ReleasePartValue part={part} read={evidenceRead} locale={locale} />}
                                    </dd>
                                  </div>
                                );
                              })}
                            </dl>
                            {statement.rezics.release !== digest ? (
                              <p className="text-sm text-muted-foreground">{m.release_fidelity_historical({}, o)}</p>
                            ) : null}
                            <NativeDisclosure label={m.game_reader_evidence({}, o)}>
                              <ReleaseStatementEvidence statement={statement} read={evidenceRead} locale={locale} />
                            </NativeDisclosure>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
        }
      </PlatformFilter>
    </section>
  );
}

export function GameRequirementsEditions({
  editions,
  locale,
  copy,
  releaseHref,
}: {
  editions: RequirementEdition[];
  locale: string;
  copy: GameRequirementsCopy;
  releaseHref: (edition: RequirementEdition) => string;
}) {
  const platforms = [
    ...new Map(editions.flatMap((edition) => edition.platforms).map((entry) => [entry.id, entry])).values(),
  ];
  if (!editions.length) return <p>{m.game_reader_editions_empty({}, { locale: locale as never })}</p>;
  return (
    <>
      <p className="text-sm text-muted-foreground">{copy.chooseEdition}</p>
      <PlatformFilter platforms={platforms} locale={locale} allPlatforms={copy.allPlatforms}>
        {(platformId) => (
          <ul className="min-w-0 divide-y divide-border">
            {editions
              .filter(({ platforms }) => !platformId || platforms.some(({ id }) => id === platformId))
              .map((edition) => (
                <li key={edition.id} className="min-w-0 space-y-1 py-3">
                  <a
                    href={releaseHref(edition)}
                    lang={edition.language}
                    className="break-words font-medium text-primary underline underline-offset-4"
                  >
                    {edition.label}
                  </a>
                  {edition.platforms.length ? (
                    <ul className="flex min-w-0 flex-wrap gap-x-3 text-sm text-muted-foreground">
                      {edition.platforms.map((platform) => (
                        <li key={platform.id} lang={platform.language ?? undefined} className="break-words">
                          {platform.label}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
          </ul>
        )}
      </PlatformFilter>
    </>
  );
}
