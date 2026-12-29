import { catalogueWatchUrl } from '@rezics/definitions/validate';
import { parseGalleryVideo } from '@rezics/ui/gallery';
import type { Subject } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import type { Stmt } from '../../pages/shared';
import { canonicalMediaId } from '../subject-artwork/read';
import { artworkType, videoType, visible, watchProperty, type GalleryTarget } from './model';
import { videoSource } from '../../../video/passage';
import type { WatchChoice } from '../../../video/resolve';

export type GalleryDelivery = { kind: 'video'; choices: WatchChoice[] } | { kind: 'artwork'; image?: Stmt | undefined };
export type MemberRequest = Pick<GalleryTarget, 'id' | 'type'> & {
  context: string;
  includeScreen?: boolean;
  spoilerLevel: Reader['spoilerLevel'];
};
export type MemberRead = (member: MemberRequest, signal: AbortSignal) => Promise<GalleryDelivery | null>;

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
  return current(subject, watchProperty, 'url', threshold).flatMap((statement) => {
    const value = statement.value.type === 'value' ? statement.value.content : undefined;
    if (
      !statement.references.some(({ parts }) =>
        parts.some(
          (part) =>
            part.property.id === 'schema:url' &&
            part.property.data_type === 'url' &&
            part.value.type === 'value' &&
            catalogueWatchUrl(part.value.content),
        ),
      )
    )
      return [];
    const url = catalogueWatchUrl(value);
    const source = url && parseGalleryVideo(url);
    if (!source) return [];
    const values = (id: string) =>
      statement.qualifiers.flatMap(({ property, value }) =>
        property.id === id && value.type === 'value' && typeof value.content === 'string' && value.content
          ? [value.content]
          : [],
      );
    function single(id: string) {
      const items = values(id);
      return items.length === 1 ? items[0] : undefined;
    }
    const edition = single('schema:version');
    const status = single('rezics:watchStatus');
    const timeline = single('rezics:watchTimeline');
    const audio = values('schema:inLanguage');
    const subtitles = values('schema:subtitleLanguage');
    return [
      {
        statement: statement.id,
        source,
        ...(statement.rank === 'preferred' && { preferred: true }),
        ...(edition && { edition }),
        ...(status === 'official' || status === 'unofficial' ? { official: status === 'official' } : {}),
        ...(canonicalMediaId(timeline) && { timelineId: timeline }),
        ...(audio.length && { audio }),
        ...(subtitles.length && { subtitles }),
      },
    ];
  });
}

export function memberDelivery(subject: Subject, member: MemberRequest): GalleryDelivery | null {
  if (subject.id !== member.id || subject.context !== member.context) return null;
  if (subject.type !== member.type) {
    // A document identifies a work by UUID and may also cite a Movie or Episode with hosted delivery.
    if (member.includeScreen === true && member.type === videoType && videoSource(subject.type))
      return { kind: 'video', choices: [] };
    return null;
  }
  if (subject.type === videoType) return { kind: 'video', choices: watchChoices(subject, member.spoilerLevel) };
  if (subject.type !== artworkType) return null;
  const image = current(subject, 'schema:image', 'media', member.spoilerLevel).find(
    (row) => row.value.type === 'value' && canonicalMediaId(row.value.content),
  );
  return { kind: 'artwork', image };
}
