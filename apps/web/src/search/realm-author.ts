export type RealmAuthorKind = 'discussion' | 'review' | 'reply';
export type RealmAuthorFields = {
  realm: string;
  author: string;
  scope?: 'self';
  kind: RealmAuthorKind;
  order?: 'oldest';
  cursor?: string;
};
export type RealmAuthorResult =
  | { state: 'missing-author' | 'missing-realm' | 'unavailable' | 'restart' }
  | {
      state: 'ready';
      realmId: string;
      realmTitle: string;
      handle: string;
      entries: { id: string; title: string | null; href: string; excerpt: string; at: string }[];
      next: string | null;
    };

export const realmIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const handle = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
export function parseRealmAuthor(raw: Record<string, unknown>) {
  const realm = typeof raw.realm === 'string' ? raw.realm.trim() : '';
  const author = typeof raw.author === 'string' ? raw.author.trim().replace(/^@/u, '') : '';
  const kind = raw.kind ?? 'discussion';
  const cursor = raw.cursor;
  const self = raw.scope === 'self';
  const valid =
    (self ? realmIdPattern.test(realm) && (raw.author === undefined || raw.author === '') : raw.scope === undefined) &&
    (raw.order === undefined || raw.order === 'oldest') &&
    (raw.realm === undefined || (typeof raw.realm === 'string' && (!realm || handle.test(realm)))) &&
    (raw.author === undefined || (typeof raw.author === 'string' && (!author || handle.test(author)))) &&
    (kind === 'discussion' || kind === 'review' || kind === 'reply') &&
    (cursor === undefined ||
      (typeof cursor === 'string' && cursor.length > 0 && cursor.length <= 4096 && !!realm && (self || !!author)));
  const fields: RealmAuthorFields = {
    ...(raw.order === 'oldest' ? { order: 'oldest' } : {}),
    ...(self ? { scope: 'self' } : {}),
    realm: realm.slice(0, 64),
    author: author.slice(0, 64),
    kind: kind === 'reply' || kind === 'review' ? kind : 'discussion',
    ...(valid && typeof cursor === 'string' ? { cursor } : {}),
  };
  return { fields, valid };
}

export function realmAuthorHref(locale: string, fields: Partial<RealmAuthorFields> = {}) {
  const query = new URLSearchParams();
  if (fields.realm) query.set('realm', fields.realm);
  if (fields.scope) query.set('scope', fields.scope);
  else if (fields.author) query.set('author', fields.author);
  if (fields.kind && fields.kind !== 'discussion') query.set('kind', fields.kind);
  if (fields.order) query.set('order', fields.order);
  if (fields.cursor) query.set('cursor', fields.cursor);
  return `/${encodeURIComponent(locale)}/search/realm-author${query.size ? `?${query}` : ''}`;
}
