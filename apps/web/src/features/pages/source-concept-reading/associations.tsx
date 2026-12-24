import { NativeDisclosureSummary as DisclosureSummary } from '@rezics/ui/native-disclosure';
import { useMemo, type ReactNode } from 'react';
import type { SubjectRead } from '@rezics/client';
import { pickText } from '@rezics/composition';
import { m } from '../../../paraglide/messages.js';
import { defaultReader, type Reader } from '../../../subject/reader';
import { pageLanguageName } from '../locale-presentation';
import { subjectHref } from '../../../subject/load-subject';
import { catalogueEntries } from '../../catalogue/catalogue-entry';
import { FactInspectionEntry } from '../../catalogue/people-facts/visit';
import type { ProfileReading } from '../../catalogue/person-reader/contract';
import { conceptRequested, type ConceptStatement, type ConceptRead } from '../../catalogue/source-concept-explorer';
import { CandidateValue } from '../data';
import { spoilerLevel } from '../shared';
import { SpoilerBlur } from '../values';
import { linkClass } from './hierarchy';
import type { ConceptFocus } from './navigation';

type AssociationSection = Extract<ConceptFocus['section'], 'scheme' | 'code' | 'broader'>;
type TargetHref = (href: string, focus: ConceptFocus) => string;

/** Each reference value needs its own admitted summary; unavailable labels never become UUID captions. */
function AssociationValue({
  part,
  read,
  locale,
  returnTo,
  hrefFor,
  section,
  focus,
}: {
  part: ConceptStatement | ConceptStatement['qualifiers'][number];
  read: SubjectRead;
  locale: string;
  returnTo?: string | undefined;
  hrefFor?: TargetHref | undefined;
  section: AssociationSection;
  focus: ConceptFocus;
}) {
  const o = { locale: locale as never };
  if (part.property.data_type === 'wikibase-item' && part.value.type === 'value') {
    const id = part.value.content;
    const summary = typeof id === 'string' && Object.hasOwn(read.related, id) ? read.related[id] : undefined;
    const label = summary && 'labels' in summary ? pickText(summary.labels ?? {}, locale) : undefined;
    if (typeof id !== 'string' || !label?.text) return <span>{m.candidate_value_unavailable({}, o)}</span>;
    const entry =
      summary &&
      'type' in summary &&
      (summary.type === conceptRequested.type || summary.type === conceptRequested.scheme)
        ? catalogueEntries.concepts({ id, label: label.text, locale })
        : subjectHref({ id, label: label.text }, locale);
    const href =
      hrefFor?.(entry.href, focus) ?? (returnTo ? `${entry.href}?${new URLSearchParams({ returnTo })}` : entry.href);
    return (
      <a
        className={linkClass}
        lang={label.lang ?? undefined}
        href={href}
        data-concept-target={id}
        data-concept-target-section={section}
      >
        {label.text}
      </a>
    );
  }
  if (
    (part.property.data_type === 'url' || part.property.id === 'schema:url') &&
    part.value.type === 'value' &&
    typeof part.value.content === 'string'
  ) {
    return (
      <a className={linkClass} href={part.value.content} data-source-citation={part.value.content} rel="noreferrer">
        {part.value.content}
      </a>
    );
  }
  return <CandidateValue snak={part} related={read.related} subject={read.subject.id} locale={locale} />;
}

function EvidenceParts({
  parts,
  read,
  locale,
  returnTo,
  hrefFor,
  section,
  focus,
}: {
  parts: ConceptStatement['qualifiers'];
  read: SubjectRead;
  locale: string;
  returnTo?: string | undefined;
  hrefFor?: TargetHref | undefined;
  section: AssociationSection;
  focus: ConceptFocus;
}) {
  return (
    <dl className="space-y-2">
      {parts.map((part, index) => {
        const summary = read.related[part.property.id];
        const label = summary && 'labels' in summary ? pickText(summary.labels ?? {}, locale) : undefined;
        return (
          <div key={index}>
            <dt lang={label?.lang ?? undefined} className="text-sm text-muted-foreground">
              {label?.text || m.candidate_value_unavailable({}, { locale: locale as never })}
            </dt>
            <dd>
              <AssociationValue
                part={part}
                read={read}
                locale={locale}
                returnTo={returnTo}
                hrefFor={hrefFor}
                section={section}
                focus={focus}
              />
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Everything derived from one native assertion, including the inspection link, shares its whole-association gate. */
function Association({
  statement,
  reading,
  children,
  returnTo,
  hrefFor,
  section,
  focus,
}: {
  statement: ConceptStatement;
  reading: ProfileReading;
  children: ReactNode;
  returnTo?: string | undefined;
  hrefFor?: TargetHref | undefined;
  section: AssociationSection;
  focus: ConceptFocus;
}) {
  const { public: read, locale } = reading;
  const o = { locale: locale as never };
  const content = (
    <div className="min-w-0 space-y-2 wrap-anywhere [&>details]:text-sm" data-slot="concept-association">
      {children}
      {!!statement.qualifiers.length && (
        <section aria-label={m.correction_qualifiers({}, o)}>
          <h3 className="font-medium">{m.correction_qualifiers({}, o)}</h3>
          <EvidenceParts
            parts={statement.qualifiers}
            read={read}
            locale={locale}
            returnTo={returnTo}
            hrefFor={hrefFor}
            section={section}
            focus={focus}
          />
        </section>
      )}
      {!!statement.references.length && (
        <details>
          <DisclosureSummary className={linkClass}>{m.correction_references({}, o)}</DisclosureSummary>
          <ol className="space-y-3">
            {statement.references.map((reference, index) => (
              <li key={index}>
                <EvidenceParts
                  parts={reference.parts}
                  read={read}
                  locale={locale}
                  returnTo={returnTo}
                  hrefFor={hrefFor}
                  section={section}
                  focus={focus}
                />
              </li>
            ))}
          </ol>
        </details>
      )}
      <div className="flex flex-wrap items-center gap-x-3">
        <FactInspectionEntry statement={statement} reading={reading} />
      </div>
      <details>
        <DisclosureSummary className={linkClass}>{m.concept_visit_assertion({}, o)}</DisclosureSummary>
        <dl className="grid min-w-0 gap-y-1 py-3 [&>dt]:mt-2 [&>dt]:text-muted-foreground">
          <dt>{m.concept_visit_holder({}, o)}</dt>
          <dd>
            <code>{read.subject.id}</code>
          </dd>
          <dt>{m.concept_visit_property({}, o)}</dt>
          <dd>
            <code>{statement.property.id}</code>
          </dd>
          <dt>{m.settings_verification_statement({}, o)}</dt>
          <dd>
            <code>{statement.id}</code>
          </dd>
          <dt>{m.own_drafts_revision({}, o)}</dt>
          <dd>{read.subject.revision}</dd>
          <dt>{m.prq_context({}, o)}</dt>
          <dd>
            <code>{read.subject.context}</code>
          </dd>
          <dt>{m.concept_explore_source_release({}, o)}</dt>
          <dd>
            <code>{read.subject.release}</code>
          </dd>
        </dl>
        {statement.rezics && (
          <pre className="whitespace-pre-wrap break-all">{JSON.stringify(statement.rezics, null, 2)}</pre>
        )}
      </details>
    </div>
  );
  return spoilerLevel(statement) > (reading.reader ?? defaultReader).spoilerLevel ? (
    <SpoilerBlur
      defer
      resetKey={reading.reader?.spoilerLevel}
      label={m.subject_spoiler_show({}, o)}
      hideLabel={m.subject_spoiler_hide({}, o)}
    >
      {content}
    </SpoilerBlur>
  ) : (
    content
  );
}

/** Render the admitted original arrays: equal targets and codes never collapse distinct assertions. */
export function ConceptAssociations({
  read,
  locale,
  reader,
  returnTo,
  codes,
  hrefFor,
}: {
  read: SubjectRead;
  locale: string;
  reader: Reader;
  returnTo?: string | undefined;
  codes: Extract<ConceptRead, { ok: true }>['codes'];
  hrefFor?: TargetHref | undefined;
}) {
  // Inspection uses the existing exact value address. No guide or per-row Subject read is added here.
  const reading: ProfileReading = { public: read, locale, reader, release: { types: {}, properties: {} } };
  const codeLabels = new Map(codes.map((code) => [code.property, code]));
  const groups = [
    {
      key: 'scheme' as const,
      title: m.concept_explore_scheme,
      empty: m.concept_explore_no_schemes,
      statements: read.subject.statements[conceptRequested.inScheme] ?? [],
    },
    {
      key: 'code' as const,
      title: m.concept_explore_source_code,
      empty: m.concept_explore_no_codes,
      statements: Object.values(read.subject.statements).flatMap((rows) =>
        rows.filter((statement) => statement.property.data_type === 'external-id'),
      ),
    },
    {
      key: 'broader' as const,
      title: m.concept_explore_broader,
      empty: m.concept_explore_no_broader,
      statements: read.subject.statements[conceptRequested.broader] ?? [],
    },
  ];
  const o = { locale: locale as never };
  return (
    <>
      {groups.map((group) => (
        <section
          key={group.key}
          className="min-w-0 space-y-3 border-t border-border pt-4"
          aria-labelledby={`concept-${group.key}-heading`}
        >
          <h2 id={`concept-${group.key}-heading`} tabIndex={-1} className="font-sans text-lg font-semibold">
            {group.title({}, o)}
          </h2>
          {group.statements.length ? (
            <ul className="min-w-0 divide-y divide-border [&>li]:py-2">
              {group.statements.map((statement) => (
                <li key={statement.id} data-concept-association-row={statement.id}>
                  <Association
                    statement={statement}
                    reading={reading}
                    returnTo={returnTo}
                    hrefFor={hrefFor}
                    section={group.key}
                    focus={{ section: group.key, row: statement.id }}
                  >
                    {group.key === 'code' && (
                      <p lang={codeLabels.get(statement.property.id)?.labelLang ?? undefined}>
                        {codeLabels.get(statement.property.id)?.label !== statement.property.id
                          ? codeLabels.get(statement.property.id)?.label
                          : m.concept_explore_source_code({}, o)}
                      </p>
                    )}
                    <AssociationValue
                      part={statement}
                      read={read}
                      locale={locale}
                      returnTo={returnTo}
                      hrefFor={hrefFor}
                      section={group.key}
                      focus={{ section: group.key, row: statement.id }}
                    />
                  </Association>
                </li>
              ))}
            </ul>
          ) : (
            <p>{group.empty({}, o)}</p>
          )}
        </section>
      ))}
    </>
  );
}

export function ConceptAliases({
  aliases,
  locale,
}: {
  aliases: { text: string; lang: string | null }[];
  locale: string;
}) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2">
      {aliases.map((alias) => (
        <li key={JSON.stringify([alias.lang, alias.text])}>
          <span lang={alias.lang ?? undefined}>{alias.text}</span>{' '}
          <span className="text-sm text-muted-foreground">
            {alias.lang ? (pageLanguageName(alias.lang, locale) ?? alias.lang) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Scheme selectors also contain native association targets; each required reveal precedes their mounting. */
export function ConceptWorksDisclosure({
  read,
  reader,
  locale,
  children,
}: {
  read: Extract<ConceptRead, { ok: true }>;
  reader: Reader;
  locale: string;
  children: (read: Extract<ConceptRead, { ok: true }>) => ReactNode;
}) {
  const o = { locale: locale as never };
  const presentation = useMemo(
    () => ({
      ...read,
      schemes: read.schemes.map((scheme) => ({
        ...scheme,
        label: scheme.label || m.concept_explore_scheme_withheld({}, o),
      })),
    }),
    [read, locale],
  );
  let works = children(presentation);
  for (const statement of [...(read.public.subject.statements[conceptRequested.inScheme] ?? [])].reverse()) {
    if (spoilerLevel(statement) <= reader.spoilerLevel) continue;
    works = (
      <SpoilerBlur
        defer
        resetKey={reader.spoilerLevel}
        key={statement.id}
        label={m.subject_spoiler_show({}, o)}
        hideLabel={m.subject_spoiler_hide({}, o)}
      >
        {works}
      </SpoilerBlur>
    );
  }
  return works;
}
