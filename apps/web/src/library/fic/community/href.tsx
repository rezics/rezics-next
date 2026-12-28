import type { DocumentSnapshot } from '@rezics/document/snapshot';
import { getLocale, type Locale } from '../../../paraglide/runtime.js';
import { ficQuery } from '../address';

const open = {
  en: 'Open in Fic',
  'zh-Hans': '在 Fic 中打开',
  'zh-Hant': '在 Fic 中開啟',
  ja: 'Fic で開く',
  ko: 'Fic에서 열기',
  de: 'In Fic öffnen',
  fr: 'Ouvrir dans Fic',
  es: 'Abrir en Fic',
} satisfies Record<Locale, string>;

export function ficHref(locale: Locale, postId?: string, realmId?: string) {
  return '/' + locale + '/collections?' + ficQuery(postId ? { post: postId } : realmId ? { realm: realmId } : {});
}

/** A presentation hint only. Neither the marker nor the link carries read authority. */
export function isFicDocument(body: unknown) {
  const doc = (body as Partial<DocumentSnapshot> | undefined)?.doc;
  const block = doc?.content?.[0];
  const children = block?.content;
  if (
    doc?.content?.length !== 1 ||
    block?.type !== 'paragraph' ||
    block.attrs?.id !== 'rezics-fic' ||
    children?.[0]?.type !== 'text'
  )
    return false;
  return (
    (children.length === 1 && children[0].text === 'REZICS Fic') ||
    (children.length === 2 &&
      children[0].text === 'REZICS Fic ' &&
      children[1]?.type === 'mention' &&
      typeof children[1].attrs?.accountId === 'string')
  );
}
export function FicPostLink({ postId }: { postId: string }) {
  const locale = getLocale();
  return (
    <a
      className="ui-control inline-flex items-center text-sm font-medium underline underline-offset-4"
      href={ficHref(locale, postId)}
    >
      {open[locale]}
    </a>
  );
}
export function FicRealmLink({ realmId }: { realmId: string }) {
  const locale = getLocale();
  const labels = {
    en: 'Ask for a fic',
    'zh-Hans': '在这里求文',
    'zh-Hant': '在這裡求文',
    ja: '作品を募る',
    ko: '팬픽 추천 요청',
    de: 'Nach Fanfiction fragen',
    fr: 'Demander une fic',
    es: 'Pedir un fic',
  };
  return (
    <a
      href={ficHref(locale, undefined, realmId)}
      className="ui-control inline-flex items-center text-sm font-medium underline underline-offset-4"
    >
      {labels[locale]}
    </a>
  );
}
