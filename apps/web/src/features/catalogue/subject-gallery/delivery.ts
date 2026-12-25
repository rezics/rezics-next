import { catalogueWebUrl } from '@rezics/definitions/contract';
import { galleryVideoKey, parseGalleryVideo } from '@rezics/ui/gallery';
import type { Subject } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import type { Stmt } from '../../pages/shared';
import { canonicalMediaId } from '../subject-artwork/read';
import { artworkType, videoType, visible, watchProperty, type GalleryTarget } from './model';
import published from '../public-videos.json';

type Source = NonNullable<ReturnType<typeof parseGalleryVideo>>;
export type WatchChoice = { statement: string; source: Source };
export type GalleryDelivery = { kind: 'video'; choices: WatchChoice[] } | { kind: 'artwork'; image?: Stmt | undefined };
export type MemberRequest = Pick<GalleryTarget, 'id' | 'type'> & {
  context: string;
  spoilerLevel: Reader['spoilerLevel'];
};
export type MemberRead = (member: MemberRequest, signal: AbortSignal) => Promise<GalleryDelivery | null>;

/** Only this build's approved public files may supply a same-origin player. */
export function publishedVideo(id: string) {
  const format = (published as Record<string, unknown>)[id];
  if (canonicalMediaId(id) && (format === 'mp4' || format === 'webm')) return '/videos/' + id + '.' + format;
}

function current(subject: Subject, property: string, datatype: string, threshold: Reader['spoilerLevel']) {
  return ((subject.statements[property] ?? []) as unknown as Stmt[])
    .filter(
      (statement) =>
        statement.property.id === property &&
        statement.property.data_type === datatype &&
        (statement.rank === 'preferred' || statement.rank === 'normal') &&
        statement.value.type === 'value' &&
        visible(statement, threshold),
    )
    .sort((a, b) => Number(b.rank === 'preferred') - Number(a.rank === 'preferred'));
}

/** A homepage or a file association does not authorize an embed. */
export function watchChoices(subject: Subject, threshold: Reader['spoilerLevel']): WatchChoice[] {
  if (subject.type !== videoType) return [];
  const seen = new Set<string>();
  return current(subject, watchProperty, 'url', threshold).flatMap((statement) => {
    const value = statement.value.type === 'value' ? statement.value.content : undefined;
    if (typeof value !== 'string' || value.length > 1500) return [];
    const url = catalogueWebUrl(value);
    const source = url && parseGalleryVideo(url);
    if (!source || seen.has(galleryVideoKey(source))) return [];
    seen.add(galleryVideoKey(source));
    return [{ statement: statement.id, source }];
  });
}

export function memberDelivery(subject: Subject, member: MemberRequest): GalleryDelivery | null {
  if (subject.id !== member.id || subject.context !== member.context || subject.type !== member.type) return null;
  if (subject.type === videoType) return { kind: 'video', choices: watchChoices(subject, member.spoilerLevel) };
  if (subject.type !== artworkType) return null;
  const image = current(subject, 'schema:image', 'media', member.spoilerLevel).find(
    (row) => row.value.type === 'value' && canonicalMediaId(row.value.content),
  );
  return { kind: 'artwork', image };
}
