import { contextHref } from '../pages/context-navigation';

export function addressedMusicSubject(href: string, context: string, realm?: string) {
  const url = new URL(href, 'https://rezics.invalid');
  url.searchParams.set('context', context);
  return contextHref(`${url.pathname}${url.search}`, realm);
}
