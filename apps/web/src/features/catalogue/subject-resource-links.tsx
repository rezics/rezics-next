import { catalogueWebUrl } from '@rezics/definitions/contract';
import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { languageName } from '../../subject/language';
import { subjectHref } from '../../subject/subject-href';
import { isRecord, pageText } from '../pages/reading-values';
import type { PageLink, Related } from '../pages/shared';
import type { SourceFact, SourceField } from './subject-sources';

type Props = {
  fields: SourceField[];
  related: Related;
  locale: string;
  link: PageLink;
  preview?: boolean;
};

const reading = ['rezics:furtherReading', 'rezics:furtherReadingUrl'];
const external = ['schema:url', 'wdt:P973', 'schema:sameAs'];
const linkStyle =
  'ui-touch-target text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring';

function linkDescription(fact: SourceFact, locale: string) {
  const titles: Record<string, string> = Object.create(null);
  const languages = new Set<string>();
  for (const {
    snak: { property, value },
  } of fact.qualifiers) {
    if (value.type !== 'value') continue;
    const content = value.content;
    if (
      property.id === 'schema:name' &&
      property.data_type === 'monolingualtext' &&
      isRecord(content) &&
      typeof content.language === 'string' &&
      typeof content.text === 'string' &&
      content.text.trim()
    ) {
      titles[content.language] ??= content.text;
    }
    if (property.id === 'schema:inLanguage' && property.data_type === 'string' && typeof content === 'string') {
      const name = languageName(content, locale);
      if (name) languages.add(name);
    }
  }
  return { title: pageText(titles, locale), languages: [...languages] };
}

/** Only an explicit main value offers navigation. References, identifiers and purchase qualifiers stay with their owners. */
function resources(properties: string[], { fields, related, locale, link: Link, preview }: Props) {
  const rows = new Map<string, ReactNode>();
  for (const id of properties) {
    const field = fields.find((candidate) => candidate.property === id);
    if (!field) continue;
    for (const fact of field.facts) {
      if (preview && rows.size >= 5) return rows;
      const { property, value } = fact.snak;
      if (property.id !== id || value.type !== 'value' || typeof value.content !== 'string') continue;
      if (id === 'rezics:furtherReading') {
        if (property.data_type !== 'wikibase-item' || !Object.hasOwn(related, value.content)) continue;
        const target = related[value.content];
        const title = pageText(target?.labels, locale);
        if (!target || !title.text.trim()) continue;
        const identity = target.redirect ?? value.content;
        const href = subjectHref({ id: identity, label: title.text }, locale).href;
        rows.set(
          identity,
          <Link className={linkStyle} href={href} lang={title.lang}>
            <bdi>{title.text}</bdi>
          </Link>,
        );
        continue;
      }
      const url = property.data_type === 'url' && catalogueWebUrl(value.content);
      if (!url) continue;
      const { title, languages } = linkDescription(fact, locale);
      const key = JSON.stringify([url.href, title.text, languages]);
      if (rows.has(key)) continue;
      rows.set(
        key,
        <>
          {fact.snak.watchDestination ? (
            <>
              {title.text && <bdi lang={title.lang}>{title.text} </bdi>}
              <bdi dir="ltr">{url.href}</bdi>
            </>
          ) : (
            <a className={linkStyle} href={url.href} rel="noopener noreferrer nofollow">
              {title.text ? (
                <bdi lang={title.lang}>{title.text}</bdi>
              ) : (
                <bdi dir="ltr">
                  {url.host}
                  {url.pathname === '/' ? '' : url.pathname}
                  {url.search}
                  {url.hash}
                </bdi>
              )}
              <ExternalLink aria-hidden="true" className="ms-1 inline size-3 align-baseline" />
            </a>
          )}
          {title.text && !fact.snak.watchDestination && (
            <bdi className="ms-2 text-muted-foreground" dir="ltr">
              {url.host}
            </bdi>
          )}
          {!title.text && id !== 'schema:url' && field.label.text && (
            <bdi className="ms-2 text-muted-foreground" lang={field.label.lang}>
              {field.label.text}
            </bdi>
          )}
          {languages.map((language) => (
            <span key={language} className="ms-2 text-muted-foreground">
              {language}
            </span>
          ))}
        </>,
      );
    }
  }
  return rows;
}

export function SubjectResourceLinks(props: Props) {
  const options = { locale: props.locale as never };
  function section(slot: string, title: string, rows: Map<string, ReactNode>) {
    if (!rows.size) return null;
    const Heading = props.preview ? 'h3' : 'h2';
    return (
      <section className="min-w-0 space-y-2" data-slot={slot}>
        <Heading className="text-base font-medium">{title}</Heading>
        <ul className="min-w-0 space-y-2 text-sm leading-relaxed wrap-anywhere">
          {Array.from(rows, ([key, row]) => (
            <li key={key}>{row}</li>
          ))}
        </ul>
      </section>
    );
  }
  return (
    <>
      {section('subject-further-reading', m.sources_further_reading({}, options), resources(reading, props))}
      {section('subject-external-links', m.sources_external_links({}, options), resources(external, props))}
    </>
  );
}
