import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { ResourceDetails } from '../../resource-details';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { subjectHref, type SubjectHrefInput } from '../../subject/subject-href';
import type { DiscoveryHit } from '../discovery';
import { releaseDateText } from '../release-search-date';
import { localizedLabel } from '../results';

type WorkContext = NonNullable<Extract<DiscoveryHit, { summary: { kind: 'subject' } }>['workContext']>;
type WorkSection = Extract<WorkContext, { state: 'current' }>['creators'];
type WorkStatement = Extract<WorkSection, { state: 'current' }>['items'][number];
type WorkValue = WorkStatement['value'];
type SubjectLink = (subject: SubjectHrefInput) => string;

function workValue(value: WorkValue, locale: string, subjectHrefFor?: SubjectLink) {
  if (value.state !== 'value') return null;
  switch (value.kind) {
    case 'item': {
      const label = localizedLabel(value.labels, locale);
      const subject = { id: value.id, label: label.text };
      return (
        <a
          className="ui-touch-target inline-flex max-w-full items-center gap-1 py-1.5 font-medium text-primary underline-offset-4 wrap-anywhere"
          href={subjectHrefFor?.(subject) ?? subjectHref(subject, locale).href}
          lang={label.lang}
          dir="auto"
        >
          <span>
            {label.text || m.subject_value_unlabelled({}, { locale: locales.find((v) => v === locale) ?? 'en' })}
          </span>
          <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" />
        </a>
      );
    }
    case 'text':
      return value.text.trim() ? <bdi>{value.text}</bdi> : null;
    case 'quantity':
      return value.amount.trim() ? <bdi>{[value.amount, value.unit].filter(Boolean).join(' ')}</bdi> : null;
    case 'time':
      return releaseDateText(
        {
          year: value.year,
          ...(value.month === undefined ? {} : { month: value.month }),
          ...(value.day === undefined ? {} : { day: value.day }),
        },
        locale,
      );
  }
}

/** The summary already shows the key facts. Disclose their sources and qualifiers only on request. */
export function WorkContextView({
  context,
  identity,
  locale,
  subjectHrefFor,
}: {
  context: WorkContext | undefined;
  identity: ReactNode;
  locale: string;
  subjectHrefFor?: SubjectLink | undefined;
}) {
  if (context?.state !== 'current') return null;
  function fact({ property, value }: Pick<WorkStatement, 'property' | 'value'>) {
    const label = localizedLabel(property.labels, locale);
    const content = workValue(value, locale, subjectHrefFor);
    if (!label.text || !content) return null;
    return { label, content };
  }
  const statements = [context.creators, context.relations, context.dates].flatMap((section) => {
    if (section.state !== 'current') return [];
    return section.items.flatMap((statement) => {
      const entry = fact(statement);
      if (!entry) return [];
      const qualifiers =
        statement.qualifiers.state === 'current'
          ? statement.qualifiers.items.map(fact).filter((qualifier) => qualifier !== null)
          : [];
      return (
        <div
          key={statement.statementId}
          data-work-context-statement={statement.statementId}
          className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-baseline gap-x-3 py-2"
        >
          <dt className="text-muted-foreground">
            <bdi lang={entry.label.lang}>{entry.label.text}</bdi>
          </dt>
          <dd>
            {entry.content}
            {qualifiers.map(({ label, content }, index) => (
              <dl key={index} className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm">
                <dt className="text-muted-foreground">
                  <bdi lang={label.lang}>{label.text}</bdi>
                </dt>
                <dd>{content}</dd>
              </dl>
            ))}
          </dd>
        </div>
      );
    });
  });
  if (!statements.length) return null;
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const kind =
    context.kind === 'work'
      ? m.discovery_work_context_kind_work({}, options)
      : context.kind === 'release'
        ? m.discovery_work_context_kind_release({}, options)
        : m.discovery_work_context_kind_recording({}, options);
  return (
    <ResourceDetails label={`${m.subject_details({}, options)} · ${kind}`} locale={locale}>
      {identity}
      <dl data-slot="discovery-work-context" data-state="current" data-kind={context.kind} className="divide-y text-sm">
        {statements}
      </dl>
    </ResourceDetails>
  );
}
