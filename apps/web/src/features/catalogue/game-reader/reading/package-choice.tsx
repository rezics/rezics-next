import { useQueries } from '@tanstack/react-query';
import { useId } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { pickText } from '@rezics/composition';
import { catalogueDestinationUrl } from '@rezics/definitions/contract';
import { solvePackages } from '@rezics/distribution/solver';
import { identityPeers } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../../paraglide/messages.js';
import { languageName } from '../../../../subject/language';
import { subjectHref } from '../../../../subject/subject-href';
import { assetCodeLabel } from '../../asset-codes';
import type { GameItemAddress, GameSlot, PackageEvidence } from '../../game-content-visit';
import { gameTarget, gameUuid } from '../../game-profile';
import { loadPackageChoice } from '../actions';
import { packageRequirement, type GameDefinitions } from '../contents';
import type { PackageAddress } from '../package-choice';
import { gameVisit, useGameReturnFocus } from './navigation';
import { PrerequisiteLink, type Prerequisite } from './prerequisite';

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

type Choice = NonNullable<Awaited<ReturnType<typeof loadPackageChoice>>>;
type Fact = NonNullable<Choice['requirement']['fact']>;
type LanguageSources = Map<string, { title: string; fact: Fact }>;
type Props = {
  choices: GameSlot[];
  base: Pick<PackageAddress, 'id' | 'context'>;
  opened: PackageEvidence[];
  inspect: (entries: PackageEvidence[]) => void;
  version: string | undefined;
  definitions: GameDefinitions;
  digest: string;
  locale: string;
  origin: string;
  realm?: string | undefined;
  remove: (item: GameSlot) => void;
  returning: string | undefined;
  current: () => boolean;
};

type Row = {
  inspection?: PackageEvidence;
  target?: Prerequisite;
  label: string;
  text: string;
  fact: Fact | null;
  language?: string | undefined;
  lang?: string | undefined;
};

function rowsFor(choice: Choice, definitions: GameDefinitions, locale: string): Row[] {
  const o = { locale: locale as never };
  const fields = choice.fields.flatMap<Row>(({ property, values }) => {
    const field = definitions.properties[property];
    if (field?.datatype !== 'string' || !definitions.types[choice.type]?.properties.includes(property)) return [];
    const language = property === 'schema:inLanguage';
    const label = language
      ? m.game_reader_compare_language_label({}, o)
      : property === 'rezics:versionLabel'
        ? m.game_reader_package_version({}, o)
        : pickText(field.labels, locale).text;
    if (!values.length) return [{ label, text: m.asset_versions_missing({}, o), fact: null }];
    return values.map((fact) => {
      const name = language ? languageName(fact.value, locale) : undefined;
      return {
        label,
        fact,
        language: name ? fact.value : undefined,
        text: name ?? (property === 'rezics:packageKind' ? assetCodeLabel(fact.value, locale) : fact.value),
      };
    });
  });
  const others = choice.others.filter((item) => gameTarget(definitions, packageRequirement, item.type));
  return [
    {
      label: m.game_reader_required_version({}, o),
      text: choice.requirement.versions.join(' · ') || m.game_reader_version_unspecified({}, o),
      fact: choice.requirement.fact,
    },
    ...fields,
    ...others.map((fact) => ({
      label: m.game_reader_package_also({}, o),
      target: { id: fact.target, label: fact.label.text },
      text: fact.label.text + ' · ' + (fact.versions.join(' · ') || m.game_reader_version_unspecified({}, o)),
      fact,
      lang: fact.label.lang ?? undefined,
    })),
  ];
}

function versionReading(choice: Choice, packageId: string, version: string | undefined, locale: string) {
  const o = { locale: locale as never };
  const { versions, fact } = choice.requirement;
  if (choice.caughtUp && version && versions.length === 1 && cited(fact)) {
    const result = solvePackages({
      roots: [{ packageId, external: true, constraint: versions[0] }],
      external: [{ packageId, version }],
      candidates: [],
    });
    if (result.status === 'resolved') return m.game_reader_package_match({ version }, o);
    if (result.issues[0]?.code === 'version') return m.game_reader_package_mismatch({ version }, o);
  }
  return m.game_reader_package_uncertain({}, o);
}

function cited(fact: Fact | null): fact is Fact {
  return (
    !!fact &&
    !!fact.sources.length &&
    gameUuid.test(fact.statement) &&
    Number.isSafeInteger(fact.revision) &&
    fact.revision > 0
  );
}

export function PackageChoices(props: Props) {
  const { choices, base, definitions, locale, digest, opened } = props;
  const instance = useId();
  const queries = useQueries({
    queries: choices.map(({ holder, statement, cursor }) => {
      const address = { ...base, holder, statement, ...(cursor ? { cursor } : {}) };
      return {
        queryKey: ['game-package-choice', instance, address],
        queryFn: ({ signal }: { signal: AbortSignal }) => loadPackageChoice({ data: address, signal }),
        retry: false,
        gcTime: 0,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      };
    }),
  });
  // The list can keep several rows open, but a visit can restore only one exact occurrence.
  const evidence = opened.at(-1);
  const matched = new Set<PackageEvidence>();
  const columns = queries.map((query, index) => {
    const data = query.isSuccess && !query.isFetching ? query.data : null;
    const choice =
      data &&
      definitions.types[data.type]?.properties.includes(packageRequirement) &&
      data.requirement.digest === digest
        ? data
        : null;
    const item = choices[index]!;
    const rows = choice ? rowsFor(choice, definitions, locale) : [];
    const requested = new Map(
      opened.filter((entry) => entry.holder === item.holder).map((entry) => [entry.statement, entry]),
    );
    const languages: LanguageSources = new Map();
    for (const row of rows) {
      const { fact, language, target } = row;
      if (!fact) continue;
      if (choice?.caughtUp && language && cited(fact) && !languages.has(language)) {
        languages.set(language, { fact, title: choice.label.value });
      }
      const entry = requested.get(fact.statement);
      if (
        entry &&
        !matched.has(entry) &&
        fact.revision === entry.revision &&
        (entry.target ? target?.id === entry.target : cited(fact))
      ) {
        row.inspection = entry;
        matched.add(entry);
      }
    }
    const active = evidence && rows.find((row) => row.inspection === evidence);
    return { item, choice, rows, active, query, languages };
  });
  const peers = identityPeers(
    columns.flatMap(({ rows }) => rows.flatMap((row) => (row.target ? [row.target] : []))),
    (target) => target.id,
    (target) => [target.label],
  );
  const confirmed = opened.findLast((entry) => matched.has(entry));
  const retained = opened.filter(
    (entry) =>
      matched.has(entry) || columns.some(({ item, query }) => item.holder === entry.holder && query.isFetching),
  );
  return (
    <div className="grid min-w-0 gap-x-6 divide-y divide-border border-t border-border @xl:grid-cols-[repeat(auto-fit,minmax(17rem,1fr))] @xl:divide-y-0">
      {columns.map(({ item, choice, rows, active, query }) => {
        const peer = columns.find((column) => column.item !== item);
        return (
          <PackageChoice
            key={item.holder + item.statement}
            {...props}
            opened={retained}
            evidence={evidence}
            item={item}
            choice={choice}
            rows={rows}
            peers={peers}
            active={active}
            languages={choice?.caughtUp ? peer?.languages : undefined}
            pending={query.isFetching}
            retry={() => void query.refetch()}
            confirmed={confirmed}
            compare={peer?.item}
          />
        );
      })}
    </div>
  );
}

function PackageChoice({
  item,
  choice,
  rows,
  peers,
  active,
  pending,
  retry,
  compare,
  confirmed,
  languages,
  base,
  version,
  evidence,
  opened,
  inspect,
  locale,
  origin,
  realm,
  remove,
  returning,
  current,
}: Props & {
  item: GameSlot;
  choice: Choice | null;
  rows: Row[];
  peers: ReturnType<typeof identityPeers>;
  active: Row | undefined;
  evidence: PackageEvidence | undefined;
  languages: LanguageSources | undefined;
  pending: boolean;
  retry: () => void;
  confirmed: PackageEvidence | undefined;
  compare: GameSlot | undefined;
}) {
  const o = { locale: locale as never };
  const lost = evidence?.holder === item.holder && !active && !pending;
  const ref = useGameReturnFocus(!!choice && returning === item.holder && !evidence);
  const control = useGameReturnFocus<HTMLButtonElement>(!!active && !!returning && !evidence?.target);
  const dependency = useGameReturnFocus(!!active && !!returning && !!evidence?.target);
  const unavailable = useGameReturnFocus<HTMLParagraphElement>(!!returning && lost);
  const close = m.game_reader_package_remove({}, o);
  const heading = choice?.label.value;
  const address: GameItemAddress = {
    group: 'package',
    holder: item.holder,
    statement: item.statement,
    ...(item.cursor ? { cursor: item.cursor } : {}),
    ...(compare ? { compare } : {}),
  };
  return (
    <div className="min-w-0 py-2" data-slot="package-choice">
      <div className="flex items-start justify-between gap-2">
        {choice ? (
          <a
            ref={ref}
            className="ui-touch-target inline-flex min-h-10 items-center text-balance font-semibold text-destination underline underline-offset-4"
            lang={choice.label.language}
            href={gameVisit(
              subjectHref({ id: item.holder, label: choice.label.value }, locale).href,
              origin,
              locale,
              realm,
              confirmed ? { ...address, evidence: confirmed } : address,
            )}
          >
            {heading}
          </a>
        ) : pending ? (
          <p role="status">{m.candidate_loading({}, o)}</p>
        ) : (
          <div role="alert" className="space-y-2">
            <p>{m.game_reader_package_changed({}, o)}</p>
            <Button
              variant="outline"
              onClick={() => {
                if (current()) retry();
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
          onClick={() => remove(item)}
          title={close}
          aria-label={[close, heading].filter(Boolean).join(' · ')}
        >
          <X aria-hidden />
        </Button>
      </div>
      {lost && (
        <p role="status" tabIndex={-1} ref={unavailable} className="py-2">
          {evidence?.target
            ? m.game_reader_package_prerequisite_changed({}, o)
            : m.game_reader_package_withdrawn({}, o)}
        </p>
      )}
      {choice && (
        <>
          <p className="mt-1 font-medium">{versionReading(choice, base.id, version, locale)}</p>
          <dl className="mt-2">
            {rows.map((row, index) => {
              const { label, text, fact } = row;
              const expanded = !!row.inspection && cited(fact);
              const shared = expanded && row.language ? languages?.get(row.language) : undefined;
              const title = [choice.label.value, label, text].join(' · ');
              return (
                <div
                  key={fact?.statement ?? label}
                  className={row.target ? 'pt-1' : 'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-3'}
                >
                  <dt className="py-1 text-muted-foreground">{label}</dt>
                  <dd className={row.target ? 'grid min-w-0' : index === 0 ? 'font-semibold' : ''}>
                    {row.target && fact && (
                      <PrerequisiteLink
                        ref={row === active ? dependency : undefined}
                        target={row.target}
                        peers={peers.get(row.target.id)}
                        address={{
                          ...address,
                          evidence: {
                            holder: item.holder,
                            statement: fact.statement,
                            revision: fact.revision,
                            target: row.target.id,
                          },
                        }}
                        origin={origin}
                        locale={locale}
                        realm={realm}
                        text={text}
                        lang={row.lang}
                        current={current}
                      />
                    )}
                    {cited(fact) ? (
                      <Button
                        ref={row === active ? control : undefined}
                        variant="link"
                        className={
                          row.target
                            ? 'h-auto min-h-10 w-full justify-between rounded-md px-0'
                            : 'h-auto min-h-9 w-full justify-between rounded-md px-0 text-start font-[inherit] whitespace-normal'
                        }
                        aria-label={title + ' · ' + m.release_fidelity_sources({}, o)}
                        aria-expanded={expanded}
                        onClick={() =>
                          inspect(
                            expanded
                              ? opened.filter((entry) => entry !== row.inspection)
                              : [
                                  ...opened,
                                  { holder: item.holder, statement: fact.statement, revision: fact.revision },
                                ],
                          )
                        }
                      >
                        {row.target ? m.release_fidelity_sources({}, o) : <bdi lang={row.lang}>{text}</bdi>}
                        <ChevronDown aria-hidden className={expanded ? 'rotate-180' : ''} />
                      </Button>
                    ) : row.target ? null : (
                      <bdi lang={row.lang}>{text}</bdi>
                    )}
                  </dd>
                  {expanded && fact && (
                    <dd className="col-span-2 mb-2 border-s-2 border-border ps-3">
                      <div className="flex flex-wrap items-center gap-x-2">
                        {row.language && (
                          <bdi dir="ltr" className="text-muted-foreground">
                            {row.language}
                          </bdi>
                        )}
                        <Sources urls={fact.sources} title={title} locale={locale} />
                      </div>
                      {shared && (
                        <>
                          <p>
                            {m.game_reader_package_shared({}, o)} <bdi>{shared.title}</bdi>
                          </p>
                          <Sources
                            urls={shared.fact.sources}
                            title={[shared.title, label, text].join(' · ')}
                            locale={locale}
                          />
                        </>
                      )}
                    </dd>
                  )}
                </div>
              );
            })}
          </dl>
          {choice.unavailable && !(lost && evidence?.target) && (
            <p role="status" className="py-2 text-muted-foreground">
              {m.game_reader_package_prerequisite_missing({}, o)}
            </p>
          )}
          {!choice.caughtUp && <p role="status">{m.game_reader_packages_partial({}, o)}</p>}
        </>
      )}
    </div>
  );
}
