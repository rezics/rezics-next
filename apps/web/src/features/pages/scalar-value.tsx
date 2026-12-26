import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { isPostPlacement, aboutPostTarget } from '@rezics/definitions/about-post';
import { exactRevisionHref } from '../../threads/exact-revision-href';
import { isGameDestinationProperty } from '@rezics/definitions/contract';
import { useContext, type ReactNode } from 'react';
import { ReadingOverviewContext } from './reading-overview';
import { ReadingDate } from './reading-date';
import type { StatementReadingValueProps } from '../catalogue/statement-reading';
import { m } from '../../paraglide/messages.js';
import { LANGUAGE_PROPERTY, languageName } from '../../subject/language';
import { quantityPresentation } from '../../subject/quantity-presentation';
import { timePresentation } from '../../subject/reader';
import { subjectHref } from '../../subject/subject-href';
import { statementDocument } from './documents';
import { DocumentValue } from './document-value';
import { ExternalValue, isRecord, linkClass, linkColor, pageText, PlainLink, type PageLink, type Snak } from './shared';

export type ScalarValueOptions = {
  naturalDates?: boolean;
  locale: string;
  messages: { unknown: string; none: string; unlabelled: string };
  link: PageLink;
};
export const TAG_PROPERTIES = ['schema:keywords', 'schema:genre'] as const;
export const TAG_PROPERTY_SET = new Set<string>(TAG_PROPERTIES);

export function itemLink(id: string, labels: unknown, options: ScalarValueOptions) {
  const label = pageText(labels, options.locale);
  const Link = options.link;
  return (
    <span className={`${linkClass} ${label.text ? linkColor : 'text-muted-foreground'}`}>
      <Link
        href={subjectHref({ id, label: label.text || options.messages.unlabelled }, options.locale).href}
        {...(label.lang ? { lang: label.lang } : {})}
      >
        {label.text || options.messages.unlabelled}
      </Link>
    </span>
  );
}

export function timeText(value: unknown, locale: string): string {
  return timePresentation(value, locale).text;
}

export function inlineValue(
  snak: Snak,
  related: StatementReadingValueProps['related'],
  options: ScalarValueOptions,
): ReactNode {
  const { value, property } = snak;
  if (value.type === 'somevalue' || value.type === 'novalue') {
    return (
      <span className="text-muted-foreground">
        {value.type === 'somevalue' ? options.messages.unknown : options.messages.none}
      </span>
    );
  }
  if (value.type !== 'value') return null;
  const content = value.content;
  if (property.data_type === 'wikibase-item' && typeof content === 'string') {
    const entry = Object.hasOwn(related, content) ? related[content] : undefined;
    if (TAG_PROPERTY_SET.has(property.id)) {
      const label = pageText(entry?.labels, options.locale);
      if (!entry || !label.text) return null;
    }
    return itemLink(entry?.redirect ?? content, entry?.labels, options);
  }
  if (property.data_type === 'quantity') {
    const quantity = quantityPresentation(content, related, options.locale);
    if (!quantity) return null;
    const unit = quantity.unitLabel ?? m.quantity_unit_unavailable({}, { locale: options.locale as never });
    return (
      <span>
        {options.naturalDates ? quantity.numbers.replace(/^\+/u, '') : quantity.numbers}
        {unit ? ` ${unit}` : ''}
      </span>
    );
  }
  if (property.data_type === 'time')
    return options.naturalDates ? (
      <ReadingDate value={content} locale={options.locale} />
    ) : (
      <span>{timeText(content, options.locale)}</span>
    );
  if (isPostPlacement(property.id) && property.data_type === 'monolingualtext') {
    const target = aboutPostTarget(content);
    if (!target) return null;
    const Link = options.link;
    return (
      <Link className={`${linkClass} ${linkColor} wrap-anywhere`} href={exactRevisionHref(target, options.locale)}>
        {languageName(target.language, options.locale) ?? target.language}
        {' · '}
        {m.exact_revision_heading({}, { locale: options.locale as never })}{' '}
        <bdi dir="ltr">{shortenIdentifier(target.revisionId)}</bdi>
      </Link>
    );
  }
  if (property.data_type === 'monolingualtext' && isRecord(content) && typeof content.language === 'string') {
    const text = pageText({ [content.language]: content.text }, options.locale);
    return <span lang={text.lang}>{text.text}</span>;
  }
  if (typeof content !== 'string' || content === '') return null;
  // A media id or a document is shown by the statement's own view; as a qualifier it has no reading form.
  if (property.data_type === 'media') return null;
  if (property.id === LANGUAGE_PROPERTY) {
    const name = languageName(content, options.locale);
    return name === undefined ? null : <span>{name}</span>;
  }
  // Store and game URLs remain evidence in drafts. Only a current listing can offer navigation.
  if (isGameDestinationProperty(property.id) || property.id === 'rezics:purchaseUrl')
    return (
      <bdi dir="ltr" className="break-all">
        {content}
      </bdi>
    );
  return property.data_type === 'url' ? <ExternalValue value={content} /> : <span>{content}</span>;
}

/** Reuse ordinary field rendering in the private candidate comparison, without exposing raw JSON or ids. */
export function CandidateValue({
  snak,
  related,
  locale,
  subject,
  documents,
  documentUnavailable,
  link = PlainLink,
}: {
  snak: Snak & { id?: string };
  related: StatementReadingValueProps['related'];
  locale: string;
  subject?: string;
  /** Authorized responses from this comparison's current read, never draft envelopes or a shared cache. */
  documents?: unknown;
  /** Profile readers can name an unavailable authored field without treating it like an ordinary scalar. */
  documentUnavailable?: ReactNode;
  link?: PageLink;
}) {
  const naturalDates = useContext(ReadingOverviewContext);
  const messages = {
    unknown: m.subject_value_unknown({}, { locale: locale as never }),
    none: m.subject_value_none({}, { locale: locale as never }),
    unlabelled: m.subject_value_unlabelled({}, { locale: locale as never }),
    sources: '',
    aliases: '',
    search: '',
  };
  const content = snak.value.type === 'value' ? snak.value.content : undefined;
  if (snak.value.type === 'somevalue' || snak.value.type === 'novalue')
    return (
      <span className="text-muted-foreground">
        {snak.value.type === 'somevalue' ? messages.unknown : messages.none}
      </span>
    );
  if (snak.value.type === 'value' && snak.property.data_type === 'document') {
    const document = statementDocument(subject ?? '', snak, documents);
    if (document && isRecord(content))
      return (
        <DocumentValue
          document={document}
          lang={typeof content.language === 'string' ? content.language : undefined}
          locale={locale}
          labels={{
            documentSpoiler: m.thread_reveal_spoiler({}, { locale: locale as never }),
            spoilerShow: '',
            cover: { withheld: '', reveal: '', credit: '', via: '' },
          }}
        />
      );
    return documentUnavailable ?? <span>{m.candidate_value_unavailable({}, { locale: locale as never })}</span>;
  }
  if (snak.property.data_type === 'media')
    return <span>{m.candidate_value_unavailable({}, { locale: locale as never })}</span>;
  if (snak.property.data_type === 'quantity') {
    const quantity = quantityPresentation(content, related, locale);
    if (!quantity) return <span>{m.candidate_value_unavailable({}, { locale: locale as never })}</span>;
    const unit = quantity.unitLabel ?? m.quantity_unit_unavailable({}, { locale: locale as never });
    return (
      <span>
        {naturalDates ? quantity.numbers.replace(/^\+/u, '') : quantity.numbers}
        {unit ? ` ${unit}` : ''}
      </span>
    );
  }
  return (
    inlineValue(snak, related, {
      locale,
      messages,
      link,
      naturalDates,
    }) ?? <span>{m.candidate_value_unavailable({}, { locale: locale as never })}</span>
  );
}
