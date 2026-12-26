import { IdentifierDetail } from '../../../resource-identifier';
import type { SubjectRead } from '@rezics/client';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { FactRow, FactRows, FactValue } from '../../pages/fact-rows';
import { ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
import { pickText } from '@rezics/composition';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { m } from '../../../paraglide/messages.js';
import { languageName } from '../../../subject/language';
import { subjectHref } from '../../../subject/subject-href';
import { CatalogueFileProfileEntry } from '../catalogue-file-profile/entry';
import { CatalogueFileSources } from '../catalogue-file-sources';
import { subjectCatalogueTagDefinitions } from '../../pages/subject-catalogue-metadata/index';
import { subjectPageRealm } from '../../pages/subject-page-summary';
import { fileScalarFields, quantityDisplay } from '../catalogue-file-profile/model';
import {
  catalogueFileCorrectionReturnHref,
  type CatalogueFileCorrectionOrigin,
} from '../catalogue-file-profile/origin';
import { CandidateValue } from '../../pages/data';
import { ProfileBoundNotes, ProfileSourceList } from '../music-reader-view';
import type { SubjectPageData } from '../../pages/subject';
import { boundedProfileRelations, profileRelationPages } from '../../pages/views';
import { PlainLink, type PageLink } from '../../pages/shared';
import {
  catalogueFileDestinationHref,
  catalogueFileSourceId,
  catalogueFileSourceReturnHref,
  fileEvidenceAt,
  fileEvidenceFragment,
  fileReaderRealm,
  fileReaderSlug,
  type FileEvidenceReturn,
} from './navigation';
import { SpoilerBlur } from '../../pages/values';
import { spoilerLevel } from '../../pages/shared';
import {
  catalogueFileReaderCandidate,
  catalogueFileReaderVisit,
  exactFileItem,
  type CatalogueFileAssociation,
  type CatalogueFileFact,
  type CatalogueFileReaderVisit,
} from './model';
import { useCatalogueFileReading } from './reading/current';

const readerLinkClass = cn(buttonVariants({ variant: 'link' }), 'ui-control justify-start text-start', 'underline');
const inspectClass = buttonVariants({
  variant: 'ghost',
  size: 'sm',
  className:
    'ui-control-sm w-fit max-w-full text-start whitespace-normal text-muted-foreground underline-offset-4 hover:underline',
});
const readerControlClass = cn(buttonVariants({ variant: 'outline' }), 'ui-control justify-start text-start');

type Statement = SubjectRead['subject']['statements'][string][number];
type FilePart = Statement | Statement['qualifiers'][number];
type Evidence = {
  key: string;
  kind: 'assertion' | 'association';
  group: string;
  part?: string | undefined;
  property: string;
  label: { text: string; lang: string | null };
  statement: Statement;
  association?: CatalogueFileAssociation | undefined;
};

function options(locale: string) {
  return { locale: locale as never };
}

function factGroupTitle(id: keyof CatalogueFileReaderVisit['groups'], locale: string) {
  const o = options(locale);
  if (id === 'identifiers') return m.catalogue_file_identifiers({}, o);
  if (id === 'technical') return m.catalogue_file_technical({}, o);
  if (id === 'language') return m.catalogue_file_language({}, o);
  if (id === 'group') return m.catalogue_file_group({}, o);
  if (id === 'credits') return m.catalogue_file_creator_credits({}, o);
  return m.facts_title({}, o);
}

const Navigation = createContext<{
  href?: string | undefined;
  spoiler: number;
  trigger?: (key: string, element: HTMLButtonElement | null) => void;
}>({ spoiler: 0 });

function receipt(
  visit: CatalogueFileReaderVisit,
  selection: { key: string; group: string; kind: 'assertion' | 'association' },
  href?: string,
): FileEvidenceReturn {
  const realm = fileReaderRealm(href, visit.public.subject.id, visit.locale);
  return {
    source: visit.public.subject.id,
    slug:
      fileReaderSlug(href, visit.public.subject.id, visit.locale) ??
      encodeURIComponent(
        subjectHref(
          { id: visit.public.subject.id, label: pickText(visit.public.subject.labels, visit.locale).text },
          visit.locale,
        ).params.slug,
      ),
    context: visit.public.subject.context,
    definition: visit.digest ?? '',
    ...(realm ? { realm } : {}),
    ...selection,
    part: 'part' in selection && typeof selection.part === 'string' ? selection.part : 'value',
  };
}

/** Observe the current public reading; the profile receiver still owns native admission and advice. */
function correctionOrigin(
  visit: CatalogueFileReaderVisit,
  currentHref: string | undefined,
  evidence: Evidence | undefined,
  readerSpoiler: number,
): CatalogueFileCorrectionOrigin {
  const subject = visit.public.subject;
  const definition = visit.digest ?? '';
  const current = catalogueFileCorrectionReturnHref(currentHref, visit.locale, subject.id, subject.context, definition);
  const realm = fileReaderRealm(current, subject.id, visit.locale);
  const disclosed =
    evidence &&
    spoilerLevel(evidence.statement) <= readerSpoiler &&
    evidence.statement.rezics.release === definition &&
    !evidence.association?.historical &&
    (!evidence.association || evidence.association.readability === 'readable');
  const exactReceipt = disclosed ? fileEvidenceFragment(receipt(visit, evidence, current)) : undefined;
  // A missing address or an unrepresentable receipt reaches the installed invalid/restart state.
  // Never silently turn a selected correction into a legacy Global visit.
  const returnHref =
    current && (!disclosed || exactReceipt)
      ? `${current.split('#')[0]}${exactReceipt ?? '#catalogue-file-reader'}`
      : '';
  const selection =
    disclosed &&
    evidence.kind === 'assertion' &&
    (!evidence.part || evidence.part === 'value') &&
    visit.release &&
    fileScalarFields(visit.release, subject.type).includes(evidence.property)
      ? { property: evidence.property, statement: evidence.statement.id, holder: subject.id }
      : undefined;
  return {
    subject: subject.id,
    type: subject.type,
    context: subject.context,
    definition,
    ...(realm ? { realm } : {}),
    returnHref,
    ...(selection ? { selection } : {}),
  };
}

function EvidenceGate({ statement, locale, children }: { statement: Statement; locale: string; children: ReactNode }) {
  const navigation = useContext(Navigation);
  return spoilerLevel(statement) > navigation.spoiler ? (
    <SpoilerBlur
      resetKey={navigation.spoiler}
      label={m.subject_spoiler_show({}, options(locale))}
      hideLabel={m.subject_spoiler_hide({}, options(locale))}
      defer
    >
      {children}
    </SpoilerBlur>
  ) : (
    children
  );
}

function assertionKey(visit: CatalogueFileReaderVisit, property: string, statement: Statement) {
  return JSON.stringify([
    'assertion',
    visit.public.subject.id,
    property,
    statement.id,
    statement.rezics.release,
    statement.rezics.revision,
  ]);
}

function associationKey(visit: CatalogueFileReaderVisit, association: CatalogueFileAssociation) {
  return JSON.stringify([
    'association',
    visit.public.subject.id,
    association.direction,
    association.property,
    association.statement.id,
    association.key,
    association.statement.rezics.release,
    association.statement.rezics.revision,
  ]);
}

function propertyLabel(visit: CatalogueFileReaderVisit, property: string) {
  const label = pickText(visit.release?.properties[property]?.labels ?? {}, visit.locale);
  return { text: label.text || m.candidate_value_unavailable({}, options(visit.locale)), lang: label.lang };
}

function qualifierGroups(qualifiers: readonly FilePart[]) {
  const groups = new Map<string, FilePart[]>();
  for (const part of qualifiers) {
    const group = groups.get(part.property.id) ?? [];
    group.push(part);
    groups.set(part.property.id, group);
  }
  return [...groups];
}

function FileValue({
  part,
  publicRead,
  locale,
  link,
  visit,
  selection,
  historical = false,
  partKey = 'value',
}: {
  part: FilePart;
  visit: CatalogueFileReaderVisit;
  selection: { key: string; group: string; kind: 'assertion' | 'association' };
  historical?: boolean;
  partKey?: string;
  publicRead: SubjectRead;
  locale: string;
  link: PageLink;
}) {
  const o = options(locale);
  const navigation = useContext(Navigation);
  const content = part.value.type === 'value' ? part.value.content : undefined;
  if (part.property.data_type === 'wikibase-item' && typeof content === 'string') {
    const item = exactFileItem(part, publicRead.related);
    if (!item) return <span>{m.candidate_value_unavailable({}, o)}</span>;
    const picked = pickText(item.labels, locale);
    const label = picked.text || m.subject_value_unlabelled({}, o);
    const href =
      !historical && picked.text
        ? catalogueFileDestinationHref(
            subjectHref({ id: item.id, label }, locale).href,
            publicRead.subject.id,
            locale,
            { ...receipt(visit, selection, navigation.href), part: partKey },
          )
        : undefined;
    if (!href) return <span lang={picked.lang ?? undefined}>{label}</span>;
    const Link = link;
    return (
      <Link className={readerLinkClass} href={href} {...(picked.lang ? { lang: picked.lang } : {})}>
        {label}
      </Link>
    );
  }
  if (part.property.data_type === 'quantity') {
    const quantity = quantityDisplay(part, publicRead.related, locale);
    if (quantity)
      return (
        <bdi>
          {quantity.amount}
          {quantity.unit && ` ${quantity.unit}`}
        </bdi>
      );
  }
  if (part.property.id === 'schema:inLanguage' && typeof content === 'string') {
    const name = languageName(content, locale);
    if (name !== undefined)
      return (
        <span>
          {name} <span className="text-muted-foreground">({content})</span>
        </span>
      );
    return <span data-raw={content}>{content}</span>;
  }
  return <CandidateValue snak={part} related={publicRead.related} locale={locale} link={link} />;
}

function FileFactRow({
  fact,
  visit,
  link,
  group,
  heading,
  reading,
}: {
  fact: CatalogueFileFact;
  visit: CatalogueFileReaderVisit;
  link: PageLink;
  group: keyof CatalogueFileReaderVisit['groups'];
  heading: () => HTMLElement | undefined;
  reading: ReturnType<typeof useCatalogueFileReading>;
}) {
  const o = options(visit.locale);
  const navigation = useContext(Navigation);
  return (
    <FactRow
      data-property={fact.property}
      labelLang={fact.label.lang ?? undefined}
      label={fact.label.text || m.candidate_value_unavailable({}, o)}
    >
      <FactValue>
        <ol className="min-w-0 space-y-3">
          {fact.statements.map((statement) => (
            <li key={statement.id} className="min-w-0" data-evidence-kind="assertion">
              <EvidenceGate
                key={assertionKey(visit, fact.property, statement)}
                statement={statement}
                locale={visit.locale}
              >
                <div className="grid min-w-0 items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <div className="min-w-0 break-words [overflow-wrap:anywhere]">
                    <FileValue
                      part={statement}
                      publicRead={visit.public}
                      locale={visit.locale}
                      link={link}
                      visit={visit}
                      selection={{ key: assertionKey(visit, fact.property, statement), group, kind: 'assertion' }}
                      historical={statement.rezics.release !== visit.digest}
                    />
                  </div>
                  <button
                    type="button"
                    className={inspectClass}
                    data-inspection-trigger
                    data-inspection-kind="assertion"
                    ref={(element) => navigation.trigger?.(assertionKey(visit, fact.property, statement), element)}
                    aria-controls={
                      reading.selection?.key === assertionKey(visit, fact.property, statement)
                        ? 'catalogue-file-inspection'
                        : undefined
                    }
                    aria-expanded={reading.selection?.key === assertionKey(visit, fact.property, statement)}
                    onClick={(event) =>
                      reading.select(
                        { key: assertionKey(visit, fact.property, statement), group, kind: 'assertion' },
                        event.currentTarget,
                        heading(),
                        event.detail === 0,
                      )
                    }
                  >
                    {m.catalogue_file_inspect_assertion({}, o)}
                  </button>
                </div>
              </EvidenceGate>
            </li>
          ))}
        </ol>
      </FactValue>
    </FactRow>
  );
}

function AssociationList({
  visit,
  link,
  reading,
  heading,
}: {
  visit: CatalogueFileReaderVisit;
  link: PageLink;
  reading: ReturnType<typeof useCatalogueFileReading>;
  heading: (element: HTMLElement | null) => void;
}) {
  const Link = link;
  const navigation = useContext(Navigation);
  const o = options(visit.locale);
  const current = pickText(visit.public.subject.labels, visit.locale);
  const currentTitle = current.text || m.subject_value_unlabelled({}, o);
  return (
    <section className="min-w-0 space-y-3" data-slot="catalogue-file-reader-associations">
      <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold ">
        {m.catalogue_file_related({}, o)}
      </h2>
      {!visit.associations.length && <p>{m.catalogue_file_empty({}, o)}</p>}
      <ul className="min-w-0 divide-y divide-border/70">
        {visit.associations.map((association) => {
          const related = association.direction === 'forward' ? association.target : association.source;
          const destination = subjectHref({ id: related.id, label: related.label }, visit.locale).href;
          const href = catalogueFileDestinationHref(
            destination,
            visit.public.subject.id,
            visit.locale,
            receipt(
              visit,
              { key: associationKey(visit, association), group: 'associations', kind: 'association' },
              navigation.href,
            ),
          );
          const readable = association.readability === 'readable' && !!related.label && !association.historical && href;
          const concealed =
            association.kind === 'episode'
              ? m.catalogue_file_episode_concealed({}, o)
              : m.candidate_value_unavailable({}, o);
          const relatedLabel =
            association.readability === 'concealed' ? concealed : related.label || m.candidate_value_unavailable({}, o);
          const sourceLabel = association.direction === 'forward' ? currentTitle : relatedLabel;
          const targetLabel = association.direction === 'forward' ? relatedLabel : currentTitle;
          const relationLabel = association.label.text || m.candidate_value_unavailable({}, o);
          const kindLabel =
            association.kind === 'episode'
              ? m.catalogue_file_episode({}, o)
              : association.kind === 'release'
                ? m.catalogue_file_release({}, o)
                : association.kind === 'group'
                  ? m.catalogue_file_group({}, o)
                  : m.catalogue_file_title({}, o);
          return (
            <li key={association.key} data-evidence-kind="association">
              <EvidenceGate
                key={associationKey(visit, association)}
                statement={association.statement}
                locale={visit.locale}
              >
                <div className="grid min-w-0 gap-2 py-3 text-sm md:grid-cols-[minmax(0,1fr)_minmax(12rem,auto)] md:items-start">
                  <div className="min-w-0 space-y-2">
                    <p className="text-sm text-muted-foreground">{kindLabel}</p>
                    <p
                      className="min-w-0 break-words [overflow-wrap:anywhere]"
                      aria-label={`${sourceLabel} ${relationLabel} ${targetLabel}`}
                      data-direction={association.direction}
                    >
                      <span
                        lang={
                          association.direction === 'forward'
                            ? (current.lang ?? undefined)
                            : association.readability === 'concealed'
                              ? undefined
                              : association.source.lang
                        }
                      >
                        {sourceLabel}
                      </span>{' '}
                      <span lang={association.label.lang ?? undefined} className="text-muted-foreground">
                        {relationLabel}
                      </span>{' '}
                      <span
                        lang={
                          association.direction === 'inverse'
                            ? (current.lang ?? undefined)
                            : association.readability === 'concealed'
                              ? undefined
                              : association.target.lang
                        }
                      >
                        {targetLabel}
                      </span>
                    </p>
                    {association.historical && (
                      <p className="text-sm text-muted-foreground">{m.release_fidelity_historical({}, o)}</p>
                    )}
                    {association.readability === 'concealed' ? (
                      <p>{concealed}</p>
                    ) : association.readability === 'unreadable' ? (
                      <p>{m.release_fidelity_work_unreadable({}, o)}</p>
                    ) : null}
                  </div>
                  <div className="flex min-w-0 flex-col gap-2 md:items-stretch">
                    {readable && href ? (
                      <Link
                        className={`${readerLinkClass} w-full justify-start md:w-auto`}
                        href={href}
                        lang={related.lang ?? undefined}
                      >
                        {related.label || m.subject_value_unlabelled({}, o)}
                      </Link>
                    ) : null}
                    <button
                      type="button"
                      className={inspectClass}
                      data-inspection-trigger
                      data-inspection-kind="association"
                      ref={(element) => navigation.trigger?.(associationKey(visit, association), element)}
                      aria-controls={
                        reading.selection?.key === associationKey(visit, association)
                          ? 'catalogue-file-inspection'
                          : undefined
                      }
                      aria-expanded={reading.selection?.key === associationKey(visit, association)}
                      onClick={(event) =>
                        reading.select(
                          {
                            key: associationKey(visit, association),
                            group: 'associations',
                            kind: 'association',
                          },
                          event.currentTarget,
                          undefined,
                          event.detail === 0,
                        )
                      }
                    >
                      {m.catalogue_file_inspect_association({}, o)}
                    </button>
                  </div>
                </div>
              </EvidenceGate>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function selectedEvidence(
  visit: CatalogueFileReaderVisit,
  selection: ReturnType<typeof useCatalogueFileReading>['selection'],
  exact = true,
) {
  const matches = (key: string) => {
    if (exact) return key === selection?.key;
    try {
      return (
        JSON.stringify(JSON.parse(key).slice(0, -2)) === JSON.stringify(JSON.parse(selection?.key ?? '').slice(0, -2))
      );
    } catch {
      return false;
    }
  };
  if (!selection) return;
  if (selection.kind === 'assertion') {
    for (const [group, facts] of Object.entries(visit.groups)) {
      if (selection.group !== group) continue;
      for (const fact of facts) {
        for (const statement of fact.statements) {
          if (matches(assertionKey(visit, fact.property, statement)))
            return {
              key: selection.key,
              kind: 'assertion' as const,
              group,
              part: selection.part,
              property: fact.property,
              label: fact.label,
              statement,
              association: visit.associations.find(
                (item) =>
                  item.direction === 'forward' && item.property === fact.property && item.statement.id === statement.id,
              ),
            } satisfies Evidence;
        }
      }
    }
    return;
  }
  const association = visit.associations.find((item) => matches(associationKey(visit, item)));
  if (!association) return;
  return {
    key: selection.key,
    kind: 'association' as const,
    group: selection.group,
    part: selection.part,
    property: association.property,
    label: association.label,
    statement: association.statement,
    association,
  } satisfies Evidence;
}

function InspectionPanel({
  evidence,
  visit,
  link,
  reading,
  heading,
  fallback,
}: {
  evidence: Evidence;
  visit: CatalogueFileReaderVisit;
  link: PageLink;
  reading: ReturnType<typeof useCatalogueFileReading>;
  heading: RefObject<HTMLHeadingElement | null>;
  fallback: () => HTMLElement | undefined;
}) {
  const o = options(visit.locale);
  const navigation = useContext(Navigation);
  const Link = link;
  const statement = evidence.statement;
  const association = evidence.association;
  const publicRead = association ? { ...visit.public, related: association.related } : visit.public;
  const currentRelease = visit.digest;
  const current = pickText(visit.public.subject.labels, visit.locale);
  const currentTitle = current.text || m.subject_value_unlabelled({}, o);
  const related = association
    ? association.direction === 'forward'
      ? association.target
      : association.source
    : undefined;
  const destination =
    association && related
      ? catalogueFileDestinationHref(
          subjectHref({ id: related.id, label: related.label }, visit.locale).href,
          visit.public.subject.id,
          visit.locale,
          receipt(visit, evidence, navigation.href),
        )
      : undefined;
  const destinationAllowed =
    !!association &&
    association.readability === 'readable' &&
    !!related?.label &&
    !association.historical &&
    !!destination;
  const concealed = association
    ? association.kind === 'episode'
      ? m.catalogue_file_episode_concealed({}, o)
      : m.candidate_value_unavailable({}, o)
    : undefined;
  const sourceLabel = association
    ? association.direction === 'forward'
      ? currentTitle
      : association.readability === 'concealed'
        ? concealed
        : association.source.label || m.candidate_value_unavailable({}, o)
    : undefined;
  const targetLabel = association
    ? association.direction === 'forward'
      ? association.readability === 'concealed'
        ? concealed
        : association.target.label || m.candidate_value_unavailable({}, o)
      : currentTitle
    : undefined;
  const kindLabel =
    association?.kind === 'episode'
      ? m.catalogue_file_episode({}, o)
      : association?.kind === 'release'
        ? m.catalogue_file_release({}, o)
        : association?.kind === 'group'
          ? m.catalogue_file_group({}, o)
          : association
            ? m.catalogue_file_title({}, o)
            : undefined;
  const property = evidence.label.text || m.candidate_value_unavailable({}, o);
  const labelLanguage = evidence.label.lang || m.subject_value_unknown({}, o);

  if (association && association.readability !== 'readable')
    return (
      <section
        id="catalogue-file-inspection"
        data-slot="catalogue-file-inspection"
        role="region"
        aria-labelledby="catalogue-file-inspection-heading"
        className="min-w-0 space-y-3 rounded-lg bg-muted/30 p-4"
      >
        <header className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <h2 id="catalogue-file-inspection-heading" ref={heading} tabIndex={-1} className="text-lg font-semibold ">
            {m.catalogue_file_inspection_title({}, o)}
          </h2>
          <button type="button" className={readerControlClass} onClick={() => reading.close(fallback())}>
            {m.catalogue_file_inspection_close({}, o)}
          </button>
        </header>
        <p>{concealed ?? m.candidate_value_unavailable({}, o)}</p>
      </section>
    );

  return (
    <section
      id="catalogue-file-inspection"
      role="region"
      aria-labelledby="catalogue-file-inspection-heading"
      aria-live="polite"
      className="min-w-0 space-y-4 rounded-lg bg-muted/30 p-4 wrap-anywhere"
      data-slot="catalogue-file-inspection"
    >
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 ref={heading} id="catalogue-file-inspection-heading" tabIndex={-1} className="text-lg font-semibold ">
            {m.catalogue_file_inspection_title({}, o)}
          </h2>
          <p
            lang={evidence.label.lang ?? undefined}
            className="break-words text-muted-foreground [overflow-wrap:anywhere]"
          >
            {property}
          </p>
        </div>
        <button type="button" className={readerControlClass} onClick={() => reading.close(fallback())}>
          {m.catalogue_file_inspection_close({}, o)}
        </button>
      </header>

      {association ? (
        <div className="min-w-0 space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">
            {m.catalogue_file_inspection_original_value({}, o)}
          </h3>
          <p className="text-sm text-muted-foreground">{kindLabel}</p>
          <p
            className="min-w-0 break-words [overflow-wrap:anywhere]"
            aria-label={`${sourceLabel} ${association.label.text || m.candidate_value_unavailable({}, o)} ${targetLabel}`}
          >
            <span
              lang={
                association.direction === 'forward'
                  ? (current.lang ?? undefined)
                  : association.readability === 'concealed'
                    ? undefined
                    : association.source.lang
              }
            >
              {sourceLabel}
            </span>{' '}
            <span lang={association.label.lang ?? undefined} className="text-muted-foreground">
              {association.label.text || m.candidate_value_unavailable({}, o)}
            </span>{' '}
            <span
              lang={
                association.direction === 'inverse'
                  ? (current.lang ?? undefined)
                  : association.readability === 'concealed'
                    ? undefined
                    : association.target.lang
              }
            >
              {targetLabel}
            </span>
          </p>
          {destinationAllowed && destination && related ? (
            <div className="flex flex-wrap gap-2">
              <Link
                className={`${readerLinkClass} w-full justify-start sm:w-auto`}
                href={destination}
                lang={related.lang ?? undefined}
              >
                {related.label || m.subject_value_unlabelled({}, o)}
              </Link>
            </div>
          ) : null}
          {association.historical && (
            <p className="text-sm text-muted-foreground">{m.release_fidelity_historical({}, o)}</p>
          )}
          {association.readability === 'concealed' && <p>{concealed}</p>}
          {association.readability === 'unreadable' && <p>{m.release_fidelity_work_unreadable({}, o)}</p>}
        </div>
      ) : (
        <div className="min-w-0 space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">
            {m.catalogue_file_inspection_original_value({}, o)}
          </h3>
          <div className="min-w-0 break-words [overflow-wrap:anywhere]">
            <FileValue
              part={statement}
              publicRead={publicRead}
              locale={visit.locale}
              link={link}
              visit={visit}
              selection={evidence}
              historical={statement.rezics.release !== visit.digest}
            />
          </div>
          {statement.rezics.release !== currentRelease && (
            <p className="text-sm text-muted-foreground">{m.release_fidelity_historical({}, o)}</p>
          )}
        </div>
      )}

      <dl className="min-w-0 space-y-2 text-sm">
        {currentRelease && statement.rezics.release !== currentRelease && (
          <IdentifierDetail
            label={m.music_release_current_release({}, o)}
            value={currentRelease}
            locale={visit.locale}
          />
        )}
        <IdentifierDetail
          label={m.value_proposal_release({}, o)}
          value={statement.rezics.release}
          locale={visit.locale}
        />
        <div>
          <dt className="text-muted-foreground">{m.value_proposal_revision({}, o)}</dt>
          <dd>{statement.rezics.revision}</dd>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <dt className="text-muted-foreground">{m.catalogue_file_language({}, o)}</dt>
          <dd lang={evidence.label.lang ?? undefined} className="min-w-0 break-words [overflow-wrap:anywhere]">
            {labelLanguage}
          </dd>
        </div>
      </dl>

      <section className="min-w-0 space-y-2" data-slot="catalogue-file-inspection-qualifiers">
        <h3 className="text-sm font-medium">{m.correction_qualifiers({}, o)}</h3>
        {statement.qualifiers.length ? (
          <dl className="min-w-0 space-y-2 text-sm">
            {qualifierGroups(statement.qualifiers).map(([propertyId, parts]) => {
              const label = propertyLabel(visit, propertyId);
              return (
                <div
                  key={propertyId}
                  data-qualifier-property={propertyId}
                  className="grid min-w-0 grid-cols-1 gap-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
                >
                  <dt lang={label.lang ?? undefined} className="text-muted-foreground">
                    {label.text}
                  </dt>
                  <dd className="min-w-0 break-words [overflow-wrap:anywhere]">
                    <ol className="space-y-1">
                      {parts.map((part, index) => (
                        <li
                          key={index}
                          tabIndex={-1}
                          data-file-evidence-part={`q:${statement.qualifiers.indexOf(part)}`}
                        >
                          <FileValue
                            part={part}
                            partKey={`q:${statement.qualifiers.indexOf(part)}`}
                            publicRead={publicRead}
                            locale={visit.locale}
                            link={link}
                            visit={visit}
                            selection={evidence}
                            historical={statement.rezics.release !== visit.digest}
                          />
                        </li>
                      ))}
                    </ol>
                  </dd>
                </div>
              );
            })}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">{m.catalogue_file_reader_no_qualifiers({}, o)}</p>
        )}
      </section>

      <section className="min-w-0 space-y-2" data-slot="catalogue-file-inspection-references">
        <h3 className="text-sm font-medium">{m.correction_references({}, o)}</h3>
        {statement.references.length ? (
          <ol className="min-w-0 space-y-3">
            {statement.references.map((reference, referenceIndex) => (
              <li key={referenceIndex} className="min-w-0 border-s-2 border-border ps-3 text-sm">
                <p className="mb-2 text-muted-foreground">
                  {m.correction_references({}, o)} {referenceIndex + 1}
                </p>
                <ul className="min-w-0 space-y-1">
                  {reference.parts.map((part, partIndex) => {
                    const label = propertyLabel(visit, part.property.id);
                    return (
                      <li
                        key={partIndex}
                        tabIndex={-1}
                        data-file-evidence-part={`r:${referenceIndex}:${partIndex}`}
                        className="grid min-w-0 grid-cols-1 gap-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
                      >
                        <span lang={label.lang ?? undefined} className="text-muted-foreground">
                          {label.text}
                        </span>
                        <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                          <FileValue
                            part={part}
                            partKey={`r:${referenceIndex}:${partIndex}`}
                            publicRead={publicRead}
                            locale={visit.locale}
                            link={link}
                            visit={visit}
                            selection={evidence}
                            historical={statement.rezics.release !== visit.digest}
                          />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">{m.catalogue_file_reader_no_references({}, o)}</p>
        )}
      </section>
    </section>
  );
}

export function CatalogueFileDetail({
  embedded = false,
  visit,
  fileSources,
  link = PlainLink,
  source = visit.public,
  descriptor,
  currentHref,
  recoverCurrentPage,
  readerSpoiler,
  correctionAvailability,
}: {
  correctionAvailability?: 'allowed' | 'denied' | 'unavailable' | undefined;
  readerSpoiler?: number | undefined;
  visit: CatalogueFileReaderVisit;
  fileSources?: ReactNode;
  embedded?: boolean;
  link?: PageLink;
  source?: object;
  descriptor?: string;
  currentHref?: string | undefined;
  recoverCurrentPage?: (() => Promise<void>) | undefined;
}) {
  const o = options(visit.locale);
  const pickedTitle = pickText(visit.public.subject.labels, visit.locale);
  const title = pickedTitle.text || m.subject_value_unlabelled({}, o);
  const groupHeadings = useRef(new Map<string, HTMLElement>());
  const readerElement = useRef<HTMLElement>(null);
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  // A receipt is consumed once per address, never once per response or cache/session incarnation.
  const attemptedReturn = useRef<
    | {
        hash: string;
        episode: object;
        pending: boolean;
        focusAllowed: boolean;
      }
    | undefined
  >(undefined);
  const [returnOutcome, setReturnOutcome] = useState<'changed' | 'historical' | 'unavailable' | 'retired'>();
  const inspectionHeading = useRef<HTMLHeadingElement>(null);
  const recoveryButton = useRef<HTMLButtonElement>(null);
  const reading = useCatalogueFileReading({
    source,
    spoiler: readerSpoiler,
    descriptor:
      descriptor ??
      JSON.stringify([
        visit.public.subject.id,
        visit.public.subject.revision,
        visit.public.subject.release,
        visit.digest ?? null,
        visit.locale,
        visit.public.subject.context,
        currentHref,
      ]),
    currentHref,
    recoverCurrentPage,
  });
  const evidence = selectedEvidence(visit, reading.selection);
  const returned = fileEvidenceAt(currentHref, visit.locale);
  const returnHash = returned?.source === visit.public.subject.id ? fileEvidenceFragment(returned) : undefined;
  const fallback = () =>
    groupHeadings.current.get(reading.selection?.group ?? '') ?? recoveryButton.current ?? undefined;
  const setHeading = (key: string, element: HTMLElement | null) => {
    if (element) groupHeadings.current.set(key, element);
    else groupHeadings.current.delete(key);
  };
  useEffect(() => {
    let cancelled = false;
    const activity = () => {
      const attempt = attemptedReturn.current;
      if (attempt?.episode === reading.episode && attempt.pending) attempt.focusAllowed = false;
    };
    const stopTracking = () => {
      window.removeEventListener('pointerdown', activity, true);
      window.removeEventListener('keydown', activity, true);
      window.removeEventListener('focusin', activity, true);
    };
    if (returnHash) {
      window.addEventListener('pointerdown', activity, true);
      window.addEventListener('keydown', activity, true);
      window.addEventListener('focusin', activity, true);
    }
    // Let the current session/cache subscription settle before consuming a navigation receipt.
    queueMicrotask(() => {
      if (cancelled) return;
      if (!returned || !returnHash) {
        attemptedReturn.current = undefined;
        setReturnOutcome(undefined);
        return;
      }
      if (!reading.episode.current()) return;
      if (attemptedReturn.current?.hash === returnHash) {
        if (attemptedReturn.current.episode === reading.episode) {
          if (!attemptedReturn.current.pending) return;
        } else {
          // Replacing an admitted reading must not replay the URL's old selection (including A/B/A).
          stopTracking();
          setReturnOutcome('retired');
          reading.focus(
            groupHeadings.current.get(returned.group) ?? recoveryButton.current ?? readerElement.current ?? undefined,
            true,
          );
          return;
        }
      } else {
        attemptedReturn.current = { hash: returnHash, episode: reading.episode, pending: true, focusAllowed: true };
        reading.episode.returnInterrupted = false;
      }
      if (visit.state === 'loading' || readerSpoiler === undefined) return;
      const attempt = attemptedReturn.current;
      attempt.pending = false;
      stopTracking();
      if (reading.episode.returnInterrupted) return;
      const resolved = selectedEvidence(visit, returned);
      const contextMatches =
        returned.context === visit.public.subject.context &&
        returned.realm === fileReaderRealm(currentHref, visit.public.subject.id, visit.locale);
      const currentRow = resolved ?? selectedEvidence(visit, returned, false);
      const historical =
        !!currentRow && (currentRow.statement.rezics.release !== visit.digest || !!currentRow.association?.historical);
      const available =
        (visit.state === 'ready' || visit.state === 'empty') &&
        (!resolved?.association || resolved.association.readability === 'readable') &&
        (!resolved || spoilerLevel(resolved.statement) <= readerSpoiler);
      const part = returned.part.split(':');
      const partExists =
        returned.part === 'value' ||
        (resolved &&
          (part[0] === 'q'
            ? !!resolved.statement.qualifiers[Number(part[1])]
            : !!resolved.statement.references[Number(part[1])]?.parts[Number(part[2])]));
      const opener = resolved ? triggers.current.get(resolved.key) : undefined;
      if (
        contextMatches &&
        returned.definition === visit.digest &&
        resolved &&
        partExists &&
        !historical &&
        available &&
        opener?.isConnected &&
        !opener.disabled
      ) {
        setReturnOutcome(undefined);
        reading.select(returned, opener, groupHeadings.current.get(returned.group), true, true, attempt.focusAllowed);
      } else {
        setReturnOutcome(!available ? 'unavailable' : historical ? 'historical' : 'changed');
        if (attempt.focusAllowed)
          reading.focus(
            groupHeadings.current.get(returned.group) ?? recoveryButton.current ?? readerElement.current ?? undefined,
            true,
          );
      }
    });
    return () => {
      cancelled = true;
      stopTracking();
    };
  }, [reading.episode, returnHash, readerSpoiler, visit.state]);
  useLayoutEffect(() => {
    if (evidence && reading.episode.current()) {
      const part =
        evidence.part && evidence.part !== 'value'
          ? readerElement.current?.querySelector<HTMLElement>(
              `[data-slot="catalogue-file-inspection"] [data-file-evidence-part="${evidence.part}"]`,
            )
          : undefined;
      reading.focus(part ?? inspectionHeading.current ?? undefined);
    }
  }, [evidence?.key, reading.episode]);

  return (
    <Navigation.Provider
      value={{
        href: currentHref,
        spoiler: readerSpoiler ?? 0,
        trigger: (key, element) => {
          if (element) triggers.current.set(key, element);
          else triggers.current.delete(key);
        },
      }}
    >
      <article
        ref={readerElement}
        onClickCapture={(event) => {
          if (!reading.episode.current() && (event.target as Element).closest('a')) event.preventDefault();
        }}
        id="catalogue-file-reader"
        tabIndex={-1}
        className="min-w-0 space-y-6"
        data-slot="catalogue-file-reader"
        aria-label={title}
        aria-busy={visit.state === 'loading' || reading.recovery?.state === 'pending'}
      >
        {!embedded && (
          <header className="min-w-0 space-y-1" data-slot="catalogue-file-reader-identity">
            <p className="text-sm font-medium text-muted-foreground">{m.catalogue_file_title({}, o)}</p>
            <ContentItemHeading level={2} className="break-words text-2xl font-semibold [overflow-wrap:anywhere]">
              <ContentItemTitleLink
                as={link}
                stretch={false}
                className="underline-offset-4 hover:underline"
                href={subjectHref({ id: visit.public.subject.id, label: pickedTitle.text }, visit.locale).href}
                lang={pickedTitle.lang ?? undefined}
              >
                {title}
              </ContentItemTitleLink>
            </ContentItemHeading>
            <p
              className="min-w-0 break-words text-muted-foreground [overflow-wrap:anywhere]"
              lang={visit.grain.lang ?? undefined}
            >
              {visit.grain.text}
            </p>
          </header>
        )}
        <div className="max-w-prose space-y-1 text-sm text-muted-foreground">
          {visit.state === 'ready' && <p>{m.catalogue_file_disclaimer({}, o)}</p>}
          <details className="space-y-1">
            <NativeDisclosureSummary className="py-1 font-medium text-foreground">
              {m.catalogue_file_intro({}, o)}
            </NativeDisclosureSummary>
            <p>{m.catalogue_file_owned_copy_boundary({}, o)}</p>
          </details>
        </div>
        {returnOutcome && (
          <p role="status" data-slot="catalogue-file-return-outcome">
            {returnOutcome === 'unavailable'
              ? m.catalogue_file_return_unavailable({}, o)
              : returnOutcome === 'historical'
                ? m.catalogue_file_return_historical({}, o)
                : returnOutcome === 'retired'
                  ? m.catalogue_file_return_retired({}, o)
                  : m.catalogue_file_return_changed({}, o)}
          </p>
        )}
        {visit.state === 'loading' && <p role="status">{m.candidate_loading({}, o)}</p>}
        {visit.state === 'unavailable' && <p role="status">{m.catalogue_file_reader_unavailable({}, o)}</p>}
        {visit.state === 'unsupported' && <p role="status">{m.catalogue_file_reader_unsupported({}, o)}</p>}
        {visit.state === 'empty' && (
          <p role="status" data-slot="catalogue-file-reader-empty">
            {m.catalogue_file_empty({}, o)}
          </p>
        )}
        {visit.state === 'unavailable' && (
          <div className="min-w-0 space-y-3 rounded-lg bg-muted/20 p-4" data-slot="catalogue-file-reader-recovery">
            <div className="flex min-w-0 flex-wrap gap-2">
              <button
                ref={recoveryButton}
                type="button"
                className={`${readerControlClass} w-full sm:w-auto`}
                disabled={reading.recovery?.state === 'pending'}
                aria-busy={reading.recovery?.state === 'pending'}
                data-recovery-state={reading.recovery?.state ?? 'idle'}
                onClick={() => void reading.retry()}
              >
                {reading.recovery?.state === 'pending'
                  ? m.catalogue_file_reader_retrying({}, o)
                  : m.catalogue_file_reader_retry({}, o)}
              </button>
              {currentHref ? (
                <a className={`${readerControlClass} w-full sm:w-auto`} href={currentHref}>
                  {m.catalogue_file_reader_open_again({}, o)}
                </a>
              ) : null}
            </div>
            {reading.recovery?.state === 'failed' && (
              <p className="w-full" role="alert">
                {m.catalogue_file_reader_retry_failed({}, o)}
              </p>
            )}
          </div>
        )}
        {visit.state === 'ready' || visit.state === 'empty' ? (
          <>
            {evidence && (
              <EvidenceGate key={evidence.key} statement={evidence.statement} locale={visit.locale}>
                <InspectionPanel
                  evidence={evidence}
                  visit={visit}
                  link={link}
                  reading={reading}
                  heading={inspectionHeading}
                  fallback={fallback}
                />
              </EvidenceGate>
            )}
            {fileSources}
            {(['identifiers', 'technical', 'language', 'facts', 'group', 'credits'] as const).map((group) =>
              visit.groups[group].length ? (
                <section key={group} className="min-w-0 space-y-3" data-slot={`catalogue-file-reader-${group}`}>
                  <h2 ref={(element) => setHeading(group, element)} tabIndex={-1} className="text-lg font-semibold ">
                    {factGroupTitle(group, visit.locale)}
                  </h2>
                  <FactRows>
                    {visit.groups[group].map((fact) => (
                      <FileFactRow
                        key={fact.property}
                        fact={fact}
                        visit={visit}
                        link={link}
                        group={group}
                        heading={() => groupHeadings.current.get(group)}
                        reading={reading}
                      />
                    ))}
                  </FactRows>
                </section>
              ) : null,
            )}
            {visit.unknownCodec && <p>{m.catalogue_file_unknown_codec({}, o)}</p>}
            {visit.associations.length > 0 || visit.bounds.length > 0 ? (
              <AssociationList
                visit={visit}
                link={link}
                reading={reading}
                heading={(element) => setHeading('associations', element)}
              />
            ) : null}
            <ProfileBoundNotes bounds={visit.bounds} locale={visit.locale} />
            <ProfileSourceList sources={visit.sources} locale={visit.locale} />
            {!visit.correction && correctionAvailability && correctionAvailability !== 'allowed' && (
              <p className="rounded-lg bg-muted/20 p-4" data-slot="catalogue-file-correction-advice">
                {correctionAvailability === 'denied'
                  ? m.changes_correction_denied({}, o)
                  : m.correction_actions_unavailable({}, o)}
              </p>
            )}
            {visit.correction && visit.release ? (
              <nav
                className="flex flex-wrap gap-2 border-t border-border pt-4"
                data-slot="catalogue-file-reader-correction"
              >
                <CatalogueFileProfileEntry
                  id={visit.correction.id}
                  type={visit.public.subject.type}
                  label={title}
                  locale={visit.locale}
                  release={visit.release}
                  returnSourceId={visit.public.subject.id}
                  origin={correctionOrigin(visit, currentHref, evidence, readerSpoiler ?? 0)}
                />
              </nav>
            ) : null}
          </>
        ) : null}
      </article>
    </Navigation.Provider>
  );
}

/** Ordinary Subject overview: active admission plus the exact composed read already rendered on the page. */
export function CatalogueFileOverview({
  page,
  public: publicRead,
  locale,
  link = PlainLink,
  returning = false,
  readerSpoiler,
  currentHref,
  recoverCurrentPage,
}: {
  page: SubjectPageData;
  public: SubjectRead;
  locale: string;
  link?: PageLink;
  returning?: boolean;
  readerSpoiler?: number | undefined;
  currentHref?: string | undefined;
  recoverCurrentPage?: (() => Promise<void>) | undefined;
}) {
  const viewer = page.viewer && 'state' in page.viewer ? page.viewer : undefined;
  const candidate = catalogueFileReaderCandidate(publicRead);
  if (!candidate) {
    if (!returning && fileEvidenceAt(currentHref, locale)?.source !== publicRead.subject.id) return null;
    const visit = catalogueFileReaderVisit({
      locale,
      public: publicRead,
      unsupported: true,
      relationPages: profileRelationPages(page),
      bounds: boundedProfileRelations(page),
    });
    return (
      <CatalogueFileDetail
        embedded
        visit={visit}
        readerSpoiler={readerSpoiler}
        correctionAvailability={viewer?.actions.statementPropose}
        link={link}
        source={page}
        descriptor={readerDescriptor(page, publicRead, locale, currentHref)}
        currentHref={currentHref}
        recoverCurrentPage={recoverCurrentPage}
      />
    );
  }
  const catalogue = page.catalogue;
  const definitions = catalogue?.state === 'released' ? catalogue.definitions : undefined;
  const visit = catalogueFileReaderVisit({
    locale,
    public: publicRead,
    ...(definitions && catalogue?.digest ? { release: definitions, digest: catalogue.digest } : {}),
    ...(catalogue?.state === 'unsupported' ? { unsupported: true } : {}),
    ...(!catalogue || catalogue.state === 'unavailable' || (catalogue.state === 'released' && !definitions)
      ? { unavailable: true }
      : {}),
    allowCorrection:
      viewer?.actions.statementPropose === 'allowed' &&
      !page.requestedRealm &&
      page.context?.population.kind !== 'realm',
    relationPages: profileRelationPages(page),
    bounds: boundedProfileRelations(page),
  });
  return (
    <CatalogueFileDetail
      embedded
      visit={visit}
      fileSources={
        publicRead.subject.type === 'schema:MediaObject' &&
        publicRead.subject.id === page.subject &&
        (!page.context || publicRead.subject.context === page.context.id) && (
          <CatalogueFileSources
            subject={publicRead.subject}
            definitions={subjectCatalogueTagDefinitions(publicRead.subject, page.catalogue)}
            locale={locale}
            realm={subjectPageRealm(page)}
            viewer={page.requestedReader}
          />
        )
      }
      readerSpoiler={readerSpoiler}
      correctionAvailability={viewer?.actions.statementPropose}
      link={link}
      source={page}
      descriptor={readerDescriptor(page, publicRead, locale, currentHref)}
      currentHref={currentHref}
      recoverCurrentPage={recoverCurrentPage}
    />
  );
}

function readerDescriptor(page: SubjectPageData, publicRead: SubjectRead, locale: string, currentHref?: string) {
  return JSON.stringify([
    publicRead.subject.id,
    publicRead.subject.revision,
    publicRead.subject.release,
    publicRead.subject.context,
    locale,
    page.subject,
    page.requestedReader ?? null,
    page.viewer?.account ?? null,
    page.viewer && 'context' in page.viewer ? page.viewer.context : null,
    page.context?.id ?? null,
    page.requestedRealm ?? null,
    page.catalogue?.state ?? null,
    page.catalogue?.digest ?? null,
    currentHref ?? null,
  ]);
}

export function CatalogueFileReturnLink({
  id,
  currentHref,
  locale,
  link = PlainLink,
}: {
  id: string;
  currentHref?: string | undefined;
  locale: string;
  link?: PageLink;
}) {
  const sourceId = catalogueFileSourceId(id);
  if (!sourceId) return null;
  const href = catalogueFileSourceReturnHref(sourceId, locale, '', fileEvidenceAt(currentHref, locale));
  if (!href) return null;
  const Link = link;
  return (
    <p data-slot="catalogue-file-reader-return">
      <Link className={readerLinkClass} href={href}>
        {m.catalogue_file_reader_return({}, options(locale))}
      </Link>
    </p>
  );
}
