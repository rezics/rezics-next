import type { SubjectRead } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { bestRank, pageText, spoilerLevel, type Stmt } from '../features/pages/shared';
import { editionDescriptionLabel } from '../features/pages/work-shelf';
import { subjectIdentityFrame } from '../features/pages/subject-frame-model';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { isLocale, type Locale } from '../paraglide/runtime.js';
import { languageName } from '../subject/language';
import { subjectHref } from '../subject/subject-href';
import { validSubjectId } from './save-link';

/** Only facts on this record can distinguish it from other editions. Never infer a particular edition from a work. */
export function saveLinkFacts(
  { subject, related, summary }: Pick<SubjectRead, 'subject' | 'related'> & { summary?: SubjectRead['summary'] | null },
  locale: Locale,
) {
  function scalar(property: string, kind: string) {
    const statements = subject.statements as unknown as Record<string, Stmt[]>;
    const visible = bestRank((statements[property] ?? []).filter((row) => spoilerLevel(row) === 0));
    if (visible.length !== 1) return;
    const row = visible[0]!;
    if (row.property.data_type !== kind || row.value.type !== 'value') return;
    return typeof row.value.content === 'string' ? row.value.content.trim() : undefined;
  }
  const format = scalar('wdt:P437', 'wikibase-item');
  const language = scalar('schema:inLanguage', 'string');
  const isbn = scalar('schema:isbn', 'external-id');
  const translator = subject.type === 'bf:Instance' && scalar('schema:translator', 'wikibase-item');
  const name = translator && Object.hasOwn(related, translator) && pageText(related[translator]?.labels, locale).text;
  // Keep the short name from the edition list when a translator does not already distinguish the choice.
  const listing =
    subject.type === 'bf:Instance' && !name && summary?.id === subject.id
      ? editionDescriptionLabel(summary.description, pageText(subject.labels, locale).text)
      : undefined;
  return [
    listing,
    language && languageName(language, locale),
    format && Object.hasOwn(related, format) && pageText(related[format]?.labels, locale).text,
    name && `${m.literary_edition_compare_translator({}, { locale })} ${name}`,
    isbn && m.library_goodreads_isbn({ value: isbn }, { locale }),
  ].filter((fact): fact is string => !!fact);
}

/** The generator must see only what an anonymous visitor can resolve, even for a signed-in publisher. */
export const readSaveTarget = createServerFn({ method: 'GET', strict: false })
  .validator(({ id, locale }: { id: string; locale: Locale }) => {
    if (typeof id !== 'string' || !validSubjectId(id) || !isLocale(locale)) throw new Error('Invalid save destination');
    return { id: id.toLowerCase(), locale };
  })
  .handler(async ({ data: { id, locale } }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const { kernelClient } = await import('../kernel/client');
    const { loadSubject } = await import('../subject/load-subject');
    const { typeFrame } = await import('../subject/definitions');
    return readWithin(
      async (signal) => {
        const loaded = await loadSubject(kernelClient(locale), id, locale, signal);
        if (loaded.kind === 'missing') return null;
        const { subject, read, href, label } = loaded.value;
        if (
          subject.context !== PAGE_GLOBAL_CONTEXT ||
          read.account ||
          href !== subjectHref({ id: subject.id, label }, locale).href
        )
          return null;
        const frame = subjectIdentityFrame(subject, read.summary ?? null, locale);
        if (!frame.title.text.trim()) return null;
        const typeLabel = await typeFrame(subject.type, locale, signal).then(
          (type) => type.label,
          () => undefined,
        );
        return { frame, typeLabel, facts: saveLinkFacts(read, locale) };
      },
      getRequest().signal,
      8000,
    );
  });
