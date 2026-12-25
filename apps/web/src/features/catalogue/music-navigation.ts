import { withSubjectVisitReturn } from '../pages/subject-visit-navigation';
import { subjectHref } from '../../subject/subject-href';
import { contextHref } from '../pages/context-navigation';

export function addressedMusicSubject(href: string, context: string, realm?: string) {
  const url = new URL(href, 'https://rezics.invalid');
  url.searchParams.set('context', context);
  return contextHref(`${url.pathname}${url.search}`, realm);
}

/** Keep location and event links in the same selected catalogue context, including the return. */
export function musicLocationHref(
  target: { id: string; label: string },
  source: { id: string; label: string },
  locale: string,
  context: string,
  realm?: string,
) {
  const address = (item: typeof target) => addressedMusicSubject(subjectHref(item, locale).href, context, realm);
  return withSubjectVisitReturn(address(target), address(source), locale);
}
