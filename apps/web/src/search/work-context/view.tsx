import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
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
          className="text-primary underline underline-offset-4 [overflow-wrap:anywhere]"
          href={subjectHrefFor?.(subject) ?? subjectHref(subject, locale).href}
          lang={label.lang}
          dir="auto"
        >
          {label.text || m.subject_value_unlabelled({}, { locale: locales.find((v) => v === locale) ?? 'en' })}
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
  locale,
  subjectHrefFor,
}: {
  context: WorkContext | undefined;
  locale: string;
  subjectHrefFor?: SubjectLink | undefined;
}) {
  if (context?.state !== 'current') return null;
  function fact({ property, value }: Pick<WorkStatement, 'property' | 'value'>) {
    const label = localizedLabel(property.labels, locale);
    const content = workValue(value, locale, subjectHrefFor);
    if (!label.text || !content) return null;
    return (
      <>
        <bdi lang={label.lang}>{label.text}</bdi>
        {' · '}
        {content}
      </>
    );
  }
  const statements = [context.creators, context.relations, context.dates].flatMap((section) => {
    if (section.state !== 'current') return [];
    return section.items.flatMap((statement) => {
      const content = fact(statement);
      if (!content) return [];
      const qualifiers =
        statement.qualifiers.state === 'current' ? statement.qualifiers.items.map(fact).filter(Boolean) : [];
      return (
        <li key={statement.statementId} data-work-context-statement={statement.statementId}>
          {content}
          {qualifiers.length ? (
            <ul className="ms-4 space-y-1 text-muted-foreground">
              {qualifiers.map((qualifier, index) => (
                <li key={index}>{qualifier}</li>
              ))}
            </ul>
          ) : null}
        </li>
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
    <details
      data-slot="discovery-work-context"
      data-state="current"
      data-kind={context.kind}
      className="ms-4 min-w-0 text-sm wrap-anywhere sm:ms-6"
    >
      <NativeDisclosureSummary className="w-fit text-muted-foreground">
        {m.subject_details({}, options)} · {kind}
      </NativeDisclosureSummary>
      <ul className="space-y-1 py-2">{statements}</ul>
    </details>
  );
}
