import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { subjectIdentityFrame } from '../features/pages/subject-identity-frame';
import { readWithin } from '../kernel/read-deadline';
import { isLocale, type Locale } from '../paraglide/runtime.js';
import { subjectHref } from '../subject/subject-href';
import { validSubjectId } from './save-link';
import { saveLinkFacts } from './save-link-facts';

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
