import type { CompositionDocument } from '@rezics/composition';
import { isValidElement } from 'react';
import { pageText } from '../features/pages/shared';
import type { ZonePublic } from './appearance';
import { zoneLabel } from './zone-identity';

export function isZoneProse(document: CompositionDocument) {
  return document.content.length > 0 && document.content.every(({ type }) => type === 'Heading' || type === 'Text');
}

export function isBriefIntroduction({ content }: CompositionDocument, locale: string) {
  const [first, second] = content;
  const body =
    content.length === 1
      ? first
      : content.length === 2 && first?.type === 'Heading' && first.props.level === 1
        ? second
        : undefined;
  if (body?.type !== 'Text') return false;
  const text = pageText(body.props.text, locale).text.trim();
  return !!text && text.length <= 280 && !text.includes('\n');
}

/** Only collapse a heading when the masthead carries the exact same authored name and language. */
export function isZoneLead(document: CompositionDocument, zone: ZonePublic, locale: string) {
  if (!isBriefIntroduction(document, locale)) return false;
  const first = document.content[0];
  if (first?.type !== 'Heading') return true;
  const label = zoneLabel(zone, locale);
  const heading = pageText(first.props.text, locale);
  return !!label && heading.text === label.text && (heading.lang ?? locale) === (label.lang ?? locale);
}

/** Consecutive prose blocks form one reading column, including in the editor. */
export function ZoneProse({ children }: Record<string, unknown>) {
  return (
    <article className="flex min-w-0 max-w-prose flex-col gap-4 py-3 in-data-[density=compact]:gap-3 in-data-[surface=cards]:rounded-lg in-data-[surface=cards]:bg-card [&_h2]:mt-4">
      {isValidElement(children) && children}
    </article>
  );
}

export function ZoneLead({ children }: Record<string, unknown>) {
  return (
    <article className="max-w-2xl py-4 [&>h1]:sr-only [&_p]:text-xl [&_p]:leading-relaxed [&_p]:font-medium sm:[&_p]:text-2xl">
      {isValidElement(children) && children}
    </article>
  );
}
